/**
 * 主页动态几何拼贴的纯模型：形状库、颜色角色、保持-变形时间轴与确定性拼贴生成。
 * 所有形状统一为「1 个起点 + 4 段三次贝塞尔」的闭合路径，保证任意两种形状之间可以平滑插值变形。
 */

export type MosaicShapeId = 'circle' | 'square' | 'quarter' | 'leaf' | 'half' | 'dot'

export type MosaicBgRole =
  | 'surface'
  | 'surfaceSoft'
  | 'sageBg'
  | 'skyBg'
  | 'clayBg'
  | 'butterBg'
  | 'lavenderBg'
  | 'primary'
  | 'ink'

export type MosaicFillRole =
  | 'primary'
  | 'ink'
  | 'sageFg'
  | 'skyFg'
  | 'clayFg'
  | 'butterFg'
  | 'lavenderFg'
  | 'surface'
  | 'butterBg'

export type MosaicStep = {
  shape: MosaicShapeId
  fill: MosaicFillRole
  bg: MosaicBgRole
}

export type MosaicCell = {
  id: string
  column: number
  row: number
  steps: MosaicStep[]
  rotations: number[]
  beginSec: number
}

export type MosaicLayout = {
  columns: number
  rows: number
  cellSize: number
  durationSec: number
  cells: MosaicCell[]
}

export const MOSAIC_CELL_SIZE = 100
export const MOSAIC_STEP_COUNT = 4
export const MOSAIC_DURATION_SEC = 14

/** 单元格 100×100 坐标系内的形状库（全部同构：M + 4×C + Z）。 */
export const MOSAIC_SHAPE_PATHS: Readonly<Record<MosaicShapeId, string>> = {
  circle:
    'M 21.72 21.72 C 37.34 6.1 62.66 6.1 78.28 21.72 C 93.9 37.34 93.9 62.66 78.28 78.28 C 62.66 93.9 37.34 93.9 21.72 78.28 C 6.1 62.66 6.1 37.34 21.72 21.72 Z',
  square:
    'M 10 10 C 36.67 10 63.33 10 90 10 C 90 36.67 90 63.33 90 90 C 63.33 90 36.67 90 10 90 C 10 63.33 10 36.67 10 10 Z',
  quarter:
    'M 10 10 C 31.22 10 51.57 18.43 66.57 33.43 C 81.57 48.43 90 68.78 90 90 C 63.33 90 36.67 90 10 90 C 10 63.33 10 36.67 10 10 Z',
  leaf:
    'M 33.43 33.43 C 48.43 18.43 68.78 10 90 10 C 90 31.22 81.57 51.57 66.57 66.57 C 51.57 81.57 31.22 90 10 90 C 10 68.78 18.43 48.43 33.43 33.43 Z',
  half:
    'M 21.72 41.72 C 37.34 26.1 62.66 26.1 78.28 41.72 C 85.78 49.22 90 59.39 90 70 C 63.33 70 36.67 70 10 70 C 10 59.39 14.22 49.22 21.72 41.72 Z',
  dot:
    'M 40.1 40.1 C 45.57 34.63 54.43 34.63 59.9 40.1 C 65.37 45.57 65.37 54.43 59.9 59.9 C 54.43 65.37 45.57 65.37 40.1 59.9 C 34.63 54.43 34.63 45.57 40.1 40.1 Z',
}

export const MOSAIC_SHAPE_IDS: readonly MosaicShapeId[] = ['circle', 'square', 'quarter', 'leaf', 'half', 'dot']

const LIGHT_BG_ROLES: readonly MosaicBgRole[] = [
  'surface',
  'surfaceSoft',
  'sageBg',
  'skyBg',
  'clayBg',
  'butterBg',
  'lavenderBg',
]
const STRONG_BG_ROLES: readonly MosaicBgRole[] = ['primary', 'ink']
const FILLS_ON_LIGHT: readonly MosaicFillRole[] = [
  'primary',
  'ink',
  'sageFg',
  'skyFg',
  'clayFg',
  'butterFg',
  'lavenderFg',
]
const FILLS_ON_STRONG: readonly MosaicFillRole[] = ['surface', 'butterBg']
const STRONG_BG_PROBABILITY = 0.22

export function isStrongBgRole(role: MosaicBgRole): boolean {
  return STRONG_BG_ROLES.includes(role)
}

export function allowedFillsForBg(role: MosaicBgRole): readonly MosaicFillRole[] {
  return isStrongBgRole(role) ? FILLS_ON_STRONG : FILLS_ON_LIGHT
}

/** 确定性伪随机数（mulberry32），同一知识库规模永远生成同一幅拼贴。 */
export function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function pick<T>(items: readonly T[], random: () => number): T {
  return items[Math.floor(random() * items.length) % items.length]
}

/** 首尾闭环的保持-变形取值序列：[s0, s0, s1, s1, …, sN, sN, s0]。 */
export function buildLoopValues<T>(sequence: readonly T[]): T[] {
  const values: T[] = []
  for (const item of sequence) {
    values.push(item, item)
  }
  values.push(sequence[0])
  return values
}

/** 与 buildLoopValues 配套的关键时刻与缓动：每步先静止停留，再以缓入缓出曲线变形到下一步。 */
export function buildHoldMorphTimeline(
  steps: number = MOSAIC_STEP_COUNT,
  holdRatio = 0.62,
): { keyTimes: string; keySplines: string } {
  const times: number[] = []
  const splines: string[] = []
  for (let i = 0; i < steps; i += 1) {
    const start = i / steps
    const holdEnd = start + holdRatio / steps
    times.push(start, holdEnd)
    splines.push('0 0 1 1', '0.76 0 0.24 1')
  }
  times.push(1)
  return {
    keyTimes: times.map(t => Number(t.toFixed(4)).toString()).join(';'),
    keySplines: splines.join(';'),
  }
}

function pickNextShape(previous: MosaicShapeId | null, random: () => number): MosaicShapeId {
  const candidates = previous ? MOSAIC_SHAPE_IDS.filter(id => id !== previous) : MOSAIC_SHAPE_IDS
  return pick(candidates, random)
}

function pickBgRole(random: () => number): MosaicBgRole {
  return random() < STRONG_BG_PROBABILITY ? pick(STRONG_BG_ROLES, random) : pick(LIGHT_BG_ROLES, random)
}

export function buildKineticMosaic(input: {
  noteCount: number
  assetCount: number
  columns?: number
  rows?: number
}): MosaicLayout {
  const columns = Math.max(1, Math.floor(input.columns ?? 4))
  const rows = Math.max(1, Math.floor(input.rows ?? 4))
  const notes = Math.max(0, Math.floor(input.noteCount || 0))
  const assets = Math.max(0, Math.floor(input.assetCount || 0))
  const random = createSeededRandom(0x9e3779b9 ^ (notes * 2654435761 + assets * 40503))

  const cells: MosaicCell[] = []
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const steps: MosaicStep[] = []
      let previousShape: MosaicShapeId | null = null
      let bg: MosaicBgRole = pickBgRole(random)
      for (let s = 0; s < MOSAIC_STEP_COUNT; s += 1) {
        // 底色每两步才换一次，让节奏一快一慢、有呼吸感。
        if (s > 0 && s % 2 === 0) bg = pickBgRole(random)
        const shape = pickNextShape(previousShape, random)
        steps.push({ shape, fill: pick(allowedFillsForBg(bg), random), bg })
        previousShape = shape
      }
      // 闭环最后一步不能与第一步同形，否则首尾衔接处会出现一次“空变形”。
      if (steps[MOSAIC_STEP_COUNT - 1].shape === steps[0].shape) {
        const last = steps[MOSAIC_STEP_COUNT - 1]
        const replacement = MOSAIC_SHAPE_IDS.find(
          id => id !== steps[0].shape && id !== steps[MOSAIC_STEP_COUNT - 2].shape,
        )
        if (replacement) last.shape = replacement
      }

      const direction = random() < 0.5 ? 1 : -1
      const startAngle = Math.floor(random() * 4) * 90
      const rotations = [0, 1, 2, 3, 4].map(i => startAngle + direction * 90 * i)

      // 沿对角线的涟漪式错峰：让变形像波浪一样从左上扫向右下。
      const beginSec = -Number(((column + row) * 0.62 + random() * 0.18).toFixed(2))

      cells.push({ id: `cell-${row}-${column}`, column, row, steps, rotations, beginSec })
    }
  }

  return { columns, rows, cellSize: MOSAIC_CELL_SIZE, durationSec: MOSAIC_DURATION_SEC, cells }
}

export function formatHomeCalendarDate(date: Date = new Date()): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}.${month}.${day}`
}

export function formatRecentNoteDate(ms: number, nowMs: number = Date.now()): string {
  if (!Number.isFinite(ms) || ms <= 0) return '刚刚'
  const target = new Date(ms)
  if (Number.isNaN(target.getTime())) return '刚刚'
  const now = new Date(nowMs)
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const dayDiff = Math.round((startOfDay(now) - startOfDay(target)) / 86_400_000)
  if (dayDiff === 0) return '今天'
  if (dayDiff === 1) return '昨天'
  const month = target.getMonth() + 1
  const day = target.getDate()
  if (target.getFullYear() === now.getFullYear()) return `${month}月${day}日`
  return `${target.getFullYear()}/${String(month).padStart(2, '0')}/${String(day).padStart(2, '0')}`
}

export function selectVisibleRecentNotes<T>(notes: readonly T[], limit = 3): T[] {
  if (!Array.isArray(notes) || limit <= 0) return []
  return notes.slice(0, limit)
}
