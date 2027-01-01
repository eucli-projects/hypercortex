// @vitest-environment jsdom
import * as React from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.hoisted(() => {
  ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

import type { HyperCortexFavoritesDocV1 } from '../favorites'
import type { HyperCortexGateway } from '../gateway'
import { QuickSearchPopover } from './QuickSearchPopover'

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
  vi.useRealTimers()
  vi.restoreAllMocks()
})

function makeGateway(): HyperCortexGateway {
  return {
    search: {
      loadOptions: vi.fn(async () => ({
        noteFields: [],
        noteFaceKinds: [],
        assetFields: [],
        assetKinds: [],
      })),
      queryNotes: vi.fn(async () => ({ items: [], total: 0 })),
      queryAssets: vi.fn(async () => ({ items: [], total: 0 })),
    },
    host: { toast: vi.fn(async () => {}) },
  } as unknown as HyperCortexGateway
}

function makeSampleFavoritesDoc(): HyperCortexFavoritesDocV1 {
  const layout = { x: 0, y: 0, w: 2, h: 2 }
  return {
    version: 1,
    rootFolderId: 'root',
    folders: {
      root: { id: 'root', title: '根目录', description: '', createdAtMs: 1000, updatedAtMs: 1000 },
      work: {
        id: 'work',
        title: '研发项目',
        description: '核心架构与设计稿',
        createdAtMs: 2000,
        updatedAtMs: 6000,
      },
      frontend: {
        id: 'frontend',
        title: '前端组件',
        description: 'Material 3 控件体系',
        createdAtMs: 3000,
        updatedAtMs: 9000,
      },
      life: {
        id: 'life',
        title: '日常清单',
        description: '购物与旅行计划',
        createdAtMs: 4000,
        updatedAtMs: 7000,
      },
    },
    refsByFolderId: {
      root: [
        { id: 'r1', folderId: 'root', kind: 'folder', targetId: 'work', layout, createdAtMs: 2000, updatedAtMs: 2000 },
        { id: 'r2', folderId: 'root', kind: 'folder', targetId: 'life', layout, createdAtMs: 4000, updatedAtMs: 4000 },
      ],
      work: [
        { id: 'r3', folderId: 'work', kind: 'folder', targetId: 'frontend', layout, createdAtMs: 3000, updatedAtMs: 3000 },
        { id: 'r4', folderId: 'work', kind: 'note', targetId: 'n1', layout, createdAtMs: 3100, updatedAtMs: 3100 },
      ],
      frontend: [],
      life: [],
    },
  }
}

function setNativeInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  setter?.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

function Harness(props: {
  onCloseSpy?: () => void
  favoritesDoc?: HyperCortexFavoritesDocV1 | null
  onOpenFolder?: (folderId: string) => void
  onOpenFolderInPage?: (folderId: string) => void
}) {
  const [open, setOpen] = React.useState(false)
  const triggerRef = React.useRef<HTMLButtonElement | null>(null)
  const gateway = React.useMemo(() => makeGateway(), [])

  return (
    <div>
      <button ref={triggerRef} type="button" data-test-top-trigger onClick={() => setOpen(v => !v)}>
        顶栏搜索
      </button>
      <button type="button" data-test-home-search onClick={() => setOpen(true)}>
        快速搜索
      </button>
      <button type="button" data-test-outside>
        外部区域
      </button>
      <QuickSearchPopover
        gateway={gateway}
        scope="library"
        open={open}
        triggerEl={triggerRef.current}
        allNotesLayout="list"
        favoritesDoc={props.favoritesDoc ?? null}
        onToggleAllNotesLayout={() => {}}
        onClose={() => {
          props.onCloseSpy?.()
          setOpen(false)
        }}
        onOpenNote={() => {}}
        onOpenAsset={() => {}}
        onOpenFolder={props.onOpenFolder}
        onOpenFolderInPage={props.onOpenFolderInPage}
      />
    </div>
  )
}

function isPopperHidden(): boolean {
  const popper = document.querySelector<HTMLElement>('.MuiPopper-root')
  if (!popper) return true
  return popper.style.display === 'none'
}

function simulateRealButtonClick(btn: HTMLButtonElement) {
  act(() => {
    btn.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    btn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    btn.focus()
    btn.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))
    btn.click()
  })
}

describe('QuickSearchPopover 多入口打开与外部收口契约', () => {
  it('从主页「快速搜索」等非顶栏入口点击打开时不会因同次点击冒泡或焦点竞态被秒关，且自动聚焦搜索框', () => {
    vi.useFakeTimers()
    const onCloseSpy = vi.fn()
    activeHost = document.createElement('div')
    document.body.appendChild(activeHost)
    activeRoot = createRoot(activeHost)
    act(() => {
      activeRoot!.render(<Harness onCloseSpy={onCloseSpy} />)
    })

    expect(isPopperHidden()).toBe(true)

    const homeBtn = document.querySelector<HTMLButtonElement>('[data-test-home-search]')!
    simulateRealButtonClick(homeBtn)

    // 推进定时器与下一帧，确认不会被延迟焦点检测或同次点击冒泡意外关闭
    act(() => {
      vi.advanceTimersByTime(50)
    })

    const searchInput = document.querySelector<HTMLInputElement>('input[placeholder*="搜索笔记"]')
    expect(searchInput).not.toBeNull()
    expect(onCloseSpy).not.toHaveBeenCalled()
    expect(isPopperHidden()).toBe(false)
    expect(document.activeElement).toBe(searchInput)

    // 点击弹层外部区域（pointerdown）应正常关闭
    const outsideBtn = document.querySelector<HTMLButtonElement>('[data-test-outside]')!
    act(() => {
      outsideBtn.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    })
    expect(onCloseSpy).toHaveBeenCalledTimes(1)
    expect(isPopperHidden()).toBe(true)
  })

  it('打开后支持 Esc 关闭与焦外失焦关闭，点击顶栏图标自身可顺畅开合不双重抖动', () => {
    vi.useFakeTimers()
    activeHost = document.createElement('div')
    document.body.appendChild(activeHost)
    activeRoot = createRoot(activeHost)
    act(() => {
      activeRoot!.render(<Harness />)
    })

    const topBtn = document.querySelector<HTMLButtonElement>('[data-test-top-trigger]')!
    simulateRealButtonClick(topBtn)
    act(() => {
      vi.advanceTimersByTime(50)
    })
    const input = document.querySelector<HTMLInputElement>('input[placeholder*="搜索笔记"]')!
    expect(document.activeElement).toBe(input)

    // 再点顶栏搜索图标应稳定关闭（不被 pointerdown + click 双重切换回打开）
    simulateRealButtonClick(topBtn)
    expect(input.closest('.MuiPopper-root')?.getAttribute('style')).toContain('display: none')

    // 重新打开后按 Esc 关闭
    simulateRealButtonClick(topBtn)
    act(() => {
      vi.advanceTimersByTime(50)
    })
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(input.closest('.MuiPopper-root')?.getAttribute('style')).toContain('display: none')

    // 重新打开后焦点切到外部控件（focusin）应自动关闭
    simulateRealButtonClick(topBtn)
    act(() => {
      vi.advanceTimersByTime(50)
    })
    const outsideBtn = document.querySelector<HTMLButtonElement>('[data-test-outside]')!
    act(() => {
      outsideBtn.focus()
      outsideBtn.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    })
    expect(input.closest('.MuiPopper-root')?.getAttribute('style')).toContain('display: none')
  })

  it('新增「收藏夹」标签页：支持名称/简介搜索、点击行在右侧栏定位、行尾按钮在收藏夹页打开、Enter 打开首项以及多维度筛选', async () => {
    const onOpenFolder = vi.fn()
    const onOpenFolderInPage = vi.fn()
    const onCloseSpy = vi.fn()

    activeHost = document.createElement('div')
    document.body.appendChild(activeHost)
    activeRoot = createRoot(activeHost)
    act(() => {
      activeRoot!.render(
        <Harness
          favoritesDoc={makeSampleFavoritesDoc()}
          onOpenFolder={onOpenFolder}
          onOpenFolderInPage={onOpenFolderInPage}
          onCloseSpy={onCloseSpy}
        />,
      )
    })

    // 打开快速搜索并切换到「收藏夹」标签页
    const topBtn = document.querySelector<HTMLButtonElement>('[data-test-top-trigger]')!
    simulateRealButtonClick(topBtn)
    await act(async () => {
      await Promise.resolve()
    })

    const tabs = Array.from(document.querySelectorAll<HTMLElement>('[role="tab"]'))
    expect(tabs.map(t => (t.textContent || '').trim())).toEqual(['笔记', '附件', '收藏夹'])

    act(() => tabs[2].click())

    const input = document.querySelector<HTMLInputElement>('input[placeholder*="搜索收藏夹"]')
    expect(input).not.toBeNull()

    // 1) 输入简介关键词「Material」命中「前端组件」，展示面包屑路径与「简介命中」标记
    act(() => setNativeInputValue(input!, 'Material'))
    const folderRows = document.querySelectorAll<HTMLElement>('[data-quick-search-folder-row="1"]')
    expect(folderRows).toHaveLength(1)
    expect(folderRows[0].textContent).toContain('前端组件')
    expect(folderRows[0].textContent).toContain('根目录')
    expect(folderRows[0].textContent).toContain('研发项目')
    expect(folderRows[0].textContent).toContain('简介命中')

    // 2) 点击行尾「在收藏夹页面打开」按钮：只触发 onOpenFolderInPage 并关闭浮层，绝不冒泡触发 onOpenFolder
    const openPageBtn = folderRows[0].querySelector<HTMLButtonElement>('button[aria-label="在收藏夹页面打开"]')!
    expect(openPageBtn).not.toBeNull()
    act(() => openPageBtn.click())
    expect(onOpenFolderInPage).toHaveBeenCalledTimes(1)
    expect(onOpenFolderInPage).toHaveBeenCalledWith('frontend')
    expect(onOpenFolder).not.toHaveBeenCalled()
    expect(isPopperHidden()).toBe(true)

    // 3) 重新打开并点击整行：在右侧收藏夹栏定位并关闭浮层
    simulateRealButtonClick(topBtn)
    const rowAgain = document.querySelector<HTMLElement>('[data-quick-search-folder-row="1"]')!
    act(() => rowAgain.click())
    expect(onOpenFolder).toHaveBeenCalledTimes(1)
    expect(onOpenFolder).toHaveBeenCalledWith('frontend')
    expect(isPopperHidden()).toBe(true)

    // 4) 重新打开，直接按 Enter 打开第一条命中结果到右侧收藏夹栏
    simulateRealButtonClick(topBtn)
    const inputAgain = document.querySelector<HTMLInputElement>('input[placeholder*="搜索收藏夹"]')!
    act(() => {
      inputAgain.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    expect(onOpenFolder).toHaveBeenCalledTimes(2)
    expect(onOpenFolder).toHaveBeenLastCalledWith('frontend')

    // 5) 清空关键词，打开「筛选」面板：按「上级 = 研发项目」筛选即使无关键词也能立即命中「前端组件」
    simulateRealButtonClick(topBtn)
    const inputForFilter = document.querySelector<HTMLInputElement>('input[placeholder*="搜索收藏夹"]')!
    act(() => setNativeInputValue(inputForFilter, ''))
    expect(document.querySelectorAll('[data-quick-search-folder-row="1"]')).toHaveLength(0)

    const filterBtn = document.querySelector<HTMLButtonElement>('button[aria-label="筛选"]')!
    act(() => filterBtn.click())

    // 三个标签页的筛选面板共用统一容器与背景色，避免切换页签时底色跳变
    const folderFilterPanel = document.querySelector<HTMLElement>('[data-quick-search-filter-panel="1"]')
    expect(folderFilterPanel).not.toBeNull()
    const folderFilterBg = getComputedStyle(folderFilterPanel!).backgroundColor
    act(() => tabs[0].click())
    const noteFilterPanel = document.querySelector<HTMLElement>('[data-quick-search-filter-panel="1"]')
    expect(noteFilterPanel).not.toBeNull()
    expect(getComputedStyle(noteFilterPanel!).backgroundColor).toBe(folderFilterBg)
    act(() => tabs[2].click())

    const parentSelect = document.querySelector<HTMLSelectElement>('select[aria-label="按所属上级收藏夹筛选"]')
    expect(parentSelect).not.toBeNull()
    act(() => {
      parentSelect!.value = 'work'
      parentSelect!.dispatchEvent(new Event('change', { bubbles: true }))
    })

    const filteredRows = document.querySelectorAll<HTMLElement>('[data-quick-search-folder-row="1"]')
    expect(filteredRows).toHaveLength(1)
    expect(filteredRows[0].textContent).toContain('前端组件')
    // 筛选按钮显示激活计数角标 1
    expect(filterBtn.textContent).toContain('1')
  })
})
