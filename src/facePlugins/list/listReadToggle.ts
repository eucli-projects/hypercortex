const READ_TOGGLE_IGNORED_SELECTOR =
  'button, a, input, textarea, select, [role="button"], [role="menuitem"], .hc-custom-scrollbar'

export type ReadToggleClickEventLike = {
  defaultPrevented?: boolean
  target: EventTarget | null
  ctrlKey?: boolean
  metaKey?: boolean
  altKey?: boolean
  shiftKey?: boolean
}

/** 命中交互控件或自定义滚动条时忽略整行阅读态展开/收起，避免双触发或误收起。 */
export function isReadToggleIgnoredTarget(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest(READ_TOGGLE_IGNORED_SELECTOR))
}

/** 判断当前窗口是否存在非空且未折叠的文本选区（用于保护阅读态划词复制）。 */
export function hasActiveTextSelection(
  win: Window | null = typeof window !== 'undefined' ? window : null,
): boolean {
  const selection = win?.getSelection?.()
  if (!selection || selection.isCollapsed) return false
  return selection.toString().trim().length > 0
}

/**
 * 阅读态空白与正文表面点击展开/收起统一守卫：
 * - 放行对条目顶部/边缘空白、序号与普通文本表面的单击（支持双向展开与收起）；
 * - 拦截交互按钮、链接、滚动条、修饰键点击及活跃划词选区，确保复制与按钮行为零冲突。
 */
export function shouldHandleReadToggleClick(
  event: ReadToggleClickEventLike,
  options?: { win?: Window | null },
): boolean {
  if (event.defaultPrevented) return false
  if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return false
  if (isReadToggleIgnoredTarget(event.target)) return false
  if (hasActiveTextSelection(options?.win)) return false
  return true
}
