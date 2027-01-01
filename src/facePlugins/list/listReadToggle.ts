const READ_TOGGLE_IGNORED_SELECTOR =
  'button, a, input, textarea, select, [role="button"], [role="menuitem"], .hc-custom-scrollbar'

export type ReadToggleClickEventLike = {
  defaultPrevented?: boolean
  target: EventTarget | null
  shiftKey?: boolean
}

/** 命中交互控件或自定义滚动条时忽略整行阅读态展开/收起，避免双触发或误收起。 */
export function isReadToggleIgnoredTarget(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest(READ_TOGGLE_IGNORED_SELECTOR))
}

/**
 * 阅读态全表面点击展开/收起统一守卫：
 * - 阅读态下列表文字禁止选中，点击条目内任意非控件区域均可直接双向展开与收起；
 * - 仅拦截交互按钮、链接、输入控件与自定义滚动条，避免冲突或双触发。
 */
export function shouldHandleReadToggleClick(event: ReadToggleClickEventLike): boolean {
  if (event.defaultPrevented) return false
  if (isReadToggleIgnoredTarget(event.target)) return false
  return true
}
