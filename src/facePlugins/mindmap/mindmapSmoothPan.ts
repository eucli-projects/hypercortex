// 临界阻尼弹簧角频率（rad/ms）：18 rad/s -> 零过冲、起步顺滑、约 240ms 主体到位、约 350ms 静止。
const SPRING_OMEGA_PER_MS = 0.018
const SNAP_PX_EPSILON = 0.5
const SNAP_VELOCITY_PX_PER_MS = 0.02
const MAX_FRAME_DT_MS = 50

// 舒适区默认内边距：节点在安全区内切换时视角保持静止，逼近边缘或落到视口外时再平滑跟进。
const DEFAULT_HORIZONTAL_RATIO = 0.16
const DEFAULT_VERTICAL_RATIO = 0.16
const DEFAULT_MIN_HORIZONTAL_PX = 64
const DEFAULT_MAX_HORIZONTAL_PX = 180
// 顶部预留略大安全距，避开右上角悬浮工具条。
const DEFAULT_MIN_TOP_PX = 72
const DEFAULT_MAX_TOP_PX = 150
const DEFAULT_MIN_BOTTOM_PX = 56
const DEFAULT_MAX_BOTTOM_PX = 140
const MAX_SINGLE_EDGE_RATIO = 0.35
const READONLY_CLICK_DRAG_THRESHOLD_PX = 5

export type MindmapNodeBounds = {
  left: number
  top: number
  width: number
  height: number
}

export type MindmapPanViewport = {
  canvasWidth: number
  canvasHeight: number
  scale: number
  x: number
  y: number
}

export type MindmapComfortPadding = {
  horizontalRatio?: number
  verticalRatio?: number
  minHorizontalPx?: number
  maxHorizontalPx?: number
  minTopPx?: number
  maxTopPx?: number
  minBottomPx?: number
  maxBottomPx?: number
}

export type MindmapSmoothPanNodeLike = {
  uid?: string
  isRoot?: boolean
  left?: number
  top?: number
  width?: number
  height?: number
  getData: (key: string) => unknown
  active?: (event?: unknown) => void
}

export type MindmapSmoothPanHost = {
  width?: number
  height?: number
  opt?: {
    readonly?: boolean
    resetScaleOnMoveNodeToCenter?: boolean
  }
  view: {
    scale: number
    x: number
    y: number
    sx: number
    sy: number
    transform?: () => void
    emitEvent?: (type: 'scale' | 'translate') => void
    setScale?: (scale: number) => void
  }
  renderer?: {
    root?: MindmapSmoothPanNodeLike | null
    activeNodeList?: MindmapSmoothPanNodeLike[]
    findNodeByUid?: (uid: string) => MindmapSmoothPanNodeLike | null
    expandToNodeUid?: (uid: string, callback?: () => void) => void
    clearActiveNodeList?: () => void
    addNodeToActiveList?: (node: MindmapSmoothPanNodeLike, notEmitBefore?: boolean) => void
    emitNodeActiveEvent?: (node?: MindmapSmoothPanNodeLike | null) => void
    goTargetNode?: (node: string | MindmapSmoothPanNodeLike, callback?: (target: MindmapSmoothPanNodeLike) => void) => void
    moveNodeToCenter?: (node: MindmapSmoothPanNodeLike | null | undefined, resetScale?: boolean) => void
    setRootNodeCenter?: () => void
  }
  command?: {
    add?: (name: string, fn: (...args: any[]) => void) => void
    remove?: (name: string, fn?: (...args: any[]) => void) => void
  }
  execCommand?: (name: string, ...args: any[]) => void
  on?: (event: string, handler: (...args: any[]) => void) => void
  off?: (event: string, handler: (...args: any[]) => void) => void
}

export type MindmapSmoothPanOptions = {
  scheduleFrame: (cb: FrameRequestCallback) => number
  cancelFrame: (id: number) => void
  now?: () => number
  comfortPadding?: MindmapComfortPadding
  /** 开始或重定平滑平移动画前回调（可用于中止并发的滚轮惯性缩放）。 */
  onBeforeStart?: () => void
  /** 平滑平移自然收敛静止时触发一次（被 cancel/detach/用户拖拽中断时不触发）。 */
  onSettled?: () => void
}

export type MindmapSmoothPanController = {
  /** 当前是否处于平滑平移帧循环中。 */
  isAnimating: () => boolean
  /** 立即中止进行中的平滑平移（拖拽、缩放、适配全图或外部重置时调用）。 */
  cancel: () => void
  /** 销毁控制器并还原被包装的命令、渲染器方法与事件监听。 */
  detach: () => void
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function isValidNodeBounds(node: MindmapSmoothPanNodeLike | null | undefined): node is MindmapNodeBounds & MindmapSmoothPanNodeLike {
  if (!node) return false
  return (
    Number.isFinite(node.left) &&
    Number.isFinite(node.top) &&
    Number.isFinite(node.width) &&
    Number.isFinite(node.height) &&
    (node.width as number) >= 0 &&
    (node.height as number) >= 0
  )
}

function resolveComfortInsets(
  canvasWidth: number,
  canvasHeight: number,
  padding?: MindmapComfortPadding,
): { left: number; right: number; top: number; bottom: number } {
  const maxX = canvasWidth * MAX_SINGLE_EDGE_RATIO
  const rawPadX = clamp(
    canvasWidth * (padding?.horizontalRatio ?? DEFAULT_HORIZONTAL_RATIO),
    padding?.minHorizontalPx ?? DEFAULT_MIN_HORIZONTAL_PX,
    padding?.maxHorizontalPx ?? DEFAULT_MAX_HORIZONTAL_PX,
  )
  const padX = Math.min(rawPadX, maxX)

  const maxY = canvasHeight * MAX_SINGLE_EDGE_RATIO
  const rawTop = clamp(
    canvasHeight * (padding?.verticalRatio ?? DEFAULT_VERTICAL_RATIO),
    padding?.minTopPx ?? DEFAULT_MIN_TOP_PX,
    padding?.maxTopPx ?? DEFAULT_MAX_TOP_PX,
  )
  const rawBottom = clamp(
    canvasHeight * (padding?.verticalRatio ?? DEFAULT_VERTICAL_RATIO),
    padding?.minBottomPx ?? DEFAULT_MIN_BOTTOM_PX,
    padding?.maxBottomPx ?? DEFAULT_MAX_BOTTOM_PX,
  )
  const padTop = Math.min(rawTop, maxY)
  const padBottom = Math.min(rawBottom, maxY)

  return {
    left: padX,
    right: canvasWidth - padX,
    top: padTop,
    bottom: canvasHeight - padBottom,
  }
}

/**
 * 舒适区边缘跟随目标计算（纯函数）：
 * - 目标节点已完整落在画布舒适区内时返回 null，镜头保持纹丝不动；
 * - 仅在节点逼近或越出舒适边距时，按最小必要位移把节点平滑拉回安全区；
 * - 单轴超宽/超高节点按该轴居中，避免边缘间来回拉扯。
 */
export function computeMindmapComfortPanTarget(
  viewport: MindmapPanViewport,
  node: MindmapNodeBounds,
  padding?: MindmapComfortPadding,
): { x: number; y: number } | null {
  const { canvasWidth, canvasHeight, scale, x, y } = viewport
  if (
    !(canvasWidth > 0) ||
    !(canvasHeight > 0) ||
    !(scale > 0) ||
    !Number.isFinite(canvasWidth) ||
    !Number.isFinite(canvasHeight) ||
    !Number.isFinite(scale) ||
    !Number.isFinite(x) ||
    !Number.isFinite(y)
  ) {
    return null
  }

  const insets = resolveComfortInsets(canvasWidth, canvasHeight, padding)
  const comfortW = Math.max(0, insets.right - insets.left)
  const comfortH = Math.max(0, insets.bottom - insets.top)

  const screenLeft = node.left * scale + x
  const screenTop = node.top * scale + y
  const screenWidth = node.width * scale
  const screenHeight = node.height * scale
  const screenRight = screenLeft + screenWidth
  const screenBottom = screenTop + screenHeight

  let dx = 0
  if (screenWidth >= comfortW) {
    dx = canvasWidth / 2 - (screenLeft + screenWidth / 2)
  } else if (screenLeft < insets.left) {
    dx = insets.left - screenLeft
  } else if (screenRight > insets.right) {
    dx = insets.right - screenRight
  }

  let dy = 0
  if (screenHeight >= comfortH) {
    dy = canvasHeight / 2 - (screenTop + screenHeight / 2)
  } else if (screenTop < insets.top) {
    dy = insets.top - screenTop
  } else if (screenBottom > insets.bottom) {
    dy = insets.bottom - screenBottom
  }

  if (Math.hypot(dx, dy) <= SNAP_PX_EPSILON) return null
  return { x: x + dx, y: y + dy }
}

/** 计算将指定节点精确置于画布中心时的目标视角偏移；已在中心阈值内返回 null。 */
export function computeMindmapCenterPanTarget(
  viewport: MindmapPanViewport,
  node: MindmapNodeBounds,
  resetScale = false,
): { x: number; y: number } | null {
  const { canvasWidth, canvasHeight, scale, x, y } = viewport
  if (
    !(canvasWidth > 0) ||
    !(canvasHeight > 0) ||
    !(scale > 0) ||
    !Number.isFinite(canvasWidth) ||
    !Number.isFinite(canvasHeight) ||
    !Number.isFinite(scale) ||
    !Number.isFinite(x) ||
    !Number.isFinite(y)
  ) {
    return null
  }
  const effectiveScale = resetScale ? 1 : scale
  const targetX = canvasWidth / 2 - (node.left + node.width / 2) * effectiveScale
  const targetY = canvasHeight / 2 - (node.top + node.height / 2) * effectiveScale
  if (!resetScale && Math.hypot(targetX - x, targetY - y) <= SNAP_PX_EPSILON) {
    return null
  }
  return { x: targetX, y: targetY }
}

/**
 * 临界阻尼弹簧单步解析积分（帧率无关、无条件稳定、零过冲）：
 * 连续快速重定目标时保留当前速度，消除生硬起停顿挫。
 */
export function stepCriticallyDampedSpring(
  current: number,
  target: number,
  velocity: number,
  dtMs: number,
  omegaPerMs = SPRING_OMEGA_PER_MS,
): { value: number; velocity: number } {
  const displacement = current - target
  const decay = Math.exp(-omegaPerMs * dtMs)
  const coeff = velocity + omegaPerMs * displacement
  const nextDisplacement = (displacement + coeff * dtMs) * decay
  const nextVelocity = (velocity - omegaPerMs * coeff * dtMs) * decay
  return {
    value: target + nextDisplacement,
    velocity: nextVelocity,
  }
}

function getNodeUid(node: string | MindmapSmoothPanNodeLike | null | undefined): string {
  if (!node) return ''
  if (typeof node === 'string') return node
  return String(node.getData?.('uid') ?? node.uid ?? '')
}

function activateNodeForBrowse(mind: MindmapSmoothPanHost, targetNode: MindmapSmoothPanNodeLike): void {
  const renderer = mind.renderer
  if (!renderer) return
  if (!mind.opt?.readonly) {
    targetNode.active?.()
    return
  }
  const activeList = renderer.activeNodeList
  if (targetNode.getData?.('isActive') && Array.isArray(activeList) && activeList.length === 1 && activeList[0] === targetNode) {
    return
  }
  renderer.clearActiveNodeList?.()
  renderer.addNodeToActiveList?.(targetNode, true)
  renderer.emitNodeActiveEvent?.(targetNode)
}

function readViewport(mind: MindmapSmoothPanHost): MindmapPanViewport {
  const view = mind.view
  const scale = view.scale > 0 && Number.isFinite(view.scale) ? view.scale : 1
  return {
    canvasWidth: Number(mind.width ?? 0),
    canvasHeight: Number(mind.height ?? 0),
    scale,
    x: Number(view.x ?? 0),
    y: Number(view.y ?? 0),
  }
}

/**
 * 为导图实例挂载平滑视角跟随与只读态浏览导航控制器：
 * - 方向键切换选中节点（GO_TARGET_NODE）采用舒适区边缘平滑跟随，避免瞬移跳切与不必要抖动；
 * - 回到中心 / moveNodeToCenter 采用临界阻尼弹簧丝滑居中；
 * - 只读态同步支持方向键选中高亮与单击设焦（零数据改动、拖拽后不误选）；
 * - 鼠标按下、拖动画布、滚轮缩放或外部视角更新时立即让出控制权。
 */
export function attachMindmapSmoothPan(
  mind: MindmapSmoothPanHost,
  options: MindmapSmoothPanOptions,
): MindmapSmoothPanController {
  const renderer = mind.renderer
  const view = mind.view
  if (!renderer || !view) {
    return {
      isAnimating: () => false,
      cancel: () => {},
      detach: () => {},
    }
  }

  const { scheduleFrame, cancelFrame, comfortPadding, onBeforeStart, onSettled } = options
  const now = options.now ?? (() => performance.now())

  let frameId: number | null = null
  let inFrameTick = false
  let targetX: number | null = null
  let targetY: number | null = null
  let velocityX = 0
  let velocityY = 0
  let lastFrameMs = 0
  let mousedownPos: { x: number; y: number } | null = null
  let exceededDragThreshold = false
  let detached = false

  const cancel = (): void => {
    if (frameId !== null) {
      cancelFrame(frameId)
      frameId = null
    }
    targetX = null
    targetY = null
    velocityX = 0
    velocityY = 0
  }

  const applyPanPosition = (nextX: number, nextY: number): void => {
    view.x = nextX
    view.y = nextY
    view.sx = nextX
    view.sy = nextY
    view.transform?.()
    view.emitEvent?.('translate')
  }

  const tick = (frameTimeMs: number): void => {
    frameId = null
    if (detached || targetX === null || targetY === null) return

    const currentNow = Number.isFinite(frameTimeMs) && frameTimeMs > 0 ? frameTimeMs : now()
    const dtMs = clamp(currentNow - lastFrameMs, 1, MAX_FRAME_DT_MS)
    lastFrameMs = currentNow

    const stepX = stepCriticallyDampedSpring(view.x, targetX, velocityX, dtMs)
    const stepY = stepCriticallyDampedSpring(view.y, targetY, velocityY, dtMs)
    velocityX = stepX.velocity
    velocityY = stepY.velocity

    const dist = Math.hypot(targetX - stepX.value, targetY - stepY.value)
    const speed = Math.hypot(velocityX, velocityY)

    if (dist <= SNAP_PX_EPSILON && speed <= SNAP_VELOCITY_PX_PER_MS) {
      const finalX = targetX
      const finalY = targetY
      targetX = null
      targetY = null
      velocityX = 0
      velocityY = 0
      inFrameTick = true
      try {
        applyPanPosition(finalX, finalY)
      } finally {
        inFrameTick = false
      }
      onSettled?.()
      return
    }

    inFrameTick = true
    try {
      applyPanPosition(stepX.value, stepY.value)
    } finally {
      inFrameTick = false
    }

    if (!detached && targetX !== null && targetY !== null) {
      frameId = scheduleFrame(tick)
    }
  }

  const startOrRetargetPan = (nextTargetX: number, nextTargetY: number): void => {
    if (detached) return
    onBeforeStart?.()
    targetX = nextTargetX
    targetY = nextTargetY
    if (frameId === null) {
      velocityX = 0
      velocityY = 0
      lastFrameMs = now()
      frameId = scheduleFrame(tick)
    }
  }

  const panToNodeComfortZone = (node: MindmapSmoothPanNodeLike | null | undefined): void => {
    if (!isValidNodeBounds(node)) return
    const next = computeMindmapComfortPanTarget(readViewport(mind), node, comfortPadding)
    if (!next) {
      // 目标节点已在当前舒适区内，若此前仍有残余滑行立即停稳，不把画布继续拖离当前焦点。
      cancel()
      return
    }
    startOrRetargetPan(next.x, next.y)
  }

  const panToNodeCenter = (node: MindmapSmoothPanNodeLike | null | undefined, resetScale?: boolean): void => {
    if (!isValidNodeBounds(node)) return
    const shouldResetScale =
      resetScale !== undefined ? resetScale : Boolean(mind.opt?.resetScaleOnMoveNodeToCenter)
    if (shouldResetScale && view.scale !== 1) {
      view.setScale?.(1)
    }
    const next = computeMindmapCenterPanTarget(readViewport(mind), node, shouldResetScale)
    if (!next) {
      cancel()
      return
    }
    startOrRetargetPan(next.x, next.y)
  }

  const wrappedGoTargetNode = (
    node: string | MindmapSmoothPanNodeLike,
    callback?: (target: MindmapSmoothPanNodeLike) => void,
  ): void => {
    const uid = getNodeUid(node)
    if (!uid) return
    const focusAndPan = () => {
      const targetNode = renderer.findNodeByUid?.(uid) ?? (typeof node === 'object' ? node : null)
      if (!targetNode) return
      activateNodeForBrowse(mind, targetNode)
      panToNodeComfortZone(targetNode)
      callback?.(targetNode)
    }
    if (!mind.opt?.readonly && typeof renderer.expandToNodeUid === 'function') {
      renderer.expandToNodeUid(uid, focusAndPan)
    } else {
      focusAndPan()
    }
  }

  const hadOwnGoTargetNode = Object.prototype.hasOwnProperty.call(renderer, 'goTargetNode')
  const originalGoTargetNode = typeof renderer.goTargetNode === 'function' ? renderer.goTargetNode : null
  const hadOwnMoveNodeToCenter = Object.prototype.hasOwnProperty.call(renderer, 'moveNodeToCenter')
  const originalMoveNodeToCenter = typeof renderer.moveNodeToCenter === 'function' ? renderer.moveNodeToCenter : null

  if (originalMoveNodeToCenter) {
    renderer.moveNodeToCenter = (node, resetScale) => {
      panToNodeCenter(node, resetScale)
    }
  }

  let commandWrapped = false
  if (originalGoTargetNode) {
    renderer.goTargetNode = wrappedGoTargetNode
    if (typeof mind.command?.remove === 'function' && typeof mind.command?.add === 'function') {
      mind.command.remove('GO_TARGET_NODE', originalGoTargetNode)
      mind.command.add('GO_TARGET_NODE', wrappedGoTargetNode)
      commandWrapped = true
    }
  }

  type PointerEventLike = {
    clientX?: number
    clientY?: number
    stopPropagation?: () => void
  }

  const isBeyondClickThreshold = (event?: PointerEventLike): boolean => {
    if (!mousedownPos || !event || typeof event.clientX !== 'number' || typeof event.clientY !== 'number') {
      return false
    }
    return (
      Math.hypot(event.clientX - mousedownPos.x, event.clientY - mousedownPos.y) > READONLY_CLICK_DRAG_THRESHOLD_PX
    )
  }

  const handleMousedown = (event?: PointerEventLike) => {
    exceededDragThreshold = false
    if (event && typeof event.clientX === 'number' && typeof event.clientY === 'number') {
      mousedownPos = { x: event.clientX, y: event.clientY }
    } else {
      mousedownPos = null
    }
    cancel()
  }
  const handleDrag = (event?: PointerEventLike) => {
    if (!event || typeof event.clientX !== 'number' || typeof event.clientY !== 'number' || !mousedownPos) {
      exceededDragThreshold = true
    } else if (isBeyondClickThreshold(event)) {
      exceededDragThreshold = true
    }
    cancel()
  }
  const handleReadonlyNodeClick = (node: MindmapSmoothPanNodeLike, event?: PointerEventLike) => {
    if (!mind.opt?.readonly) return
    // simple-mind-map 只读态下 node.active(e) 会直接早退而不调用 e.stopPropagation()，
    // 导致点击节点的事件冒泡到 svg 触发 draw_click 并立刻清空刚建立的选中态；此处统一阻断冒泡。
    event?.stopPropagation?.()
    if (exceededDragThreshold || isBeyondClickThreshold(event) || !node) return
    activateNodeForBrowse(mind, node)
  }

  mind.on?.('mousedown', handleMousedown)
  mind.on?.('drag', handleDrag)
  mind.on?.('node_click', handleReadonlyNodeClick)

  return {
    isAnimating() {
      return frameId !== null || inFrameTick
    },

    cancel,

    detach() {
      detached = true
      cancel()
      mind.off?.('mousedown', handleMousedown)
      mind.off?.('drag', handleDrag)
      mind.off?.('node_click', handleReadonlyNodeClick)

      if (commandWrapped && originalGoTargetNode) {
        mind.command?.remove?.('GO_TARGET_NODE', wrappedGoTargetNode)
        mind.command?.add?.('GO_TARGET_NODE', originalGoTargetNode)
      }
      if (originalGoTargetNode) {
        if (hadOwnGoTargetNode) renderer.goTargetNode = originalGoTargetNode
        else delete renderer.goTargetNode
      }
      if (originalMoveNodeToCenter) {
        if (hadOwnMoveNodeToCenter) renderer.moveNodeToCenter = originalMoveNodeToCenter
        else delete renderer.moveNodeToCenter
      }
    },
  }
}
