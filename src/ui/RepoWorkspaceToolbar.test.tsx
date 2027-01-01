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
import type { PageId } from './workspacePages'
import { RepoWorkspaceToolbar } from './RepoWorkspaceToolbar'

beforeAll(() => {
  ;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
})

let activeRoot: Root | null = null
let host: HTMLDivElement | null = null
let rightLeadingSlot: HTMLDivElement | null = null
let rightSlot: HTMLDivElement | null = null

afterEach(() => {
  if (activeRoot) {
    act(() => activeRoot!.unmount())
    activeRoot = null
  }
  host?.remove()
  rightLeadingSlot?.remove()
  rightSlot?.remove()
  host = null
  rightLeadingSlot = null
  rightSlot = null
})

function renderToolbar(options?: { page?: PageId; shortcutHintsEnabled?: boolean }) {
  host = document.createElement('div')
  rightLeadingSlot = document.createElement('div')
  rightSlot = document.createElement('div')
  document.body.appendChild(rightLeadingSlot)
  document.body.appendChild(rightSlot)
  document.body.appendChild(host)

  const onBack = vi.fn()
  const onForward = vi.fn()
  const onGoTo = vi.fn()

  const root = createRoot(host)
  activeRoot = root
  act(() => {
    root.render(
      React.createElement(RepoWorkspaceToolbar, {
        slots: { center: null, rightLeading: rightLeadingSlot, right: rightSlot },
        navigation: {
          backCount: 1,
          forwardCount: 1,
          modalOpen: false,
          page: options?.page ?? 'note-detail',
          onBack,
          onForward,
          onGoTo,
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
          enabled: options?.shortcutHintsEnabled ?? true,
          open: false,
          bindings: DEFAULT_SHORTCUT_BINDINGS,
          onToggle: vi.fn(),
          onClose: vi.fn(),
        },
      }),
    )
  })

  return {
    rightLeadingSlot: rightLeadingSlot!,
    rightSlot: rightSlot!,
    onBack,
    onForward,
    onGoTo,
  }
}

function getButtonLabels(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll('button')).map(btn => btn.getAttribute('aria-label') || '')
}

describe('RepoWorkspaceToolbar 顶部栏按钮布局与图标呈现', () => {
  it('后退与前进挂载至右侧前导槽位，收藏夹与全局关系图只保留图标与右侧图标靠拢', () => {
    const { rightLeadingSlot: rightLeading, rightSlot: right } = renderToolbar()

    expect(getButtonLabels(rightLeading)).toEqual(['后退', '前进'])
    expect(getButtonLabels(right)).toEqual([
      '收藏夹',
      '未收藏',
      '全局关系图',
      '主页',
      '附件',
      '全部笔记',
      '搜索',
      '快捷键提示',
      '设置',
    ])

    const favoritesBtn = right.querySelector<HTMLButtonElement>('button[aria-label="收藏夹"]')
    const unfavoritedBtn = right.querySelector<HTMLButtonElement>('button[aria-label="未收藏"]')
    const graphBtn = right.querySelector<HTMLButtonElement>('button[aria-label="全局关系图"]')
    expect(favoritesBtn).not.toBeNull()
    expect(unfavoritedBtn).not.toBeNull()
    expect(graphBtn).not.toBeNull()
    expect(favoritesBtn?.textContent?.trim()).toBe('')
    expect(unfavoritedBtn?.textContent?.trim()).toBe('')
    expect(graphBtn?.textContent?.trim()).toBe('')
    expect(favoritesBtn?.querySelector('svg')).not.toBeNull()
    expect(unfavoritedBtn?.querySelector('svg')).not.toBeNull()
    expect(graphBtn?.querySelector('svg')).not.toBeNull()
  })

  it('点击右侧的收藏夹、未收藏与全局关系图图标按钮仍正确触发页面跳转', () => {
    const { rightSlot: right, onGoTo } = renderToolbar()

    const favoritesBtn = right.querySelector<HTMLButtonElement>('button[aria-label="收藏夹"]')
    const unfavoritedBtn = right.querySelector<HTMLButtonElement>('button[aria-label="未收藏"]')
    const graphBtn = right.querySelector<HTMLButtonElement>('button[aria-label="全局关系图"]')

    act(() => {
      favoritesBtn?.click()
      unfavoritedBtn?.click()
      graphBtn?.click()
    })

    expect(onGoTo).toHaveBeenNthCalledWith(1, 'index')
    expect(onGoTo).toHaveBeenNthCalledWith(2, 'unfavorited')
    expect(onGoTo).toHaveBeenNthCalledWith(3, 'graph')
  })
})
