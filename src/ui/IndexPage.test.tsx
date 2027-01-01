// @vitest-environment jsdom
import * as React from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.hoisted(() => {
  ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

import type { AssetEntry } from '../assetTypes'
import type { NoteMeta } from '../core'
import type { HyperCortexFavoritesDocV1 } from '../favorites'
import type { HyperCortexGateway } from '../gateway'
import { IndexPage } from './IndexPage'
import type { IndexPageLayout } from '../appSettingsModel'

let activeRoot: Root | null = null
let activeHost: HTMLDivElement | null = null

afterEach(() => {
  if (activeRoot) {
    act(() => {
      activeRoot!.unmount()
    })
    activeRoot = null
  }
  activeHost?.remove()
  activeHost = null
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

const SAMPLE_DOC: HyperCortexFavoritesDocV1 = {
  version: 1,
  rootFolderId: 'root',
  folders: {
    root: { id: 'root', title: '根目录', description: '', createdAtMs: 1, updatedAtMs: 1 },
    f_sub: { id: 'f_sub', title: '精选笔记', description: '高价值条目', createdAtMs: 1, updatedAtMs: 1 },
  },
  refsByFolderId: {
    root: [
      { id: 'ref_f', folderId: 'root', kind: 'folder', targetId: 'f_sub', layout: { x: 0, y: 0, w: 2, h: 2 }, createdAtMs: 1, updatedAtMs: 1 },
      { id: 'ref_n', folderId: 'root', kind: 'note', targetId: 'n1', layout: { x: 2, y: 0, w: 4, h: 3 }, createdAtMs: 1, updatedAtMs: 1 },
      { id: 'ref_a', folderId: 'root', kind: 'asset', targetId: 'a1.mp4', layout: { x: 6, y: 0, w: 2, h: 2 }, createdAtMs: 1, updatedAtMs: 1 },
    ],
    f_sub: [],
  },
}

const SAMPLE_NOTE: NoteMeta = {
  id: 'n1',
  title: '欢迎使用 HyperCortex',
  description: '主笔记演示',
  dir: 'Notes/n1',
  createdAtMs: 1,
  updatedAtMs: Date.now(),
}

const SAMPLE_ASSET: AssetEntry = {
  assetId: 'a1',
  relPath: 'Assets/a1.mp4',
  fileName: 'a1.mp4',
  displayName: '演示视频',
  ext: 'mp4',
  kind: 'video',
  size: 1024 * 1024 * 3,
  modifiedMs: Date.now(),
} as AssetEntry

function makeGateway(): HyperCortexGateway {
  return {
    host: { toast: vi.fn(async () => {}) },
    notes: {},
    assets: {},
  } as unknown as HyperCortexGateway
}

function renderIndexPage(overrides?: Partial<React.ComponentProps<typeof IndexPage>>) {
  activeHost = document.createElement('div')
  document.body.appendChild(activeHost)
  activeRoot = createRoot(activeHost)
  const onNavigateFolder = vi.fn()
  const onOpenNote = vi.fn()
  const onOpenAsset = vi.fn()
  const onDocChange = vi.fn()
  const onLayoutChange = vi.fn()

  function Harness(props: { initialLayout?: IndexPageLayout }) {
    const [layout, setLayout] = React.useState<IndexPageLayout>(props.initialLayout ?? 'grid')
    return (
      <IndexPage
        gateway={makeGateway()}
        activeRepoId="repo1"
        doc={SAMPLE_DOC}
        currentFolderId="root"
        layout={layout}
        onLayoutChange={next => {
          setLayout(next)
          onLayoutChange(next)
        }}
        noteIndex={{ n1: SAMPLE_NOTE }}
        assetIndex={{ 'a1.mp4': SAMPLE_ASSET }}
        onNavigateFolder={onNavigateFolder}
        onOpenNote={onOpenNote}
        onOpenAsset={onOpenAsset}
        onDocChange={onDocChange}
        {...overrides}
      />
    )
  }

  act(() => {
    activeRoot!.render(<Harness initialLayout={overrides?.layout} />)
  })
  return { onNavigateFolder, onOpenNote, onOpenAsset, onDocChange, onLayoutChange }
}

describe('IndexPage 简明三视角与拖拽重排重构契约', () => {
  it('支持卡片 / 列表 / 紧凑三视角一键切换，彻底消除旧自由坐标网格与缩放手柄', () => {
    const { onLayoutChange, onNavigateFolder, onOpenNote, onOpenAsset } = renderIndexPage()

    // 默认卡片视图，绝无 Muuri 容器或缩放手柄
    expect(document.querySelector('[data-index-board-layout="grid"]')).not.toBeNull()
    expect(document.querySelector('.hc-index-muuri-item')).toBeNull()
    expect(document.querySelector('[data-hc-no-drag]')).toBeNull()
    expect(document.querySelectorAll('[data-favorite-item-ref]')).toHaveLength(3)

    // 切换到列表（条目）视角
    const listBtn = document.querySelector<HTMLElement>('[data-index-layout-option="list"]')!
    expect(listBtn).not.toBeNull()
    act(() => {
      listBtn.click()
    })
    expect(onLayoutChange).toHaveBeenCalledWith('list')
    expect(document.querySelector('[data-index-board-layout="list"]')).not.toBeNull()

    // 切换到紧凑图标视角
    const iconBtn = document.querySelector<HTMLElement>('[data-index-layout-option="icon"]')!
    act(() => {
      iconBtn.click()
    })
    expect(onLayoutChange).toHaveBeenCalledWith('icon')
    expect(document.querySelector('[data-index-board-layout="icon"]')).not.toBeNull()

    // 点击收藏夹 / 笔记 / 附件都能正常打开对应实体
    act(() => {
      document.querySelector<HTMLElement>('[data-favorite-item-ref="ref_f"]')!.click()
      document.querySelector<HTMLElement>('[data-favorite-item-ref="ref_n"]')!.click()
      document.querySelector<HTMLElement>('[data-favorite-item-ref="ref_a"]')!.click()
    })
    expect(onNavigateFolder).toHaveBeenCalledWith('f_sub')
    expect(onOpenNote).toHaveBeenCalledWith(SAMPLE_NOTE)
    expect(onOpenAsset).toHaveBeenCalledWith(expect.objectContaining({ assetId: 'a1', relPath: 'Assets/a1.mp4' }))
  })

  it('非根目录不在一级顶栏直接暴露删除按钮，统一收纳进「⋯」更多菜单并走二次确认', () => {
    const onDeleteFolderEntity = vi.fn()
    renderIndexPage({
      currentFolderId: 'f_sub',
      onDeleteFolderEntity,
    })

    // 一级页面绝不直接暴露「删除当前收藏夹实体」按钮
    expect(document.body.textContent).not.toContain('删除当前收藏夹实体')

    // 点击「⋯」更多菜单后才出现删除项
    const moreBtn = document.querySelector<HTMLButtonElement>('[data-index-folder-more-btn]')!
    expect(moreBtn).not.toBeNull()
    act(() => {
      moreBtn.click()
    })

    const deleteMenuItem = document.querySelector<HTMLElement>('[data-index-folder-delete-item]')!
    expect(deleteMenuItem).not.toBeNull()
    expect(deleteMenuItem.textContent).toContain('删除当前收藏夹实体')

    // 点击菜单项不会立刻删除，而是弹出二次确认弹窗
    act(() => {
      deleteMenuItem.click()
    })
    expect(onDeleteFolderEntity).not.toHaveBeenCalled()

    const confirmBtn = document.querySelector<HTMLButtonElement>('[data-index-delete-confirm-btn]')!
    expect(confirmBtn).not.toBeNull()
    act(() => {
      confirmBtn.click()
    })
    expect(onDeleteFolderEntity).toHaveBeenCalledWith('f_sub')
  })

  it('源码门禁：彻底退场 Muuri 与自由网格坐标编辑，且遵守无线条无渐变视觉规范', () => {
    const uiDir = path.resolve(__dirname)
    const indexDir = path.join(uiDir, 'index-page')

    // 旧自由坐标网格模块必须彻底移除
    expect(fs.existsSync(path.join(indexDir, 'MuuriGrid.tsx'))).toBe(false)
    expect(fs.existsSync(path.join(indexDir, 'useIndexLayoutEditor.ts'))).toBe(false)
    expect(fs.existsSync(path.join(indexDir, 'layoutState.ts'))).toBe(false)
    expect(fs.existsSync(path.join(indexDir, 'IndexCardShell.tsx'))).toBe(false)
    expect(fs.existsSync(path.join(uiDir, 'index-layout.ts'))).toBe(false)

    const checkedFiles = [
      path.join(uiDir, 'IndexPage.tsx'),
      path.join(indexDir, 'IndexPageToolbar.tsx'),
      path.join(indexDir, 'IndexPageDialogs.tsx'),
      path.join(indexDir, 'FavoritesSortableBoard.tsx'),
      path.join(indexDir, 'FavoriteSortableItem.tsx'),
    ]
    for (const file of checkedFiles) {
      const code = fs.readFileSync(file, 'utf8')
      expect(code).not.toMatch(/\bmuuri\b/i)
      expect(code).not.toMatch(/\bDivider\b/)
      expect(code).not.toMatch(/border(Top|Right|Bottom|Left)?\s*:\s*['"`]\d+px\s+solid/i)
      expect(code).not.toMatch(/linear-gradient|radial-gradient|conic-gradient/i)
      expect(code).not.toMatch(/bgcolor:\s*['"]#fff['"]/i)
    }
  })
})
