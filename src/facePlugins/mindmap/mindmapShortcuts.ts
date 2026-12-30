import { isEditableTarget, shouldTriggerShortcut } from '../../shortcuts'
import type { FaceShortcutDeclaration } from '../protocol'
import type { MindMap } from './mindmapEngine'

/** 思维导图面声明式快捷键标识与默认键位（单一事实源）。 */
export const MINDMAP_SHORTCUT_INSERT_CHILD = 'insertChildNode'
export const MINDMAP_SHORTCUT_INSERT_SIBLING = 'insertSiblingNode'

export const MINDMAP_FACE_SHORTCUTS: readonly FaceShortcutDeclaration[] = [
  { id: MINDMAP_SHORTCUT_INSERT_CHILD, label: '创建下级节点', defaultChord: 'Tab' },
  { id: MINDMAP_SHORTCUT_INSERT_SIBLING, label: '创建同级节点', defaultChord: 'Enter' },
]

/** 导图库内置的创建节点写死键位：全部移除并统一改由面声明快捷键接管。 */
const OVERRIDDEN_BUILTIN_SHORTCUTS = ['Tab', 'Insert', 'Enter'] as const

const BLOCKING_OVERLAY_SELECTOR = '[role="dialog"], [role="alertdialog"], [role="menu"]'
const TARGET_OVERLAY_SELECTOR = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]'
const INTERACTIVE_CONTROL_SELECTOR =
  'input, textarea, select, button, a[href], [role="button"], [role="menuitem"], [contenteditable="true"], [role="textbox"]'
const NAVIGATION_ARROW_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'])

function isPlainNavigationArrowKey(event: KeyboardEvent): boolean {
  return (
    NAVIGATION_ARROW_KEYS.has(event.key) &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey &&
    !event.shiftKey
  )
}

export type MindmapShortcutGuardState = {
  readonly: boolean
  visible?: boolean
  contextMenuOpen: boolean
  containerEl: HTMLElement | null
  editNodeClassList?: readonly string[]
}

export type MindmapDeclaredCommand = 'INSERT_CHILD_NODE' | 'INSERT_NODE'

/** 移除导图库内置的建节点写死键位，确保改键/清空完全以面快捷键配置为准。 */
export function stripOverriddenMindmapShortcuts(mind: Pick<MindMap, 'keyCommand'>): void {
  const remove = mind.keyCommand?.removeShortcut
  if (typeof remove !== 'function') return
  for (const key of OVERRIDDEN_BUILTIN_SHORTCUTS) {
    remove.call(mind.keyCommand, key)
  }
}

function isElementVisible(el: Element): boolean {
  if (el.closest('[aria-hidden="true"], [hidden], .MuiModal-hidden')) return false
  if (el instanceof HTMLElement) {
    if (el.style.display === 'none' || el.style.visibility === 'hidden') return false
  }
  return true
}

function hasOpenBlockingOverlay(): boolean {
  if (typeof document === 'undefined') return false
  const overlays = document.querySelectorAll(BLOCKING_OVERLAY_SELECTOR)
  for (const overlay of Array.from(overlays)) {
    if (isElementVisible(overlay)) return true
  }
  return false
}

function isTargetInsideOverlay(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false
  return target.closest(TARGET_OVERLAY_SELECTOR) !== null
}

function isInteractiveControlTarget(target: EventTarget | null, containerEl: HTMLElement | null): boolean {
  if (!(target instanceof Element)) return false
  if (containerEl && target === containerEl) return false
  return target.closest(INTERACTIVE_CONTROL_SELECTOR) !== null
}

function isMindmapTextEditTarget(target: EventTarget | null, classList: readonly string[] | undefined): boolean {
  if (!(target instanceof Element) || !classList?.length) return false
  return classList.some(cls => target.classList.contains(cls))
}

function isTargetInCanvasOrBody(target: EventTarget | null, containerEl: HTMLElement | null): boolean {
  if (!target || target === document.body || target === window || target === document) return true
  if (containerEl && target instanceof Node && containerEl.contains(target)) return true
  return false
}

/**
 * 导图库内置键盘事件守卫（供 simple-mind-map 的 customCheckEnableShortcut 调用）：
 * - 画布可见且无弹窗/右键菜单遮罩时生效；
 * - 编辑态放行画布容器、document.body 及导图库自身节点文本编辑框内的导图快捷键；
 * - 阅读态仅放行无修饰符的方向键（上下左右浏览切换焦点），严格屏蔽所有编辑/删除/组合键。
 */
export function shouldEnableMindmapLibraryShortcut(event: KeyboardEvent, state: MindmapShortcutGuardState): boolean {
  if (state.visible === false || state.contextMenuOpen) return false
  if (state.readonly && !isPlainNavigationArrowKey(event)) return false
  if (hasOpenBlockingOverlay()) return false

  const target = event.target
  if (!state.readonly && isMindmapTextEditTarget(target, state.editNodeClassList)) return true
  if (isTargetInsideOverlay(target)) return false
  if (!isTargetInCanvasOrBody(target, state.containerEl)) return false
  if (isInteractiveControlTarget(target, state.containerEl)) return false
  return true
}

/**
 * 解析面声明快捷键应分发的导图命令（创建下级节点 / 创建同级节点）：
 * 节点文本编辑中、外部输入/交互控件、阅读态、隐藏态或弹窗遮罩下均不触发。
 */
export function resolveMindmapDeclaredShortcutCommand(
  event: KeyboardEvent,
  shortcuts: Record<string, string> | undefined,
  state: MindmapShortcutGuardState & { isTextEditing: boolean },
): MindmapDeclaredCommand | null {
  if (!shortcuts || state.readonly || state.visible === false || state.contextMenuOpen || state.isTextEditing) {
    return null
  }
  if (hasOpenBlockingOverlay()) return null

  const target = event.target
  if (isEditableTarget(target) || isTargetInsideOverlay(target)) return null
  if (!isTargetInCanvasOrBody(target, state.containerEl)) return null
  if (isInteractiveControlTarget(target, state.containerEl)) return null

  if (shouldTriggerShortcut(event, shortcuts[MINDMAP_SHORTCUT_INSERT_CHILD] || '')) {
    return 'INSERT_CHILD_NODE'
  }
  if (shouldTriggerShortcut(event, shortcuts[MINDMAP_SHORTCUT_INSERT_SIBLING] || '')) {
    return 'INSERT_NODE'
  }
  return null
}
