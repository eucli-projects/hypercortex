// @vitest-environment jsdom
import * as React from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

vi.hoisted(() => {
  ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

import type { NoteMeta } from '../core'
import type { HyperCortexFavoritesDocV1 } from '../favorites'
import { UnfavoritedPage } from './UnfavoritedPage'

beforeAll(() => {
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
})

let activeRoot: Root | null = null
let activeHost: HTMLDivElement | null = null

afterEach(() => {
  if (activeRoot) {
    act(() => activeRoot!.unmount())
    activeRoot = null
  }
  activeHost?.remove()
  activeHost = null
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

function makeSampleProps() {
  const layout = { x: 0, y: 0, w: 2, h: 2 }
  const notes: NoteMeta[] = [
    { id: 'n-fav', title: '已收藏笔记', description: '', dir: 'Notes/n-fav', createdAtMs: 1000, updatedAtMs: 1000 },
    { id: 'n-unfav', title: '散落笔记一', description: '待归类灵感', dir: 'Notes/n-unfav', createdAtMs: 2000, updatedAtMs: 5000 },
  ]
  const assetIndex = {
    'a-unfav.png': {
      assetId: 'a-unfav',
      ext: 'png',
      relPath: 'Assets/images/a-unfav.png',
      kind: 'image',
      displayName: '未收藏封面图',
      size: 2048,
      updatedAtMs: 6000,
    },
  }
  const favoritesDoc: HyperCortexFavoritesDocV1 = {
    version: 1,
    rootFolderId: 'root',
    folders: {
      root: { id: 'root', title: '根目录', description: '', createdAtMs: 1000, updatedAtMs: 1000 },
      box: { id: 'box', title: '精选夹', description: '', createdAtMs: 2000, updatedAtMs: 2000 },
      orphan: { id: 'orphan', title: '游离收藏夹', description: '未被上级收录', createdAtMs: 3000, updatedAtMs: 7000 },
    },
    refsByFolderId: {
      root: [
        { id: 'r1', folderId: 'root', kind: 'folder', targetId: 'box', layout, createdAtMs: 2000, updatedAtMs: 2000 },
      ],
      box: [
        { id: 'r2', folderId: 'box', kind: 'note', targetId: 'n-fav', layout, createdAtMs: 2100, updatedAtMs: 2100 },
      ],
      orphan: [],
    },
  }
  return { notes, assetIndex, favoritesDoc }
}

describe('UnfavoritedPage 未收藏清单页（笔记 / 附件 / 收藏夹）', () => {
  it('顶部提供笔记/附件/收藏夹三分类切换并带数量统计，支持点击打开对应实体且不暴露删除按钮', () => {
    const sample = makeSampleProps()
    const onOpenNote = vi.fn()
    const onOpenAsset = vi.fn()
    const onOpenFolder = vi.fn()
    const onDocChange = vi.fn()

    activeHost = document.createElement('div')
    document.body.appendChild(activeHost)
    activeRoot = createRoot(activeHost)
    act(() => {
      activeRoot!.render(
        <UnfavoritedPage
          notes={sample.notes}
          assetIndex={sample.assetIndex}
          favoritesDoc={sample.favoritesDoc}
          noteCardInfoById={{}}
          onOpenNote={onOpenNote}
          onOpenAsset={onOpenAsset}
          onOpenFolder={onOpenFolder}
          onDocChange={onDocChange}
          toast={vi.fn()}
        />,
      )
    })

    // 1) 顶部三分类切换按钮与各自计数
    const notesTab = activeHost.querySelector<HTMLButtonElement>('button[data-unfavorited-tab="notes"]')!
    const assetsTab = activeHost.querySelector<HTMLButtonElement>('button[data-unfavorited-tab="assets"]')!
    const foldersTab = activeHost.querySelector<HTMLButtonElement>('button[data-unfavorited-tab="folders"]')!
    expect(notesTab.textContent).toContain('笔记')
    expect(notesTab.textContent).toContain('1')
    expect(assetsTab.textContent).toContain('附件')
    expect(assetsTab.textContent).toContain('1')
    expect(foldersTab.textContent).toContain('收藏夹')
    expect(foldersTab.textContent).toContain('1')

    // 2) 默认处于「笔记」分类：只展示未收藏的散落笔记，且不暴露任何删除按钮
    expect(activeHost.textContent).toContain('散落笔记一')
    expect(activeHost.textContent).not.toContain('已收藏笔记')
    expect(activeHost.querySelector('button[aria-label*="删除"]')).toBeNull()

    const noteCard = activeHost.querySelector<HTMLElement>('[data-unfavorited-card="note"]')!
    act(() => noteCard.click())
    expect(onOpenNote).toHaveBeenCalledTimes(1)
    expect(onOpenNote.mock.calls[0][0].id).toBe('n-unfav')

    // 3) 切换到「附件」分类并点击打开
    act(() => assetsTab.click())
    expect(activeHost.textContent).toContain('未收藏封面图')
    const assetCard = activeHost.querySelector<HTMLElement>('[data-unfavorited-card="asset"]')!
    act(() => assetCard.click())
    expect(onOpenAsset).toHaveBeenCalledTimes(1)
    expect(onOpenAsset.mock.calls[0][0].assetId).toBe('a-unfav')

    // 4) 切换到「收藏夹」分类并点击打开
    act(() => foldersTab.click())
    expect(activeHost.textContent).toContain('游离收藏夹')
    expect(activeHost.textContent).not.toContain('精选夹')
    const folderCard = activeHost.querySelector<HTMLElement>('[data-unfavorited-card="folder"]')!
    act(() => folderCard.click())
    expect(onOpenFolder).toHaveBeenCalledTimes(1)
    expect(onOpenFolder).toHaveBeenCalledWith('orphan')
  })

  it('点击条目上的「收藏到」按钮打开收藏夹选择器而不触发打开实体，归档后实时从未收藏清单移除', () => {
    const sample = makeSampleProps()
    const onOpenNote = vi.fn()
    const toast = vi.fn()

    function ControlledHarness() {
      const [doc, setDoc] = React.useState(sample.favoritesDoc)
      return (
        <UnfavoritedPage
          notes={sample.notes}
          assetIndex={sample.assetIndex}
          favoritesDoc={doc}
          noteCardInfoById={{}}
          onOpenNote={onOpenNote}
          onOpenAsset={vi.fn()}
          onOpenFolder={vi.fn()}
          onDocChange={setDoc}
          toast={toast}
        />
      )
    }

    activeHost = document.createElement('div')
    document.body.appendChild(activeHost)
    activeRoot = createRoot(activeHost)
    act(() => {
      activeRoot!.render(<ControlledHarness />)
    })

    const favBtn = activeHost.querySelector<HTMLButtonElement>('button[aria-label="收藏到收藏夹"]')!
    act(() => favBtn.click())
    expect(onOpenNote).not.toHaveBeenCalled()

    // 勾选「精选夹」并确认
    const dialog = document.body.querySelector<HTMLElement>('[role="dialog"]')!
    expect(dialog).not.toBeNull()
    const boxCheckbox = Array.from(dialog.querySelectorAll<HTMLElement>('label, [role="checkbox"], li, div')).find(
      el => el.textContent?.includes('精选夹') && el.querySelector('input[type="checkbox"]'),
    )
    const input = boxCheckbox?.querySelector<HTMLInputElement>('input[type="checkbox"]')
    expect(input).not.toBeNull()
    act(() => input!.click())

    const confirmBtn = Array.from(dialog.querySelectorAll<HTMLButtonElement>('button')).find(btn =>
      btn.textContent?.includes('保存') || btn.textContent?.includes('确认'),
    )
    expect(confirmBtn).toBeDefined()
    act(() => confirmBtn!.click())

    // 归档后笔记分类变为 0 项，展示撑满并居中对齐的友好空态
    expect(activeHost.querySelectorAll('[data-unfavorited-card="note"]')).toHaveLength(0)
    const emptyBox = activeHost.querySelector<HTMLElement>('[data-unfavorited-empty="1"]')
    expect(emptyBox).not.toBeNull()
    expect(getComputedStyle(emptyBox!).justifyContent).toBe('center')
    expect(activeHost.textContent).toContain('所有笔记都已收入收藏夹')
    expect(toast).toHaveBeenCalledWith('收藏成功')
  })
})
