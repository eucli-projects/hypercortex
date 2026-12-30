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

import type { FaceNoteChrome } from '../protocol'
import { DocumentFaceShell } from './DocumentFaceShell'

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
    title: '文档标题',
    fallbackTitle: '未命名',
    onTitleChange: vi.fn(),
    tags: ['架构'],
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

describe('DocumentFaceShell 文档类面通用壳', () => {
  it('阅读态渲染标题、标签、笔记动作与面专属插槽，不重复渲染跨面切换与新增面', () => {
    host = document.createElement('div')
    document.body.appendChild(host)
    const chrome = makeChrome()
    const scrollRef = React.createRef<HTMLDivElement>()
    chrome.bodyScrollRef = scrollRef
    const root = createRoot(host)
    activeRoot = root

    act(() => {
      root.render(
        React.createElement(
          DocumentFaceShell,
          {
            note: chrome,
            leftActions: React.createElement('button', { type: 'button', 'aria-label': '面左扩展' }, 'L'),
            rightActions: React.createElement('button', { type: 'button', 'aria-label': '面右扩展' }, 'R'),
          },
          React.createElement('div', { 'data-testid': 'doc-body' }, '正文内容'),
        ),
      )
    })

    expect(host.textContent).toContain('文档标题')
    expect(host.textContent).toContain('架构')
    expect(host.textContent).toContain('正文内容')
    expect(host.querySelector('button[aria-label="切换到编辑模式"]')).not.toBeNull()
    expect(host.querySelector('button[aria-label="面左扩展"]')).not.toBeNull()
    expect(host.querySelector('button[aria-label="面右扩展"]')).not.toBeNull()
    const favoriteBtn = host.querySelector<HTMLButtonElement>('button[aria-label="收藏到收藏夹"]')
    expect(favoriteBtn).not.toBeNull()
    act(() => {
      favoriteBtn!.click()
    })
    expect(chrome.onOpenFavorites).toHaveBeenCalledTimes(1)
    expect(host.querySelector('button[aria-label="更多操作"]')).not.toBeNull()
    expect(host.querySelector('button[aria-label="新增面"]')).toBeNull()
    expect(scrollRef.current).not.toBeNull()
  })

  it('编辑态支持修改标题、添加与删除标签，并在有未保存与冲突时展示对应入口', () => {
    host = document.createElement('div')
    document.body.appendChild(host)
    const chrome = makeChrome({
      editing: true,
      dirty: true,
      conflict: true,
      tagInput: '新标签',
    })
    const root = createRoot(host)
    activeRoot = root

    act(() => {
      root.render(
        React.createElement(
          DocumentFaceShell,
          { note: chrome },
          React.createElement('div', null, '编辑区'),
        ),
      )
    })

    const titleInput = host.querySelector<HTMLInputElement>('input[aria-label="编辑笔记标题"]')
    expect(titleInput).not.toBeNull()
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      setter.call(titleInput!, '改后标题')
      titleInput!.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(chrome.onTitleChange).toHaveBeenCalledWith('改后标题')

    const addTagBtn = host.querySelector<HTMLButtonElement>('button[aria-label="添加标签"]')
    act(() => {
      addTagBtn!.click()
    })
    expect(chrome.onAddTag).toHaveBeenCalledTimes(1)

    const removeTagBtn = host.querySelector<HTMLButtonElement>('button[aria-label="删除标签 架构"]')
    act(() => {
      removeTagBtn!.click()
    })
    expect(chrome.onRemoveTag).toHaveBeenCalledWith('架构')

    const conflictBtn = host.querySelector<HTMLButtonElement>('button[aria-label="外部改动冲突"]')
    expect(conflictBtn).not.toBeNull()
    act(() => {
      conflictBtn!.click()
    })
    expect(chrome.onOpenConflict).toHaveBeenCalledTimes(1)
  })

  it('预览场景未传入 note 契约时仅渲染纯正文，不显示工具栏与标题标签', () => {
    host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    activeRoot = root

    act(() => {
      root.render(
        React.createElement(
          DocumentFaceShell,
          { note: undefined },
          React.createElement('div', { 'data-testid': 'pure-body' }, '纯预览'),
        ),
      )
    })

    expect(host.querySelector('[data-testid="pure-body"]')).not.toBeNull()
    expect(host.querySelector('button[aria-label="保存笔记"]')).toBeNull()
    expect(host.textContent).toBe('纯预览')
  })
})
