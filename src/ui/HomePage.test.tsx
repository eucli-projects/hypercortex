// @vitest-environment jsdom
import * as React from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { NoteMeta } from '../core'
import { ColorPresetProvider } from './colorPresetContext'
import { getColorPreset } from './colorPresets'
import { HomePage } from './HomePage'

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
  vi.unstubAllGlobals()
})

function makeNote(id: string, title: string, description = ''): NoteMeta {
  return {
    id,
    title,
    description,
    dir: `notes/${id}`,
    createdAtMs: Date.now() - 3600_000,
    updatedAtMs: Date.now() - 1200_000,
  }
}

function renderHome(presetId: string, overrides: Partial<React.ComponentProps<typeof HomePage>> = {}) {
  const callbacks = {
    onCreateNote: vi.fn(),
    onOpenIndex: vi.fn(),
    onOpenAttachments: vi.fn(),
    onOpenAllNotes: vi.fn(),
    onOpenSearch: vi.fn(),
    onOpenNote: vi.fn(),
  }
  host = document.createElement('div')
  document.body.appendChild(host)
  activeRoot = createRoot(host)
  act(() => {
    activeRoot!.render(
      React.createElement(
        ColorPresetProvider,
        { value: getColorPreset(presetId) },
        React.createElement(HomePage, {
          stats: { noteCount: 12, assetCount: 4, openTabCount: 2, workspaceCount: 3 },
          recentNotes: [],
          ...callbacks,
          ...overrides,
        }),
      ),
    )
  })
  return callbacks
}

describe('HomePage 动态几何主页', () => {
  it('不再出现口号文案与任何渐变，右侧拼贴以纯色随预设联动并带原生变形动画', () => {
    renderHome('tokyo-day')
    const page = host!.querySelector('[data-home-page="1"]')!
    expect(page.getAttribute('data-color-preset')).toBe('tokyo-day')
    expect(host!.textContent).not.toContain('静下来')
    expect(host!.innerHTML).not.toMatch(/gradient/i)

    const mosaic = host!.querySelector('[data-home-kinetic-mosaic="1"]')!
    expect(mosaic.getAttribute('data-color-preset')).toBe('tokyo-day')
    expect(mosaic.getAttribute('data-animated')).toBe('1')
    expect(mosaic.querySelectorAll('[data-mosaic-cell]')).toHaveLength(16)
    expect(mosaic.querySelectorAll('animate[attributeName="d"]')).toHaveLength(16)
    expect(mosaic.querySelectorAll('animateTransform')).toHaveLength(16)

    const tokyo = getColorPreset('tokyo-day').colors
    const firstFillAnim = mosaic.querySelector('path > animate[attributeName="fill"]')!
    const palette = [tokyo.primary, tokyo.text, tokyo.surface, ...Object.values(tokyo.tones).flatMap(t => [t.bg, t.fg])]
    for (const color of firstFillAnim.getAttribute('values')!.split(';')) {
      expect(palette).toContain(color)
    }
  })

  it('系统开启减少动态效果时拼贴静止为首帧，不渲染任何原生动画节点', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
    renderHome('claude-paper')
    const mosaic = host!.querySelector('[data-home-kinetic-mosaic="1"]')!
    expect(mosaic.getAttribute('data-animated')).toBe('0')
    expect(host!.querySelectorAll('animate, animateTransform')).toHaveLength(0)
  })

  it('主次入口与最近更新卡片正确分派，空状态给出简洁提示', () => {
    const notes = [makeNote('n1', '多面能力演示', '思维导图与富媒体综合样例'), makeNote('n2', '架构原则备忘')]
    const callbacks = renderHome('dopamine-soft', { recentNotes: notes, activeWorkspaceTitle: '默认工作区' })
    expect(host!.textContent).toContain('默认工作区')

    const cards = host!.querySelectorAll<HTMLButtonElement>('[data-home-recent-note]')
    expect(cards).toHaveLength(2)
    const findButton = (label: string) =>
      Array.from(host!.querySelectorAll('button')).find(b => b.textContent?.trim() === label)!

    act(() => {
      findButton('新建笔记').click()
      findButton('快速搜索').click()
      findButton('收藏夹').click()
      findButton('附件').click()
      findButton('全部笔记').click()
      cards[1].click()
    })
    expect(callbacks.onCreateNote).toHaveBeenCalledTimes(1)
    expect(callbacks.onOpenSearch).toHaveBeenCalledTimes(1)
    expect(callbacks.onOpenIndex).toHaveBeenCalledTimes(1)
    expect(callbacks.onOpenAttachments).toHaveBeenCalledTimes(1)
    expect(callbacks.onOpenAllNotes).toHaveBeenCalledTimes(1)
    expect(callbacks.onOpenNote).toHaveBeenCalledWith(notes[1])

    act(() => activeRoot!.unmount())
    activeRoot = null
    host!.remove()
    renderHome('dopamine-soft', { recentNotes: [] })
    expect(host!.querySelectorAll('[data-home-recent-note]')).toHaveLength(0)
    expect(host!.textContent).toContain('还没有笔记')
  })

  it('主页标题与主视觉使用容器内联尺寸自适应缩放，避免双侧边栏展开或窄窗时被右侧拼贴遮挡', () => {
    renderHome('claude-paper')
    const hero = host!.querySelector<HTMLElement>('[data-home-hero="1"]')
    const titleShell = host!.querySelector<HTMLElement>('[data-home-title-shell="1"]')
    const title = host!.querySelector<HTMLElement>('[data-home-title="1"]')
    expect(hero).not.toBeNull()
    expect(titleShell).not.toBeNull()
    expect(title).not.toBeNull()
    expect(title!.getAttribute('aria-label')).toBe('HyperCortex')

    const titleShellStyle = window.getComputedStyle(titleShell!)
    expect(titleShellStyle.containerType).toBe('inline-size')
    const titleStyle = window.getComputedStyle(title!)
    expect(titleStyle.fontSize).toContain('cqi')
  })
})
