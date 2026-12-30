// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import * as React from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'

vi.hoisted(() => {
  if (typeof window !== 'undefined' && typeof window.matchMedia !== 'function') {
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia
  }
})

import { ColorPresetProvider } from '../../ui/colorPresetContext'
import { getColorPreset } from '../../ui/colorPresets'
import type { FaceNoteChrome } from '../protocol'
import { MindmapFaceShell } from './MindmapFaceShell'

beforeAll(() => {
  ;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
})

let activeRoot: Root | null = null
let host: HTMLDivElement | null = null

afterEach(() => {
  if (activeRoot) {
    act(() => activeRoot!.unmount())
    activeRoot = null
  }
  host?.remove()
  host = null
})

function makeChrome(overrides?: Partial<FaceNoteChrome>): FaceNoteChrome {
  return {
    editing: false,
    saving: false,
    dirty: false,
    isDraft: false,
    packageAvailable: true,
    canFavorite: true,
    favorited: false,
    conflict: false,
    infoSidebarVisible: false,
    title: '任务结构图',
    fallbackTitle: '未命名',
    onTitleChange: vi.fn(),
    tags: [],
    tagInput: '',
    onTagInputChange: vi.fn(),
    onAddTag: vi.fn(),
    onRemoveTag: vi.fn(),
    onToggleMode: vi.fn(),
    onSave: vi.fn(),
    onSaveAllFaces: vi.fn(),
    onDiscard: vi.fn(),
    onOpenConflict: vi.fn(),
    onOpenVersionHistory: vi.fn(),
    onOpenLocalGraph: vi.fn(),
    onOpenFavorites: vi.fn(),
    onOpenMoreMenu: vi.fn(),
    onCopyNoteRef: vi.fn(),
    onToggleInfoSidebar: vi.fn(),
    ...overrides,
  }
}

describe('MindmapFaceShell 思维导图全幅内部顶栏壳', () => {
  it('阅读态无标签时收拢为紧凑单排顶栏，包含笔记动作与标题，不占多余标签行且不含跨面按钮', () => {
    host = document.createElement('div')
    document.body.appendChild(host)
    const chrome = makeChrome({ editing: false, tags: [] })
    const root = createRoot(host)
    activeRoot = root

    act(() => {
      root.render(
        React.createElement(
          MindmapFaceShell,
          { note: chrome, theme: 'default' },
          React.createElement('div', { 'data-testid': 'canvas-slot' }, '导图画布'),
        ),
      )
    })

    const header = host.querySelector('[data-mindmap-note-header="1"]')
    expect(header).not.toBeNull()
    expect(header?.textContent).toContain('任务结构图')
    expect(host.querySelector('[data-mindmap-tags-row="1"]')).toBeNull()
    expect(host.querySelector('button[aria-label="切换到编辑模式"]')).not.toBeNull()
    expect(host.querySelector('button[aria-label="更多操作"]')).not.toBeNull()
    expect(host.querySelector('button[aria-label="新增面"]')).toBeNull()
    expect(host.querySelector('[data-testid="canvas-slot"]')).not.toBeNull()
  })

  it('编辑态或有标签时展示第二排紧凑标签栏，支持编辑标题、增删标签与触发笔记操作', () => {
    host = document.createElement('div')
    document.body.appendChild(host)
    const chrome = makeChrome({
      editing: true,
      dirty: true,
      tags: ['规划'],
      tagInput: '导图',
    })
    const root = createRoot(host)
    activeRoot = root

    act(() => {
      root.render(
        React.createElement(
          MindmapFaceShell,
          { note: chrome, theme: 'dark' },
          React.createElement('div', { 'data-testid': 'canvas-slot' }, '暗色画布'),
        ),
      )
    })

    const header = host.querySelector('[data-mindmap-note-header="1"]')
    expect(header?.getAttribute('data-theme')).toBe('dark')
    expect(host.querySelector('[data-mindmap-tags-row="1"]')).not.toBeNull()

    const titleInput = host.querySelector<HTMLInputElement>('input[aria-label="编辑笔记标题"]')
    expect(titleInput).not.toBeNull()
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      setter.call(titleInput!, '新导图标题')
      titleInput!.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(chrome.onTitleChange).toHaveBeenCalledWith('新导图标题')

    act(() => {
      host!.querySelector<HTMLButtonElement>('button[aria-label="添加标签"]')!.click()
      host!.querySelector<HTMLButtonElement>('button[aria-label="删除标签 规划"]')!.click()
      host!.querySelector<HTMLButtonElement>('button[aria-label="收藏到收藏夹"]')!.click()
      host!.querySelector<HTMLButtonElement>('button[aria-label="更多操作"]')!.click()
    })
    expect(chrome.onAddTag).toHaveBeenCalledTimes(1)
    expect(chrome.onRemoveTag).toHaveBeenCalledWith('规划')
    expect(chrome.onOpenFavorites).toHaveBeenCalledTimes(1)
    expect(chrome.onOpenMoreMenu).toHaveBeenCalledTimes(1)
  })

  it('预览场景未传入 note 契约时仅渲染纯画布，不渲染内部顶栏', () => {
    host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    activeRoot = root

    act(() => {
      root.render(
        React.createElement(
          MindmapFaceShell,
          { note: undefined, theme: 'default' },
          React.createElement('div', { 'data-testid': 'pure-canvas' }, '纯导图'),
        ),
      )
    })

    expect(host.querySelector('[data-mindmap-note-header="1"]')).toBeNull()
    expect(host.querySelector('[data-testid="pure-canvas"]')).not.toBeNull()
  })

  it('顶部栏与壳体背景实时跟随应用颜色预设切换（含浅色预设与暗色衍生）', () => {
    host = document.createElement('div')
    document.body.appendChild(host)
    const chrome = makeChrome({ editing: false, tags: ['标签'] })
    const root = createRoot(host)
    activeRoot = root

    act(() => {
      root.render(
        React.createElement(
          ColorPresetProvider,
          { value: getColorPreset('claude-paper') },
          React.createElement(
            MindmapFaceShell,
            { note: chrome, theme: 'default' },
            React.createElement('div', null, '画布'),
          ),
        ),
      )
    })

    const headerClaude = host.querySelector<HTMLElement>('[data-mindmap-note-header="1"]')!
    expect(headerClaude.getAttribute('data-color-preset')).toBe('claude-paper')

    act(() => {
      root.render(
        React.createElement(
          ColorPresetProvider,
          { value: getColorPreset('gruvbox-walnut') },
          React.createElement(
            MindmapFaceShell,
            { note: chrome, theme: 'default' },
            React.createElement('div', null, '画布'),
          ),
        ),
      )
    })

    const headerGruvbox = host.querySelector<HTMLElement>('[data-mindmap-note-header="1"]')!
    expect(headerGruvbox.getAttribute('data-color-preset')).toBe('gruvbox-walnut')
    expect(headerGruvbox.getAttribute('data-theme')).toBe('default')

    act(() => {
      root.render(
        React.createElement(
          ColorPresetProvider,
          { value: getColorPreset('tokyo-day') },
          React.createElement(
            MindmapFaceShell,
            { note: chrome, theme: 'dark' },
            React.createElement('div', null, '暗色画布'),
          ),
        ),
      )
    })

    const headerTokyoDark = host.querySelector<HTMLElement>('[data-mindmap-note-header="1"]')!
    expect(headerTokyoDark.getAttribute('data-color-preset')).toBe('tokyo-day')
    expect(headerTokyoDark.getAttribute('data-theme')).toBe('dark')
  })
})
