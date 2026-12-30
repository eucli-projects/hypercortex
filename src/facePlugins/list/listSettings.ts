/**
 * 列表面设置解析与行数→像素换算（与后端 settingsDeclaration 默认值与边界保持一致）。
 */

export const DEFAULT_LIST_MAX_VISIBLE_LINES = 20
export const MIN_LIST_MAX_VISIBLE_LINES = 3
export const MAX_LIST_MAX_VISIBLE_LINES = 100

/** 一级与二级条目的单行行高与内边距（与方案 D 排版像素严格一致）。 */
const L1_LINE_HEIGHT_PX = 22.5
const L2_LINE_HEIGHT_PX = 20.25
const VERTICAL_PADDING_PX = 4

export type ListFaceSettings = {
  maxVisibleLines: number
}

function clampMaxVisibleLines(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return DEFAULT_LIST_MAX_VISIBLE_LINES
  }
  const rounded = Math.round(raw)
  return Math.max(MIN_LIST_MAX_VISIBLE_LINES, Math.min(MAX_LIST_MAX_VISIBLE_LINES, rounded))
}

/** 从宿主解析后的设置袋读取列表面生效设置（缺省回退 20 行）。 */
export function readListSettings(raw: Record<string, unknown> | undefined): ListFaceSettings {
  return {
    maxVisibleLines: clampMaxVisibleLines(raw?.maxVisibleLines),
  }
}

/** 将最大可见行数换算为一级/二级条目内容区的限高像素。 */
export function resolveListLineMaxHeightPx(maxVisibleLines: number, level: 1 | 2): number {
  const lines = clampMaxVisibleLines(maxVisibleLines)
  const lineHeight = level === 1 ? L1_LINE_HEIGHT_PX : L2_LINE_HEIGHT_PX
  return Math.round(lines * lineHeight + VERTICAL_PADDING_PX)
}
