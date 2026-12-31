/**
 * 思维导图外框防重叠布局引擎：
 * simple-mind-map 内置 OuterFrame 插件仅在排版结束后叠加绘制矩形与标题徽章，
 * 不会为外框内边距与顶部标题预留空间，导致外框边框和标题直接压在上下相邻节点及堂兄弟分支上。
 * 本模块在 layout.doLayout 产出的节点坐标之上执行一次自底向上的碰撞消解：
 * - 将共享同一 groupId 的连续同级节点打包为外框视觉单元，计入世界坐标恒定内边距与顶部标题高度；
 * - 逐层推开紧邻的同级与堂兄弟子树，并保持父节点相对子节点集合的视觉居中；
 * - 对不含外框的导图 0px 零改动，对全部布局切换持续生效并在卸载时完整还原。
 */

export const WORLD_OUTER_FRAME_PADDING_X = 10
export const WORLD_OUTER_FRAME_PADDING_Y = 10
const OUTER_FRAME_STROKE_WIDTH_DEFAULT = 2
const OUTER_FRAME_CLEARANCE_GAP = 10
const DEFAULT_FONT_SIZE = 14
const DEFAULT_LINE_HEIGHT = 1.2
const DEFAULT_TEXT_PADDING_V = 5

type OuterFrameStyleRecord = {
  groupId?: string
  text?: string
  strokeWidth?: number
  fontSize?: number
  lineHeight?: number
  textFillPadding?: readonly number[]
}

export type OuterFrameLayoutNodeLike = {
  left?: number
  top?: number
  width?: number
  height?: number
  dir?: string
  children?: OuterFrameLayoutNodeLike[]
  parent?: OuterFrameLayoutNodeLike | null
  getData: (key: string) => unknown
  hasCustomPosition?: () => boolean
}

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

function readNodeOuterFrame(node: OuterFrameLayoutNodeLike | null | undefined): OuterFrameStyleRecord | null {
  if (!node || typeof node.getData !== 'function') return null
  const raw = node.getData('outerFrame')
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  return raw as OuterFrameStyleRecord
}

function isExpanded(node: OuterFrameLayoutNodeLike): boolean {
  return node.getData('expand') !== false
}

function getVisibleChildren(node: OuterFrameLayoutNodeLike): OuterFrameLayoutNodeLike[] {
  if (!isExpanded(node) || !Array.isArray(node.children)) return []
  return node.children
}

/** 计算外框标题徽章在 SVG 世界坐标中的高度（无标题时也预留单行徽章位，避免点击编辑时压字或剧烈跳动）。 */
export function estimateOuterFrameTitleHeight(style: OuterFrameStyleRecord | null | undefined): number {
  const fontSize = typeof style?.fontSize === 'number' && style.fontSize > 0 ? style.fontSize : DEFAULT_FONT_SIZE
  const lineHeight = typeof style?.lineHeight === 'number' && style.lineHeight > 0 ? style.lineHeight : DEFAULT_LINE_HEIGHT
  const pad = Array.isArray(style?.textFillPadding) ? style.textFillPadding : null
  const pt = typeof pad?.[1] === 'number' ? pad[1] : DEFAULT_TEXT_PADDING_V
  const pb = typeof pad?.[3] === 'number' ? pad[3] : DEFAULT_TEXT_PADDING_V
  const rawText = typeof style?.text === 'string' ? style.text.replace(/\n$/g, '') : ''
  const lineCount = rawText ? Math.max(1, rawText.split(/\n/g).length) : 1
  const textHeight = (lineCount - 1) * fontSize * lineHeight + fontSize * 1.45
  return Math.ceil(textHeight + pt + pb)
}

function getOuterFrameLineCount(style: OuterFrameStyleRecord | null | undefined): number {
  const rawText = typeof style?.text === 'string' ? style.text.replace(/\n$/g, '') : ''
  return rawText ? Math.max(1, rawText.split(/\n/g).length) : 1
}

/** 判断两份外框标题文本是否导致预留高度变化（1 行与空文本同高度，多行变化触发重排）。 */
export function didOuterFrameTitleHeightChange(prevText: string, nextText: string): boolean {
  return getOuterFrameLineCount({ text: prevText }) !== getOuterFrameLineCount({ text: nextText })
}

function treeHasAnyOuterFrame(root: OuterFrameLayoutNodeLike): boolean {
  const stack: OuterFrameLayoutNodeLike[] = [root]
  while (stack.length > 0) {
    const cur = stack.pop()!
    if (readNodeOuterFrame(cur)) return true
    for (const child of getVisibleChildren(cur)) stack.push(child)
  }
  return false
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

type SiblingRun = {
  nodes: OuterFrameLayoutNodeLike[]
  outerFrame: OuterFrameStyleRecord | null
}

/** 将同一父节点（或同侧方向）的有序子节点按连续相同 groupId 切分为外框组或普通单节点。 */
function partitionSiblingRuns(siblings: OuterFrameLayoutNodeLike[]): SiblingRun[] {
  const runs: SiblingRun[] = []
  let i = 0
  while (i < siblings.length) {
    const first = siblings[i]
    const firstFrame = readNodeOuterFrame(first)
    if (!firstFrame) {
      runs.push({ nodes: [first], outerFrame: null })
      i += 1
      continue
    }
    const groupId = typeof firstFrame.groupId === 'string' && firstFrame.groupId ? firstFrame.groupId : ''
    if (!groupId) {
      runs.push({ nodes: [first], outerFrame: firstFrame })
      i += 1
      continue
    }
    const groupNodes: OuterFrameLayoutNodeLike[] = [first]
    let j = i + 1
    while (j < siblings.length) {
      const nextFrame = readNodeOuterFrame(siblings[j])
      if (nextFrame?.groupId === groupId) {
        groupNodes.push(siblings[j])
        j += 1
      } else {
        break
      }
    }
    runs.push({ nodes: groupNodes, outerFrame: firstFrame })
    i = j
  }
  return runs
}

type VerticalBounds = {
  top: number
  bottom: number
  hasFrame: boolean
}

function computeFrameVerticalPads(style: OuterFrameStyleRecord, paddingY: number): { topPad: number; bottomPad: number } {
  const strokeWidth =
    typeof style.strokeWidth === 'number' && style.strokeWidth > 0 ? style.strokeWidth : OUTER_FRAME_STROKE_WIDTH_DEFAULT
  const titleHeight = estimateOuterFrameTitleHeight(style)
  return {
    topPad: paddingY + strokeWidth + titleHeight,
    bottomPad: paddingY + strokeWidth,
  }
}

function layoutVerticalStack(
  siblings: OuterFrameLayoutNodeLike[],
  childBoundsMap: Map<OuterFrameLayoutNodeLike, VerticalBounds>,
  paddingY: number,
): { bounds: VerticalBounds; mutated: boolean } {
  const runs = partitionSiblingRuns(siblings)
  type Unit = {
    nodes: OuterFrameLayoutNodeLike[]
    top: number
    bottom: number
    hasFrame: boolean
  }

  let origNodeTop = Infinity
  let origNodeBottom = -Infinity
  const units: Unit[] = runs.map(run => {
    let minTop = Infinity
    let maxBottom = -Infinity
    let hasSubFrame = Boolean(run.outerFrame)
    for (const n of run.nodes) {
      const b = childBoundsMap.get(n)!
      if (b.top < minTop) minTop = b.top
      if (b.bottom > maxBottom) maxBottom = b.bottom
      if (b.hasFrame) hasSubFrame = true
    }
    if (minTop < origNodeTop) origNodeTop = minTop
    if (maxBottom > origNodeBottom) origNodeBottom = maxBottom

    if (run.outerFrame) {
      const { topPad, bottomPad } = computeFrameVerticalPads(run.outerFrame, paddingY)
      return {
        nodes: run.nodes,
        top: minTop - topPad,
        bottom: maxBottom + bottomPad,
        hasFrame: true,
      }
    }
    return {
      nodes: run.nodes,
      top: minTop,
      bottom: maxBottom,
      hasFrame: hasSubFrame,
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
    const hasFrameBoundary = prev.hasFrame || cur.hasFrame
    const requiredGap = hasFrameBoundary
      ? Math.max(origUnitGaps[u], OUTER_FRAME_CLEARANCE_GAP)
      : origUnitGaps[u]
    const gap = cur.top - prev.bottom
    if (gap < requiredGap) {
      const pushDown = requiredGap - gap
      for (const n of cur.nodes) shiftSubtree(n, 0, pushDown)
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
    if (unit.hasFrame) anyFrame = true
  }

  if (mutated && Number.isFinite(origNodeTop) && Number.isFinite(origNodeBottom)) {
    const origCenter = (origNodeTop + origNodeBottom) / 2
    const nextCenter = (stackTop + stackBottom) / 2
    const recenterDy = origCenter - nextCenter
    if (Math.abs(recenterDy) > 1e-3) {
      for (const unit of units) {
        for (const n of unit.nodes) shiftSubtree(n, 0, recenterDy)
        unit.top += recenterDy
        unit.bottom += recenterDy
      }
      stackTop += recenterDy
      stackBottom += recenterDy
    }
  }

  return {
    bounds: { top: stackTop, bottom: stackBottom, hasFrame: anyFrame },
    mutated,
  }
}

function applyVerticalLayoutSpacing(
  root: OuterFrameLayoutNodeLike,
  isMindMap: boolean,
  paddingY: number,
): boolean {
  let anyMutated = false

  const walkPostOrder = (node: OuterFrameLayoutNodeLike, isRoot: boolean): VerticalBounds => {
    const children = getVisibleChildren(node)
    let minTop = node.top ?? 0
    let maxBottom = (node.top ?? 0) + (node.height ?? 0)
    let hasFrame = Boolean(readNodeOuterFrame(node))

    if (children.length === 0) {
      return { top: minTop, bottom: maxBottom, hasFrame }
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
      const result = layoutVerticalStack(stack, childBoundsMap, paddingY)
      if (result.mutated) anyMutated = true
      if (result.bounds.top < minTop) minTop = result.bounds.top
      if (result.bounds.bottom > maxBottom) maxBottom = result.bounds.bottom
      if (result.bounds.hasFrame) hasFrame = true
    }

    return { top: minTop, bottom: maxBottom, hasFrame }
  }

  walkPostOrder(root, true)
  return anyMutated
}

type Box2D = {
  left: number
  right: number
  top: number
  bottom: number
  hasFrame: boolean
}

function applyHorizontalOrgLayoutSpacing(
  root: OuterFrameLayoutNodeLike,
  paddingX: number,
  paddingY: number,
): boolean {
  let anyMutated = false

  const walkPostOrder = (node: OuterFrameLayoutNodeLike): Box2D => {
    const children = getVisibleChildren(node)
    let minLeft = node.left ?? 0
    let maxRight = (node.left ?? 0) + (node.width ?? 0)
    let minTop = node.top ?? 0
    let maxBottom = (node.top ?? 0) + (node.height ?? 0)
    let hasFrame = Boolean(readNodeOuterFrame(node))

    if (children.length === 0) {
      return { left: minLeft, right: maxRight, top: minTop, bottom: maxBottom, hasFrame }
    }

    const childBoxes = new Map<OuterFrameLayoutNodeLike, Box2D>()
    for (const child of children) {
      childBoxes.set(child, walkPostOrder(child))
    }

    const runs = partitionSiblingRuns(children)
    type HUnit = {
      nodes: OuterFrameLayoutNodeLike[]
      left: number
      right: number
      top: number
      bottom: number
      hasFrame: boolean
    }

    let origLeft = Infinity
    let origRight = -Infinity
    let minChildVisualTop = Infinity

    const units: HUnit[] = runs.map(run => {
      let uLeft = Infinity
      let uRight = -Infinity
      let uTop = Infinity
      let uBottom = -Infinity
      let uHasFrame = Boolean(run.outerFrame)
      for (const n of run.nodes) {
        const b = childBoxes.get(n)!
        if (b.left < uLeft) uLeft = b.left
        if (b.right > uRight) uRight = b.right
        if (b.top < uTop) uTop = b.top
        if (b.bottom > uBottom) uBottom = b.bottom
        if (b.hasFrame) uHasFrame = true
      }
      if (uLeft < origLeft) origLeft = uLeft
      if (uRight > origRight) origRight = uRight
      if (run.outerFrame) {
        const strokeWidth =
          typeof run.outerFrame.strokeWidth === 'number' && run.outerFrame.strokeWidth > 0
            ? run.outerFrame.strokeWidth
            : OUTER_FRAME_STROKE_WIDTH_DEFAULT
        const { topPad, bottomPad } = computeFrameVerticalPads(run.outerFrame, paddingY)
        uLeft -= paddingX + strokeWidth
        uRight += paddingX + strokeWidth
        uTop -= topPad
        uBottom += bottomPad
      }
      if (uTop < minChildVisualTop) minChildVisualTop = uTop
      return { nodes: run.nodes, left: uLeft, right: uRight, top: uTop, bottom: uBottom, hasFrame: uHasFrame }
    })

    // 若外框标题向上顶到父节点底部，将整行子节点整体下移留白。
    const parentBottom = (node.top ?? 0) + (node.height ?? 0)
    if (units.some(u => u.hasFrame) && minChildVisualTop < parentBottom + OUTER_FRAME_CLEARANCE_GAP) {
      const pushDownY = parentBottom + OUTER_FRAME_CLEARANCE_GAP - minChildVisualTop
      for (const unit of units) {
        for (const n of unit.nodes) shiftSubtree(n, 0, pushDownY)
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
      const hasFrameBoundary = prev.hasFrame || cur.hasFrame
      const requiredGap = hasFrameBoundary
        ? Math.max(origUnitGapsX[u], OUTER_FRAME_CLEARANCE_GAP)
        : origUnitGapsX[u]
      const gap = cur.left - prev.right
      if (gap < requiredGap) {
        const pushRight = requiredGap - gap
        for (const n of cur.nodes) shiftSubtree(n, pushRight, 0)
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
      if (u.hasFrame) rowHasFrame = true
    }

    if (rowMutatedX && Number.isFinite(origLeft) && Number.isFinite(origRight)) {
      const recenterDx = (origLeft + origRight) / 2 - (rowLeft + rowRight) / 2
      if (Math.abs(recenterDx) > 1e-3) {
        for (const u of units) {
          for (const n of u.nodes) shiftSubtree(n, recenterDx, 0)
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
    if (rowHasFrame) hasFrame = true

    return { left: minLeft, right: maxRight, top: minTop, bottom: maxBottom, hasFrame }
  }

  walkPostOrder(root)
  return anyMutated
}

/**
 * 对导图布局结果执行外框防重叠调整。
 * 返回 true 表示至少移动了一个节点；无外框或已无重叠时返回 false。
 */
export function applyOuterFrameLayoutSpacing(
  root: OuterFrameLayoutNodeLike | null | undefined,
  options: { layout?: string; paddingX?: number; paddingY?: number } = {},
): boolean {
  if (!root || !treeHasAnyOuterFrame(root)) return false
  const layout = String(options.layout || 'logicalStructure')
  const paddingX = options.paddingX ?? WORLD_OUTER_FRAME_PADDING_X
  const paddingY = options.paddingY ?? WORLD_OUTER_FRAME_PADDING_Y

  if (layout === 'organizationStructure') {
    return applyHorizontalOrgLayoutSpacing(root, paddingX, paddingY)
  }
  return applyVerticalLayoutSpacing(root, layout === 'mindMap', paddingY)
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

  let wrappedLayout: { doLayout?: (callback: (root: OuterFrameLayoutNodeLike) => void) => void } | null = null
  let origDoLayout: ((callback: (root: OuterFrameLayoutNodeLike) => void) => void) | null = null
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
