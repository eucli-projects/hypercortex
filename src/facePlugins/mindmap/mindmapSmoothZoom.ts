const LINE_DELTA_PX = 32
const PAGE_DELTA_PX = 400
const MAX_WHEEL_DELTA_PX = 240
// 每 100px 滚轮增量对应约 1.15x（e^0.14）的对数缩放系数，兼顾鼠标刻度与高精度触控板。
const ZOOM_SENSITIVITY = 0.0014
// 帧率无关的指数平滑时间常数（ms）：约 45ms 达 63%，约 150ms 内平滑收敛无拖尾。
const SMOOTH_TAU_MS = 45
const SNAP_LOG_EPSILON = 0.0008
const MAX_FRAME_DT_MS = 50

export type MindmapWheelEventLike = {
  deltaY: number
  deltaMode?: number
  clientX?: number
  clientY?: number
}

export type MindmapSmoothZoomHost = {
  width?: number
  height?: number
  opt?: {
    useLeftKeySelectionRightKeyDrag?: boolean
  }
  toPos?: (clientX: number, clientY: number) => { x: number; y: number }
  draw?: {
    transform: () => { scaleX: number; scaleY: number; translateX: number; translateY: number }
  }
  event?: {
    isLeftMousedown?: boolean
    isRightMousedown?: boolean
    isMiddleMousedown?: boolean
    mousemovePos?: { x: number; y: number }
  }
  drag?: {
    isDragging?: boolean
    offsetX: number
    offsetY: number
    drawTransform?: { scaleX: number; scaleY: number; translateX: number; translateY: number }
  }
  view: {
    scale: number
    x: number
    y: number
    sx: number
    sy: number
    transform?: () => void
    emitEvent?: (type: 'scale' | 'translate') => void
    scaleInCenter?: (scale: number, cx?: number, cy?: number) => void
  }
}

export type MindmapSmoothZoomOptions = {
  minScale: number
  maxScale: number
  scheduleFrame: (cb: FrameRequestCallback) => number
  cancelFrame: (id: number) => void
  now?: () => number
  /** 平滑缩放自然收敛停止时触发一次（被 cancel/detach 中断时不触发）。 */
  onSettled?: () => void
}

export type MindmapSmoothZoomController = {
  /** 供 simple-mind-map 的 customHandleMousewheel 调用，累积目标倍数并驱动平滑帧插值。 */
  handleWheel: (event: MindmapWheelEventLike) => void
  /** 当前是否正处于滚轮平滑缩放帧循环中。 */
  isAnimating: () => boolean
  /** 立即中止进行中的滚轮惯性缩放（外部点击缩放按钮/适配全图/重置数据时调用）。 */
  cancel: () => void
  /** 销毁控制器并还原对 view.scaleInCenter 的包装。 */
  detach: () => void
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/** 将不同输入设备（像素/行/页模式）的 WheelEvent.deltaY 归一化为受限像素增量。 */
export function normalizeWheelDeltaPx(event: Pick<MindmapWheelEventLike, 'deltaY' | 'deltaMode'>): number {
  const raw = Number(event.deltaY)
  if (!Number.isFinite(raw) || raw === 0) return 0
  const mode = Number(event.deltaMode || 0)
  const scaled = mode === 1 ? raw * LINE_DELTA_PX : mode === 2 ? raw * PAGE_DELTA_PX : raw
  return clamp(scaled, -MAX_WHEEL_DELTA_PX, MAX_WHEEL_DELTA_PX)
}

function syncDragStateAfterZoom(
  mind: MindmapSmoothZoomHost,
  prevScale: number,
  nextScale: number,
  appliedDx: number,
  appliedDy: number,
): void {
  // 根治一边拖动画布一边缩放时的剧烈跳动：View.js 拖拽期按 x = sx + mousemoveOffset 计算，
  // 缩放引起的位移 (appliedDx, appliedDy) 必须同步累加回拖拽起点锚点 (sx, sy)。
  if (Number.isFinite(mind.view.sx)) mind.view.sx += appliedDx
  if (Number.isFinite(mind.view.sy)) mind.view.sy += appliedDy

  // 根治拖拽节点期间缩放导致的虚影偏移错位：按缩放比例同步抓取偏移并刷新 drawTransform。
  if (mind.drag?.isDragging && prevScale > 0 && Number.isFinite(nextScale)) {
    const factor = nextScale / prevScale
    mind.drag.offsetX *= factor
    mind.drag.offsetY *= factor
    if (typeof mind.draw?.transform === 'function') {
      mind.drag.drawTransform = mind.draw.transform()
    }
  }
}

/**
 * 为导图实例挂载连续顺滑滚轮缩放与拖拽防跳动同步：
 * - 对数乘法缩放 + 帧率无关指数平滑，彻底消除传统滚轮一格一格硬跳；
 * - 每次缩放同步维护拖拽锚点 (sx, sy) 与节点拖拽偏移，拖动时滚轮缩放不乱跳；
 * - 同时包装 view.scaleInCenter，保证快捷键缩放（Ctrl+= / Ctrl+-）拖拽期间同样稳定。
 */
export function attachMindmapSmoothZoom(
  mind: MindmapSmoothZoomHost,
  options: MindmapSmoothZoomOptions,
): MindmapSmoothZoomController {
  const { minScale, maxScale, scheduleFrame, cancelFrame, onSettled } = options
  const now = options.now ?? (() => performance.now())

  let frameId: number | null = null
  let targetScale: number | null = null
  let lastFrameMs = 0
  let focalClientX = 0
  let focalClientY = 0
  let hasFocalPoint = false
  let detached = false

  const view = mind.view
  const originalScaleInCenter = typeof view?.scaleInCenter === 'function' ? view.scaleInCenter : null

  if (view && originalScaleInCenter) {
    view.scaleInCenter = function wrappedScaleInCenter(scale: number, cx?: number, cy?: number) {
      const prevScale = view.scale
      const prevX = view.x
      const prevY = view.y
      originalScaleInCenter.call(view, scale, cx, cy)
      syncDragStateAfterZoom(mind, prevScale, view.scale, view.x - prevX, view.y - prevY)
    }
  }

  const resolveFocalPos = (): { x: number; y: number } => {
    const isPanning = Boolean(
      mind.event?.isRightMousedown ||
        mind.event?.isMiddleMousedown ||
        (!mind.opt?.useLeftKeySelectionRightKeyDrag && mind.event?.isLeftMousedown),
    )
    const movePos = mind.event?.mousemovePos
    const clientX =
      isPanning && movePos && Number.isFinite(movePos.x) ? movePos.x : hasFocalPoint ? focalClientX : undefined
    const clientY =
      isPanning && movePos && Number.isFinite(movePos.y) ? movePos.y : hasFocalPoint ? focalClientY : undefined
    if (clientX !== undefined && clientY !== undefined && typeof mind.toPos === 'function') {
      return mind.toPos(clientX, clientY)
    }
    return {
      x: Number(mind.width || 0) / 2,
      y: Number(mind.height || 0) / 2,
    }
  }

  const applyScaleStep = (nextScale: number): void => {
    const prevScale = view.scale
    if (!(prevScale > 0) || !Number.isFinite(prevScale) || !Number.isFinite(nextScale)) return
    const { x: cx, y: cy } = resolveFocalPos()
    const prevX = view.x
    const prevY = view.y
    const ratio = 1 - nextScale / prevScale
    view.x += (cx - prevX) * ratio
    view.y += (cy - prevY) * ratio
    view.scale = nextScale
    view.transform?.()
    syncDragStateAfterZoom(mind, prevScale, view.scale, view.x - prevX, view.y - prevY)
    view.emitEvent?.('scale')
  }

  const cancel = (): void => {
    if (frameId !== null) {
      cancelFrame(frameId)
      frameId = null
    }
    targetScale = null
  }

  const tick = (frameTimeMs: number): void => {
    frameId = null
    if (detached || targetScale === null) return

    const currentScale = view.scale
    if (!(currentScale > 0) || !Number.isFinite(currentScale)) {
      cancel()
      return
    }

    const currentNow = Number.isFinite(frameTimeMs) && frameTimeMs > 0 ? frameTimeMs : now()
    const dtMs = clamp(currentNow - lastFrameMs, 1, MAX_FRAME_DT_MS)
    lastFrameMs = currentNow

    const currentLog = Math.log(currentScale)
    const targetLog = Math.log(targetScale)
    const diffLog = targetLog - currentLog

    if (Math.abs(diffLog) <= SNAP_LOG_EPSILON) {
      const finalScale = targetScale
      targetScale = null
      applyScaleStep(finalScale)
      onSettled?.()
      return
    }

    const alpha = 1 - Math.exp(-dtMs / SMOOTH_TAU_MS)
    const nextScale = clamp(Math.exp(currentLog + diffLog * alpha), minScale, maxScale)
    applyScaleStep(nextScale)

    if (!detached && targetScale !== null) {
      frameId = scheduleFrame(tick)
    }
  }

  return {
    handleWheel(event) {
      if (detached) return
      const deltaPx = normalizeWheelDeltaPx(event)
      if (!deltaPx) return

      if (typeof event.clientX === 'number' && typeof event.clientY === 'number') {
        focalClientX = event.clientX
        focalClientY = event.clientY
        hasFocalPoint = true
      }

      const currentScale = view.scale > 0 && Number.isFinite(view.scale) ? view.scale : 1
      const baseScale = frameId !== null && targetScale !== null ? targetScale : currentScale
      const factor = Math.exp(-deltaPx * ZOOM_SENSITIVITY)
      const nextTarget = clamp(baseScale * factor, minScale, maxScale)
      if (Math.abs(Math.log(nextTarget) - Math.log(currentScale)) <= SNAP_LOG_EPSILON) {
        return
      }

      targetScale = nextTarget
      if (frameId === null) {
        lastFrameMs = now()
        frameId = scheduleFrame(tick)
      }
    },

    isAnimating() {
      return frameId !== null
    },

    cancel,

    detach() {
      detached = true
      cancel()
      if (view && originalScaleInCenter) {
        view.scaleInCenter = originalScaleInCenter
      }
    },
  }
}
