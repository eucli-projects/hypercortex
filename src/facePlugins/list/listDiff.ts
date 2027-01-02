import {
  LIST_TONE_OPTIONS,
  tryParseListDocument,
  type ListChildItem,
  type ListDocumentV1,
  type ListItem,
  type ListTone,
} from './listDocument'

export type ListDiffStatus = 'added' | 'removed' | 'modified' | 'unchanged'

export type ListDiffChildEntry = {
  key: string
  status: ListDiffStatus
  beforeText: string
  afterText: string
  beforeTone: ListTone
  afterTone: ListTone
  textChanged: boolean
  toneChanged: boolean
  moved: boolean
}

export type ListDiffItemEntry = {
  key: string
  status: ListDiffStatus
  beforeText: string
  afterText: string
  beforeTone: ListTone
  afterTone: ListTone
  textChanged: boolean
  toneChanged: boolean
  moved: boolean
  hasChildChanges: boolean
  children: ListDiffChildEntry[]
}

export type ListDiffResult = {
  valid: boolean
  hasChanges: boolean
  addedCount: number
  removedCount: number
  modifiedCount: number
  items: ListDiffItemEntry[]
}

const SIMILARITY_THRESHOLD = 0.45
const MAX_SIMILARITY_CHARS = 240

const TONE_LABELS: Record<ListTone, string> = LIST_TONE_OPTIONS.reduce(
  (acc, item) => {
    acc[item.id] = item.label
    return acc
  },
  { none: '原纸', clay: '陶土', sage: '鼠尾草', butter: '暖黄' } as Record<ListTone, string>,
)

/** 将列表条目的色标值翻译为用户可读中文名称。 */
export function getListToneLabel(tone: ListTone): string {
  return TONE_LABELS[tone] ?? '原纸'
}

function parseListForDiff(content: string): ListDocumentV1 | null {
  const trimmed = String(content || '').trim()
  if (!trimmed) return { version: 1, items: [] }
  return tryParseListDocument(trimmed)
}

function computeCharSimilarity(left: string, right: string): number {
  const a = left.trim().slice(0, MAX_SIMILARITY_CHARS)
  const b = right.trim().slice(0, MAX_SIMILARITY_CHARS)
  if (!a || !b) return 0
  if (a === b) return 1
  const m = a.length
  const n = b.length
  let prev = new Uint16Array(n + 1)
  let curr = new Uint16Array(n + 1)
  for (let i = 1; i <= m; i++) {
    const chA = a.charCodeAt(i - 1)
    for (let j = 1; j <= n; j++) {
      if (chA === b.charCodeAt(j - 1)) {
        curr[j] = prev[j - 1] + 1
      } else {
        curr[j] = prev[j] >= curr[j - 1] ? prev[j] : curr[j - 1]
      }
    }
    const tmp = prev
    prev = curr
    curr = tmp
    curr.fill(0)
  }
  const lcs = prev[n]
  return (2 * lcs) / (m + n)
}

type AlignedSlot =
  | { kind: 'matched'; beforeIdx: number; afterIdx: number; moved: boolean }
  | { kind: 'removed'; beforeIdx: number }
  | { kind: 'added'; afterIdx: number }

function computeLisIndices(values: number[]): Set<number> {
  const n = values.length
  if (n === 0) return new Set()
  const dp = new Array<number>(n).fill(1)
  const parent = new Array<number>(n).fill(-1)
  let bestLen = 1
  let bestEnd = 0
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < i; j++) {
      if (values[j] < values[i] && dp[j] + 1 > dp[i]) {
        dp[i] = dp[j] + 1
        parent[i] = j
      }
    }
    if (dp[i] > bestLen) {
      bestLen = dp[i]
      bestEnd = i
    }
  }
  const keep = new Set<number>()
  let cursor = bestEnd
  while (cursor !== -1) {
    keep.add(cursor)
    cursor = parent[cursor]
  }
  return keep
}

function alignOrderedItems<T extends { id: string; text: string }>(
  before: readonly T[],
  after: readonly T[],
): AlignedSlot[] {
  const beforeToAfter = new Map<number, number>()
  const afterToBefore = new Map<number, number>()

  // 1. 优先按持久化 id 精确对齐（覆盖同条目改文案、改色标、调整顺序）
  let idMatchCount = 0
  const afterById = new Map<string, number>()
  for (let j = 0; j < after.length; j++) {
    const id = after[j].id.trim()
    if (id && !afterById.has(id)) afterById.set(id, j)
  }
  for (let i = 0; i < before.length; i++) {
    const id = before[i].id.trim()
    if (!id) continue
    const j = afterById.get(id)
    if (j !== undefined && !afterToBefore.has(j)) {
      beforeToAfter.set(i, j)
      afterToBefore.set(j, i)
      idMatchCount++
    }
  }

  // 2. 次选按完全相同的非空正文顺序对齐（兼容外部 AI 重写 id 但未改内容）
  const unmatchedAfterByText = new Map<string, number[]>()
  for (let j = 0; j < after.length; j++) {
    if (afterToBefore.has(j)) continue
    const text = after[j].text
    if (!text) continue
    const bucket = unmatchedAfterByText.get(text)
    if (bucket) bucket.push(j)
    else unmatchedAfterByText.set(text, [j])
  }
  for (let i = 0; i < before.length; i++) {
    if (beforeToAfter.has(i)) continue
    const bucket = unmatchedAfterByText.get(before[i].text)
    if (!bucket || bucket.length === 0) continue
    const j = bucket.shift()!
    beforeToAfter.set(i, j)
    afterToBefore.set(j, i)
  }

  // 3. 仅当两侧不存在任何复用 id（外部工具整体重写了 id 或未带 id）时，才启用高相似度回退配对；
  // 只要 id 体系稳定（idMatchCount > 0），不同 id 的未匹配条目一律严格判定为删除与新增，防止误合并。
  if (idMatchCount === 0) {
    const candidates: Array<{ beforeIdx: number; afterIdx: number; score: number }> = []
    for (let i = 0; i < before.length; i++) {
      if (beforeToAfter.has(i)) continue
      for (let j = 0; j < after.length; j++) {
        if (afterToBefore.has(j)) continue
        const score = computeCharSimilarity(before[i].text, after[j].text)
        if (score >= SIMILARITY_THRESHOLD) {
          candidates.push({ beforeIdx: i, afterIdx: j, score })
        }
      }
    }
    candidates.sort((x, y) => y.score - x.score || Math.abs(x.beforeIdx - x.afterIdx) - Math.abs(y.beforeIdx - y.afterIdx))
    for (const cand of candidates) {
      if (beforeToAfter.has(cand.beforeIdx) || afterToBefore.has(cand.afterIdx)) continue
      beforeToAfter.set(cand.beforeIdx, cand.afterIdx)
      afterToBefore.set(cand.afterIdx, cand.beforeIdx)
    }
  }

  // 计算相对顺序是否发生变化（LIS 之外的匹配条目视为已移动）
  const matchedInAfterOrder: Array<{ beforeIdx: number; afterIdx: number }> = []
  for (let j = 0; j < after.length; j++) {
    const i = afterToBefore.get(j)
    if (i !== undefined) matchedInAfterOrder.push({ beforeIdx: i, afterIdx: j })
  }
  const lisKeep = computeLisIndices(matchedInAfterOrder.map(pair => pair.beforeIdx))
  const movedAfterSet = new Set<number>()
  matchedInAfterOrder.forEach((pair, idx) => {
    if (!lisKeep.has(idx)) movedAfterSet.add(pair.afterIdx)
  })

  // 按统一阅读序输出（同一变更区段内先删除、后新增）
  const slots: AlignedSlot[] = []
  const emittedRemoved = new Set<number>()
  let bCursor = 0

  const flushRemovedBefore = (limitBeforeIdx: number) => {
    for (let i = bCursor; i < limitBeforeIdx; i++) {
      if (!beforeToAfter.has(i) && !emittedRemoved.has(i)) {
        emittedRemoved.add(i)
        slots.push({ kind: 'removed', beforeIdx: i })
      }
    }
    if (limitBeforeIdx > bCursor) bCursor = limitBeforeIdx
  }

  const flushContiguousRemoved = () => {
    while (bCursor < before.length && !beforeToAfter.has(bCursor)) {
      if (!emittedRemoved.has(bCursor)) {
        emittedRemoved.add(bCursor)
        slots.push({ kind: 'removed', beforeIdx: bCursor })
      }
      bCursor++
    }
  }

  for (let j = 0; j < after.length; j++) {
    const matchedBefore = afterToBefore.get(j)
    if (matchedBefore !== undefined) {
      flushRemovedBefore(matchedBefore)
      slots.push({ kind: 'matched', beforeIdx: matchedBefore, afterIdx: j, moved: movedAfterSet.has(j) })
      if (matchedBefore + 1 > bCursor) bCursor = matchedBefore + 1
    } else {
      flushContiguousRemoved()
      slots.push({ kind: 'added', afterIdx: j })
    }
  }

  flushRemovedBefore(before.length)
  return slots
}

function diffChildren(
  beforeChildren: readonly ListChildItem[],
  afterChildren: readonly ListChildItem[],
  keyPrefix: string,
): {
  entries: ListDiffChildEntry[]
  addedCount: number
  removedCount: number
  modifiedCount: number
  hasChanges: boolean
} {
  const slots = alignOrderedItems(beforeChildren, afterChildren)
  const entries: ListDiffChildEntry[] = []
  let addedCount = 0
  let removedCount = 0
  let modifiedCount = 0

  slots.forEach((slot, idx) => {
    if (slot.kind === 'added') {
      const child = afterChildren[slot.afterIdx]
      addedCount++
      entries.push({
        key: `${keyPrefix}_add_${idx}_${child.id}`,
        status: 'added',
        beforeText: '',
        afterText: child.text,
        beforeTone: 'none',
        afterTone: child.tone,
        textChanged: false,
        toneChanged: false,
        moved: false,
      })
      return
    }
    if (slot.kind === 'removed') {
      const child = beforeChildren[slot.beforeIdx]
      removedCount++
      entries.push({
        key: `${keyPrefix}_rem_${idx}_${child.id}`,
        status: 'removed',
        beforeText: child.text,
        afterText: '',
        beforeTone: child.tone,
        afterTone: 'none',
        textChanged: false,
        toneChanged: false,
        moved: false,
      })
      return
    }
    const prev = beforeChildren[slot.beforeIdx]
    const next = afterChildren[slot.afterIdx]
    const textChanged = prev.text !== next.text
    const toneChanged = prev.tone !== next.tone
    const isModified = textChanged || toneChanged || slot.moved
    if (isModified) modifiedCount++
    entries.push({
      key: `${keyPrefix}_mat_${idx}_${next.id}`,
      status: isModified ? 'modified' : 'unchanged',
      beforeText: prev.text,
      afterText: next.text,
      beforeTone: prev.tone,
      afterTone: next.tone,
      textChanged,
      toneChanged,
      moved: slot.moved,
    })
  })

  return {
    entries,
    addedCount,
    removedCount,
    modifiedCount,
    hasChanges: addedCount > 0 || removedCount > 0 || modifiedCount > 0,
  }
}

/**
 * 列表面两级结构化差分引擎：
 * - 精准对齐一级条目与二级子项（支持持久化 id、正文锚点与外部重生成 id 的相似度回退）；
 * - 分离输出新增、删除、内部文案/色标/顺序修改及纯子项变更状态，供 ListDiffView 呈现。
 */
export function computeListDiff(beforeContent: string, afterContent: string): ListDiffResult {
  const beforeDoc = parseListForDiff(beforeContent)
  const afterDoc = parseListForDiff(afterContent)
  if (!beforeDoc || !afterDoc) {
    return {
      valid: false,
      hasChanges: beforeContent !== afterContent,
      addedCount: 0,
      removedCount: 0,
      modifiedCount: 0,
      items: [],
    }
  }

  const slots = alignOrderedItems(beforeDoc.items, afterDoc.items)
  const items: ListDiffItemEntry[] = []
  let addedCount = 0
  let removedCount = 0
  let modifiedCount = 0

  slots.forEach((slot, idx) => {
    if (slot.kind === 'added') {
      const item: ListItem = afterDoc.items[slot.afterIdx]
      addedCount += 1 + item.children.length
      items.push({
        key: `add_${idx}_${item.id}`,
        status: 'added',
        beforeText: '',
        afterText: item.text,
        beforeTone: 'none',
        afterTone: item.tone,
        textChanged: false,
        toneChanged: false,
        moved: false,
        hasChildChanges: item.children.length > 0,
        children: item.children.map((child, childIdx) => ({
          key: `add_${idx}_${childIdx}_${child.id}`,
          status: 'added',
          beforeText: '',
          afterText: child.text,
          beforeTone: 'none',
          afterTone: child.tone,
          textChanged: false,
          toneChanged: false,
          moved: false,
        })),
      })
      return
    }

    if (slot.kind === 'removed') {
      const item: ListItem = beforeDoc.items[slot.beforeIdx]
      removedCount += 1 + item.children.length
      items.push({
        key: `rem_${idx}_${item.id}`,
        status: 'removed',
        beforeText: item.text,
        afterText: '',
        beforeTone: item.tone,
        afterTone: 'none',
        textChanged: false,
        toneChanged: false,
        moved: false,
        hasChildChanges: item.children.length > 0,
        children: item.children.map((child, childIdx) => ({
          key: `rem_${idx}_${childIdx}_${child.id}`,
          status: 'removed',
          beforeText: child.text,
          afterText: '',
          beforeTone: child.tone,
          afterTone: 'none',
          textChanged: false,
          toneChanged: false,
          moved: false,
        })),
      })
      return
    }

    const prev = beforeDoc.items[slot.beforeIdx]
    const next = afterDoc.items[slot.afterIdx]
    const textChanged = prev.text !== next.text
    const toneChanged = prev.tone !== next.tone
    const isModified = textChanged || toneChanged || slot.moved
    const childDiff = diffChildren(prev.children, next.children, `mat_${idx}_${next.id}`)
    if (isModified) modifiedCount++
    addedCount += childDiff.addedCount
    removedCount += childDiff.removedCount
    modifiedCount += childDiff.modifiedCount

    items.push({
      key: `mat_${idx}_${next.id}`,
      status: isModified ? 'modified' : 'unchanged',
      beforeText: prev.text,
      afterText: next.text,
      beforeTone: prev.tone,
      afterTone: next.tone,
      textChanged,
      toneChanged,
      moved: slot.moved,
      hasChildChanges: childDiff.hasChanges,
      children: childDiff.entries,
    })
  })

  return {
    valid: true,
    hasChanges: addedCount > 0 || removedCount > 0 || modifiedCount > 0,
    addedCount,
    removedCount,
    modifiedCount,
    items,
  }
}
