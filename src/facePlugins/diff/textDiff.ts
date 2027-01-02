export type InlineDiffSegment = {
  text: string
  changed: boolean
}

export type UnifiedDiffLine = {
  kind: 'context' | 'added' | 'removed'
  oldLineNumber: number | null
  newLineNumber: number | null
  segments: readonly InlineDiffSegment[]
}

export type UnifiedDiffResult = {
  lines: readonly UnifiedDiffLine[]
  addedCount: number
  removedCount: number
  hasChanges: boolean
}

type RawDiffOp = { kind: 'context' | 'added' | 'removed'; text: string }

/** 超过该矩阵单元上限时退回紧凑整段替换，防止超长异常文本阻塞主线程。 */
const MAX_LINE_LCS_CELLS = 2_000_000
const MAX_INLINE_LCS_CELLS = 90_000
const MIN_INLINE_SIMILARITY = 0.25

function splitNormalizedLines(text: string): string[] {
  const normalized = String(text || '').replace(/\r\n?/g, '\n')
  if (!normalized) return []
  const body = normalized.endsWith('\n') ? normalized.slice(0, -1) : normalized
  return body.split('\n')
}

function computeLcsOps(before: readonly string[], after: readonly string[], maxCells: number): RawDiffOp[] {
  const m = before.length
  const n = after.length
  if (m === 0) return after.map(text => ({ kind: 'added', text }))
  if (n === 0) return before.map(text => ({ kind: 'removed', text }))

  if (m * n > maxCells) {
    return [
      ...before.map(text => ({ kind: 'removed' as const, text })),
      ...after.map(text => ({ kind: 'added' as const, text })),
    ]
  }

  const width = n + 1
  const dp = new Int32Array((m + 1) * width)
  for (let i = m - 1; i >= 0; i--) {
    const row = i * width
    const nextRow = (i + 1) * width
    for (let j = n - 1; j >= 0; j--) {
      if (before[i] === after[j]) {
        dp[row + j] = dp[nextRow + j + 1] + 1
      } else {
        const down = dp[nextRow + j]
        const right = dp[row + j + 1]
        dp[row + j] = down >= right ? down : right
      }
    }
  }

  const ops: RawDiffOp[] = []
  let i = 0
  let j = 0
  while (i < m && j < n) {
    if (before[i] === after[j]) {
      ops.push({ kind: 'context', text: before[i] })
      i++
      j++
    } else if (dp[(i + 1) * width + j] >= dp[i * width + j + 1]) {
      ops.push({ kind: 'removed', text: before[i] })
      i++
    } else {
      ops.push({ kind: 'added', text: after[j] })
      j++
    }
  }
  while (i < m) ops.push({ kind: 'removed', text: before[i++] })
  while (j < n) ops.push({ kind: 'added', text: after[j++] })
  return ops
}

/** 将一行源码拆分为词元：英文/数字标识符保持整词，空白归组，中文与符号逐字拆分以便精确行内高亮。 */
function tokenizeInline(line: string): string[] {
  return line.match(/[A-Za-z0-9_]+|[ \t]+|[\s\S]/g) ?? []
}

function mergeSegments(segments: InlineDiffSegment[]): InlineDiffSegment[] {
  const merged: InlineDiffSegment[] = []
  for (const seg of segments) {
    if (!seg.text) continue
    const last = merged[merged.length - 1]
    if (last && last.changed === seg.changed) {
      last.text += seg.text
    } else {
      merged.push({ text: seg.text, changed: seg.changed })
    }
  }
  return merged
}

function computeInlineHighlightPair(
  beforeLine: string,
  afterLine: string,
): { removedSegments: InlineDiffSegment[]; addedSegments: InlineDiffSegment[] } {
  const beforeTokens = tokenizeInline(beforeLine)
  const afterTokens = tokenizeInline(afterLine)
  if (beforeTokens.length === 0 || afterTokens.length === 0) {
    return {
      removedSegments: beforeLine ? [{ text: beforeLine, changed: false }] : [],
      addedSegments: afterLine ? [{ text: afterLine, changed: false }] : [],
    }
  }

  let prefix = 0
  const maxPrefix = Math.min(beforeTokens.length, afterTokens.length)
  while (prefix < maxPrefix && beforeTokens[prefix] === afterTokens[prefix]) prefix++

  let suffix = 0
  const maxSuffix = Math.min(beforeTokens.length - prefix, afterTokens.length - prefix)
  while (
    suffix < maxSuffix &&
    beforeTokens[beforeTokens.length - 1 - suffix] === afterTokens[afterTokens.length - 1 - suffix]
  ) {
    suffix++
  }

  const midBefore = beforeTokens.slice(prefix, beforeTokens.length - suffix)
  const midAfter = afterTokens.slice(prefix, afterTokens.length - suffix)
  const midOps = computeLcsOps(midBefore, midAfter, MAX_INLINE_LCS_CELLS)

  const removedRaw: InlineDiffSegment[] = []
  const addedRaw: InlineDiffSegment[] = []
  let commonChars = 0

  for (let i = 0; i < prefix; i++) {
    const token = beforeTokens[i]
    commonChars += token.length
    removedRaw.push({ text: token, changed: false })
    addedRaw.push({ text: token, changed: false })
  }

  for (const op of midOps) {
    if (op.kind === 'context') {
      commonChars += op.text.length
      removedRaw.push({ text: op.text, changed: false })
      addedRaw.push({ text: op.text, changed: false })
    } else if (op.kind === 'removed') {
      removedRaw.push({ text: op.text, changed: true })
    } else {
      addedRaw.push({ text: op.text, changed: true })
    }
  }

  for (let i = beforeTokens.length - suffix; i < beforeTokens.length; i++) {
    const token = beforeTokens[i]
    commonChars += token.length
    removedRaw.push({ text: token, changed: false })
    addedRaw.push({ text: token, changed: false })
  }

  const maxLen = Math.max(beforeLine.length, afterLine.length, 1)
  if (commonChars / maxLen < MIN_INLINE_SIMILARITY) {
    return {
      removedSegments: [{ text: beforeLine, changed: false }],
      addedSegments: [{ text: afterLine, changed: false }],
    }
  }

  return {
    removedSegments: mergeSegments(removedRaw),
    addedSegments: mergeSegments(addedRaw),
  }
}

/** 计算两份源码之间的统一视图行级差异，并为成对修改行附加中英文友好的行内字词级高亮片段。 */
export function computeUnifiedTextDiff(before: string, after: string): UnifiedDiffResult {
  const beforeLines = splitNormalizedLines(before)
  const afterLines = splitNormalizedLines(after)

  let prefix = 0
  const maxPrefix = Math.min(beforeLines.length, afterLines.length)
  while (prefix < maxPrefix && beforeLines[prefix] === afterLines[prefix]) prefix++

  let suffix = 0
  const maxSuffix = Math.min(beforeLines.length - prefix, afterLines.length - prefix)
  while (
    suffix < maxSuffix &&
    beforeLines[beforeLines.length - 1 - suffix] === afterLines[afterLines.length - 1 - suffix]
  ) {
    suffix++
  }

  const midBefore = beforeLines.slice(prefix, beforeLines.length - suffix)
  const midAfter = afterLines.slice(prefix, afterLines.length - suffix)
  const rawOps: RawDiffOp[] = [
    ...beforeLines.slice(0, prefix).map(text => ({ kind: 'context' as const, text })),
    ...computeLcsOps(midBefore, midAfter, MAX_LINE_LCS_CELLS),
    ...beforeLines.slice(beforeLines.length - suffix).map(text => ({ kind: 'context' as const, text })),
  ]

  const lines: UnifiedDiffLine[] = []
  let oldNum = 1
  let newNum = 1
  let addedCount = 0
  let removedCount = 0

  let idx = 0
  while (idx < rawOps.length) {
    const op = rawOps[idx]
    if (op.kind === 'context') {
      lines.push({
        kind: 'context',
        oldLineNumber: oldNum++,
        newLineNumber: newNum++,
        segments: op.text ? [{ text: op.text, changed: false }] : [],
      })
      idx++
      continue
    }

    const removedBlock: string[] = []
    while (idx < rawOps.length && rawOps[idx].kind === 'removed') {
      removedBlock.push(rawOps[idx++].text)
    }
    const addedBlock: string[] = []
    while (idx < rawOps.length && rawOps[idx].kind === 'added') {
      addedBlock.push(rawOps[idx++].text)
    }

    const pairCount = Math.min(removedBlock.length, addedBlock.length)
    const removedHighlights: InlineDiffSegment[][] = []
    const addedHighlights: InlineDiffSegment[][] = []

    for (let k = 0; k < pairCount; k++) {
      const pair = computeInlineHighlightPair(removedBlock[k], addedBlock[k])
      removedHighlights.push(pair.removedSegments)
      addedHighlights.push(pair.addedSegments)
    }

    for (let k = 0; k < removedBlock.length; k++) {
      removedCount++
      lines.push({
        kind: 'removed',
        oldLineNumber: oldNum++,
        newLineNumber: null,
        segments:
          k < pairCount
            ? removedHighlights[k]
            : removedBlock[k]
              ? [{ text: removedBlock[k], changed: false }]
              : [],
      })
    }

    for (let k = 0; k < addedBlock.length; k++) {
      addedCount++
      lines.push({
        kind: 'added',
        oldLineNumber: null,
        newLineNumber: newNum++,
        segments:
          k < pairCount
            ? addedHighlights[k]
            : addedBlock[k]
              ? [{ text: addedBlock[k], changed: false }]
              : [],
      })
    }
  }

  return {
    lines,
    addedCount,
    removedCount,
    hasChanges: addedCount > 0 || removedCount > 0,
  }
}
