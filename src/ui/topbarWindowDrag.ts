/**
 * 顶部栏原生窗口拖拽绑定：
 * 顶部栏通过 createPortal 接收来自其他 React 子树的槽位内容（左右现场工具栏、中段跨面入口）。
 * React 合成事件按组件树冒泡，会直接漏掉跨子树 Portal 挂载进来的空白区域；
 * 改由顶部栏 DOM 元素原生监听 pointerdown，既能覆盖所有物理落位在顶部栏内的空白区，
 * 又天然免疫挂到 document.body 的下拉菜单/弹窗浮层。
 */

const TOPBAR_INTERACTIVE_SELECTOR =
  'button, a, input, textarea, select, [role="button"], [role="menuitem"], [role="tab"], [contenteditable="true"], [data-window-controls="true"]'

export function isTopbarInteractiveTarget(target: EventTarget | null): boolean {
  const el =
    target instanceof Element
      ? target
      : target instanceof Node
        ? target.parentElement
        : null
  if (!el) return false
  return Boolean(el.closest(TOPBAR_INTERACTIVE_SELECTOR))
}

export function shouldStartTopbarWindowDrag(
  event: Pick<MouseEvent, 'button' | 'target'>,
  toolbarEl: HTMLElement,
): boolean {
  if (event.button !== 0) return false
  const target = event.target
  if (!(target instanceof Node) || !toolbarEl.contains(target)) return false
  if (isTopbarInteractiveTarget(target)) return false
  return true
}

export function bindTopbarWindowDrag(toolbarEl: HTMLElement, onStartDragging: () => void): () => void {
  const handlePointerDown = (event: PointerEvent) => {
    if (!shouldStartTopbarWindowDrag(event, toolbarEl)) return
    onStartDragging()
  }
  toolbarEl.addEventListener('pointerdown', handlePointerDown)
  return () => {
    toolbarEl.removeEventListener('pointerdown', handlePointerDown)
  }
}
