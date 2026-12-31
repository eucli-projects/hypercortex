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

import { DEFAULT_SHORTCUT_BINDINGS } from '../shortcuts'
import { setFaceDeclarations } from '../facePlugins'
import '../facePlugins'
import { RepoWorkspaceToolbar } from './RepoWorkspaceToolbar'

beforeAll(() => {
  ;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
  setFaceDeclarations([
    {
      kind: 'markdown',
      label: '文本',
      defaultFaceId: 'text',
      defaultFileName: 'text.md',
      capabilities: { editable: true, searchable: true, previewable: true, creatable: true, deletable: true },
      protocolVersion: 1,
      settings: [],
    },
    {
      kind: 'html',
      label: 'HTML',
      defaultFaceId: 'html',
      defaultFileName: 'html-view.html',
      capabilities: { editable: true, searchable: false, previewable: true, creatable: true, deletable: true },
      protocolVersion: 1,
      settings: [],
    },
    {
      kind: 'mindmap',
      label: '思维导图',
      defaultFaceId: 'mindmap',
      defaultFileName: 'mindmap.json',
      capabilities: { editable: true, searchable: true, previewable: true, creatable: true, deletable: true },
      protocolVersion: 1,
      settings: [],
    },
  ])
})

let activeRoot: Root | null = null
let host: HTMLDivElement | null = null
let leftSlot: HTMLDivElement | null = null
let rightSlot: HTMLDivElement | null = null

afterEach(() => {
  if (activeRoot) {
    act(() => activeRoot!.unmount())
    activeRoot = null
  }
  host?.remove()
  leftSlot?.remove()
  rightSlot?.remove()
  host = null
  leftSlot = null
  rightSlot = null
})

function renderToolbar(facePluginShortcuts?: Record<string, Record<string, string>>): void {
  host = document.createElement('div')
  leftSlot = document.createElement('div')
  rightSlot = document.createElement('div')
  document.body.appendChild(leftSlot)
  document.body.appendChild(rightSlot)
  document.body.appendChild(host)
  const root = createRoot(host)
  activeRoot = root
  const renderWithOpen = (open: boolean) =>
    React.createElement(RepoWorkspaceToolbar, {
      slots: { center: null, rightLeading: leftSlot, right: rightSlot },
      navigation: {
        backCount: 0,
        forwardCount: 0,
        modalOpen: false,
        page: 'note-detail',
        onBack: vi.fn(),
        onForward: vi.fn(),
        onGoTo: vi.fn(),
      },
      quickSearch: {
        gateway: {} as any,
        scope: 'library',
        open: false,
        allNotesLayout: 'list',
        favoritesDoc: null,
        onToggle: vi.fn(),
        onToggleAllNotesLayout: vi.fn(),
        onClose: vi.fn(),
        onOpenNote: vi.fn(),
        onOpenAsset: vi.fn(),
      },
      shortcutHints: {
        enabled: true,
        open,
        bindings: DEFAULT_SHORTCUT_BINDINGS,
        facePluginShortcuts,
        onToggle: vi.fn(),
        onClose: vi.fn(),
      },
    })
  act(() => {
    root.render(renderWithOpen(false))
  })
  act(() => {
    root.render(renderWithOpen(true))
  })
}

describe('RepoWorkspaceToolbar 快捷键提示浮层包含面快捷键', () => {
  it('展示生效中的思维导图面默认快捷键与改键后的快捷键，隐藏显式清空项', () => {
    renderToolbar({ mindmap: { insertChildNode: 'Ctrl+M', insertSiblingNode: '' } })
    const text = document.body.textContent || ''
    expect(text).toContain('思维导图')
    expect(text).toContain('创建下级节点')
    expect(text).toContain('Ctrl+M')
    expect(text).not.toContain('创建同级节点')
  })

  it('未覆盖时展示思维导图面声明的默认快捷键', () => {
    renderToolbar({})
    const text = document.body.textContent || ''
    expect(text).toContain('创建下级节点')
    expect(text).toContain('Tab')
    expect(text).toContain('创建同级节点')
    expect(text).toContain('Enter')
  })
})
