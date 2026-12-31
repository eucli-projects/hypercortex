/**
 * 思维导图画布拖拽与框选交互策略（阅读态与编辑态统一）：
 * - 左键拖空白处：拖动画布（编辑态左键拖非根节点仍由 Drag 插件拖节点）；
 * - 右键拖空白处：通过 mousemove 桥接继续支持拖动画布；
 * - 框选多选：严格收敛为仅 Ctrl / Cmd + 左键触发，彻底避免普通右键拖动误画出选框；
 * - 拖动画布保持当前节点选中态不丢失，仅在空白处真实短点（位移 <= 5px）时清空选中态。
 */

const CANVAS_DRAG_THRESHOLD_PX = 5

export type MindmapMouseEventLike = {
  ctrlKey?: boolean
  metaKey?: boolean
  button?: number
  which?: number
  clientX?: number
  clientY?: number
  preventDefault?: () => void
}

export type MindmapDragStateLike = {
  isLeftMousedown?: boolean
  isRightMousedown?: boolean
  isMiddleMousedown?: boolean
}

export type MindmapDragPolicyHost = {
  el?: HTMLElement | null
  on: (event: string, handler: (...args: any[]) => void) => void
  off: (event: string, handler: (...args: any[]) => void) => void
  event?: {
    emit?: (event: string, ...args: unknown[]) => void
  }
  select?: {
    onMousedown?: (event: MouseEvent) => void
  }
  view?: {
    firstDrag?: boolean
  }
  renderer?: {
    activeNodeList?: Array<{ group?: { node?: Node | null } }>
    clearActiveNodeList?: () => void
    clearActiveNodeListOnDrawClick?: (event: MindmapMouseEventLike, eventType?: string) => void
  }
}

/** 仅允许 Ctrl / Cmd + 左键启动框选，拒绝普通左键、普通右键、Ctrl+右键与中键。 */
export function shouldStartMindmapBoxSelect(event: MindmapMouseEventLike): boolean {
  if (!event.ctrlKey && !event.metaKey) return false
  if (typeof event.button === 'number') return event.button === 0
  return event.which === 1
}

/** 挂载统一的右键拖画布桥接与 Ctrl+左键框选守卫，返回对称清理函数。 */
export function attachMindmapDragAndSelectPolicy(mind: MindmapDragPolicyHost): () => void {
  const select = mind.select
  const origSelectMousedown = typeof select?.onMousedown === 'function' ? select.onMousedown : null
  let guardedSelectMousedown: ((event: MouseEvent) => void) | null = null

  if (select && origSelectMousedown) {
    mind.off('mousedown', origSelectMousedown)
    guardedSelectMousedown = (event: MouseEvent) => {
      if (!shouldStartMindmapBoxSelect(event)) return
      origSelectMousedown.call(select, event)
    }
    mind.on('mousedown', guardedSelectMousedown)
  }

  const handleRightDragMove = (event: MindmapMouseEventLike, state?: MindmapDragStateLike) => {
    if (!state?.isRightMousedown || state.isLeftMousedown || state.isMiddleMousedown) return
    if (event?.ctrlKey || event?.metaKey) return
    event.preventDefault?.()
    mind.event?.emit?.('drag', event, state)
  }
  mind.on('mousemove', handleRightDragMove)

  let mousedownPos: { x: number; y: number } | null = null
  let exceededDragThreshold = false

  const isBeyondClickThreshold = (event?: MindmapMouseEventLike): boolean => {
    if (!mousedownPos || !event || typeof event.clientX !== 'number' || typeof event.clientY !== 'number') {
      return false
    }
    return Math.hypot(event.clientX - mousedownPos.x, event.clientY - mousedownPos.y) > CANVAS_DRAG_THRESHOLD_PX
  }

  const handleMousedownForSelection = (event?: MindmapMouseEventLike) => {
    exceededDragThreshold = false
    if (event && typeof event.clientX === 'number' && typeof event.clientY === 'number') {
      mousedownPos = { x: event.clientX, y: event.clientY }
    } else {
      mousedownPos = null
    }
    // View.js 在首次 drag 时会借 firstDrag 标记清除激活节点；
    // 在按下阶段置为 false，使拖动画布浏览期间始终保留当前选中节点。
    if (mind.view) {
      mind.view.firstDrag = false
    }
  }
  const handleDragForSelection = (event?: MindmapMouseEventLike) => {
    // simple-mind-map 鼠标按下后移动 1px 即发 drag；仅位移超过点击阈值（或无坐标事件）才记为真实拖拽，
    // 避免单击空白处时手部 1~2px 微抖导致无法取消选中。
    if (!event || typeof event.clientX !== 'number' || typeof event.clientY !== 'number' || !mousedownPos) {
      exceededDragThreshold = true
      return
    }
    if (isBeyondClickThreshold(event)) {
      exceededDragThreshold = true
    }
  }
  mind.on('mousedown', handleMousedownForSelection)
  mind.on('drag', handleDragForSelection)

  const renderer = mind.renderer
  const hadOwnClearOnDrawClick = Boolean(
    renderer && Object.prototype.hasOwnProperty.call(renderer, 'clearActiveNodeListOnDrawClick'),
  )
  const origClearOnDrawClick =
    typeof renderer?.clearActiveNodeListOnDrawClick === 'function' ? renderer.clearActiveNodeListOnDrawClick : null

  if (renderer && origClearOnDrawClick) {
    renderer.clearActiveNodeListOnDrawClick = (event: MindmapMouseEventLike, eventType?: string) => {
      if (exceededDragThreshold || isBeyondClickThreshold(event)) return
      origClearOnDrawClick.call(renderer, event, eventType)
    }
  }

  // 多选节点后右键点击其中任意已选节点时，阻止 MindMapNode.js 将多选坍缩为单选。
  let suppressClearActiveListOnce = false
  const containerEl = mind.el ?? null
  const hadOwnClearActiveNodeList = Boolean(
    renderer && Object.prototype.hasOwnProperty.call(renderer, 'clearActiveNodeList'),
  )
  const origClearActiveNodeList =
    typeof renderer?.clearActiveNodeList === 'function' ? renderer.clearActiveNodeList : null

  if (renderer && origClearActiveNodeList) {
    renderer.clearActiveNodeList = () => {
      if (suppressClearActiveListOnce) {
        suppressClearActiveListOnce = false
        return
      }
      origClearActiveNodeList.call(renderer)
    }
  }

  const handleContextMenuCapture = (event: Event) => {
    suppressClearActiveListOnce = false
    const activeList = renderer?.activeNodeList
    if (!Array.isArray(activeList) || activeList.length <= 1) return
    const target = event.target
    if (!(target instanceof Node)) return
    if (activeList.some(item => item?.group?.node?.contains?.(target))) {
      suppressClearActiveListOnce = true
    }
  }

  const resetContextMenuSuppress = () => {
    suppressClearActiveListOnce = false
  }

  containerEl?.addEventListener('contextmenu', handleContextMenuCapture, true)
  mind.on('mousedown', resetContextMenuSuppress)
  mind.on('draw_click', resetContextMenuSuppress)
  mind.on('node_click', resetContextMenuSuppress)
  mind.on('node_contextmenu', resetContextMenuSuppress)

  return () => {
    containerEl?.removeEventListener('contextmenu', handleContextMenuCapture, true)
    mind.off('mousedown', resetContextMenuSuppress)
    mind.off('draw_click', resetContextMenuSuppress)
    mind.off('node_click', resetContextMenuSuppress)
    mind.off('node_contextmenu', resetContextMenuSuppress)
    mind.off('mousemove', handleRightDragMove)
    mind.off('mousedown', handleMousedownForSelection)
    mind.off('drag', handleDragForSelection)
    if (renderer && origClearActiveNodeList) {
      if (hadOwnClearActiveNodeList) renderer.clearActiveNodeList = origClearActiveNodeList
      else delete renderer.clearActiveNodeList
    }
    if (renderer && origClearOnDrawClick) {
      if (hadOwnClearOnDrawClick) renderer.clearActiveNodeListOnDrawClick = origClearOnDrawClick
      else delete renderer.clearActiveNodeListOnDrawClick
    }
    if (guardedSelectMousedown && origSelectMousedown) {
      mind.off('mousedown', guardedSelectMousedown)
      mind.on('mousedown', origSelectMousedown)
    }
  }
}
