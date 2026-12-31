// @vitest-environment jsdom
import * as React from 'react'
import { createPortal } from 'react-dom'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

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
import { createBrowserDownloadsAdapter, createDownloadsStore } from '../downloads'
import type { FaceDeclaration } from '../shared/faceDeclarations'
import { useHyperCortexShell } from './shellContext'
import { RepoWorkspaceToolbar } from './RepoWorkspaceToolbar'
import { NoteDetailFaceBar } from './note-detail/NoteDetailFaceBar'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const DECLARATIONS: FaceDeclaration[] = [
  {
    protocolVersion: 1,
    kind: 'markdown',
    label: '文本',
    defaultFaceId: 'text',
    defaultFileName: 'text.md',
    capabilities: { editable: true, searchable: true, previewable: true, creatable: true, deletable: true },
    settings: [],
  },
  {
    protocolVersion: 1,
    kind: 'html',
    label: 'HTML',
    defaultFaceId: 'html',
    defaultFileName: 'html-view.html',
    capabilities: { editable: true, searchable: false, previewable: true, creatable: true, deletable: true },
    settings: [],
  },
  {
    protocolVersion: 1,
    kind: 'mindmap',
    label: '思维导图',
    defaultFaceId: 'mindmap',
    defaultFileName: 'mindmap.json',
    capabilities: { editable: true, searchable: true, previewable: true, creatable: true, deletable: true },
    settings: [],
  },
]

vi.mock('./RepoWorkspace', () => ({
  RepoWorkspace: function MockRepoWorkspace() {
    const shell = useHyperCortexShell()
    return (
      <div data-testid="mock-workspace">
        <RepoWorkspaceToolbar
          slots={shell.toolbarSlots}
          navigation={{
            backCount: 0,
            forwardCount: 0,
            modalOpen: false,
            page: 'note-detail',
            onBack: () => {},
            onForward: () => {},
            onGoTo: () => {},
          }}
          quickSearch={{
            gateway: shell.reposGateway,
            scope: 'library',
            open: false,
            allNotesLayout: 'list',
            favoritesDoc: null,
            onToggle: () => {},
            onToggleAllNotesLayout: () => {},
            onClose: () => {},
            onOpenNote: () => {},
            onOpenAsset: () => {},
          }}
          shortcutHints={{
            enabled: false,
            open: false,
            bindings: DEFAULT_SHORTCUT_BINDINGS,
            onToggle: () => {},
            onClose: () => {},
          }}
        />
        {shell.toolbarSlots.center
          ? createPortal(
              <NoteDetailFaceBar
                face="mindmap"
                faces={['text', 'mindmap']}
                faceManifests={{
                  text: {
                    id: 'text',
                    kind: 'markdown',
                    title: '文本',
                    file: 'text.md',
                    settings: {},
                    capabilities: DECLARATIONS[0].capabilities,
                    createdAtMs: 1,
                    updatedAtMs: 1,
                  },
                  mindmap: {
                    id: 'mindmap',
                    kind: 'mindmap',
                    title: '思维导图',
                    file: 'mindmap.json',
                    settings: {},
                    capabilities: DECLARATIONS[2].capabilities,
                    createdAtMs: 1,
                    updatedAtMs: 1,
                  },
                }}
                creatableFaceDeclarations={DECLARATIONS}
                onSelectFace={() => {}}
                onCopyFaceRef={() => {}}
                onAddFace={() => {}}
                availableWidthOverride={600}
              />,
              shell.toolbarSlots.center,
            )
          : null}
      </div>
    )
  },
}))

let HyperCortexApp: typeof import('./App').HyperCortexApp

beforeAll(async () => {
  if (typeof window.matchMedia !== 'function') {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: (query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }),
    })
  }
  ;({ HyperCortexApp } = await import('./App'))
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

function firePointerDown(el: Element, button = 0): void {
  const evt = new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button })
  el.dispatchEvent(evt)
}

async function flush() {
  for (let i = 0; i < 6; i += 1) {
    await act(async () => {
      await Promise.resolve()
    })
  }
}

describe('HyperCortexApp 顶部栏挂载跨面入口后窗口拖拽回归保护', () => {
  it('在已挂载跨面入口的顶部栏空白区按下左键必须触发窗口拖拽，点击交互按钮与弹出菜单不得误触发', async () => {
    const startDragging = vi.fn(async () => {})
    const gateway = {
      metadata: {
        tryLoadMetadata: vi.fn(async () => ({ version: 1, activeRepoId: 'repo-1' })),
        ensureMetadata: vi.fn(async () => ({ version: 1, activeRepoId: 'repo-1' })),
        saveMetadata: vi.fn(async () => {}),
      },
      repos: {
        listRepos: vi.fn(async () => [{ id: 'repo-1', title: '主知识库' }]),
        createRepo: vi.fn(),
        renameRepo: vi.fn(),
        deleteRepo: vi.fn(),
      },
      notes: {
        listFacePlugins: vi.fn(async () => DECLARATIONS),
      },
      host: {
        toast: vi.fn(async () => {}),
        startDragging,
        getDataDirStatus: vi.fn(async () => null),
        pickDataDir: vi.fn(async () => null),
        importLegacyData: vi.fn(async () => null),
      },
      clipboard: {
        writeText: vi.fn(async () => {}),
      },
      downloads: createDownloadsStore({ adapter: createBrowserDownloadsAdapter() }),
      access: {},
    }

    host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    activeRoot = root

    await act(async () => {
      root.render(React.createElement(HyperCortexApp, { gateway: gateway as any }))
    })
    await flush()

    const header = host.querySelector('header')!
    const faceBar = header.querySelector('[data-note-face-bar="1"]')!
    const faceBarWrapper = faceBar.parentElement!
    expect(faceBar).not.toBeNull()

    // 1. 点击跨面入口外层空白包裹区（旧实现因 React Portal 跨子树冒泡直接失效！）
    firePointerDown(faceBarWrapper, 0)
    expect(startDragging).toHaveBeenCalledTimes(1)

    // 2. 点击顶部栏自身空白区域
    const toolbar = header.querySelector('.MuiToolbar-root')!
    firePointerDown(toolbar, 0)
    expect(startDragging).toHaveBeenCalledTimes(2)

    // 3. 点击跨面切换按钮、新增面按钮、右侧图标按钮：严禁触发拖拽
    firePointerDown(header.querySelector('[data-face-tab="mindmap"]')!, 0)
    firePointerDown(header.querySelector('button[aria-label="新增面"]')!, 0)
    const backBtn = header.querySelector('button[aria-label="后退"]')!
    const forwardBtn = header.querySelector('button[aria-label="前进"]')!
    const downloadsBtn = header.querySelector('button[aria-label="下载记录"]')!
    const favoritesBtn = header.querySelector('button[aria-label="收藏夹"]')!
    expect(backBtn.compareDocumentPosition(forwardBtn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(forwardBtn.compareDocumentPosition(downloadsBtn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(downloadsBtn.compareDocumentPosition(favoritesBtn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    firePointerDown(backBtn, 0)
    firePointerDown(forwardBtn, 0)
    firePointerDown(favoritesBtn, 0)
    firePointerDown(header.querySelector('button[aria-label="设置"]')!, 0)
    firePointerDown(downloadsBtn, 0)
    expect(startDragging).toHaveBeenCalledTimes(2)

    // 4. 点开新增面下拉菜单，在 document.body 浮层菜单项上按下：严禁触发拖拽
    act(() => {
      header.querySelector<HTMLButtonElement>('button[aria-label="新增面"]')!.click()
    })
    const htmlMenuItem = document.body.querySelector('[data-add-face-kind="html"]')!
    expect(htmlMenuItem).not.toBeNull()
    firePointerDown(htmlMenuItem, 0)
    expect(startDragging).toHaveBeenCalledTimes(2)

    // 5. 右键点击顶栏空白区：严禁触发拖拽
    firePointerDown(faceBarWrapper, 2)
    expect(startDragging).toHaveBeenCalledTimes(2)
  })
})
