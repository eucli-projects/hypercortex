/**
 * 思维导图自由外框单一事实源（数据模型、兼容编解码、全树聚合与几何排布）：
 * - 向后兼容旧版单对象 node.data.outerFrame，同时支持通过 node.data.outerFrames 让任意节点同时隶属多个外框；
 * - 解除 simple-mind-map 原生“单节点至多一框 / 仅限同父连续兄弟”的双重限制，完整支持：
 *   1. 同级套框（如 [A,B] 与 [A,B,C] 共存，外层框自动外扩包裹内层框及标题，边线与标题绝不重合）；
 *   2. 部分交叠外框（如 [A,B] 与 [B,C] 共用节点 B，交叠边线微错位清晰可辨且各自独立选中/改样式/删除）；
 *   3. 跨分支自由成框（跨不同父分支框选的任意节点合为同一个完整外框，不丢弃已有框内节点、不拆散）；
 * - 按“大框在底层、小框在顶层”输出渲染序，确保嵌套/交叠场景下每个外框都可直接点击与右键。
 */

export const WORLD_OUTER_FRAME_PADDING_X = 10
export const WORLD_OUTER_FRAME_PADDING_Y = 10
export const OUTER_FRAME_NESTED_RING_GAP = 8
export const OUTER_FRAME_OVERLAP_STAGGER_PX = 6

const DEFAULT_STROKE_WIDTH = 2
const DEFAULT_FONT_SIZE = 14
const DEFAULT_LINE_HEIGHT = 1.2
const DEFAULT_TEXT_PADDING = [5, 5, 5, 5] as const

/** 外框配色预设：在浅色暖石与暗色导图画布下均保持克制对比与清晰层级。 */
export type MindmapOuterFrameColorPreset = {
  id: string
  label: string
  strokeColor: string
  fill: string
  textFill: string
}

export const MINDMAP_OUTER_FRAME_PRESETS: readonly MindmapOuterFrameColorPreset[] = [
  {
    id: 'blue',
    label: '天青蓝',
    strokeColor: '#2563eb',
    fill: 'rgba(37, 99, 235, 0.08)',
    textFill: '#2563eb',
  },
  {
    id: 'emerald',
    label: '翡翠绿',
    strokeColor: '#1f8a5b',
    fill: 'rgba(31, 138, 91, 0.08)',
    textFill: '#1f8a5b',
  },
  {
    id: 'amber',
    label: '琥珀金',
    strokeColor: '#c07a1c',
    fill: 'rgba(192, 122, 28, 0.09)',
    textFill: '#c07a1c',
  },
  {
    id: 'terracotta',
    label: '陶土红',
    strokeColor: '#c04b3b',
    fill: 'rgba(192, 75, 59, 0.08)',
    textFill: '#c04b3b',
  },
  {
    id: 'violet',
    label: '暮光紫',
    strokeColor: '#7c52b8',
    fill: 'rgba(124, 82, 184, 0.08)',
    textFill: '#7c52b8',
  },
  {
    id: 'slate',
    label: '石墨灰',
    strokeColor: '#64748b',
    fill: 'rgba(100, 116, 139, 0.09)',
    textFill: '#64748b',
  },
] as const

export const DEFAULT_OUTER_FRAME_STYLE: Required<
  Pick<
    MindmapOuterFrameData,
    | 'radius'
    | 'strokeWidth'
    | 'strokeColor'
    | 'strokeDasharray'
    | 'fill'
    | 'fontSize'
    | 'fontFamily'
    | 'fontWeight'
    | 'fontStyle'
    | 'color'
    | 'lineHeight'
    | 'textFill'
    | 'textFillRadius'
    | 'textAlign'
  >
> & { textFillPadding: readonly number[]; text: string } = {
  text: '',
  radius: 5,
  strokeWidth: DEFAULT_STROKE_WIDTH,
  strokeColor: '#0984e3',
  strokeDasharray: '5,5',
  fill: 'rgba(9,132,227,0.05)',
  fontSize: DEFAULT_FONT_SIZE,
  fontFamily: '微软雅黑, Microsoft YaHei',
  fontWeight: 'normal',
  fontStyle: 'normal',
  color: '#fff',
  lineHeight: DEFAULT_LINE_HEIGHT,
  textFill: '#0984e3',
  textFillRadius: 5,
  textFillPadding: DEFAULT_TEXT_PADDING,
  textAlign: 'left',
}

export type MindmapOuterFrameData = {
  groupId?: string
  /** 外框覆盖范围：单节点默认 subtree（包裹整棵子树，兼容旧数据）；多选精确建框为 exact（仅包裹实际选中的节点）。 */
  scope?: 'subtree' | 'exact'
  text?: string
  radius?: number
  strokeWidth?: number
  strokeColor?: string
  strokeDasharray?: string
  fill?: string
  fontSize?: number
  fontFamily?: string
  fontWeight?: string
  fontStyle?: string
  color?: string
  lineHeight?: number
  textFill?: string
  textFillRadius?: number
  textFillPadding?: readonly number[]
  textAlign?: string
  [key: string]: unknown
}

export type MindmapOuterFrameNodeLike = {
  uid?: string
  isRoot?: boolean
  isGeneralization?: boolean
  dir?: string
  left?: number
  top?: number
  width?: number
  height?: number
  parent?: MindmapOuterFrameNodeLike | null
  children?: MindmapOuterFrameNodeLike[]
  _generalizationList?: Array<{ generalizationNode?: MindmapOuterFrameNodeLike | null }>
  getData: (key: string) => unknown
  hasCustomPosition?: () => boolean
}

export type TreeOuterFrameGroup = {
  groupId: string
  nodes: MindmapOuterFrameNodeLike[]
  style: MindmapOuterFrameData
  order: number
}

export type ComputedOuterFrameRect = {
  group: TreeOuterFrameGroup
  x: number
  y: number
  width: number
  height: number
  nestingDepth: number
}

let nextOuterFrameSeq = 1

/** 生成进程内唯一外框分组标识。 */
export function createOuterFrameGroupId(): string {
  const randomPart = Math.random().toString(36).slice(2, 8)
  return `hc-of-${Date.now().toString(36)}-${(nextOuterFrameSeq++).toString(36)}-${randomPart}`
}

function isPlainFrameObject(value: unknown): value is MindmapOuterFrameData {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

/** 归一化读取节点所属的全部外框列表（优先 outerFrames 数组，兼容旧版单对象 outerFrame）。 */
export function readNodeOuterFrames(node: MindmapOuterFrameNodeLike | null | undefined): MindmapOuterFrameData[] {
  if (!node || typeof node.getData !== 'function') return []
  const rawList = node.getData('outerFrames')
  if (Array.isArray(rawList) && rawList.length > 0) {
    const valid = rawList.filter(isPlainFrameObject)
    if (valid.length > 0) return valid
  }
  const single = node.getData('outerFrame')
  if (isPlainFrameObject(single)) return [single]
  return []
}

/** 将节点的外框列表编码为持久化补丁（单框维持兼容单字段，多框同步写入数组，空列表清空两字段）。 */
export function encodeNodeOuterFramesPatch(frames: readonly MindmapOuterFrameData[]): {
  outerFrame: MindmapOuterFrameData | null
  outerFrames: MindmapOuterFrameData[] | null
} {
  const clean = frames.filter(isPlainFrameObject)
  if (clean.length === 0) {
    return { outerFrame: null, outerFrames: null }
  }
  if (clean.length === 1) {
    return { outerFrame: clean[0], outerFrames: null }
  }
  return { outerFrame: clean[0], outerFrames: [...clean] }
}

/** 判断节点当前是否属于至少一个外框。 */
export function nodeHasOuterFrame(node: MindmapOuterFrameNodeLike | null | undefined): boolean {
  return readNodeOuterFrames(node).length > 0
}

/** 合并默认样式与外框自定义样式，返回完整渲染配置。 */
export function mergeOuterFrameStyle(frame: MindmapOuterFrameData | null | undefined): MindmapOuterFrameData {
  return { ...DEFAULT_OUTER_FRAME_STYLE, ...(frame ?? {}) }
}

/** 判断外框边框样式是否为虚线。 */
export function isOuterFrameDashed(style: Pick<MindmapOuterFrameData, 'strokeDasharray'> | null | undefined): boolean {
  const dash = String(style?.strokeDasharray ?? '').trim()
  return Boolean(dash) && dash !== 'none'
}

/** 计算外框标题徽章在 SVG 世界坐标中的高度（空标题同样预留单行徽章位，避免点击编辑时压字或跳动）。 */
export function estimateOuterFrameTitleHeight(style: MindmapOuterFrameData | null | undefined): number {
  const fontSize = typeof style?.fontSize === 'number' && style.fontSize > 0 ? style.fontSize : DEFAULT_FONT_SIZE
  const lineHeight = typeof style?.lineHeight === 'number' && style.lineHeight > 0 ? style.lineHeight : DEFAULT_LINE_HEIGHT
  const pad = Array.isArray(style?.textFillPadding) ? style.textFillPadding : DEFAULT_TEXT_PADDING
  const pt = typeof pad[1] === 'number' ? pad[1] : DEFAULT_TEXT_PADDING[1]
  const pb = typeof pad[3] === 'number' ? pad[3] : DEFAULT_TEXT_PADDING[3]
  const rawText = typeof style?.text === 'string' ? style.text.replace(/\n$/g, '') : ''
  const lineCount = rawText ? Math.max(1, rawText.split(/\n/g).length) : 1
  const textHeight = (lineCount - 1) * fontSize * lineHeight + fontSize * 1.45
  return Math.ceil(textHeight + pt + pb)
}

function getOuterFrameLineCount(text: string): number {
  const trimmed = String(text || '').replace(/\n$/g, '')
  return trimmed ? Math.max(1, trimmed.split(/\n/g).length) : 1
}

/** 判断外框标题文本变更是否引起预留高度变化（空文本与单行同高，跨行变更需触发重排）。 */
export function didOuterFrameTitleHeightChange(prevText: string, nextText: string): boolean {
  return getOuterFrameLineCount(prevText) !== getOuterFrameLineCount(nextText)
}

/** 在存在已重叠/已嵌套外框时自动挑选与现有边框色不同的配色预设，便于一眼区分多层外框。 */
export function pickNextOuterFramePreset(usedStrokeColors: readonly string[]): MindmapOuterFrameColorPreset {
  const normalized = new Set(usedStrokeColors.map(c => String(c || '').trim().toLowerCase()).filter(Boolean))
  if (normalized.size === 0) return MINDMAP_OUTER_FRAME_PRESETS[0]
  // 将原生默认蓝 #0984e3 视为已占用蓝色系，避免双蓝重叠难以分辨。
  if (normalized.has('#0984e3')) normalized.add(MINDMAP_OUTER_FRAME_PRESETS[0].strokeColor.toLowerCase())
  const fresh = MINDMAP_OUTER_FRAME_PRESETS.find(preset => !normalized.has(preset.strokeColor.toLowerCase()))
  return fresh ?? MINDMAP_OUTER_FRAME_PRESETS[normalized.size % MINDMAP_OUTER_FRAME_PRESETS.length]
}

function isAncestorOf(maybeAncestor: MindmapOuterFrameNodeLike, node: MindmapOuterFrameNodeLike): boolean {
  let cur = node.parent
  while (cur) {
    if (cur === maybeAncestor) return true
    cur = cur.parent
  }
  return false
}

/**
 * 解析新建自由外框的目标节点列表：
 * - 过滤根节点与概要节点；
 * - exact 模式下（多选建框）原样保留用户选中的每一个节点，不因父节点也被选中而丢弃子节点或吞并其未选兄弟；
 * - 非 exact 模式下（单节点子树框）归约为顶层祖先。
 */
export function resolveNewOuterFrameTargets(
  candidates: readonly MindmapOuterFrameNodeLike[],
  options: { exact?: boolean } = {},
): MindmapOuterFrameNodeLike[] {
  const deduped: MindmapOuterFrameNodeLike[] = []
  const seen = new Set<MindmapOuterFrameNodeLike>()
  for (const node of candidates) {
    if (!node || node.isRoot || node.isGeneralization || seen.has(node)) continue
    seen.add(node)
    deduped.push(node)
  }
  if (options.exact) return deduped
  return deduped.filter(node => !deduped.some(other => other !== node && isAncestorOf(other, node)))
}

function walkVisibleTree(root: MindmapOuterFrameNodeLike | null | undefined, visit: (node: MindmapOuterFrameNodeLike) => void): void {
  if (!root) return
  visit(root)
  if (root.getData('expand') === false) return
  const children = root.children
  if (!Array.isArray(children)) return
  for (const child of children) {
    if (child) walkVisibleTree(child, visit)
  }
}

function findTreeRoot(node: MindmapOuterFrameNodeLike | null | undefined): MindmapOuterFrameNodeLike | null {
  if (!node) return null
  let cur: MindmapOuterFrameNodeLike = node
  while (cur.parent) cur = cur.parent
  return cur
}

/** 遍历整棵可见导图树，按 groupId 聚合全部外框（天然支持单框、同级套框、交叠框与跨分支外框）。 */
export function collectTreeOuterFrames(root: MindmapOuterFrameNodeLike | null | undefined): TreeOuterFrameGroup[] {
  if (!root) return []
  const groupsById = new Map<string, TreeOuterFrameGroup>()
  let legacySeq = 0
  let orderSeq = 0

  walkVisibleTree(root, node => {
    if (node.isRoot || node.isGeneralization) return
    const frames = readNodeOuterFrames(node)
    for (const frame of frames) {
      const groupId = typeof frame.groupId === 'string' && frame.groupId ? frame.groupId : `__legacy_${legacySeq++}`
      const existing = groupsById.get(groupId)
      if (existing) {
        if (!existing.nodes.includes(node)) existing.nodes.push(node)
      } else {
        groupsById.set(groupId, {
          groupId,
          nodes: [node],
          style: mergeOuterFrameStyle({ ...frame, groupId }),
          order: orderSeq++,
        })
      }
    }
  })

  return Array.from(groupsById.values())
}

/**
 * 收集节点关联的同组外框节点：
 * - 若指定 targetGroupId，返回全树中隶属该 groupId 的全部节点；
 * - 否则返回与该节点任一外框共享 groupId 的全部关联节点（兼容无 groupId 旧数据）。
 */
export function collectOuterFrameGroupNodes(
  node: MindmapOuterFrameNodeLike | null | undefined,
  root?: MindmapOuterFrameNodeLike | null,
  targetGroupId?: string,
): MindmapOuterFrameNodeLike[] {
  const frames = readNodeOuterFrames(node)
  if (!node || frames.length === 0) return []
  const groupIds = new Set<string>()
  if (targetGroupId) {
    groupIds.add(targetGroupId)
  } else {
    for (const frame of frames) {
      if (typeof frame.groupId === 'string' && frame.groupId) groupIds.add(frame.groupId)
    }
  }
  if (groupIds.size === 0) return [node]

  const treeRoot = root ?? findTreeRoot(node)
  if (!treeRoot) return [node]

  const matched: MindmapOuterFrameNodeLike[] = []
  walkVisibleTree(treeRoot, candidate => {
    const candidateFrames = readNodeOuterFrames(candidate)
    if (candidateFrames.some(f => typeof f.groupId === 'string' && groupIds.has(f.groupId))) {
      matched.push(candidate)
    }
  })
  return matched.length > 0 ? matched : [node]
}

type WorldBox = {
  x: number
  y: number
  x2: number
  y2: number
}

function measureNodeWorldBox(
  node: MindmapOuterFrameNodeLike,
  memberSet: Set<MindmapOuterFrameNodeLike>,
  exactOnly: boolean,
): WorldBox | null {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity

  const includeNode = (target: MindmapOuterFrameNodeLike) => {
    if (
      typeof target.left === 'number' &&
      typeof target.top === 'number' &&
      typeof target.width === 'number' &&
      typeof target.height === 'number' &&
      Number.isFinite(target.left) &&
      Number.isFinite(target.top) &&
      Number.isFinite(target.width) &&
      Number.isFinite(target.height)
    ) {
      if (target.left < minX) minX = target.left
      if (target.top < minY) minY = target.top
      if (target.left + target.width > maxX) maxX = target.left + target.width
      if (target.top + target.height > maxY) maxY = target.top + target.height
    }
  }

  if (exactOnly) {
    memberSet.add(node)
    includeNode(node)
  } else {
    walkVisibleTree(node, cur => {
      memberSet.add(cur)
      includeNode(cur)
      if (Array.isArray(cur._generalizationList)) {
        for (const item of cur._generalizationList) {
          if (item?.generalizationNode) includeNode(item.generalizationNode)
        }
      }
    })
  }

  if (!Number.isFinite(minX) || !Number.isFinite(minY)) return null
  return { x: minX, y: minY, x2: maxX, y2: maxY }
}

function isSubsetOf<T>(small: Set<T>, big: Set<T>): boolean {
  if (small.size === 0 || small.size > big.size) return false
  for (const item of small) {
    if (!big.has(item)) return false
  }
  return true
}

function boxesOverlap(a: WorldBox, b: WorldBox): boolean {
  return a.x < b.x2 && b.x < a.x2 && a.y < b.y2 && b.y < a.y2
}

/**
 * 计算全部外框在 SVG 世界坐标系中的最终矩形与渲染层序：
 * - 内层框先算，外层包裹框自动外扩避开内层框边线与内层标题徽章；
 * - 部分交叠的外框自动错开重合边线，保证肉眼与指针均可清晰分辨两道外框；
 * - 输出按面积降序（大框在底层、小框在顶层），保证内外框均可直接点选与右键。
 */
export function computeOuterFrameWorldRects(
  groups: readonly TreeOuterFrameGroup[],
  options: { paddingX?: number; paddingY?: number } = {},
): ComputedOuterFrameRect[] {
  const paddingX = options.paddingX ?? WORLD_OUTER_FRAME_PADDING_X
  const paddingY = options.paddingY ?? WORLD_OUTER_FRAME_PADDING_Y

  type WorkingRect = {
    group: TreeOuterFrameGroup
    members: Set<MindmapOuterFrameNodeLike>
    x: number
    y: number
    x2: number
    y2: number
    nestingDepth: number
  }

  const working: WorkingRect[] = []
  for (const group of groups) {
    const members = new Set<MindmapOuterFrameNodeLike>()
    const exactOnly = group.style.scope === 'exact'
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (const node of group.nodes) {
      const box = measureNodeWorldBox(node, members, exactOnly)
      if (!box) continue
      if (box.x < minX) minX = box.x
      if (box.y < minY) minY = box.y
      if (box.x2 > maxX) maxX = box.x2
      if (box.y2 > maxY) maxY = box.y2
    }
    if (!Number.isFinite(minX) || !Number.isFinite(minY)) continue
    working.push({
      group,
      members,
      x: minX - paddingX,
      y: minY - paddingY,
      x2: maxX + paddingX,
      y2: maxY + paddingY,
      nestingDepth: 0,
    })
  }

  // 从小到大（按覆盖节点数升序、同规模按创建序号升序），先确定内层框，再让包裹它的外层框逐层外扩。
  working.sort((a, b) => a.members.size - b.members.size || a.group.order - b.group.order)

  for (let i = 0; i < working.length; i++) {
    const cur = working[i]
    for (let j = 0; j < i; j++) {
      const prev = working[j]
      if (isSubsetOf(prev.members, cur.members)) {
        const innerTitleH = estimateOuterFrameTitleHeight(prev.group.style)
        cur.x = Math.min(cur.x, prev.x - OUTER_FRAME_NESTED_RING_GAP)
        cur.x2 = Math.max(cur.x2, prev.x2 + OUTER_FRAME_NESTED_RING_GAP)
        cur.y = Math.min(cur.y, prev.y - innerTitleH - OUTER_FRAME_NESTED_RING_GAP)
        cur.y2 = Math.max(cur.y2, prev.y2 + OUTER_FRAME_NESTED_RING_GAP)
        cur.nestingDepth = Math.max(cur.nestingDepth, prev.nestingDepth + 1)
      }
    }
  }

  // 对非包含关系的部分交叠外框（如 [A,B] 与 [B,C]）微错位左右/顶底重合边线，避免两道边框贴成一条无法分别点选。
  for (let i = 0; i < working.length; i++) {
    const cur = working[i]
    let overlapCount = 0
    for (let j = 0; j < i; j++) {
      const prev = working[j]
      if (isSubsetOf(prev.members, cur.members) || isSubsetOf(cur.members, prev.members)) continue
      if (!boxesOverlap(cur, prev)) continue
      overlapCount += 1
      const stagger = OUTER_FRAME_OVERLAP_STAGGER_PX * overlapCount
      if (Math.abs(cur.x - prev.x) < OUTER_FRAME_OVERLAP_STAGGER_PX) {
        cur.x -= stagger
      }
      if (Math.abs(cur.x2 - prev.x2) < OUTER_FRAME_OVERLAP_STAGGER_PX) {
        cur.x2 += stagger
      }
      if (Math.abs(cur.y - prev.y) < OUTER_FRAME_OVERLAP_STAGGER_PX) {
        cur.y -= stagger
      }
      if (Math.abs(cur.y2 - prev.y2) < OUTER_FRAME_OVERLAP_STAGGER_PX) {
        cur.y2 += stagger
      }
    }
  }

  // 最终渲染序：大框/外层框在底层先绘制，小框/内层框在顶层后绘制。
  const result: ComputedOuterFrameRect[] = working.map(item => ({
    group: item.group,
    x: item.x,
    y: item.y,
    width: Math.max(1, item.x2 - item.x),
    height: Math.max(1, item.y2 - item.y),
    nestingDepth: item.nestingDepth,
  }))

  result.sort((a, b) => {
    if (b.nestingDepth !== a.nestingDepth) return b.nestingDepth - a.nestingDepth
    const areaDiff = b.width * b.height - a.width * a.height
    if (Math.abs(areaDiff) > 1) return areaDiff
    return a.group.order - b.group.order
  })

  return result
}
