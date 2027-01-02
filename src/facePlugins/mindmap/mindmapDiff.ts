import { serializeMindmap, tryParseMindmap, type MindmapNode } from './mindmapContent'

export type MindmapDiffStatus = 'added' | 'removed' | 'modified' | 'unchanged'

export type MindmapDiffOptions = {
  dark?: boolean
}

export type MindmapDiffResult = {
  valid: boolean
  hasChanges: boolean
  addedCount: number
  removedCount: number
  modifiedCount: number
  mergedRoot: MindmapNode | null
  mergedJson: string
}

type NodeStyleSpec = {
  fillColor: string
  borderColor: string
  borderWidth: number
  borderRadius: number
  color: string
  fontWeight?: string
  textDecoration?: string
  borderDasharray?: string
}

type MindmapDiffPalette = {
  added: NodeStyleSpec
  removed: NodeStyleSpec
  modified: NodeStyleSpec
  unchangedRoot: NodeStyleSpec
  unchanged: NodeStyleSpec
}

const LIGHT_PALETTE: MindmapDiffPalette = {
  added: {
    fillColor: '#e6f4ea',
    borderColor: '#16a34a',
    borderWidth: 2,
    borderRadius: 10,
    color: '#14532d',
    fontWeight: 'bold',
  },
  removed: {
    fillColor: '#fce8e6',
    borderColor: '#dc2626',
    borderWidth: 2,
    borderDasharray: '6,4',
    borderRadius: 10,
    color: '#991b1b',
    textDecoration: 'line-through',
  },
  modified: {
    fillColor: '#fef3c7',
    borderColor: '#d97706',
    borderWidth: 2,
    borderRadius: 10,
    color: '#92400e',
    fontWeight: 'bold',
  },
  unchangedRoot: {
    fillColor: '#eceae1',
    borderColor: '#a8a29e',
    borderWidth: 1.5,
    borderRadius: 10,
    color: '#1c1917',
    fontWeight: 'bold',
  },
  unchanged: {
    fillColor: '#f4f3ec',
    borderColor: '#d1cfc5',
    borderWidth: 1,
    borderRadius: 8,
    color: '#57534e',
  },
}

const DARK_PALETTE: MindmapDiffPalette = {
  added: {
    fillColor: '#143322',
    borderColor: '#4ade80',
    borderWidth: 2,
    borderRadius: 10,
    color: '#dcfce7',
    fontWeight: 'bold',
  },
  removed: {
    fillColor: '#3b1619',
    borderColor: '#f87171',
    borderWidth: 2,
    borderDasharray: '6,4',
    borderRadius: 10,
    color: '#fecaca',
    textDecoration: 'line-through',
  },
  modified: {
    fillColor: '#3d2b0d',
    borderColor: '#fbbf24',
    borderWidth: 2,
    borderRadius: 10,
    color: '#fef3c7',
    fontWeight: 'bold',
  },
  unchangedRoot: {
    fillColor: '#2d2b28',
    borderColor: '#57534e',
    borderWidth: 1.5,
    borderRadius: 10,
    color: '#f5f4ed',
    fontWeight: 'bold',
  },
  unchanged: {
    fillColor: '#232220',
    borderColor: '#44403c',
    borderWidth: 1,
    borderRadius: 8,
    color: '#d6d3d1',
  },
}

const MAX_SIMILARITY_CHARS = 180

function readNodeText(node: MindmapNode): string {
  return typeof node.data?.text === 'string' ? node.data.text : ''
}

function readNodeUid(node: MindmapNode): string {
  const raw = node.data?.uid
  return typeof raw === 'string' ? raw.trim() : ''
}

function readChildren(node: MindmapNode): MindmapNode[] {
  return Array.isArray(node.children) ? node.children.filter(c => c && typeof c === 'object') : []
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
  return (2 * prev[n]) / (m + n)
}

function computeChildOverlapScore(beforeNode: MindmapNode, afterNode: MindmapNode): number {
  const beforeTexts = new Set(readChildren(beforeNode).map(readNodeText).filter(Boolean))
  const afterTexts = readChildren(afterNode).map(readNodeText).filter(Boolean)
  if (beforeTexts.size === 0 || afterTexts.length === 0) return 0
  let hits = 0
  for (const text of afterTexts) {
    if (beforeTexts.has(text)) hits++
  }
  return (2 * hits) / (beforeTexts.size + afterTexts.length)
}

type ChildSlot =
  | { kind: 'matched'; beforeIdx: number; afterIdx: number }
  | { kind: 'removed'; beforeIdx: number }
  | { kind: 'added'; afterIdx: number }

function alignChildren(before: readonly MindmapNode[], after: readonly MindmapNode[]): ChildSlot[] {
  const beforeToAfter = new Map<number, number>()
  const afterToBefore = new Map<number, number>()

  // 1. 优先按 uid 精确匹配（编辑器内修改节点文本会保留 uid）
  const afterByUid = new Map<string, number>()
  for (let j = 0; j < after.length; j++) {
    const uid = readNodeUid(after[j])
    if (uid && !afterByUid.has(uid)) afterByUid.set(uid, j)
  }
  for (let i = 0; i < before.length; i++) {
    const uid = readNodeUid(before[i])
    if (!uid) continue
    const j = afterByUid.get(uid)
    if (j !== undefined && !afterToBefore.has(j)) {
      beforeToAfter.set(i, j)
      afterToBefore.set(j, i)
    }
  }

  // 2. 次选按完全一致的节点正文匹配（锚定未改动分支，兼容无 uid 外部编辑）
  const unmatchedAfterByText = new Map<string, number[]>()
  for (let j = 0; j < after.length; j++) {
    if (afterToBefore.has(j)) continue
    const text = readNodeText(after[j])
    if (!text) continue
    const bucket = unmatchedAfterByText.get(text)
    if (bucket) bucket.push(j)
    else unmatchedAfterByText.set(text, [j])
  }
  for (let i = 0; i < before.length; i++) {
    if (beforeToAfter.has(i)) continue
    const bucket = unmatchedAfterByText.get(readNodeText(before[i]))
    if (!bucket || bucket.length === 0) continue
    const j = bucket.shift()!
    beforeToAfter.set(i, j)
    afterToBefore.set(j, i)
  }

  // 3. 在相邻已锚定节点之间的空白区段内，对缺少 uid 的外部 AI 编辑进行高置信单节点修改配对；
  // 若两侧均带有明确不同的 uid，绝不误合并（视为删旧建新）。
  const pairGap = (bIndices: number[], aIndices: number[]) => {
    if (bIndices.length === 0 || aIndices.length === 0) return
    const candidates: Array<{ b: number; a: number; score: number }> = []
    for (const b of bIndices) {
      const uidB = readNodeUid(before[b])
      for (const a of aIndices) {
        const uidA = readNodeUid(after[a])
        if (uidB && uidA && uidB !== uidA) continue
        const textScore = computeCharSimilarity(readNodeText(before[b]), readNodeText(after[a]))
        const childScore = computeChildOverlapScore(before[b], after[a])
        const score = Math.max(textScore, childScore)
        if (score >= 0.35) candidates.push({ b, a, score })
      }
    }
    candidates.sort((x, y) => y.score - x.score || Math.abs(x.b - x.a) - Math.abs(y.b - y.a))
    for (const cand of candidates) {
      if (beforeToAfter.has(cand.b) || afterToBefore.has(cand.a)) continue
      beforeToAfter.set(cand.b, cand.a)
      afterToBefore.set(cand.a, cand.b)
    }
    const remB = bIndices.filter(b => !beforeToAfter.has(b))
    const remA = aIndices.filter(a => !afterToBefore.has(a))
    if (remB.length === 1 && remA.length === 1) {
      const b = remB[0]
      const a = remA[0]
      const uidB = readNodeUid(before[b])
      const uidA = readNodeUid(after[a])
      if (!uidB || !uidA) {
        beforeToAfter.set(b, a)
        afterToBefore.set(a, b)
      }
    }
  }

  // 收集按增序排列的锚点边界，逐段配对未匹配槽位
  const anchors: Array<{ b: number; a: number }> = []
  let maxB = -1
  for (let j = 0; j < after.length; j++) {
    const b = afterToBefore.get(j)
    if (b !== undefined && b > maxB) {
      anchors.push({ b, a: j })
      maxB = b
    }
  }
  let prevB = -1
  let prevA = -1
  for (const anchor of [...anchors, { b: before.length, a: after.length }]) {
    const gapB: number[] = []
    for (let i = prevB + 1; i < anchor.b; i++) {
      if (!beforeToAfter.has(i)) gapB.push(i)
    }
    const gapA: number[] = []
    for (let j = prevA + 1; j < anchor.a; j++) {
      if (!afterToBefore.has(j)) gapA.push(j)
    }
    pairGap(gapB, gapA)
    prevB = anchor.b
    prevA = anchor.a
  }

  // 按统一阅读序合并输出（同一区段先删后增）
  const slots: ChildSlot[] = []
  const emittedRemoved = new Set<number>()
  let bCursor = 0

  const flushRemovedBefore = (limit: number) => {
    for (let i = bCursor; i < limit; i++) {
      if (!beforeToAfter.has(i) && !emittedRemoved.has(i)) {
        emittedRemoved.add(i)
        slots.push({ kind: 'removed', beforeIdx: i })
      }
    }
    if (limit > bCursor) bCursor = limit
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
    const matchedB = afterToBefore.get(j)
    if (matchedB !== undefined) {
      flushRemovedBefore(matchedB)
      slots.push({ kind: 'matched', beforeIdx: matchedB, afterIdx: j })
      if (matchedB + 1 > bCursor) bCursor = matchedB + 1
    } else {
      flushContiguousRemoved()
      slots.push({ kind: 'added', afterIdx: j })
    }
  }
  flushRemovedBefore(before.length)
  return slots
}

type BuildStats = {
  addedCount: number
  removedCount: number
  modifiedCount: number
  uidSeq: number
}

function makeStyledNode(
  text: string,
  style: NodeStyleSpec,
  expand: boolean,
  children: MindmapNode[],
  stats: BuildStats,
  diffStatus: MindmapDiffStatus,
): MindmapNode {
  const uid = `hc_diff_${stats.uidSeq++}`
  return {
    data: {
      text,
      uid,
      expand,
      diffStatus,
      fillColor: style.fillColor,
      borderColor: style.borderColor,
      borderWidth: style.borderWidth,
      borderRadius: style.borderRadius,
      color: style.color,
      ...(style.fontWeight ? { fontWeight: style.fontWeight } : {}),
      ...(style.textDecoration ? { textDecoration: style.textDecoration } : {}),
      ...(style.borderDasharray ? { borderDasharray: style.borderDasharray } : {}),
    },
    children,
  }
}

function buildAddedSubtree(node: MindmapNode, palette: MindmapDiffPalette, stats: BuildStats): MindmapNode {
  stats.addedCount++
  const label = readNodeText(node) || '（空节点）'
  const children = readChildren(node).map(child => buildAddedSubtree(child, palette, stats))
  return makeStyledNode(`+ ${label}`, palette.added, true, children, stats, 'added')
}

function buildRemovedSubtree(node: MindmapNode, palette: MindmapDiffPalette, stats: BuildStats): MindmapNode {
  stats.removedCount++
  const label = readNodeText(node) || '（空节点）'
  const children = readChildren(node).map(child => buildRemovedSubtree(child, palette, stats))
  return makeStyledNode(`- ${label}`, palette.removed, true, children, stats, 'removed')
}

function buildMatchedSubtree(
  beforeNode: MindmapNode,
  afterNode: MindmapNode,
  isRoot: boolean,
  palette: MindmapDiffPalette,
  stats: BuildStats,
): { node: MindmapNode; hasSubtreeChange: boolean } {
  const beforeText = readNodeText(beforeNode)
  const afterText = readNodeText(afterNode)
  const textChanged = beforeText !== afterText
  if (textChanged) stats.modifiedCount++

  const beforeChildren = readChildren(beforeNode)
  const afterChildren = readChildren(afterNode)
  const childSlots = alignChildren(beforeChildren, afterChildren)
  const mergedChildren: MindmapNode[] = []
  let childHasChange = false

  for (const slot of childSlots) {
    if (slot.kind === 'added') {
      childHasChange = true
      mergedChildren.push(buildAddedSubtree(afterChildren[slot.afterIdx], palette, stats))
    } else if (slot.kind === 'removed') {
      childHasChange = true
      mergedChildren.push(buildRemovedSubtree(beforeChildren[slot.beforeIdx], palette, stats))
    } else {
      const sub = buildMatchedSubtree(beforeChildren[slot.beforeIdx], afterChildren[slot.afterIdx], false, palette, stats)
      if (sub.hasSubtreeChange) childHasChange = true
      mergedChildren.push(sub.node)
    }
  }

  const hasSubtreeChange = textChanged || childHasChange
  // 凡包含变更的分支一律强制展开，避免差异被隐藏在折叠分支内
  const expand = hasSubtreeChange ? true : afterNode.data?.expand !== false
  const style = textChanged
    ? palette.modified
    : isRoot
      ? palette.unchangedRoot
      : palette.unchanged
  const displayText = textChanged
    ? `${beforeText || '（空节点）'} → ${afterText || '（空节点）'}`
    : afterText || '（空节点）'

  return {
    node: makeStyledNode(displayText, style, expand, mergedChildren, stats, textChanged ? 'modified' : 'unchanged'),
    hasSubtreeChange,
  }
}

/**
 * 思维导图结构化差分引擎：
 * - 将前后两棵导图树合并为一棵可渲染的只读染色导图；
 * - 新增节点（及子树）标绿并加「+ 」前缀；
 * - 删除节点（及子树）挂回原父节点并标红加删除线与「- 」前缀；
 * - 修改文案的节点按方案 A 合并为暖黄单节点，展示「旧文 → 新文」；
 * - 含变更的路径自动展开，保证所有差异一眼可见。
 */
export function computeMindmapDiff(
  beforeContent: string,
  afterContent: string,
  options?: MindmapDiffOptions,
): MindmapDiffResult {
  const beforeTrimmed = String(beforeContent || '').trim()
  const afterTrimmed = String(afterContent || '').trim()
  const beforeRoot = beforeTrimmed ? tryParseMindmap(beforeTrimmed) : null
  const afterRoot = afterTrimmed ? tryParseMindmap(afterTrimmed) : null

  if ((beforeTrimmed && !beforeRoot) || (afterTrimmed && !afterRoot)) {
    return {
      valid: false,
      hasChanges: beforeContent !== afterContent,
      addedCount: 0,
      removedCount: 0,
      modifiedCount: 0,
      mergedRoot: null,
      mergedJson: '',
    }
  }

  const palette = options?.dark ? DARK_PALETTE : LIGHT_PALETTE
  const stats: BuildStats = { addedCount: 0, removedCount: 0, modifiedCount: 0, uidSeq: 1 }

  let mergedRoot: MindmapNode | null = null
  if (!beforeRoot && !afterRoot) {
    mergedRoot = null
  } else if (!beforeRoot && afterRoot) {
    mergedRoot = buildAddedSubtree(afterRoot, palette, stats)
  } else if (beforeRoot && !afterRoot) {
    mergedRoot = buildRemovedSubtree(beforeRoot, palette, stats)
  } else if (beforeRoot && afterRoot) {
    mergedRoot = buildMatchedSubtree(beforeRoot, afterRoot, true, palette, stats).node
  }

  const hasChanges = stats.addedCount > 0 || stats.removedCount > 0 || stats.modifiedCount > 0
  return {
    valid: true,
    hasChanges,
    addedCount: stats.addedCount,
    removedCount: stats.removedCount,
    modifiedCount: stats.modifiedCount,
    mergedRoot,
    mergedJson: mergedRoot ? serializeMindmap(mergedRoot) : '',
  }
}
