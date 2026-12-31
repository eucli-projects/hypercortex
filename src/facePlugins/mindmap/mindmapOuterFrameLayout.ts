import {
  OUTER_FRAME_NESTED_RING_GAP,
  WORLD_OUTER_FRAME_PADDING_X,
  WORLD_OUTER_FRAME_PADDING_Y,
  collectTreeOuterFrames,
  didOuterFrameTitleHeightChange,
  estimateOuterFrameTitleHeight,
  type MindmapOuterFrameData,
  type MindmapOuterFrameNodeLike,
} from './mindmapOuterFrameModel'

export {
  WORLD_OUTER_FRAME_PADDING_X,
  WORLD_OUTER_FRAME_PADDING_Y,
  didOuterFrameTitleHeightChange,
  estimateOuterFrameTitleHeight,
}

const OUTER_FRAME_STROKE_WIDTH_DEFAULT = 2
const OUTER_FRAME_CLEARANCE_GAP = 10

export type OuterFrameLayoutNodeLike = MindmapOuterFrameNodeLike

export type OuterFrameLayoutHookHost = {
  opt?: {
    layout?: string
  }
  renderer?: {
    layout?: {
      doLayout?: (callback: (root: any) => void) => void
    } | null
    setLayout?: () => void
  } | null
}

function isExpanded(node: OuterFrameLayoutNodeLike): boolean {
  return node.getData('expand') !== false
}

function getVisibleChildren(node: OuterFrameLayoutNodeLike): OuterFrameLayoutNodeLike[] {
  if (!isExpanded(node) || !Array.isArray(node.children)) return []
  return node.children
}

function shiftSubtree(node: OuterFrameLayoutNodeLike, dx: number, dy: number): void {
  if (dx === 0 && dy === 0) return
  if (node.hasCustomPosition?.()) return
  node.left = (node.left ?? 0) + dx
  node.top = (node.top ?? 0) + dy
  for (const child of getVisibleChildren(node)) {
    shiftSubtree(child, dx, dy)
  }
}

type NodeFrameReserve = {
  top: number
  bottom: number
  left: number
  right: number
}

function getStrokeWidth(style: MindmapOuterFrameData): number {
  return typeof style.strokeWidth === 'number' && style.strokeWidth > 0 ? style.strokeWidth : OUTER_FRAME_STROKE_WIDTH_DEFAULT
}

/**
 * 为整棵树上所有自由外框计算每个边界节点需要预留的外廓留白：
 * - 单外框：最上节点预留 paddingY + stroke + titleH，最下节点预留 paddingY + stroke；
 * - 同级套框/多框叠加在同一起止节点时逐层叠加环距（NESTED_RING_GAP）与标题高度；
 * - 部分交叠外框（如 [A,B] 与 [B,C]）在 B 上方留出框二标题位、在 B 下方留出框一底边位，互不压字；
 * - 跨分支外框在最上成员上方与最下成员下方自动留白，推开框外上下相邻节点与分支。
 */
function buildNodeFrameReserves(
  root: OuterFrameLayoutNodeLike,
  paddingX: number,
  paddingY: number,
): Map<OuterFrameLayoutNodeLike, NodeFrameReserve> {
  const reserves = new Map<OuterFrameLayoutNodeLike, NodeFrameReserve>()
  const groups = collectTreeOuterFrames(root)
  if (groups.length === 0) return reserves

  const ensure = (node: OuterFrameLayoutNodeLike): NodeFrameReserve => {
    let rec = reserves.get(node)
    if (!rec) {
      rec = { top: 0, bottom: 0, left: 0, right: 0 }
      reserves.set(node, rec)
    }
    return rec
  }

  for (const group of groups) {
    if (group.nodes.length === 0) continue
    let topNode = group.nodes[0]
    let bottomNode = group.nodes[0]
    let leftNode = group.nodes[0]
    let rightNode = group.nodes[0]

    for (let i = 1; i < group.nodes.length; i++) {
      const cur = group.nodes[i]
      if ((cur.top ?? 0) < (topNode.top ?? 0)) topNode = cur
      if ((cur.top ?? 0) + (cur.height ?? 0) > (bottomNode.top ?? 0) + (bottomNode.height ?? 0)) bottomNode = cur
      if ((cur.left ?? 0) < (leftNode.left ?? 0)) leftNode = cur
      if ((cur.left ?? 0) + (cur.width ?? 0) > (rightNode.left ?? 0) + (rightNode.width ?? 0)) rightNode = cur
    }

    const stroke = getStrokeWidth(group.style)
    const titleH = estimateOuterFrameTitleHeight(group.style)

    const topRec = ensure(topNode)
    topRec.top += topRec.top === 0 ? paddingY + stroke + titleH : titleH + OUTER_FRAME_NESTED_RING_GAP

    const bottomRec = ensure(bottomNode)
    bottomRec.bottom += bottomRec.bottom === 0 ? paddingY + stroke : OUTER_FRAME_NESTED_RING_GAP

    const leftRec = ensure(leftNode)
    leftRec.left += leftRec.left === 0 ? paddingX + stroke : OUTER_FRAME_NESTED_RING_GAP

    const rightRec = ensure(rightNode)
    rightRec.right += rightRec.right === 0 ? paddingX + stroke : OUTER_FRAME_NESTED_RING_GAP
  }

  return reserves
}

type VerticalBounds = {
  top: number
  bottom: number
  hasSubFrame: boolean
}

function layoutVerticalStack(
  siblings: OuterFrameLayoutNodeLike[],
  childBoundsMap: Map<OuterFrameLayoutNodeLike, VerticalBounds>,
  reserves: Map<OuterFrameLayoutNodeLike, NodeFrameReserve>,
): { bounds: VerticalBounds; mutated: boolean } {
  type Unit = {
    node: OuterFrameLayoutNodeLike
    top: number
    bottom: number
    hasTopEdge: boolean
    hasBottomEdge: boolean
    hasAnyFrame: boolean
  }

  let origNodeTop = Infinity
  let origNodeBottom = -Infinity
  const units: Unit[] = siblings.map(node => {
    const b = childBoundsMap.get(node)!
    if (b.top < origNodeTop) origNodeTop = b.top
    if (b.bottom > origNodeBottom) origNodeBottom = b.bottom
    const reserve = reserves.get(node)
    const topPad = reserve?.top ?? 0
    const bottomPad = reserve?.bottom ?? 0
    return {
      node,
      top: b.top - topPad,
      bottom: b.bottom + bottomPad,
      hasTopEdge: b.hasSubFrame || topPad > 0,
      hasBottomEdge: b.hasSubFrame || bottomPad > 0,
      hasAnyFrame: b.hasSubFrame || topPad > 0 || bottomPad > 0,
    }
  })

  const origUnitGaps: number[] = [0]
  for (let u = 1; u < units.length; u++) {
    origUnitGaps.push(units[u].top - units[u - 1].bottom)
  }

  let mutated = false
  for (let u = 1; u < units.length; u++) {
    const prev = units[u - 1]
    const cur = units[u]
    const hasFrameBoundary = prev.hasBottomEdge || cur.hasTopEdge
    const requiredGap = hasFrameBoundary
      ? Math.max(origUnitGaps[u], OUTER_FRAME_CLEARANCE_GAP)
      : origUnitGaps[u]
    const gap = cur.top - prev.bottom
    if (gap < requiredGap) {
      const pushDown = requiredGap - gap
      shiftSubtree(cur.node, 0, pushDown)
      cur.top += pushDown
      cur.bottom += pushDown
      mutated = true
    }
  }

  let stackTop = Infinity
  let stackBottom = -Infinity
  let anyFrame = false
  for (const unit of units) {
    if (unit.top < stackTop) stackTop = unit.top
    if (unit.bottom > stackBottom) stackBottom = unit.bottom
    if (unit.hasAnyFrame) anyFrame = true
  }

  if (mutated && Number.isFinite(origNodeTop) && Number.isFinite(origNodeBottom)) {
    const origCenter = (origNodeTop + origNodeBottom) / 2
    const nextCenter = (stackTop + stackBottom) / 2
    const recenterDy = origCenter - nextCenter
    if (Math.abs(recenterDy) > 1e-3) {
      for (const unit of units) {
        shiftSubtree(unit.node, 0, recenterDy)
        unit.top += recenterDy
        unit.bottom += recenterDy
      }
      stackTop += recenterDy
      stackBottom += recenterDy
    }
  }

  return {
    bounds: { top: stackTop, bottom: stackBottom, hasSubFrame: anyFrame },
    mutated,
  }
}

function applyVerticalLayoutSpacing(
  root: OuterFrameLayoutNodeLike,
  isMindMap: boolean,
  reserves: Map<OuterFrameLayoutNodeLike, NodeFrameReserve>,
): boolean {
  let anyMutated = false

  const walkPostOrder = (node: OuterFrameLayoutNodeLike, isRoot: boolean): VerticalBounds => {
    const children = getVisibleChildren(node)
    let minTop = node.top ?? 0
    let maxBottom = (node.top ?? 0) + (node.height ?? 0)
    let hasSubFrame = false

    if (children.length === 0) {
      return { top: minTop, bottom: maxBottom, hasSubFrame }
    }

    const childBoundsMap = new Map<OuterFrameLayoutNodeLike, VerticalBounds>()
    for (const child of children) {
      childBoundsMap.set(child, walkPostOrder(child, false))
    }

    const groups: OuterFrameLayoutNodeLike[][] =
      isMindMap && isRoot
        ? [children.filter(c => c.dir === 'left'), children.filter(c => c.dir !== 'left')].filter(g => g.length > 0)
        : [children]

    for (const stack of groups) {
      const result = layoutVerticalStack(stack, childBoundsMap, reserves)
      if (result.mutated) anyMutated = true
      if (result.bounds.top < minTop) minTop = result.bounds.top
      if (result.bounds.bottom > maxBottom) maxBottom = result.bounds.bottom
      if (result.bounds.hasSubFrame) hasSubFrame = true
    }

    return { top: minTop, bottom: maxBottom, hasSubFrame }
  }

  walkPostOrder(root, true)
  return anyMutated
}

type Box2D = {
  left: number
  right: number
  top: number
  bottom: number
  hasSubFrame: boolean
}

function applyHorizontalOrgLayoutSpacing(
  root: OuterFrameLayoutNodeLike,
  reserves: Map<OuterFrameLayoutNodeLike, NodeFrameReserve>,
): boolean {
  let anyMutated = false

  const walkPostOrder = (node: OuterFrameLayoutNodeLike): Box2D => {
    const children = getVisibleChildren(node)
    let minLeft = node.left ?? 0
    let maxRight = (node.left ?? 0) + (node.width ?? 0)
    let minTop = node.top ?? 0
    let maxBottom = (node.top ?? 0) + (node.height ?? 0)
    let hasSubFrame = false

    if (children.length === 0) {
      return { left: minLeft, right: maxRight, top: minTop, bottom: maxBottom, hasSubFrame }
    }

    const childBoxes = new Map<OuterFrameLayoutNodeLike, Box2D>()
    for (const child of children) {
      childBoxes.set(child, walkPostOrder(child))
    }

    type HUnit = {
      node: OuterFrameLayoutNodeLike
      left: number
      right: number
      top: number
      bottom: number
      hasLeftEdge: boolean
      hasRightEdge: boolean
      hasAnyFrame: boolean
    }

    let origLeft = Infinity
    let origRight = -Infinity
    let minChildVisualTop = Infinity

    const units: HUnit[] = children.map(child => {
      const b = childBoxes.get(child)!
      if (b.left < origLeft) origLeft = b.left
      if (b.right > origRight) origRight = b.right
      const reserve = reserves.get(child)
      const leftPad = reserve?.left ?? 0
      const rightPad = reserve?.right ?? 0
      const topPad = reserve?.top ?? 0
      const bottomPad = reserve?.bottom ?? 0
      const uLeft = b.left - leftPad
      const uRight = b.right + rightPad
      const uTop = b.top - topPad
      const uBottom = b.bottom + bottomPad
      const uHasAny = b.hasSubFrame || leftPad > 0 || rightPad > 0 || topPad > 0 || bottomPad > 0
      if (uTop < minChildVisualTop) minChildVisualTop = uTop
      return {
        node: child,
        left: uLeft,
        right: uRight,
        top: uTop,
        bottom: uBottom,
        hasLeftEdge: b.hasSubFrame || leftPad > 0,
        hasRightEdge: b.hasSubFrame || rightPad > 0,
        hasAnyFrame: uHasAny,
      }
    })

    const parentBottom = (node.top ?? 0) + (node.height ?? 0)
    if (units.some(u => u.hasAnyFrame) && minChildVisualTop < parentBottom + OUTER_FRAME_CLEARANCE_GAP) {
      const pushDownY = parentBottom + OUTER_FRAME_CLEARANCE_GAP - minChildVisualTop
      for (const unit of units) {
        shiftSubtree(unit.node, 0, pushDownY)
        unit.top += pushDownY
        unit.bottom += pushDownY
      }
      anyMutated = true
    }

    const origUnitGapsX: number[] = [0]
    for (let u = 1; u < units.length; u++) {
      origUnitGapsX.push(units[u].left - units[u - 1].right)
    }

    let rowMutatedX = false
    for (let u = 1; u < units.length; u++) {
      const prev = units[u - 1]
      const cur = units[u]
      const hasFrameBoundary = prev.hasRightEdge || cur.hasLeftEdge
      const requiredGap = hasFrameBoundary
        ? Math.max(origUnitGapsX[u], OUTER_FRAME_CLEARANCE_GAP)
        : origUnitGapsX[u]
      const gap = cur.left - prev.right
      if (gap < requiredGap) {
        const pushRight = requiredGap - gap
        shiftSubtree(cur.node, pushRight, 0)
        cur.left += pushRight
        cur.right += pushRight
        rowMutatedX = true
        anyMutated = true
      }
    }

    let rowLeft = Infinity
    let rowRight = -Infinity
    let rowTop = Infinity
    let rowBottom = -Infinity
    let rowHasFrame = false
    for (const u of units) {
      if (u.left < rowLeft) rowLeft = u.left
      if (u.right > rowRight) rowRight = u.right
      if (u.top < rowTop) rowTop = u.top
      if (u.bottom > rowBottom) rowBottom = u.bottom
      if (u.hasAnyFrame) rowHasFrame = true
    }

    if (rowMutatedX && Number.isFinite(origLeft) && Number.isFinite(origRight)) {
      const recenterDx = (origLeft + origRight) / 2 - (rowLeft + rowRight) / 2
      if (Math.abs(recenterDx) > 1e-3) {
        for (const u of units) {
          shiftSubtree(u.node, recenterDx, 0)
          u.left += recenterDx
          u.right += recenterDx
        }
        rowLeft += recenterDx
        rowRight += recenterDx
      }
    }

    if (rowLeft < minLeft) minLeft = rowLeft
    if (rowRight > maxRight) maxRight = rowRight
    if (rowTop < minTop) minTop = rowTop
    if (rowBottom > maxBottom) maxBottom = rowBottom
    if (rowHasFrame) hasSubFrame = true

    return { left: minLeft, right: maxRight, top: minTop, bottom: maxBottom, hasSubFrame }
  }

  walkPostOrder(root)
  return anyMutated
}

/**
 * 对导图布局结果执行自由外框防重叠调整（含单框、多节点框、同级套框、交叠框与跨分支外框）。
 * 返回 true 表示至少移动了一个节点；无外框或已无重叠时返回 false。
 */
export function applyOuterFrameLayoutSpacing(
  root: OuterFrameLayoutNodeLike | null | undefined,
  options: { layout?: string; paddingX?: number; paddingY?: number } = {},
): boolean {
  if (!root) return false
  const paddingX = options.paddingX ?? WORLD_OUTER_FRAME_PADDING_X
  const paddingY = options.paddingY ?? WORLD_OUTER_FRAME_PADDING_Y
  const reserves = buildNodeFrameReserves(root, paddingX, paddingY)
  if (reserves.size === 0) return false

  const layout = String(options.layout || 'logicalStructure')
  if (layout === 'organizationStructure') {
    return applyHorizontalOrgLayoutSpacing(root, reserves)
  }
  return applyVerticalLayoutSpacing(root, layout === 'mindMap', reserves)
}

/**
 * 挂载外框防重叠布局钩子：拦截 renderer.layout.doLayout 与 renderer.setLayout，
 * 确保每次布局与切换结构时都在节点渲染与连线绘制前自动留出外框及标题空间；返回对称清理函数。
 */
export function attachOuterFrameLayoutHook(
  mind: OuterFrameLayoutHookHost,
  options: { paddingX?: number; paddingY?: number } = {},
): () => void {
  const renderer = mind.renderer
  if (!renderer) return () => {}

  let wrappedLayout: { doLayout?: (callback: (root: any) => void) => void } | null = null
  let origDoLayout: ((callback: (root: any) => void) => void) | null = null
  let hadOwnDoLayout = false

  const restoreCurrentLayout = () => {
    if (!wrappedLayout || !origDoLayout) return
    if (hadOwnDoLayout) wrappedLayout.doLayout = origDoLayout
    else delete wrappedLayout.doLayout
    wrappedLayout = null
    origDoLayout = null
    hadOwnDoLayout = false
  }

  const hookCurrentLayout = () => {
    const layout = renderer.layout
    if (!layout || layout === wrappedLayout || typeof layout.doLayout !== 'function') return
    restoreCurrentLayout()
    wrappedLayout = layout
    hadOwnDoLayout = Object.prototype.hasOwnProperty.call(layout, 'doLayout')
    origDoLayout = layout.doLayout
    const baseDoLayout = origDoLayout
    layout.doLayout = (callback: (root: OuterFrameLayoutNodeLike) => void) => {
      baseDoLayout.call(layout, root => {
        applyOuterFrameLayoutSpacing(root, {
          layout: mind.opt?.layout,
          paddingX: options.paddingX,
          paddingY: options.paddingY,
        })
        callback(root)
      })
    }
  }

  hookCurrentLayout()

  const hadOwnSetLayout = Object.prototype.hasOwnProperty.call(renderer, 'setLayout')
  const origSetLayout = typeof renderer.setLayout === 'function' ? renderer.setLayout : null
  if (origSetLayout) {
    renderer.setLayout = () => {
      origSetLayout.call(renderer)
      hookCurrentLayout()
    }
  }

  return () => {
    restoreCurrentLayout()
    if (origSetLayout) {
      if (hadOwnSetLayout) renderer.setLayout = origSetLayout
      else delete renderer.setLayout
    }
  }
}
