// @vitest-environment jsdom
import * as React from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.hoisted(() => {
  ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  if (typeof window !== 'undefined' && !window.matchMedia) {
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

import type { AssetEntry } from '../assetTypes'
import type { NoteMeta } from '../core'
import {
  collectRefsForTarget,
  deleteFolder,
  getRefsByFolderId,
  removeRefsByIds,
  type FavoriteFolder,
  type FavoriteItemRef,
  type HyperCortexFavoritesDocV1,
} from '../favorites'
import { buildFavoriteFolderView } from './favoritesSidebarModel'
import {
  createFavoritesNav,
  currentFavoritesFolderId,
  goBackFavoritesNav,
  goForwardFavoritesNav,
  navigateFavoritesNav,
} from './favoritesNavigator'
import { FavoritesSidebarPanel } from './FavoritesSidebarPanel'
import { FavoritesTreePickerDialog } from './FavoritesTreePickerDialog'
import { useFavoritesBatchActions } from './useFavoritesBatchActions'
import { WorkspaceDndProvider } from './workspaceDnd'

function folder(id: string, title: string): FavoriteFolder {
  return { id, title, description: '', createdAtMs: 1, updatedAtMs: 1 }
}

function makeRef(id: string, folderId: string, kind: FavoriteItemRef['kind'], targetId: string): FavoriteItemRef {
  return { id, folderId, kind, targetId, layout: { x: 0, y: 0, w: 2, h: 2 }, createdAtMs: 1, updatedAtMs: 1 }
}

function makeNote(id: string, title: string): NoteMeta {
  return { id, dir: `notes/${id}`, title, description: '', createdAtMs: 1, updatedAtMs: 1 }
}

function makeAsset(assetId: string, ext: string, displayName: string): AssetEntry {
  return {
    assetId,
    ext,
    kind: 'image',
    mime: 'image/png',
    size: 128,
    fileName: `${displayName}.${ext}`,
    displayName,
    relPath: `assets/${assetId}.${ext}`,
    createdAtMs: 1,
    updatedAtMs: 1,
    modifiedMs: 1,
  }
}

function createFixture() {
  const doc: HyperCortexFavoritesDocV1 = {
    version: 1,
    rootFolderId: 'root',
    folders: {
      root: folder('root', ''),
      fA: folder('fA', '收藏夹A'),
      fA1: folder('fA1', '子夹A1'),
      fB: folder('fB', '收藏夹B'),
    },
    refsByFolderId: {
      root: [
        makeRef('r-fA', 'root', 'folder', 'fA'),
        makeRef('r-fB', 'root', 'folder', 'fB'),
        makeRef('r-n1', 'root', 'note', 'note-1'),
        makeRef('r-a1', 'root', 'asset', 'asset-1.png'),
      ],
      fA: [makeRef('r-fA1', 'fA', 'folder', 'fA1')],
      fA1: [],
      fB: [makeRef('r-b-n1', 'fB', 'note', 'note-1')],
    },
  }
  const noteIndex: Record<string, NoteMeta> = {
    'note-1': makeNote('note-1', '测试笔记一'),
  }
  const assetIndex: Record<string, AssetEntry> = {
    'asset-1.png': makeAsset('asset-1', 'png', '示例图片'),
  }
  return { doc, noteIndex, assetIndex }
}

type HarnessSpies = {
  onToggleCollapsed: ReturnType<typeof vi.fn>
  onOpenNote: ReturnType<typeof vi.fn>
  onOpenAsset: ReturnType<typeof vi.fn>
  onToast: ReturnType<typeof vi.fn>
  onDeleteNoteEntity: ReturnType<typeof vi.fn>
  onDeleteAssetEntity: ReturnType<typeof vi.fn>
  onDeleteFolderEntityAsync: ReturnType<typeof vi.fn>
  getDoc: () => HyperCortexFavoritesDocV1
}

function MultiSelectHarness(props: {
  initialDoc: HyperCortexFavoritesDocV1
  noteIndex: Record<string, NoteMeta>
  assetIndex: Record<string, AssetEntry>
  collapsed?: boolean
  spies: HarnessSpies
  onDocRef: (doc: HyperCortexFavoritesDocV1) => void
}): React.ReactNode {
  const { initialDoc, noteIndex, assetIndex, collapsed = false, spies, onDocRef } = props
  const [doc, setDocState] = React.useState(initialDoc)
  const docRef = React.useRef(doc)
  const setDoc = React.useCallback(
    (next: HyperCortexFavoritesDocV1) => {
      docRef.current = next
      onDocRef(next)
      setDocState(next)
    },
    [onDocRef],
  )
  const [nav, setNav] = React.useState(() => createFavoritesNav())
  const currentId = currentFavoritesFolderId(nav)
  const folderView = React.useMemo(
    () => buildFavoriteFolderView({ doc, folderId: currentId, assetIndex }),
    [doc, currentId, assetIndex],
  )

  const deleteFolderEntityAsync = React.useCallback(
    async (folderId: string) => {
      spies.onDeleteFolderEntityAsync(folderId)
      const latest = docRef.current
      const inbound = collectRefsForTarget(latest, 'folder', folderId)
      const next = deleteFolder(removeRefsByIds(latest, inbound.map(r => r.id)), folderId)
      if (!next) return false
      setDoc(next)
      return true
    },
    [setDoc, spies],
  )

  const batchActions = useFavoritesBatchActions({
    doc,
    docRef,
    onDocChange: setDoc,
    toast: spies.onToast,
    trashEnabled: true,
    noteIndex,
    assetLookup: folderView.lookup,
    onDeleteFolderEntityAsync: deleteFolderEntityAsync,
    onDeleteNoteEntity: spies.onDeleteNoteEntity,
    onDeleteAssetEntity: spies.onDeleteAssetEntity,
  })

  return (
    <WorkspaceDndProvider>
      <FavoritesSidebarPanel
        panelWidth={collapsed ? 48 : 260}
        mode="manual"
        collapsed={collapsed}
        doc={doc}
        nav={nav}
        folderView={folderView}
        noteIndex={noteIndex}
        onNavigate={folderId => setNav(prev => navigateFavoritesNav(prev, folderId, doc))}
        onBack={() => setNav(prev => goBackFavoritesNav(prev, doc))}
        onForward={() => setNav(prev => goForwardFavoritesNav(prev, doc))}
        onToggleCollapsed={spies.onToggleCollapsed}
        onToggleMode={() => {}}
        onOpenNote={spies.onOpenNote}
        onOpenAsset={spies.onOpenAsset}
        onBatchContextMenu={batchActions.openBatchMenu}
        onBatchFavorite={batchActions.openBatchFavorite}
        onBatchMove={batchActions.openBatchMove}
        onBatchRemoveRefs={batchActions.openBatchRemoveRefs}
        onBatchDeleteEntities={batchActions.openBatchDeleteEntities}
      />
      {batchActions.node}
    </WorkspaceDndProvider>
  )
}

let activeRoot: Root | null = null

afterEach(() => {
  if (activeRoot) {
    act(() => activeRoot!.unmount())
    activeRoot = null
  }
  document.body.innerHTML = ''
})

async function renderHarness(opts?: { collapsed?: boolean }) {
  const fixture = createFixture()
  let latestDoc = fixture.doc
  const spies: HarnessSpies = {
    onToggleCollapsed: vi.fn(),
    onOpenNote: vi.fn(),
    onOpenAsset: vi.fn(),
    onToast: vi.fn(),
    onDeleteNoteEntity: vi.fn(async () => true),
    onDeleteAssetEntity: vi.fn(async () => true),
    onDeleteFolderEntityAsync: vi.fn(),
    getDoc: () => latestDoc,
  }
  const container = document.createElement('div')
  document.body.appendChild(container)
  activeRoot = createRoot(container)
  await act(async () => {
    activeRoot!.render(
      React.createElement(MultiSelectHarness, {
        initialDoc: fixture.doc,
        noteIndex: fixture.noteIndex,
        assetIndex: fixture.assetIndex,
        collapsed: opts?.collapsed,
        spies,
        onDocRef: next => {
          latestDoc = next
        },
      }),
    )
  })
  return { spies, fixture }
}

async function openOverflowAndClick(label: string): Promise<void> {
  const btn = document.querySelector<HTMLButtonElement>('button[aria-label="更多操作"]')
  if (!btn) throw new Error('未找到更多操作按钮')
  await act(async () => {
    btn.click()
  })
  const item = Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]')).find(
    el => el.textContent?.trim() === label,
  )
  if (!item) throw new Error(`更多操作菜单中未找到项：${label}`)
  await act(async () => {
    item.click()
  })
}

function findRowByTitle(title: string): HTMLElement {
  const row = Array.from(document.querySelectorAll<HTMLElement>('[role="button"]')).find(
    el => el.textContent?.includes(title),
  )
  if (!row) throw new Error(`未找到行：${title}`)
  return row
}

async function clickButtonByText(text: string): Promise<void> {
  const btn = Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find(
    el => el.textContent?.trim() === text,
  )
  if (!btn) throw new Error(`未找到按钮：${text}`)
  await act(async () => {
    btn.click()
  })
}

async function clickDialogButtonByText(text: string): Promise<void> {
  const dialog = document.querySelector('[role="dialog"]')
  if (!dialog) throw new Error('未找到弹窗')
  const btn = Array.from(dialog.querySelectorAll<HTMLButtonElement>('button')).find(
    el => el.textContent?.trim() === text,
  )
  if (!btn) throw new Error(`弹窗内未找到按钮：${text}`)
  await act(async () => {
    btn.click()
  })
}

async function clickMenuItemByText(text: string): Promise<void> {
  const item = Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]')).find(
    el => el.textContent?.trim() === text,
  )
  if (!item) throw new Error(`未找到菜单项：${text}`)
  await act(async () => {
    item.click()
  })
}

describe('FavoritesSidebarPanel 多选模式与批量操作', () => {
  it('点点点菜单可进入和退出多选；收起态进入多选会自动展开侧边栏', async () => {
    const { spies } = await renderHarness({ collapsed: true })
    await openOverflowAndClick('多选')
    expect(spies.onToggleCollapsed).toHaveBeenCalledTimes(1)
  })

  it('进入多选后显示操作栏与勾选框，点击条目切换勾选而不打开/导航，点文件夹进入按钮可切换目录并清空勾选', async () => {
    const { spies } = await renderHarness()
    await openOverflowAndClick('多选')

    expect(document.body.textContent).toContain('已选 0 / 4')
    expect(document.querySelectorAll('input[type="checkbox"]').length).toBe(5) // 1 全选 + 4 条目

    // 点击收藏夹、笔记、附件行：只切换勾选，不打开不跳转
    await act(async () => {
      findRowByTitle('收藏夹A').click()
      findRowByTitle('测试笔记一').click()
      findRowByTitle('示例图片').click()
    })
    expect(spies.onOpenNote).not.toHaveBeenCalled()
    expect(spies.onOpenAsset).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('已选 3 / 4')

    // 点击全选复选框：全选 -> 再点一次清空
    const selectAll = document.querySelector<HTMLInputElement>('input[aria-label="全选"]')
    expect(selectAll).not.toBeNull()
    await act(async () => {
      selectAll!.click()
    })
    expect(document.body.textContent).toContain('已选 4 / 4')
    await act(async () => {
      selectAll!.click()
    })
    expect(document.body.textContent).toContain('已选 0 / 4')

    // 勾选一条后再点收藏夹A右侧进入按钮：切入收藏夹A，原目录勾选自动归零
    await act(async () => {
      findRowByTitle('测试笔记一').click()
    })
    expect(document.body.textContent).toContain('已选 1 / 4')

    const enterFolderBtn = document.querySelector<HTMLButtonElement>('button[aria-label="进入收藏夹 收藏夹A"]')
    expect(enterFolderBtn).not.toBeNull()
    await act(async () => {
      enterFolderBtn!.click()
    })
    expect(document.body.textContent).toContain('已选 0 / 1')

    // 通过「退出」按钮退出多选
    await clickButtonByText('退出')
    expect(document.querySelector('input[aria-label="全选"]')).toBeNull()

    // 重新进入并通过「…」菜单内的「退出多选」关闭
    await openOverflowAndClick('多选')
    expect(document.querySelector('input[aria-label="全选"]')).not.toBeNull()
    await openOverflowAndClick('退出多选')
    expect(document.querySelector('input[aria-label="全选"]')).toBeNull()
  })

  it('直接点击条目勾选框不发生双重翻转，且支持 Shift 连续区间勾选', async () => {
    await renderHarness()
    await openOverflowAndClick('多选')

    const checkboxA = document.querySelector<HTMLInputElement>('input[aria-label="选择 收藏夹A"]')
    expect(checkboxA).not.toBeNull()
    await act(async () => {
      checkboxA!.click()
    })
    expect(checkboxA!.checked).toBe(true)
    expect(document.body.textContent).toContain('已选 1 / 4')

    // Shift+点击第 4 行「示例图片」：连选 4 项
    await act(async () => {
      findRowByTitle('示例图片').dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true, shiftKey: true }),
      )
    })
    expect(document.body.textContent).toContain('已选 4 / 4')

    // 再点一次勾选框取消勾选 收藏夹A
    await act(async () => {
      checkboxA!.click()
    })
    expect(checkboxA!.checked).toBe(false)
    expect(document.body.textContent).toContain('已选 3 / 4')
  })

  it('通过侧边栏多选操作栏完成批量「收藏到」与批量「移动」', async () => {
    const { spies } = await renderHarness()
    await openOverflowAndClick('多选')

    // 勾选 收藏夹A 与 示例图片 -> 点击操作栏「收藏到」 -> 勾选 收藏夹B -> 点击「收藏」
    await act(async () => {
      findRowByTitle('收藏夹A').click()
      findRowByTitle('示例图片').click()
    })
    await clickButtonByText('收藏到')

    // 树选择器前序顺序：root(0), fA(1), fA1(2), fB(3)
    const dialog = document.querySelector('[role="dialog"]')
    expect(dialog).not.toBeNull()
    const checkboxes = dialog!.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')
    await act(async () => {
      checkboxes[3].click()
    })
    await clickDialogButtonByText('收藏')

    expect(getRefsByFolderId(spies.getDoc(), 'fB').map(r => `${r.kind}:${r.targetId}`)).toEqual([
      'note:note-1',
      'folder:fA',
      'asset:asset-1.png',
    ])
    expect(document.body.textContent).toContain('已选 0 / 4')

    // 勾选 测试笔记一 与 示例图片 -> 点击操作栏「移动」 -> 勾选 收藏夹A -> 点击「移动」
    await act(async () => {
      findRowByTitle('测试笔记一').click()
      findRowByTitle('示例图片').click()
    })
    await clickButtonByText('移动')

    const moveDialog = document.querySelector('[role="dialog"]')
    expect(moveDialog).not.toBeNull()
    const moveCheckboxes = moveDialog!.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')
    // root(0, disabled), fA(1), fA1(2), fB(3)
    expect(moveCheckboxes[0].disabled).toBe(true)
    await act(async () => {
      moveCheckboxes[1].click()
    })
    await clickDialogButtonByText('移动')

    expect(getRefsByFolderId(spies.getDoc(), 'root').map(r => r.targetId)).toEqual(['fA', 'fB'])
    expect(getRefsByFolderId(spies.getDoc(), 'fA').map(r => `${r.kind}:${r.targetId}`)).toEqual([
      'folder:fA1',
      'note:note-1',
      'asset:asset-1.png',
    ])
  })

  it('在多选模式下右键任一已勾选项，弹出作用于全部已勾选项的右键菜单，并可执行「删除引用」', async () => {
    const { spies } = await renderHarness()
    await openOverflowAndClick('多选')

    await act(async () => {
      findRowByTitle('测试笔记一').click()
      findRowByTitle('示例图片').click()
    })

    // 对其中一个已勾选项右键
    await act(async () => {
      findRowByTitle('测试笔记一').dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 120, clientY: 160 }),
      )
    })

    expect(document.body.textContent).toContain('已选 2 项')
    await clickMenuItemByText('删除')
    await clickMenuItemByText('删除引用')

    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('2 条引用')
    await clickDialogButtonByText('删除 2 条引用')

    expect(getRefsByFolderId(spies.getDoc(), 'root').map(r => r.targetId)).toEqual(['fA', 'fB'])
    // 本体回调未被触发（仅删除引用）
    expect(spies.onDeleteNoteEntity).not.toHaveBeenCalled()
    expect(spies.onDeleteAssetEntity).not.toHaveBeenCalled()
  })

  it('在多选模式下通过操作栏或右键执行「删除引用与本体」，统一删除所选收藏夹、笔记与附件本体及其全部跨夹引用', async () => {
    const { spies } = await renderHarness()
    await openOverflowAndClick('多选')

    await act(async () => {
      findRowByTitle('收藏夹A').click()
      findRowByTitle('测试笔记一').click()
      findRowByTitle('示例图片').click()
    })

    await clickButtonByText('删除')
    await clickMenuItemByText('删除引用与本体')

    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('1 个收藏夹、1 条笔记、1 个附件')
    await clickDialogButtonByText('删除引用与本体')
    // 等待异步顺序删除结算
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(spies.onDeleteFolderEntityAsync).toHaveBeenCalledWith('fA')
    expect(spies.onDeleteNoteEntity).toHaveBeenCalledTimes(1)
    // note-1 在 root 与 fB 的全部 2 条引用都应随本体打包并被清除
    const passedNoteRefs = spies.onDeleteNoteEntity.mock.calls[0][1] as FavoriteItemRef[]
    expect(passedNoteRefs.map(r => r.id).sort()).toEqual(['r-b-n1', 'r-n1'])
    expect(spies.onDeleteAssetEntity).toHaveBeenCalledTimes(1)
    expect(getRefsByFolderId(spies.getDoc(), 'root').map(r => r.targetId)).toEqual(['fB'])
    expect(getRefsByFolderId(spies.getDoc(), 'fB')).toEqual([])
  })

  it('多选模式下右键未勾选条目时，自动收敛勾选为该项并针对该项弹出批量菜单', async () => {
    await renderHarness()
    await openOverflowAndClick('多选')

    await act(async () => {
      findRowByTitle('收藏夹A').click()
      findRowByTitle('收藏夹B').click()
    })
    expect(document.body.textContent).toContain('已选 2 / 4')

    await act(async () => {
      findRowByTitle('示例图片').dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 120, clientY: 160 }),
      )
    })

    expect(document.body.textContent).toContain('已选 1 / 4')
    expect(document.body.textContent).toContain('已选 1 项')
  })

  it('FavoritesTreePickerDialog batch-favorite：仅纯收藏夹全循环时灰化目标，混合条目保持可选', async () => {
    const { doc } = createFixture()
    const container = document.createElement('div')
    document.body.appendChild(container)
    activeRoot = createRoot(container)

    await act(async () => {
      activeRoot!.render(
        React.createElement(FavoritesTreePickerDialog, {
          open: true,
          mode: 'batch-favorite',
          items: [{ kind: 'folder', targetId: 'fA' }],
          doc,
          onClose: () => {},
          onSave: () => {},
        }),
      )
    })

    const cycleAnnotations = Array.from(document.querySelectorAll('*')).filter(
      el => el.textContent === '会形成循环引用，不能添加',
    )
    expect(cycleAnnotations).toHaveLength(2) // fA 与 fA1 都被灰化

    await act(async () => {
      activeRoot!.render(
        React.createElement(FavoritesTreePickerDialog, {
          open: true,
          mode: 'batch-favorite',
          items: [
            { kind: 'folder', targetId: 'fA' },
            { kind: 'note', targetId: 'note-1' },
          ],
          doc,
          onClose: () => {},
          onSave: () => {},
        }),
      )
    })

    const mixedAnnotations = Array.from(document.querySelectorAll('*')).filter(
      el => el.textContent === '会形成循环引用，不能添加',
    )
    expect(mixedAnnotations).toHaveLength(0)
  })
})
