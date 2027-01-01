// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'

import {
  hasActiveTextSelection,
  isReadToggleIgnoredTarget,
  shouldHandleReadToggleClick,
} from './listReadToggle'

describe('listReadToggle 阅读态点击展开/收起判定守卫', () => {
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

  it('仅当存在非空且未折叠的文本选区时判定为正在划词选择', () => {
    const collapsedWin = {
      getSelection: () => ({ isCollapsed: true, toString: () => '不应算选中' }),
    } as unknown as Window
    const whitespaceWin = {
      getSelection: () => ({ isCollapsed: false, toString: () => '   \n\t ' }),
    } as unknown as Window
    const selectedWin = {
      getSelection: () => ({ isCollapsed: false, toString: () => '已选文本' }),
    } as unknown as Window

    expect(hasActiveTextSelection(null)).toBe(false)
    expect(hasActiveTextSelection(collapsedWin)).toBe(false)
    expect(hasActiveTextSelection(whitespaceWin)).toBe(false)
    expect(hasActiveTextSelection(selectedWin)).toBe(true)
  })

  it('综合拦截 defaultPrevented、修饰键点击、忽略目标与活跃文本选区，放行普通空白/正文单击', () => {
    const surface = document.createElement('div')
    const button = document.createElement('button')
    const noSelectionWin = {
      getSelection: () => ({ isCollapsed: true, toString: () => '' }),
    } as unknown as Window
    const activeSelectionWin = {
      getSelection: () => ({ isCollapsed: false, toString: () => '复制片段' }),
    } as unknown as Window

    expect(shouldHandleReadToggleClick({ target: surface }, { win: noSelectionWin })).toBe(true)
    expect(shouldHandleReadToggleClick({ target: surface, defaultPrevented: true }, { win: noSelectionWin })).toBe(false)
    expect(shouldHandleReadToggleClick({ target: surface, shiftKey: true }, { win: noSelectionWin })).toBe(false)
    expect(shouldHandleReadToggleClick({ target: surface, ctrlKey: true }, { win: noSelectionWin })).toBe(false)
    expect(shouldHandleReadToggleClick({ target: surface, metaKey: true }, { win: noSelectionWin })).toBe(false)
    expect(shouldHandleReadToggleClick({ target: surface, altKey: true }, { win: noSelectionWin })).toBe(false)
    expect(shouldHandleReadToggleClick({ target: button }, { win: noSelectionWin })).toBe(false)
    expect(shouldHandleReadToggleClick({ target: surface }, { win: activeSelectionWin })).toBe(false)
  })
})
