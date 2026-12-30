// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'

import { isShortRightClick } from './mindmapContextMenu'
import {
  MINDMAP_SHORTCUT_INSERT_CHILD,
  MINDMAP_SHORTCUT_INSERT_SIBLING,
  resolveMindmapDeclaredShortcutCommand,
  shouldEnableMindmapLibraryShortcut,
} from './mindmapShortcuts'

describe('mindmapShortcuts 纯守卫逻辑', () => {
  it('resolveMindmapDeclaredShortcutCommand 在 window 派发的 Tab / Enter / Ctrl+M 上返回对应命令', () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    try {
      const shortcuts = {
        [MINDMAP_SHORTCUT_INSERT_CHILD]: 'Tab',
        [MINDMAP_SHORTCUT_INSERT_SIBLING]: 'Enter',
      }
      const tabEvent = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
      Object.defineProperty(tabEvent, 'target', { value: window })
      expect(
        resolveMindmapDeclaredShortcutCommand(tabEvent, shortcuts, {
          readonly: false,
          visible: true,
          contextMenuOpen: false,
          isTextEditing: false,
          containerEl: container,
        }),
      ).toBe('INSERT_CHILD_NODE')

      const customEvent = new KeyboardEvent('keydown', { key: 'm', ctrlKey: true, bubbles: true, cancelable: true })
      Object.defineProperty(customEvent, 'target', { value: document.body })
      expect(
        resolveMindmapDeclaredShortcutCommand(
          customEvent,
          { [MINDMAP_SHORTCUT_INSERT_CHILD]: 'Ctrl+M', [MINDMAP_SHORTCUT_INSERT_SIBLING]: '' },
          {
            readonly: false,
            visible: true,
            contextMenuOpen: false,
            isTextEditing: false,
            containerEl: container,
          },
        ),
      ).toBe('INSERT_CHILD_NODE')
    } finally {
      container.remove()
    }
  })

  it('shouldEnableMindmapLibraryShortcut 忽略 aria-hidden 或 display:none 的隐藏菜单，只拦截可见遮罩', () => {
    const container = document.createElement('div')
    const hiddenMenu = document.createElement('div')
    hiddenMenu.setAttribute('role', 'menu')
    hiddenMenu.setAttribute('aria-hidden', 'true')
    document.body.appendChild(container)
    document.body.appendChild(hiddenMenu)
    try {
      const event = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })
      Object.defineProperty(event, 'target', { value: document.body })
      expect(
        shouldEnableMindmapLibraryShortcut(event, {
          readonly: false,
          visible: true,
          contextMenuOpen: false,
          containerEl: container,
        }),
      ).toBe(true)

      hiddenMenu.removeAttribute('aria-hidden')
      expect(
        shouldEnableMindmapLibraryShortcut(event, {
          readonly: false,
          visible: true,
          contextMenuOpen: false,
          containerEl: container,
        }),
      ).toBe(false)
    } finally {
      hiddenMenu.remove()
      container.remove()
    }
  })

  it('只读态仅放行无修饰符的方向键导航，严格拦截编辑/删除/组合键及隐藏或遮罩状态', () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    try {
      const state = {
        readonly: true,
        visible: true,
        contextMenuOpen: false,
        containerEl: container,
      }

      for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) {
        const navEvent = new KeyboardEvent('keydown', { key, bubbles: true })
        Object.defineProperty(navEvent, 'target', { value: document.body })
        expect(shouldEnableMindmapLibraryShortcut(navEvent, state)).toBe(true)
      }

      for (const blocked of [
        { key: 'Delete' },
        { key: 'Backspace' },
        { key: 'Tab' },
        { key: 'Enter' },
        { key: 'z', ctrlKey: true },
        { key: 'a', ctrlKey: true },
        { key: 'ArrowRight', shiftKey: true },
        { key: 'ArrowLeft', ctrlKey: true },
      ]) {
        const event = new KeyboardEvent('keydown', { ...blocked, bubbles: true })
        Object.defineProperty(event, 'target', { value: document.body })
        expect(shouldEnableMindmapLibraryShortcut(event, state)).toBe(false)
      }

      const hiddenEvent = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })
      Object.defineProperty(hiddenEvent, 'target', { value: document.body })
      expect(shouldEnableMindmapLibraryShortcut(hiddenEvent, { ...state, visible: false })).toBe(false)

      const externalInput = document.createElement('input')
      document.body.appendChild(externalInput)
      const inputEvent = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })
      Object.defineProperty(inputEvent, 'target', { value: externalInput })
      expect(shouldEnableMindmapLibraryShortcut(inputEvent, state)).toBe(false)
      externalInput.remove()
    } finally {
      container.remove()
    }
  })

  it('isShortRightClick 区分原地短按右键与超过阈值的右键拖动', () => {
    expect(isShortRightClick(null, { x: 100, y: 100 })).toBe(true)
    expect(isShortRightClick({ x: 100, y: 100 }, { x: 103, y: 104 })).toBe(true)
    expect(isShortRightClick({ x: 100, y: 100 }, { x: 106, y: 100 })).toBe(false)
    expect(isShortRightClick({ x: 100, y: 100 }, { x: 104, y: 104 })).toBe(false)
  })
})
