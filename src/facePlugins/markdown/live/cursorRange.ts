import type { EditorSelection, Text } from '@codemirror/state'

export type TextSpan = {
  from: number
  to: number
}

/**
 * 判断区间 [from, to] 是否与编辑器任意光标或选区相交：
 * - 空光标：含两端边界（head >= from && head <= to），保证键盘步入边界或点击渲染组件时立刻展开源码；
 * - 非空选区：任意重叠即视为相交，确保拉选覆盖的语法即时显形。
 */
export function rangeIntersectsSelection(selection: EditorSelection, from: number, to: number): boolean {
  for (const range of selection.ranges) {
    if (range.empty) {
      if (range.head >= from && range.head <= to) return true
    } else if (range.from <= to && range.to >= from) {
      return true
    }
  }
  return false
}

/** 判断指定行（1-based）是否被任意光标或选区触碰。 */
export function lineIntersectsSelection(doc: Text, selection: EditorSelection, lineNumber: number): boolean {
  if (lineNumber < 1 || lineNumber > doc.lines) return false
  const line = doc.line(lineNumber)
  return rangeIntersectsSelection(selection, line.from, line.to)
}

/** 取一行的结束偏移（若非末行则连带末尾换行符，供块级整行替换使用）。 */
export function sliceLineEndWithBreak(doc: Text, line: { to: number; number: number }): number {
  return line.number < doc.lines ? line.to + 1 : line.to
}

/** 判断候选区间 [from, to] 是否与已登记区间集存在任意交集。 */
export function spansOverlap(spans: readonly TextSpan[], from: number, to: number): boolean {
  for (const span of spans) {
    if (from < span.to && to > span.from) return true
  }
  return false
}

/** 判断候选区间 [from, to] 是否完整落入某个已登记区间内（用于决定是否整体跳过语法树子树）。 */
export function spanContainedIn(spans: readonly TextSpan[], from: number, to: number): boolean {
  for (const span of spans) {
    if (span.from <= from && to <= span.to) return true
  }
  return false
}
