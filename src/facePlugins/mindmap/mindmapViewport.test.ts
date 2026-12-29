import { describe, expect, it, vi } from 'vitest'

import {
  MINDMAP_VIEWPORT_STATE_KEY,
  applyMindmapViewport,
  areMindmapViewportsEquivalent,
  buildMindmapInitialViewData,
  captureMindmapViewport,
  readMindmapViewportState,
  resolveViewportForCanvas,
} from './mindmapViewport'

describe('mindmapViewport 阅读/编辑态视角快照读写与画布尺寸补偿', () => {
  it('正确解析合法视角快照，并对缺失或非法字段返回 null', () => {
    expect(readMindmapViewportState(undefined)).toBeNull()
    expect(readMindmapViewportState({})).toBeNull()
    expect(readMindmapViewportState({ [MINDMAP_VIEWPORT_STATE_KEY]: { scale: 0, x: 10, y: 20 } })).toBeNull()
    expect(readMindmapViewportState({ [MINDMAP_VIEWPORT_STATE_KEY]: { scale: Number.NaN, x: 0, y: 0 } })).toBeNull()

    const parsed = readMindmapViewportState({
      [MINDMAP_VIEWPORT_STATE_KEY]: {
        scale: 1.75,
        x: -120.5,
        y: 84.25,
        canvasWidth: 1024,
        canvasHeight: 680,
        sourceId: 7,
      },
    })
    expect(parsed).toEqual({
      scale: 1.75,
      x: -120.5,
      y: 84.25,
      canvasWidth: 1024,
      canvasHeight: 680,
      sourceId: 7,
    })
  })

  it('同尺寸画布原样还原；编辑态标题栏增高导致画布高度微变时自动补偿中心偏移', () => {
    const snap = { scale: 2, x: -200, y: -150, canvasWidth: 800, canvasHeight: 600 }

    expect(resolveViewportForCanvas(snap, 800, 600)).toEqual({ scale: 2, x: -200, y: -150 })

    // 阅读态高 600 -> 编辑态高 586（标题输入框多出 14px）：
    // 根节点相对画布中心的纵坐标应保持完全一致：
    // oldCenterOffsetY = (600/2)*(2 - 1) + (-150) = +150
    // newY = -150 + ((600 - 586)/2)*(2 - 1) = -143
    // newCenterOffsetY = (586/2)*(2 - 1) + (-143) = 293 - 143 = +150
    const compensated = resolveViewportForCanvas(snap, 800, 586)
    expect(compensated.scale).toBe(2)
    expect(compensated.x).toBeCloseTo(-200, 6)
    expect(compensated.y).toBeCloseTo(-143, 6)
  })

  it('buildMindmapInitialViewData 生成可供 MindMap 首帧直接恢复的 viewData', () => {
    const snap = { scale: 1.5, x: 45, y: -30, canvasWidth: 800, canvasHeight: 600 }
    expect(buildMindmapInitialViewData(snap, 800, 600)).toEqual({
      state: { scale: 1.5, x: 45, y: -30, sx: 45, sy: -30 },
      transform: { origin: [0, 0], scale: 1.5, translate: [45, -30] },
    })
  })

  it('captureMindmapViewport 与 applyMindmapViewport 完整往返并同步拖拽锚点 (sx, sy)', () => {
    const view = {
      scale: 1.6,
      x: -88,
      y: 42,
      sx: 0,
      sy: 0,
      transform: vi.fn(),
      emitEvent: vi.fn(),
    }
    const mind = { width: 900, height: 640, view }

    const captured = captureMindmapViewport(mind, 3)
    expect(captured).toEqual({
      scale: 1.6,
      x: -88,
      y: 42,
      canvasWidth: 900,
      canvasHeight: 640,
      sourceId: 3,
    })

    const targetView = {
      scale: 1,
      x: 0,
      y: 0,
      sx: 0,
      sy: 0,
      transform: vi.fn(),
      emitEvent: vi.fn(),
    }
    const appliedScale = applyMindmapViewport({ width: 900, height: 640, view: targetView }, captured!)
    expect(appliedScale).toBe(1.6)
    expect(targetView.scale).toBe(1.6)
    expect(targetView.x).toBe(-88)
    expect(targetView.y).toBe(42)
    expect(targetView.sx).toBe(-88)
    expect(targetView.sy).toBe(42)
    expect(targetView.transform).toHaveBeenCalledTimes(1)
    expect(targetView.emitEvent).toHaveBeenCalledWith('scale')

    expect(areMindmapViewportsEquivalent(captured, { ...captured!, sourceId: 9 })).toBe(true)
    expect(areMindmapViewportsEquivalent(captured, { ...captured!, x: -90 })).toBe(false)
  })
})
