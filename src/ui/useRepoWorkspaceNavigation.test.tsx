// @vitest-environment jsdom
import * as React from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HyperCortexAppSettingsV1, HyperCortexIndexV1, HyperCortexRepoStateV1, NoteMeta } from '../core'
import type { AssetEntry } from '../assetTypes'
import type { FavoriteItemRef, HyperCortexFavoritesDocV1 } from '../favorites'
import type { HyperCortexGateway } from '../gateway'
import { DEFAULT_SHORTCUT_BINDINGS } from '../shortcuts'
import { createFavoritesNav, currentFavoritesFolderId } from './favoritesNavigator'
import { HyperCortexShellProvider, type HyperCortexShellValue } from './shellContext'
import { useRepoWorkspaceOrchestration, type RepoWorkspaceOrchestration } from './useRepoWorkspaceOrchestration'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.hoisted(() => {
  if (typeof window !== 'undefined' && typeof window.matchMedia !== 'function') {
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
})

let activeFakeGateway: HyperCortexGateway | null = null

vi.mock('../gateway', () => ({
  createRepoScopedGateway: () => {
    if (!activeFakeGateway) throw new Error('fake gateway not initialized')
    return activeFakeGateway
  },
}))

function makeNote(id: string, title: string): NoteMeta {
  return {
    id,
    title,
    description: '',
    dir: `Notes/2026-12/${id}`,
    createdAtMs: 1_700_000_000_000,
    updatedAtMs: 1_700_000_000_000,
  }
}

function makeAsset(assetId: string, ext: string, displayName: string): AssetEntry {
  const fileName = `${assetId}.${ext}`
  return {
    relPath: `Assets/${fileName}`,
    fileName,
    displayName,
    assetId,
    ext,
    kind: 'image',
    size: 1024,
    modifiedMs: 1_700_000_000_000,
  }
}

function makeRef(id: string, folderId: string, kind: FavoriteItemRef['kind'], targetId: string): FavoriteItemRef {
  return {
    id,
    folderId,
    kind,
    targetId,
    layout: { x: 0, y: 0, w: 2, h: 2 },
    createdAtMs: 1,
    updatedAtMs: 1,
  }
}

function createFixture() {
  const noteLeft1 = makeNote('n_left_1', '左侧笔记 1')
  const noteLeft2 = makeNote('n_left_2', '左侧笔记 2')
  const noteLeft3 = makeNote('n_left_3', '左侧笔记 3')
  const noteRight1 = makeNote('n_right_1', '右侧笔记 1')
  const noteRight2 = makeNote('n_right_2', '右侧笔记 2')
  const noteShared = makeNote('n_shared', '共享笔记')
  const assetRight1 = makeAsset('a_right_1', 'png', '右侧图片 1')

  const noteIndex: HyperCortexIndexV1 = {
    version: 1,
    notes: {
      [noteLeft1.id]: noteLeft1,
      [noteLeft2.id]: noteLeft2,
      [noteLeft3.id]: noteLeft3,
      [noteRight1.id]: noteRight1,
      [noteRight2.id]: noteRight2,
      [noteShared.id]: noteShared,
    },
  }

  const assetIndex = {
    version: 1,
    assets: {
      'a_right_1.png': {
        assetId: 'a_right_1',
        ext: 'png',
        path: 'Assets/a_right_1.png',
        fileName: 'a_right_1.png',
        displayName: '右侧图片 1',
        kind: 'image',
        size: 1024,
        modifiedMs: 1_700_000_000_000,
      },
    },
  }

  const favoritesDoc: HyperCortexFavoritesDocV1 = {
    version: 1,
    rootFolderId: 'root',
    folders: {
      root: { id: 'root', title: '', description: '', createdAtMs: 1, updatedAtMs: 1 },
      folderA: { id: 'folderA', title: '收藏夹 A', description: '', createdAtMs: 1, updatedAtMs: 1 },
      folderB: { id: 'folderB', title: '收藏夹 B', description: '', createdAtMs: 1, updatedAtMs: 1 },
    },
    refsByFolderId: {
      root: [
        makeRef('ref_fA', 'root', 'folder', 'folderA'),
        makeRef('ref_fB', 'root', 'folder', 'folderB'),
      ],
      folderA: [
        makeRef('ref_r1', 'folderA', 'note', noteRight1.id),
        makeRef('ref_a1', 'folderA', 'asset', 'a_right_1.png'),
        makeRef('ref_shared', 'folderA', 'note', noteShared.id),
      ],
      folderB: [
        makeRef('ref_r2', 'folderB', 'note', noteRight2.id),
      ],
    },
  }

  const repoState: HyperCortexRepoStateV1 = {
    version: 1,
    activeWorkspaceId: 'ws_1',
    currentFolderId: 'root',
    favoritesNav: createFavoritesNav(),
    workspaces: [
      {
        id: 'ws_1',
        title: '默认工作区',
        sidebarItems: [
          { type: 'tab', tabKey: `note:${noteLeft1.id}` },
          { type: 'tab', tabKey: `note:${noteLeft2.id}` },
          { type: 'tab', tabKey: `note:${noteLeft3.id}` },
          { type: 'tab', tabKey: `note:${noteShared.id}` },
        ],
        tabGroups: [],
        openTabKeys: [`note:${noteLeft1.id}`, `note:${noteLeft2.id}`, `note:${noteLeft3.id}`, `note:${noteShared.id}`],
        tabGroupByTabKey: {},
        activeTabKey: '',
      },
    ],
  }

  const toasts: string[] = []
  let savedFavoritesDoc = favoritesDoc
  let savedRepoState = repoState

  const gateway: any = {
    host: {
      toast: vi.fn(async (msg: string) => {
        toasts.push(msg)
      }),
      openVaultDir: vi.fn(async () => {}),
    },
    clipboard: {
      writeText: vi.fn(async () => {}),
    },
    repos: {
      activateRepo: vi.fn(async () => {}),
    },
    repoState: {
      ensureRepoState: vi.fn(async () => savedRepoState),
      saveRepoState: vi.fn(async (_scope: string, next: HyperCortexRepoStateV1) => {
        savedRepoState = next
      }),
    },
    favorites: {
      ensureFavorites: vi.fn(async () => savedFavoritesDoc),
      saveFavorites: vi.fn(async (_scope: string, next: HyperCortexFavoritesDocV1) => {
        savedFavoritesDoc = next
      }),
      applyFavoritesOps: vi.fn(async (_scope: string, _ops: any[]) => savedFavoritesDoc),
      createFolder: vi.fn(async () => savedFavoritesDoc),
      updateFolder: vi.fn(async () => savedFavoritesDoc),
      deleteFolder: vi.fn(async () => savedFavoritesDoc),
      addItem: vi.fn(async () => savedFavoritesDoc),
      removeItem: vi.fn(async () => savedFavoritesDoc),
      moveItem: vi.fn(async () => savedFavoritesDoc),
      reorderItems: vi.fn(async () => savedFavoritesDoc),
    },
    assets: {
      ensureAssetsIndex: vi.fn(async () => assetIndex),
      updateAssetMetadata: vi.fn(async () => {}),
      deleteAsset: vi.fn(async () => {}),
    },
    notes: {
      loadNoteIndex: vi.fn(async () => noteIndex),
      loadNoteManifest: vi.fn(async () => null),
      loadNoteFace: vi.fn(async () => ({ content: '' })),
    },
    changes: {
      revision: vi.fn(async () => 0),
      subscribeChanges: vi.fn(() => () => {}),
      subscribeReconnect: vi.fn(() => () => {}),
    },
    trash: {
      maybeAutoCleanupTrash: vi.fn(async () => null),
      moveNoteToTrash: vi.fn(async () => {}),
      permanentlyDeleteNoteDir: vi.fn(async () => {}),
      moveAssetToTrash: vi.fn(async () => {}),
      moveFolderToTrash: vi.fn(async () => {}),
    },
    refs: {},
    search: {},
    metadata: {},
    icons: {},
    access: {},
  }

  return {
    gateway: gateway as HyperCortexGateway,
    toasts,
    noteLeft1,
    noteLeft2,
    noteLeft3,
    noteRight1,
    noteRight2,
    noteShared,
    assetRight1,
  }
}

let currentOrchestration: RepoWorkspaceOrchestration | null = null

function OrchestrationHarness(props: {
  initialSettings?: Partial<HyperCortexAppSettingsV1>
  reposGateway: HyperCortexGateway
}) {
  const [appSettings, setAppSettings] = React.useState<HyperCortexAppSettingsV1>(() => ({
    version: 1,
    shortcuts: {
      ...DEFAULT_SHORTCUT_BINDINGS,
      selectPrevTab: 'Alt+ArrowUp',
      selectNextTab: 'Alt+ArrowDown',
      goBackPage: 'Alt+ArrowLeft',
    },
    pageDisplayModes: {
      home: 'page',
      index: 'page',
      attachments: 'page',
      'all-notes': 'page',
      graph: 'page',
      settings: 'page',
    },
    trashEnabled: true,
    ...props.initialSettings,
  }))

  const shellValue = React.useMemo<HyperCortexShellValue>(
    () => ({
      appSettings,
      patchAppSettings: patch => setAppSettings(prev => ({ ...prev, ...patch })),
      reposGateway: props.reposGateway,
      repos: [{ id: 'repo-1', title: '测试库' } as any],
      activeRepoId: 'repo-1',
      onRenameRepo: async () => {},
      onDeleteRepo: async () => {},
      refreshRepos: async () => {},
      dataDirStatus: null,
      refreshDataDirStatus: async () => {},
      pickDataDir: async () => null,
      importLegacyData: async () => null,
      toolbarSlots: { center: null, rightLeading: null, right: null },
      appCommands: {
        queue: [],
        enqueue: () => {},
        consume: () => {},
      },
    }),
    [appSettings, props.reposGateway],
  )

  return (
    <HyperCortexShellProvider value={shellValue}>
      <InnerCapture />
    </HyperCortexShellProvider>
  )
}

function InnerCapture() {
  currentOrchestration = useRepoWorkspaceOrchestration({ repoId: 'repo-1', visible: true })
  return null
}

async function flushMicrotasks() {
  for (let i = 0; i < 6; i += 1) {
    await act(async () => {
      await Promise.resolve()
    })
  }
}

describe('useRepoWorkspaceOrchestration 全局前进/后退与选中还原', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    currentOrchestration = null
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    activeFakeGateway = null
    currentOrchestration = null
  })

  async function mountFixture() {
    const fixture = createFixture()
    activeFakeGateway = fixture.gateway
    await act(async () => {
      root.render(<OrchestrationHarness reposGateway={fixture.gateway} />)
    })
    await flushMicrotasks()
    expect(currentOrchestration?.repoReady).toBe(true)
    return fixture
  }

  it('Bug 1：从右侧收藏夹打开未加入左侧标签栏的笔记与附件后，顶部栏后退/前进能完整往返且不报错、不污染左侧栏', async () => {
    const f = await mountFixture()
    const getO = () => currentOrchestration!

    // 进入右侧收藏夹 A，依次打开笔记与附件（均不加入左侧标签栏），再切去全局关系图。
    await act(async () => {
      getO().handleFavoritesSidebarNavigate('folderA')
    })
    await act(async () => {
      getO().handleOpenNote(f.noteRight1, undefined, 'favorites')
    })
    await act(async () => {
      getO().handleOpenAssetTab(f.assetRight1, 'favorites')
    })
    await act(async () => {
      getO().navigatePage('graph')
    })

    expect(getO().openTabKeys).not.toContain(`note:${f.noteRight1.id}`)
    expect(getO().openTabKeys).not.toContain('asset:a_right_1.png')
    expect(getO().navStackSizes).toEqual({ back: 3, forward: 0 })

    // 后退 1：精准回到右侧附件 a_right_1.png
    await act(async () => {
      await getO().goBackPage()
    })
    expect(getO().page).toBe('asset-detail')
    expect(getO().activeTabKey).toBe('asset:a_right_1.png')
    expect(getO().detailSelectionSource).toBe('favorites')
    expect(currentFavoritesFolderId(getO().favoritesNav)).toBe('folderA')
    expect(getO().openTabKeys).not.toContain('asset:a_right_1.png')

    // 后退 2：精准回到右侧笔记 n_right_1
    await act(async () => {
      await getO().goBackPage()
    })
    expect(getO().page).toBe('note-detail')
    expect(getO().activeNoteId).toBe(f.noteRight1.id)
    expect(getO().activeTabKey).toBe(`note:${f.noteRight1.id}`)
    expect(getO().detailSelectionSource).toBe('favorites')
    expect(currentFavoritesFolderId(getO().favoritesNav)).toBe('folderA')
    expect(getO().openTabKeys).not.toContain(`note:${f.noteRight1.id}`)

    // 后退 3：回到主页
    await act(async () => {
      await getO().goBackPage()
    })
    expect(getO().page).toBe('home')
    expect(getO().navStackSizes).toEqual({ back: 0, forward: 3 })

    // 连续前进回附件与全局关系图
    await act(async () => {
      await getO().goForwardPage()
    })
    expect(getO().page).toBe('note-detail')
    expect(getO().activeNoteId).toBe(f.noteRight1.id)
    expect(getO().detailSelectionSource).toBe('favorites')

    await act(async () => {
      await getO().goForwardPage()
    })
    expect(getO().page).toBe('asset-detail')
    expect(getO().activeTabKey).toBe('asset:a_right_1.png')
    expect(getO().detailSelectionSource).toBe('favorites')

    await act(async () => {
      await getO().goForwardPage()
    })
    expect(getO().page).toBe('graph')
    expect(f.toasts).toEqual([])
  })

  it('Bug 2：共享条目从右侧打开后切换右侧目录或切走再后退，选中态不会错跳回左侧并精准还原原右侧收藏夹', async () => {
    const f = await mountFixture()
    const getO = () => currentOrchestration!

    // 进入 folderA，点击同时存在于左侧标签栏的共享笔记 n_shared
    await act(async () => {
      getO().handleFavoritesSidebarNavigate('folderA')
    })
    await act(async () => {
      getO().handleOpenNote(f.noteShared, undefined, 'favorites')
    })
    expect(getO().detailSelectionSource).toBe('favorites')
    expect(getO().resolvedSelectionSource).toBe('favorites')

    // 仅在右侧侧边栏翻看 folderB（没打开新笔记）：左侧绝不抢亮！
    await act(async () => {
      getO().handleFavoritesSidebarNavigate('folderB')
    })
    expect(getO().detailSelectionSource).toBe('favorites')
    expect(getO().resolvedSelectionSource).toBe('favorites')

    // 切去主页，再点击顶部栏后退：应回到共享笔记、选中归属右侧且右侧栏还原到 folderA！
    await act(async () => {
      getO().navigatePage('home')
    })
    await act(async () => {
      await getO().goBackPage()
    })
    expect(getO().page).toBe('note-detail')
    expect(getO().activeNoteId).toBe(f.noteShared.id)
    expect(getO().detailSelectionSource).toBe('favorites')
    expect(getO().resolvedSelectionSource).toBe('favorites')
    expect(currentFavoritesFolderId(getO().favoritesNav)).toBe('folderA')
  })

  it('Bug 3：使用快捷键在左侧标签栏和右侧收藏夹栏连续切换条目，轨迹完整记入全局历史', async () => {
    const f = await mountFixture()
    const getO = () => currentOrchestration!

    // 1. 左侧标签栏连续快捷键向下切换：n_left_1 -> n_left_2 -> n_left_3
    await act(async () => {
      getO().handleOpenNote(f.noteLeft1, undefined, 'tabs')
    })
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true, cancelable: true }))
    })
    expect(getO().activeNoteId).toBe(f.noteLeft2.id)
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true, cancelable: true }))
    })
    expect(getO().activeNoteId).toBe(f.noteLeft3.id)

    // 顶部栏后退应依次回到 n_left_2、n_left_1（均归属左侧）
    await act(async () => {
      await getO().goBackPage()
    })
    expect(getO().activeNoteId).toBe(f.noteLeft2.id)
    expect(getO().detailSelectionSource).toBe('tabs')

    await act(async () => {
      await getO().goBackPage()
    })
    expect(getO().activeNoteId).toBe(f.noteLeft1.id)
    expect(getO().detailSelectionSource).toBe('tabs')

    // 2. 右侧收藏夹栏连续快捷键向下切换：n_right_1 -> a_right_1.png -> n_shared
    await act(async () => {
      getO().handleFavoritesSidebarNavigate('folderA')
    })
    await act(async () => {
      getO().handleOpenNote(f.noteRight1, undefined, 'favorites')
    })
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true, cancelable: true }))
    })
    expect(getO().page).toBe('asset-detail')
    expect(getO().activeTabKey).toBe('asset:a_right_1.png')
    expect(getO().detailSelectionSource).toBe('favorites')

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true, cancelable: true }))
    })
    expect(getO().page).toBe('note-detail')
    expect(getO().activeNoteId).toBe(f.noteShared.id)
    expect(getO().detailSelectionSource).toBe('favorites')

    // 顶部栏后退应依次回到右侧附件 a_right_1.png、右侧笔记 n_right_1
    await act(async () => {
      await getO().goBackPage()
    })
    expect(getO().page).toBe('asset-detail')
    expect(getO().activeTabKey).toBe('asset:a_right_1.png')
    expect(getO().detailSelectionSource).toBe('favorites')
    expect(currentFavoritesFolderId(getO().favoritesNav)).toBe('folderA')

    await act(async () => {
      await getO().goBackPage()
    })
    expect(getO().page).toBe('note-detail')
    expect(getO().activeNoteId).toBe(f.noteRight1.id)
    expect(getO().detailSelectionSource).toBe('favorites')
    expect(currentFavoritesFolderId(getO().favoritesNav)).toBe('folderA')
  })

  it('失效条目实时清理：关闭左侧标签、删除笔记或删除收藏夹后，按钮可用数始终与实际可达状态一致', async () => {
    const f = await mountFixture()
    const getO = () => currentOrchestration!

    // 场景 A：主页 -> 左侧打开 n_left_1 -> 切去主页 -> 关闭左侧所有标签 -> 不留伪可回退项
    await act(async () => {
      getO().handleOpenNote(f.noteLeft1, undefined, 'tabs')
    })
    expect(getO().navStackSizes.back).toBe(1)

    // 关闭左侧的 n_left_1：自动回退到 n_left_2（不记录历史），历史中只剩 home
    await act(async () => {
      getO().closeTabKeysDirect([`note:${f.noteLeft1.id}`])
    })
    expect(getO().navStackSizes).toEqual({ back: 1, forward: 0 })

    // 场景 B：从右侧 folderA 打开 n_right_1 -> 切去 graph -> 删除 n_right_1 本体 -> 历史实时清理 n_right_1
    await act(async () => {
      getO().handleFavoritesSidebarNavigate('folderA')
    })
    await act(async () => {
      getO().handleOpenNote(f.noteRight1, undefined, 'favorites')
    })
    await act(async () => {
      getO().navigatePage('graph')
    })
    const backBeforeDelete = getO().navStackSizes.back
    await act(async () => {
      await getO().handleDeleteNote({ note: f.noteRight1, mode: 'trash' })
    })
    expect(getO().navStackSizes.back).toBe(backBeforeDelete - 1)

    // 每一步按 navStackSizes.back 计数执行后退，绝不会弹出「没有上一页了」
    const expectedSteps = getO().navStackSizes.back
    for (let i = 0; i < expectedSteps; i += 1) {
      await act(async () => {
        await getO().goBackPage()
      })
    }
    expect(getO().navStackSizes.back).toBe(0)
    expect(f.toasts).not.toContain('没有上一页了')
  })

  it('右侧新建草稿笔记并保存转正后，全局历史与右侧选中态无缝衔接', async () => {
    const f = await mountFixture()
    const getO = () => currentOrchestration!

    await act(async () => {
      getO().handleFavoritesSidebarNavigate('folderA')
    })
    await act(async () => {
      getO().handleCreateDraftNoteInFolder('folderA')
    })
    const draftId = getO().activeNoteId
    expect(draftId.startsWith('draft_')).toBe(true)
    expect(getO().detailSelectionSource).toBe('favorites')
    expect(getO().navStackSizes.back).toBe(1) // 来自 home

    // 模拟草稿保存转正为真实笔记
    const promoted = makeNote('n_promoted_1', '已保存的右侧草稿')
    await act(async () => {
      getO().handleNoteSessionSaved({ originalId: draftId, meta: promoted })
    })
    expect(getO().activeNoteId).toBe(promoted.id)
    expect(getO().activeTabKey).toBe(`note:${promoted.id}`)
    expect(getO().detailSelectionSource).toBe('favorites')

    // 切去全局关系图再后退，精准还原已转正的真实笔记和右侧 folderA
    await act(async () => {
      getO().navigatePage('graph')
    })
    await act(async () => {
      await getO().goBackPage()
    })
    expect(getO().page).toBe('note-detail')
    expect(getO().activeNoteId).toBe(promoted.id)
    expect(getO().activeTabKey).toBe(`note:${promoted.id}`)
    expect(getO().detailSelectionSource).toBe('favorites')
    expect(currentFavoritesFolderId(getO().favoritesNav)).toBe('folderA')
    expect(getO().openTabKeys).not.toContain(`note:${promoted.id}`)
    expect(f.toasts).not.toContain('没有上一页了')
  })

  it('右侧打开的条目所属收藏夹被删除后，只要笔记本体仍在，顶部栏后退/前进仍能正常往返且不污染左侧栏', async () => {
    const f = await mountFixture()
    const getO = () => currentOrchestration!

    await act(async () => {
      getO().handleFavoritesSidebarNavigate('folderA')
    })
    await act(async () => {
      getO().handleOpenNote(f.noteRight1, undefined, 'favorites')
    })
    await act(async () => {
      getO().navigatePage('graph')
    })

    // 删除 folderA 收藏夹实体（笔记 n_right_1 本体仍在索引中）
    await act(async () => {
      getO().handleDeleteFolderEntity('folderA')
    })
    await flushMicrotasks()

    expect(getO().navStackSizes.back).toBe(2) // [home, n_right_1(favorites)]

    await act(async () => {
      await getO().goBackPage()
    })
    expect(getO().page).toBe('note-detail')
    expect(getO().activeNoteId).toBe(f.noteRight1.id)
    expect(getO().openNoteTabs.some(tab => tab.id === f.noteRight1.id)).toBe(true)
    expect(getO().openTabKeys).not.toContain(`note:${f.noteRight1.id}`)
    expect(f.toasts).not.toContain('没有上一页了')
  })

  it('工作区切换后，右侧打开过的笔记与附件（即使会话被工作区重置）仍可完整往返并补齐渲染会话', async () => {
    const f = await mountFixture()
    const getO = () => currentOrchestration!

    await act(async () => {
      getO().handleFavoritesSidebarNavigate('folderA')
    })
    await act(async () => {
      getO().handleOpenNote(f.noteRight1, undefined, 'favorites')
    })
    await act(async () => {
      getO().handleOpenAssetTab(f.assetRight1, 'favorites')
    })
    await act(async () => {
      getO().navigatePage('home')
    })

    // 新建并切换到空工作区（会重置 openNoteIds / openAssetTabs / openTabKeys）
    await act(async () => {
      getO().handleCreateWorkspace('新工作区')
    })
    expect(getO().openTabKeys).toEqual([])
    expect(getO().openNoteTabs).toEqual([])
    expect(getO().openAssetTabs).toEqual([])
    expect(getO().navStackSizes.back).toBe(3) // [home, n_right_1, a_right_1]

    // 后退回到附件详情：自动补齐 openAssetTabs 以便渲染，且不污染新工作区左侧标签栏
    await act(async () => {
      await getO().goBackPage()
    })
    expect(getO().page).toBe('asset-detail')
    expect(getO().activeTabKey).toBe('asset:a_right_1.png')
    expect(getO().openAssetTabs.some(a => a.assetId === 'a_right_1')).toBe(true)
    expect(getO().openTabKeys).toEqual([])
    expect(getO().detailSelectionSource).toBe('favorites')
    expect(currentFavoritesFolderId(getO().favoritesNav)).toBe('folderA')

    // 继续后退回到笔记详情：自动补齐 openNoteTabs 以便渲染
    await act(async () => {
      await getO().goBackPage()
    })
    expect(getO().page).toBe('note-detail')
    expect(getO().activeNoteId).toBe(f.noteRight1.id)
    expect(getO().openNoteTabs.some(tab => tab.id === f.noteRight1.id)).toBe(true)
    expect(getO().openTabKeys).toEqual([])
    expect(getO().detailSelectionSource).toBe('favorites')
    expect(currentFavoritesFolderId(getO().favoritesNav)).toBe('folderA')
    expect(f.toasts).not.toContain('没有上一页了')
  })

  it('点击笔记详情「收藏于」标签原地切换归属后不造假历史步，离开再后退精准回到该收藏夹', async () => {
    const f = await mountFixture()
    const getO = () => currentOrchestration!

    await act(async () => {
      getO().handleOpenNote(f.noteShared, undefined, 'tabs')
    })
    expect(getO().navStackSizes.back).toBe(1) // [home]

    await act(async () => {
      getO().handleRevealNoteInFavorites('folderA')
    })
    expect(getO().detailSelectionSource).toBe('favorites')
    expect(currentFavoritesFolderId(getO().favoritesNav)).toBe('folderA')
    expect(getO().navStackSizes.back).toBe(1) // 原地更新归属，不新增假步

    await act(async () => {
      getO().handleFavoritesSidebarNavigate('folderB')
    })
    await act(async () => {
      getO().navigatePage('graph')
    })
    await act(async () => {
      await getO().goBackPage()
    })
    expect(getO().page).toBe('note-detail')
    expect(getO().activeNoteId).toBe(f.noteShared.id)
    expect(getO().detailSelectionSource).toBe('favorites')
    expect(currentFavoritesFolderId(getO().favoritesNav)).toBe('folderA')
  })

  it('独立页被切换为模态窗模式后实时从历史栈除名，不残留可点击的失效记录', async () => {
    const f = await mountFixture()
    const getO = () => currentOrchestration!

    await act(async () => {
      getO().navigatePage('all-notes')
    })
    expect(getO().page).toBe('all-notes')
    expect(getO().navStackSizes.back).toBe(1)

    // 把当前停留的 all-notes 改为模态窗：切回 home，同时折叠历史栈顶的 home，backCount 立即归零
    await act(async () => {
      getO().handlePageDisplayModeChange('all-notes', 'modal')
    })
    expect(getO().page).toBe('home')
    expect(getO().navStackSizes).toEqual({ back: 0, forward: 0 })
    expect(f.toasts).toEqual([])
  })
})
