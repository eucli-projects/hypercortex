/**
 * 思维导图画布拖拽与框选交互策略（阅读态与编辑态统一）：
 * - 左键拖空白处：拖动画布（编辑态左键拖非根节点仍由 Drag 插件拖节点）；
 * - 右键拖空白处：通过 mousemove 桥接继续支持拖动画布；
 * - 框选多选：严格收敛为仅 Ctrl / Cmd + 左键触发，彻底避免普通右键拖动误画出选框。
 */

export type MindmapMouseEventLike = {
  ctrlKey?: boolean
  metaKey?: boolean
  button?: number
  which?: number
  preventDefault?: () => void
}

export type MindmapDragStateLike = {
  isLeftMousedown?: boolean
  isRightMousedown?: boolean
  isMiddleMousedown?: boolean
}

export type MindmapDragPolicyHost = {
  on: (event: string, handler: (...args: any[]) => void) => void
  off: (event: string, handler: (...args: any[]) => void) => void
  event?: {
    emit?: (event: string, ...args: unknown[]) => void
  }
  select?: {
    onMousedown?: (event: MouseEvent) => void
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

  return () => {
    mind.off('mousemove', handleRightDragMove)
    if (guardedSelectMousedown && origSelectMousedown) {
      mind.off('mousedown', guardedSelectMousedown)
      mind.on('mousedown', origSelectMousedown)
    }
  }
}
