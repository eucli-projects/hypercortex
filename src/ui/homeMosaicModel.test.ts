import { describe, expect, it } from 'vitest'
import {
  MOSAIC_SHAPE_IDS,
  MOSAIC_SHAPE_PATHS,
  MOSAIC_STEP_COUNT,
  allowedFillsForBg,
  buildHoldMorphTimeline,
  buildKineticMosaic,
  buildLoopValues,
  formatHomeCalendarDate,
  formatRecentNoteDate,
  selectVisibleRecentNotes,
} from './homeMosaicModel'

function pathSignature(d: string): { commands: string; numberCount: number } {
  return {
    commands: d.replace(/[^MCZ]/g, ''),
    numberCount: (d.match(/-?\d+(\.\d+)?/g) || []).length,
  }
}

describe('homeMosaicModel 动态拼贴纯模型', () => {
  it('全部形状路径同构，保证任意两种形状之间可平滑变形', () => {
    const reference = pathSignature(MOSAIC_SHAPE_PATHS.circle)
    expect(reference).toEqual({ commands: 'MCCCCZ', numberCount: 26 })
    for (const id of MOSAIC_SHAPE_IDS) {
      expect(pathSignature(MOSAIC_SHAPE_PATHS[id])).toEqual(reference)
    }
  })

  it('保持-变形时间轴的取值、关键时刻与缓动数量严格配套', () => {
    const values = buildLoopValues(['a', 'b', 'c', 'd'])
    expect(values).toEqual(['a', 'a', 'b', 'b', 'c', 'c', 'd', 'd', 'a'])
    const timeline = buildHoldMorphTimeline(4, 0.62)
    const times = timeline.keyTimes.split(';').map(Number)
    expect(times).toHaveLength(values.length)
    expect(times[0]).toBe(0)
    expect(times[times.length - 1]).toBe(1)
    for (let i = 1; i < times.length; i += 1) expect(times[i]).toBeGreaterThan(times[i - 1])
    expect(timeline.keySplines.split(';')).toHaveLength(values.length - 1)
  })

  it('拼贴确定性生成，每一步前景与底色严格保持对比，相邻形状不重复且旋转首尾闭环', () => {
    const layout = buildKineticMosaic({ noteCount: 26, assetCount: 7 })
    expect(layout).toEqual(buildKineticMosaic({ noteCount: 26, assetCount: 7 }))
    expect(layout.cells).toHaveLength(16)
    expect(buildKineticMosaic({ noteCount: 3, assetCount: 1 })).not.toEqual(layout)

    for (const cell of layout.cells) {
      expect(cell.steps).toHaveLength(MOSAIC_STEP_COUNT)
      for (let i = 0; i < cell.steps.length; i += 1) {
        const step = cell.steps[i]
        expect(allowedFillsForBg(step.bg)).toContain(step.fill)
        const next = cell.steps[(i + 1) % cell.steps.length]
        expect(next.shape).not.toBe(step.shape)
      }
      expect(cell.rotations).toHaveLength(MOSAIC_STEP_COUNT + 1)
      expect(Math.abs(cell.rotations[MOSAIC_STEP_COUNT] - cell.rotations[0])).toBe(360)
      expect(cell.beginSec).toBeLessThanOrEqual(0)
    }

    // 对角线涟漪：越靠右下，起始偏移越靠后。
    const first = layout.cells.find(c => c.column === 0 && c.row === 0)!
    const last = layout.cells.find(c => c.column === 3 && c.row === 3)!
    expect(last.beginSec).toBeLessThan(first.beginSec)
  })

  it('日期格式化与最近笔记截取', () => {
    expect(formatHomeCalendarDate(new Date(2026, 11, 31))).toBe('2026.12.31')
    const now = new Date(2026, 11, 31, 17, 0, 0).getTime()
    expect(formatRecentNoteDate(new Date(2026, 11, 31, 9, 0, 0).getTime(), now)).toBe('今天')
    expect(formatRecentNoteDate(new Date(2026, 11, 30, 22, 0, 0).getTime(), now)).toBe('昨天')
    expect(formatRecentNoteDate(new Date(2026, 10, 18).getTime(), now)).toBe('11月18日')
    expect(formatRecentNoteDate(new Date(2025, 4, 3).getTime(), now)).toBe('2025/05/03')
    expect(selectVisibleRecentNotes([1, 2, 3, 4], 3)).toEqual([1, 2, 3])
    expect(selectVisibleRecentNotes([], 3)).toEqual([])
  })
})
