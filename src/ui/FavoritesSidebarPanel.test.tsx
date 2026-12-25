// @vitest-environment jsdom
import * as React from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

// plyr 在模块求值阶段即读取 window.matchMedia，须在导入 FavoritesSidebarPanel 前补齐 jsdom 缺失接口。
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
import type { FavoriteFolder, FavoriteItemRef, HyperCortexFavoritesDocV1 } from '../favorites'
import { buildFavoriteFolderView } from './favoritesSidebarModel'
import {
  createFavoritesNav,
  currentFavoritesFolderId,
  goBackFavoritesNav,
  goForwardFavoritesNav,
  navigateFavoritesNav,
} from './favoritesNavigator'
import { FavoritesSidebarPanel } from './FavoritesSidebarPanel'
import { WorkspaceDndProvider } from './workspaceDnd'

function folder(id: string, title: string): FavoriteFolder {
  return { id, title, description: '', createdAtMs: 1, updatedAtMs: 1 }
}

function folderRef(id: string, folderId: string, targetId: string): FavoriteItemRef {
  return { id, folderId, kind: 'folder', targetId, layout: { x: 0, y: 0, w: 2, h: 2 }, createdAtMs: 1, updatedAtMs: 1 }
}

// root
// ├─ 文件夹A ─ 文件夹B
// ├─ 文件夹C
// └─ 分支X ─ 共享夹（同时被 文件夹A 引用）
function fixtureDoc(): HyperCortexFavoritesDocV1 {
  return {
    version: 1,
    rootFolderId: 'root',
    folders: {
      root: folder('root', ''),
      a: folder('a', '文件夹A'),
      b: folder('b', '文件夹B'),
      c: folder('c', '文件夹C'),
      x: folder('x', '分支X'),
      shared: folder('shared', '共享夹'),
    },
    refsByFolderId: {
      root: [
        folderRef('r-a', 'root', 'a'),
        folderRef('r-c', 'root', 'c'),
        folderRef('r-x', 'root', 'x'),
      ],
      a: [folderRef('r-b', 'a', 'b'), folderRef('r-a-shared', 'a', 'shared')],
      b: [],
      c: [],
      x: [folderRef('r-x-shared', 'x', 'shared')],
      shared: [],
    },
  }
}

function SidebarHarness(props: { doc: HyperCortexFavoritesDocV1 }): React.ReactNode {
  const { doc } = props
  const [nav, setNav] = React.useState(() => createFavoritesNav())
  const currentId = currentFavoritesFolderId(nav)
  const folderView = React.useMemo(() => buildFavoriteFolderView({ doc, folderId: currentId }), [doc, currentId])

  return (
    <WorkspaceDndProvider>
      <FavoritesSidebarPanel
        panelWidth={260}
        mode="manual"
        collapsed={false}
        doc={doc}
        nav={nav}
        folderView={folderView}
        onNavigate={folderId => setNav(prev => navigateFavoritesNav(prev, folderId, doc))}
        onBack={() => setNav(prev => goBackFavoritesNav(prev, doc))}
        onForward={() => setNav(prev => goForwardFavoritesNav(prev, doc))}
        onToggleCollapsed={() => {}}
        onToggleMode={() => {}}
        onOpenNote={() => {}}
        onOpenAsset={() => {}}
      />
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

async function renderHarness(doc: HyperCortexFavoritesDocV1): Promise<void> {
  const container = document.createElement('div')
  document.body.appendChild(container)
  activeRoot = createRoot(container)
  await act(async () => {
    activeRoot!.render(React.createElement(SidebarHarness, { doc }))
  })
}

function pathButton(): HTMLButtonElement {
  const btn = document.querySelector<HTMLButtonElement>('button[aria-label="收藏夹路径"]')
  if (!btn) throw new Error('未找到顶部路径下拉按钮')
  return btn
}

function navButton(label: '后退' | '前进'): HTMLButtonElement {
  const btn = document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)
  if (!btn) throw new Error(`未找到按钮：${label}`)
  return btn
}

async function clickFolderRow(title: string): Promise<void> {
  const row = Array.from(document.querySelectorAll<HTMLElement>('[role="button"]')).find(
    el => el.textContent?.trim() === title,
  )
  if (!row) throw new Error(`未找到收藏夹行：${title}`)
  await act(async () => {
    row.click()
  })
}

async function openPathDropdownAndReadItems(): Promise<string[]> {
  await act(async () => {
    pathButton().click()
  })
  return Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]')).map(el => el.textContent?.trim() || '')
}

async function clickDropdownItem(title: string): Promise<void> {
  const item = Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]')).find(
    el => el.textContent?.trim() === title,
  )
  if (!item) throw new Error(`路径下拉中未找到项：${title}`)
  await act(async () => {
    item.click()
  })
}

async function closeMenuWithBackdropOrCurrent(): Promise<void> {
  const selected = document.querySelector<HTMLElement>('[role="menuitem"][aria-selected="true"], [role="menuitem"].Mui-selected')
  if (selected) {
    await act(async () => {
      selected.click()
    })
  }
}

describe('FavoritesSidebarPanel 顶部路径下拉与前进/后退解耦', () => {
  it('进入 A -> B 后点下拉回到根目录，再进入 C：路径下拉只显示真实祖先 [根目录, 文件夹C]，且后退/前进按访问历史回放', async () => {
    await renderHarness(fixtureDoc())

    expect(pathButton().textContent?.trim()).toBe('根目录')
    expect(navButton('后退').disabled).toBe(true)
    expect(navButton('前进').disabled).toBe(true)

    // 进入 文件夹A -> 文件夹B
    await clickFolderRow('文件夹A')
    await clickFolderRow('文件夹B')
    expect(pathButton().textContent?.trim()).toBe('文件夹B')
    expect(await openPathDropdownAndReadItems()).toEqual(['根目录', '文件夹A', '文件夹B'])

    // 点击路径下拉回到「根目录」
    await clickDropdownItem('根目录')
    expect(pathButton().textContent?.trim()).toBe('根目录')
    expect(await openPathDropdownAndReadItems()).toEqual(['根目录'])
    await closeMenuWithBackdropOrCurrent()

    // 再进入 文件夹C：路径下拉必须干净收敛，不得出现重复根目录或 文件夹A/文件夹B
    await clickFolderRow('文件夹C')
    expect(pathButton().textContent?.trim()).toBe('文件夹C')
    expect(await openPathDropdownAndReadItems()).toEqual(['根目录', '文件夹C'])
    await closeMenuWithBackdropOrCurrent()

    // 后退按真实访问历史依次回到：根目录 -> 文件夹B -> 文件夹A -> 根目录
    await act(async () => {
      navButton('后退').click()
    })
    expect(pathButton().textContent?.trim()).toBe('根目录')
    expect(await openPathDropdownAndReadItems()).toEqual(['根目录'])
    await closeMenuWithBackdropOrCurrent()

    await act(async () => {
      navButton('后退').click()
    })
    expect(pathButton().textContent?.trim()).toBe('文件夹B')
    expect(await openPathDropdownAndReadItems()).toEqual(['根目录', '文件夹A', '文件夹B'])
    await closeMenuWithBackdropOrCurrent()

    // 前进回到 根目录 -> 文件夹C
    await act(async () => {
      navButton('前进').click()
    })
    expect(pathButton().textContent?.trim()).toBe('根目录')
    await act(async () => {
      navButton('前进').click()
    })
    expect(pathButton().textContent?.trim()).toBe('文件夹C')
    expect(await openPathDropdownAndReadItems()).toEqual(['根目录', '文件夹C'])
    await closeMenuWithBackdropOrCurrent()
    expect(navButton('前进').disabled).toBe(true)
  })

  it('从不同父分支进入同一共享收藏夹时，顶部路径下拉与前进/后退各自保持真实祖先分支', async () => {
    await renderHarness(fixtureDoc())

    await clickFolderRow('分支X')
    await clickFolderRow('共享夹')
    expect(await openPathDropdownAndReadItems()).toEqual(['根目录', '分支X', '共享夹'])

    await clickDropdownItem('根目录')
    await clickFolderRow('文件夹A')
    await clickFolderRow('共享夹')
    expect(await openPathDropdownAndReadItems()).toEqual(['根目录', '文件夹A', '共享夹'])
    await closeMenuWithBackdropOrCurrent()

    // 连续后退 3 步回到最初从分支X进入的共享夹
    for (let i = 0; i < 3; i++) {
      await act(async () => {
        navButton('后退').click()
      })
    }
    expect(pathButton().textContent?.trim()).toBe('共享夹')
    expect(await openPathDropdownAndReadItems()).toEqual(['根目录', '分支X', '共享夹'])
  })
})
