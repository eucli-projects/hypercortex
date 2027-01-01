// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'

import { isReadToggleIgnoredTarget, shouldHandleReadToggleClick } from './listReadToggle'

describe('listReadToggle 阅读态全表面点击展开/收起判定守卫', () => {
  it('命中按钮、链接、输入控件、菜单项或自定义滚动条时忽略整行切换', () => {
    const root = document.createElement('div')
    root.innerHTML = `
      <div class="hc-list-sub-row">
        <div class="hc-list-sub-index">1</div>
        <div class="hc-list-read-text">内容</div>
        <button type="button"><svg></svg></button>
        <a href="#top"><span>链接</span></a>
        <div class="hc-custom-scrollbar"><div class="hc-custom-scrollbar-thumb"></div></div>
        <div role="button"><span>伪按钮</span></div>
      </div>
    `

    expect(isReadToggleIgnoredTarget(root.querySelector('.hc-list-sub-row'))).toBe(false)
    expect(isReadToggleIgnoredTarget(root.querySelector('.hc-list-sub-index'))).toBe(false)
    expect(isReadToggleIgnoredTarget(root.querySelector('.hc-list-read-text'))).toBe(false)

    expect(isReadToggleIgnoredTarget(root.querySelector('button'))).toBe(true)
    expect(isReadToggleIgnoredTarget(root.querySelector('svg'))).toBe(true)
    expect(isReadToggleIgnoredTarget(root.querySelector('a span'))).toBe(true)
    expect(isReadToggleIgnoredTarget(root.querySelector('.hc-custom-scrollbar'))).toBe(true)
    expect(isReadToggleIgnoredTarget(root.querySelector('.hc-custom-scrollbar-thumb'))).toBe(true)
    expect(isReadToggleIgnoredTarget(root.querySelector('[role="button"] span'))).toBe(true)
  })

  it('拦截 defaultPrevented 与交互控件目标，放行条目任意非控件表面点击', () => {
    const surface = document.createElement('div')
    const button = document.createElement('button')

    expect(shouldHandleReadToggleClick({ target: surface })).toBe(true)
    expect(shouldHandleReadToggleClick({ target: surface, shiftKey: true })).toBe(true)
    expect(shouldHandleReadToggleClick({ target: surface, defaultPrevented: true })).toBe(false)
    expect(shouldHandleReadToggleClick({ target: button })).toBe(false)
  })
})
