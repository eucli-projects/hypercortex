/** 宿主 faceViewState 中用于保存思维导图视角的唯一键名。 */
export const MINDMAP_VIEWPORT_STATE_KEY = 'mindmapViewport'

const VIEWPORT_EPSILON = 1e-4

export type MindmapViewportSnapshot = {
  scale: number
  x: number
  y: number
  canvasWidth: number
  canvasHeight: number
  sourceId?: number
}

export type MindmapViewportHost = {
  width?: number
  height?: number
  view: {
    scale: number
    x: number
    y: number
    sx: number
    sy: number
    transform?: () => void
    emitEvent?: (type: 'scale' | 'translate') => void
  }
}

export type MindmapInitialViewData = {
  state: {
    scale: number
    x: number
    y: number
    sx: number
    sy: number
  }
  transform: {
    origin: [number, number]
    scale: number
    translate: [number, number]
  }
}

/** 从宿主共享的 faceViewState 中读取并校验思维导图视角快照；缺失或非法时返回 null。 */
export function readMindmapViewportState(viewState: Record<string, unknown> | undefined): MindmapViewportSnapshot | null {
  const raw = viewState?.[MINDMAP_VIEWPORT_STATE_KEY]
  if (!raw || typeof raw !== 'object') return null
  const rec = raw as Record<string, unknown>
  const scale = Number(rec.scale)
  const x = Number(rec.x)
  const y = Number(rec.y)
  const canvasWidth = Number(rec.canvasWidth ?? 0)
  const canvasHeight = Number(rec.canvasHeight ?? 0)
  if (!(scale > 0) || !Number.isFinite(scale) || !Number.isFinite(x) || !Number.isFinite(y)) return null
  if (!Number.isFinite(canvasWidth) || canvasWidth < 0 || !Number.isFinite(canvasHeight) || canvasHeight < 0) {
    return null
  }
  const sourceId = typeof rec.sourceId === 'number' && Number.isFinite(rec.sourceId) ? rec.sourceId : undefined
  return { scale, x, y, canvasWidth, canvasHeight, sourceId }
}

/**
 * 将历史视角换算到新画布尺寸下：
 * 阅读态与编辑态因标题栏高度差异导致画布容器宽高变化时，simple-mind-map 会把根节点重新居中到新宽高一半处；
 * 通过补偿 ((oldSize - newSize) / 2) * (scale - 1)，可保证画面相对画布中心零漂移。
 */
export function resolveViewportForCanvas(
  snapshot: MindmapViewportSnapshot,
  canvasWidth: number,
  canvasHeight: number,
): { scale: number; x: number; y: number } {
  const dx =
    snapshot.canvasWidth > 0 && canvasWidth > 0 ? ((snapshot.canvasWidth - canvasWidth) / 2) * (snapshot.scale - 1) : 0
  const dy =
    snapshot.canvasHeight > 0 && canvasHeight > 0
      ? ((snapshot.canvasHeight - canvasHeight) / 2) * (snapshot.scale - 1)
      : 0
  return {
    scale: snapshot.scale,
    x: snapshot.x + dx,
    y: snapshot.y + dy,
  }
}

/** 构造传给 MindMap 构造选项的初始 viewData，实现切换阅读/编辑态首帧零闪烁还原。 */
export function buildMindmapInitialViewData(
  snapshot: MindmapViewportSnapshot,
  canvasWidth: number,
  canvasHeight: number,
): MindmapInitialViewData {
  const resolved = resolveViewportForCanvas(snapshot, canvasWidth, canvasHeight)
  return {
    state: {
      scale: resolved.scale,
      x: resolved.x,
      y: resolved.y,
      sx: resolved.x,
      sy: resolved.y,
    },
    transform: {
      origin: [0, 0],
      scale: resolved.scale,
      translate: [resolved.x, resolved.y],
    },
  }
}

/** 采集导图当前实时视角快照。 */
export function captureMindmapViewport(
  mind: MindmapViewportHost | null | undefined,
  sourceId?: number,
): MindmapViewportSnapshot | null {
  const view = mind?.view
  if (!view) return null
  const scale = Number(view.scale)
  const x = Number(view.x)
  const y = Number(view.y)
  if (!(scale > 0) || !Number.isFinite(scale) || !Number.isFinite(x) || !Number.isFinite(y)) return null
  const canvasWidth = Number(mind?.width ?? 0)
  const canvasHeight = Number(mind?.height ?? 0)
  return {
    scale,
    x,
    y,
    canvasWidth: Number.isFinite(canvasWidth) && canvasWidth > 0 ? canvasWidth : 0,
    canvasHeight: Number.isFinite(canvasHeight) && canvasHeight > 0 ? canvasHeight : 0,
    sourceId,
  }
}

/** 将视角快照直接应用到已初始化的导图实例，同步拖拽起点锚点 (sx, sy) 并通知视图刷新。 */
export function applyMindmapViewport(mind: MindmapViewportHost, snapshot: MindmapViewportSnapshot): number {
  const resolved = resolveViewportForCanvas(snapshot, Number(mind.width ?? 0), Number(mind.height ?? 0))
  mind.view.scale = resolved.scale
  mind.view.x = resolved.x
  mind.view.y = resolved.y
  mind.view.sx = resolved.x
  mind.view.sy = resolved.y
  mind.view.transform?.()
  mind.view.emitEvent?.('scale')
  return resolved.scale
}

/** 判断两份视角快照在数值上是否等价，用于避免重复写回宿主 viewState。 */
export function areMindmapViewportsEquivalent(
  a: MindmapViewportSnapshot | null | undefined,
  b: MindmapViewportSnapshot | null | undefined,
): boolean {
  if (!a || !b) return false
  return (
    Math.abs(a.scale - b.scale) <= VIEWPORT_EPSILON &&
    Math.abs(a.x - b.x) <= VIEWPORT_EPSILON &&
    Math.abs(a.y - b.y) <= VIEWPORT_EPSILON &&
    Math.abs(a.canvasWidth - b.canvasWidth) <= VIEWPORT_EPSILON &&
    Math.abs(a.canvasHeight - b.canvasHeight) <= VIEWPORT_EPSILON
  )
}
