export type MindmapNavDirection = 'Left' | 'Right' | 'Up' | 'Down'

export type MindmapNavNodeLike = {
  uid?: string
  isRoot?: boolean
  dir?: string
  left?: number
  top?: number
  width?: number
  height?: number
  children?: MindmapNavNodeLike[]
  getData?: (key: string) => unknown
}

export type MindmapGridNavOptions = {
  layout?: string
  /** 可选记忆表：从子节点返回父节点时记录来源，再按反方向进入时优先回到原单元格。 */
  lastChildByKey?: Map<string, string>
}

export type MindmapGridNavHost = {
  getLayout?: () => string
  opt?: {
    layout?: string
  }
  renderer?: {
    root?: MindmapNavNodeLike | null
    activeNodeList?: MindmapNavNodeLike[]
  }
  keyboardNavigation?: {
    focus?: (dir: string) => void
  }
  execCommand?: (name: string, ...args: unknown[]) => void
}

export type MindmapGridNavController = {
  /** 清空子节点回访记忆（外部整树替换数据时调用）。 */
  clearMemory: () => void
  /** 卸载并还原导图库原始键盘导航聚焦实现。 */
  detach: () => void
}

type LayoutFamily = 'horizontal-tree' | 'vertical-tree' | 'horizontal-spine' | 'vertical-spine'

type GridCellMeta = {
  node: MindmapNavNodeLike
  parent: MindmapNavNodeLike | null
  wing: 'root' | 'left' | 'right' | 'down'
  depth: number
  spanStart: number
  spanEnd: number
}

const VERTICAL_TREE_LAYOUTS = new Set(['organizationStructure', 'catalogOrganization'])
const HORIZONTAL_SPINE_LAYOUTS = new Set([
  'timeline',
  'timeline2',
  'fishbone',
  'fishbone2',
  'rightFishbone',
  'rightFishbone2',
])
const VERTICAL_SPINE_LAYOUTS = new Set(['verticalTimeline', 'verticalTimeline2', 'verticalTimeline3'])

function resolveLayoutFamily(layout: string | undefined): LayoutFamily {
  const key = String(layout || '').trim()
  if (VERTICAL_TREE_LAYOUTS.has(key)) return 'vertical-tree'
  if (HORIZONTAL_SPINE_LAYOUTS.has(key)) return 'horizontal-spine'
  if (VERTICAL_SPINE_LAYOUTS.has(key)) return 'vertical-spine'
  return 'horizontal-tree'
}

function getNodeUid(node: MindmapNavNodeLike | null | undefined): string {
  if (!node) return ''
  return String(node.getData?.('uid') ?? node.uid ?? '')
}

function getVisibleChildren(node: MindmapNavNodeLike | null | undefined): MindmapNavNodeLike[] {
  if (!node) return []
  if (node.getData?.('expand') === false) return []
  return Array.isArray(node.children) ? node.children.filter(Boolean) : []
}

function nodeCenterX(node: MindmapNavNodeLike): number {
  const left = Number(node.left ?? 0)
  const width = Number(node.width ?? 0)
  return (Number.isFinite(left) ? left : 0) + (Number.isFinite(width) ? width : 0) / 2
}

function nodeCenterY(node: MindmapNavNodeLike): number {
  const top = Number(node.top ?? 0)
  const height = Number(node.height ?? 0)
  return (Number.isFinite(top) ? top : 0) + (Number.isFinite(height) ? height : 0) / 2
}

function sortByAxis(nodes: MindmapNavNodeLike[], axis: 'x' | 'y'): MindmapNavNodeLike[] {
  const coord = axis === 'x' ? nodeCenterX : nodeCenterY
  return nodes
    .map((node, index) => ({ node, index, value: coord(node) }))
    .sort((a, b) => (a.value !== b.value ? a.value - b.value : a.index - b.index))
    .map(item => item.node)
}

function memoryKey(parent: MindmapNavNodeLike, dir: MindmapNavDirection): string {
  return `${getNodeUid(parent)}::${dir}`
}

function rememberChild(
  memory: Map<string, string> | undefined,
  parent: MindmapNavNodeLike | null,
  enterDir: MindmapNavDirection,
  child: MindmapNavNodeLike,
): void {
  if (!memory || !parent) return
  const pUid = getNodeUid(parent)
  const cUid = getNodeUid(child)
  if (pUid && cUid) {
    memory.set(`${pUid}::${enterDir}`, cUid)
  }
}

function pickPreferredChild(
  parent: MindmapNavNodeLike,
  children: MindmapNavNodeLike[],
  enterDir: MindmapNavDirection,
  crossAxis: 'x' | 'y',
  memory: Map<string, string> | undefined,
): MindmapNavNodeLike | null {
  if (children.length === 0) return null
  const rememberedUid = memory?.get(memoryKey(parent, enterDir))
  if (rememberedUid) {
    const matched = children.find(child => getNodeUid(child) === rememberedUid)
    if (matched) return matched
  }
  const coord = crossAxis === 'x' ? nodeCenterX : nodeCenterY
  const parentPos = coord(parent)
  let best = children[0]
  let bestDist = Math.abs(coord(best) - parentPos)
  for (let i = 1; i < children.length; i++) {
    const dist = Math.abs(coord(children[i]) - parentPos)
    if (dist < bestDist) {
      best = children[i]
      bestDist = dist
    }
  }
  return best
}

function buildWingGrid(
  root: MindmapNavNodeLike,
  wingRoots: MindmapNavNodeLike[],
  wing: 'left' | 'right' | 'down',
  crossAxis: 'x' | 'y',
  metaByNode: Map<MindmapNavNodeLike, GridCellMeta>,
  columnsByWingDepth: Map<string, GridCellMeta[]>,
): void {
  let nextLeafSpan = 0

  const registerCell = (meta: GridCellMeta) => {
    metaByNode.set(meta.node, meta)
    const bucketKey = `${meta.wing}::${meta.depth}`
    const bucket = columnsByWingDepth.get(bucketKey)
    if (bucket) bucket.push(meta)
    else columnsByWingDepth.set(bucketKey, [meta])
  }

  const walkSubtree = (node: MindmapNavNodeLike, parent: MindmapNavNodeLike, depth: number): [number, number] => {
    const children = sortByAxis(getVisibleChildren(node), crossAxis)
    if (children.length === 0) {
      const span = nextLeafSpan++
      registerCell({ node, parent, wing, depth, spanStart: span, spanEnd: span })
      return [span, span]
    }
    let spanStart = Infinity
    let spanEnd = -Infinity
    for (const child of children) {
      const [childStart, childEnd] = walkSubtree(child, node, depth + 1)
      if (childStart < spanStart) spanStart = childStart
      if (childEnd > spanEnd) spanEnd = childEnd
    }
    registerCell({ node, parent, wing, depth, spanStart, spanEnd })
    return [spanStart, spanEnd]
  }

  for (const child of sortByAxis(wingRoots, crossAxis)) {
    walkSubtree(child, root, 1)
  }
}

function findCellCoveringSpan(
  columnsByWingDepth: Map<string, GridCellMeta[]>,
  wing: 'left' | 'right' | 'down',
  depth: number,
  targetSpan: number,
): MindmapNavNodeLike | null {
  if (targetSpan < 0) return null
  const bucket = columnsByWingDepth.get(`${wing}::${depth}`)
  if (!bucket) return null
  for (const cell of bucket) {
    if (cell.spanStart <= targetSpan && targetSpan <= cell.spanEnd) {
      return cell.node
    }
  }
  return null
}

function resolveHorizontalWing(
  child: MindmapNavNodeLike,
  root: MindmapNavNodeLike,
  layout: string | undefined,
): 'left' | 'right' {
  if (child.dir === 'left') return 'left'
  if (child.dir === 'right') return 'right'
  if (layout === 'logicalStructureLeft') return 'left'
  if (layout === 'mindMap') {
    return nodeCenterX(child) < nodeCenterX(root) ? 'left' : 'right'
  }
  return 'right'
}

function resolveHorizontalTreeTarget(
  root: MindmapNavNodeLike,
  current: MindmapNavNodeLike,
  dir: MindmapNavDirection,
  options: MindmapGridNavOptions,
): MindmapNavNodeLike | null {
  const topChildren = getVisibleChildren(root)
  const leftRoots: MindmapNavNodeLike[] = []
  const rightRoots: MindmapNavNodeLike[] = []
  for (const child of topChildren) {
    if (resolveHorizontalWing(child, root, options.layout) === 'left') leftRoots.push(child)
    else rightRoots.push(child)
  }

  const metaByNode = new Map<MindmapNavNodeLike, GridCellMeta>()
  const columnsByWingDepth = new Map<string, GridCellMeta[]>()
  buildWingGrid(root, rightRoots, 'right', 'y', metaByNode, columnsByWingDepth)
  buildWingGrid(root, leftRoots, 'left', 'y', metaByNode, columnsByWingDepth)

  if (current === root) {
    if (dir === 'Up' || dir === 'Down') return null
    const wingRoots = dir === 'Right' ? sortByAxis(rightRoots, 'y') : sortByAxis(leftRoots, 'y')
    return pickPreferredChild(root, wingRoots, dir, 'y', options.lastChildByKey)
  }

  const meta = metaByNode.get(current)
  if (!meta || (meta.wing !== 'left' && meta.wing !== 'right')) return null

  const towardParentDir: MindmapNavDirection = meta.wing === 'right' ? 'Left' : 'Right'
  const towardChildDir: MindmapNavDirection = meta.wing === 'right' ? 'Right' : 'Left'

  if (dir === towardParentDir) {
    if (!meta.parent) return null
    rememberChild(options.lastChildByKey, meta.parent, towardChildDir, current)
    return meta.parent
  }

  if (dir === towardChildDir) {
    const children = sortByAxis(getVisibleChildren(current), 'y')
    return pickPreferredChild(current, children, towardChildDir, 'y', options.lastChildByKey)
  }

  const targetSpan = dir === 'Up' ? meta.spanStart - 1 : meta.spanEnd + 1
  return findCellCoveringSpan(columnsByWingDepth, meta.wing, meta.depth, targetSpan)
}

function resolveVerticalTreeTarget(
  root: MindmapNavNodeLike,
  current: MindmapNavNodeLike,
  dir: MindmapNavDirection,
  options: MindmapGridNavOptions,
): MindmapNavNodeLike | null {
  const topChildren = getVisibleChildren(root)
  const metaByNode = new Map<MindmapNavNodeLike, GridCellMeta>()
  const columnsByWingDepth = new Map<string, GridCellMeta[]>()
  buildWingGrid(root, topChildren, 'down', 'x', metaByNode, columnsByWingDepth)

  if (current === root) {
    if (dir !== 'Down') return null
    return pickPreferredChild(root, sortByAxis(topChildren, 'x'), 'Down', 'x', options.lastChildByKey)
  }

  const meta = metaByNode.get(current)
  if (!meta || meta.wing !== 'down') return null

  if (dir === 'Up') {
    if (!meta.parent) return null
    rememberChild(options.lastChildByKey, meta.parent, 'Down', current)
    return meta.parent
  }

  if (dir === 'Down') {
    const children = sortByAxis(getVisibleChildren(current), 'x')
    return pickPreferredChild(current, children, 'Down', 'x', options.lastChildByKey)
  }

  const targetSpan = dir === 'Left' ? meta.spanStart - 1 : meta.spanEnd + 1
  return findCellCoveringSpan(columnsByWingDepth, 'down', meta.depth, targetSpan)
}

function collectBranchNodes(anchor: MindmapNavNodeLike, parentMap: Map<MindmapNavNodeLike, MindmapNavNodeLike>): MindmapNavNodeLike[] {
  const result: MindmapNavNodeLike[] = []
  const visit = (node: MindmapNavNodeLike) => {
    for (const child of getVisibleChildren(node)) {
      parentMap.set(child, node)
      result.push(child)
      visit(child)
    }
  }
  visit(anchor)
  return result
}

function resolveSpineTarget(
  root: MindmapNavNodeLike,
  current: MindmapNavNodeLike,
  dir: MindmapNavDirection,
  orientation: 'horizontal' | 'vertical',
): MindmapNavNodeLike | null {
  const spineAxis: 'x' | 'y' = orientation === 'horizontal' ? 'x' : 'y'
  const branchAxis: 'x' | 'y' = orientation === 'horizontal' ? 'y' : 'x'
  const spinePrevDir: MindmapNavDirection = orientation === 'horizontal' ? 'Left' : 'Up'
  const spineNextDir: MindmapNavDirection = orientation === 'horizontal' ? 'Right' : 'Down'
  const branchPrevDir: MindmapNavDirection = orientation === 'horizontal' ? 'Up' : 'Left'
  const branchNextDir: MindmapNavDirection = orientation === 'horizontal' ? 'Down' : 'Right'

  const level1 = getVisibleChildren(root)
  const spine = sortByAxis([root, ...level1], spineAxis)
  const spineIndex = spine.indexOf(current)
  const branchCoord = branchAxis === 'x' ? nodeCenterX : nodeCenterY

  if (spineIndex !== -1) {
    if (dir === spinePrevDir) return spineIndex > 0 ? spine[spineIndex - 1] : null
    if (dir === spineNextDir) return spineIndex < spine.length - 1 ? spine[spineIndex + 1] : null
    if (current === root) return null

    const parentMap = new Map<MindmapNavNodeLike, MindmapNavNodeLike>()
    const branchNodes = collectBranchNodes(current, parentMap)
    const anchorPos = branchCoord(current)
    if (dir === branchNextDir) {
      const below = sortByAxis(
        branchNodes.filter(node => branchCoord(node) >= anchorPos),
        branchAxis,
      )
      return below[0] ?? null
    }
    const above = sortByAxis(
      branchNodes.filter(node => branchCoord(node) < anchorPos),
      branchAxis,
    )
    return above[above.length - 1] ?? null
  }

  // 非主轴节点：定位其所属的一级分支，在分支内部按严格顺序上下/父子移动，绝不跨分支乱跳。
  for (const anchor of level1) {
    const parentMap = new Map<MindmapNavNodeLike, MindmapNavNodeLike>()
    const branchNodes = collectBranchNodes(anchor, parentMap)
    if (!branchNodes.includes(current)) continue

    const anchorPos = branchCoord(anchor)
    const isPositiveSide = branchCoord(current) >= anchorPos
    const sameSide = sortByAxis(
      branchNodes.filter(node => (isPositiveSide ? branchCoord(node) >= anchorPos : branchCoord(node) < anchorPos)),
      branchAxis,
    )
    const stack = isPositiveSide ? [anchor, ...sameSide] : [...sameSide, anchor]
    const idx = stack.indexOf(current)

    if (dir === branchPrevDir) return idx > 0 ? stack[idx - 1] : null
    if (dir === branchNextDir) return idx >= 0 && idx < stack.length - 1 ? stack[idx + 1] : null
    if (dir === spinePrevDir) return parentMap.get(current) ?? anchor
    if (dir === spineNextDir) {
      const children = sortByAxis(getVisibleChildren(current), branchAxis)
      return children[0] ?? null
    }
  }

  return null
}

function resolveLiveNodeInTree(
  root: MindmapNavNodeLike,
  target: MindmapNavNodeLike,
): MindmapNavNodeLike | null {
  const targetUid = getNodeUid(target)
  let uidMatch: MindmapNavNodeLike | null = null
  const stack: MindmapNavNodeLike[] = [root]
  while (stack.length > 0) {
    const cur = stack.pop()!
    if (cur === target) return cur
    if (!uidMatch && targetUid && getNodeUid(cur) === targetUid) {
      uidMatch = cur
    }
    const children = getVisibleChildren(cur)
    for (let i = children.length - 1; i >= 0; i--) {
      stack.push(children[i])
    }
  }
  return uidMatch
}

/**
 * 思维导图严格方格表方向键目标解析（纯函数）：
 * - 按布局形态将节点树映射为严格行列方格（类似电子表格合并单元格），方向键只在正方向紧邻单元格存在时移动；
 * - 叶子节点继续外移、根节点向无分支侧移动、列首列尾或同列遇到空单元格时一律返回 null 停稳，彻底杜绝跨空斜跳；
 * - 支持记录父子回访记忆，从子节点退回父节点后再进入时精确回到原单元格。
 */
export function resolveMindmapGridTarget(
  root: MindmapNavNodeLike | null | undefined,
  current: MindmapNavNodeLike | null | undefined,
  dir: MindmapNavDirection,
  options: MindmapGridNavOptions = {},
): MindmapNavNodeLike | null {
  if (!root || !current) return null
  const liveCurrent = resolveLiveNodeInTree(root, current)
  if (!liveCurrent) return null
  const family = resolveLayoutFamily(options.layout)
  if (family === 'vertical-tree') {
    return resolveVerticalTreeTarget(root, liveCurrent, dir, options)
  }
  if (family === 'horizontal-spine') {
    return resolveSpineTarget(root, liveCurrent, dir, 'horizontal')
  }
  if (family === 'vertical-spine') {
    return resolveSpineTarget(root, liveCurrent, dir, 'vertical')
  }
  return resolveHorizontalTreeTarget(root, liveCurrent, dir, options)
}

function isNavDirection(dir: string): dir is MindmapNavDirection {
  return dir === 'Left' || dir === 'Right' || dir === 'Up' || dir === 'Down'
}

/**
 * 将严格方格表方向键导航挂载到导图实例，接管 KeyboardNavigation 插件默认的宽泛斜跳算法。
 * 返回对称清理句柄用于重置记忆与还原原方法。
 */
export function attachMindmapGridNavigation(mind: MindmapGridNavHost): MindmapGridNavController {
  const nav = mind.keyboardNavigation
  const lastChildByKey = new Map<string, string>()

  if (!nav || typeof nav.focus !== 'function') {
    return {
      clearMemory: () => lastChildByKey.clear(),
      detach: () => lastChildByKey.clear(),
    }
  }

  const hadOwnFocus = Object.prototype.hasOwnProperty.call(nav, 'focus')
  const originalFocus = nav.focus

  nav.focus = (dir: string) => {
    if (!isNavDirection(dir)) return
    const renderer = mind.renderer
    const root = renderer?.root
    const current = renderer?.activeNodeList?.[0]
    if (!root || !current) return
    const layout = mind.getLayout?.() ?? mind.opt?.layout
    const target = resolveMindmapGridTarget(root, current, dir, { layout, lastChildByKey })
    if (!target) return
    mind.execCommand?.('GO_TARGET_NODE', target)
  }

  return {
    clearMemory: () => {
      lastChildByKey.clear()
    },
    detach: () => {
      lastChildByKey.clear()
      if (hadOwnFocus) nav.focus = originalFocus
      else delete nav.focus
    },
  }
}
