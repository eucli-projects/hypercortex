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

import { ColorPresetProvider } from '../../ui/colorPresetContext'
import { getColorPreset } from '../../ui/colorPresets'
import { MINDMAP_SKIN_CATALOG } from './mindmapSkins'
import { MindmapFloatingToolbar } from './toolbar'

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
})

describe('MindmapSkinPicker 导图外观皮肤可视化切换面板', () => {
  it('点击工具栏主题皮肤按钮打开预览网格，支持分类筛选与即时点击切换皮肤', () => {
    host = document.createElement('div')
    document.body.appendChild(host)
    const onSelectTheme = vi.fn()
    const root = createRoot(host)
    activeRoot = root

    act(() => {
      root.render(
        React.createElement(
          ColorPresetProvider,
          { value: getColorPreset('claude-paper') },
          React.createElement(MindmapFloatingToolbar, {
            scale: 1,
            onZoomIn: vi.fn(),
            onZoomOut: vi.fn(),
            onResetZoom: vi.fn(),
            theme: 'default',
            onSelectTheme,
          }),
        ),
      )
    })

    const trigger = host.querySelector<HTMLButtonElement>('button[aria-label="主题皮肤"]')
    expect(trigger).not.toBeNull()

    act(() => {
      trigger!.click()
    })

    const cards = document.querySelectorAll<HTMLButtonElement>('[data-mindmap-skin-card]')
    expect(cards.length).toBe(MINDMAP_SKIN_CATALOG.length)

    // 每张卡片都含可视化微缩导图 SVG 预览，且全量皮肤画廊严禁出现任何渐变色元素
    const defaultCard = document.querySelector<HTMLButtonElement>('[data-mindmap-skin-card="default"]')
    expect(defaultCard?.getAttribute('aria-pressed')).toBe('true')
    expect(defaultCard?.querySelector('svg')).not.toBeNull()
    expect(document.querySelectorAll('[data-mindmap-skin-picker="1"] linearGradient, [data-mindmap-skin-picker="1"] radialGradient').length).toBe(0)

    // 切换到“深色氛围”分类，只展示深色皮肤
    const darkTab = document.querySelector<HTMLButtonElement>('[data-mindmap-skin-filter="dark"]')
    expect(darkTab).not.toBeNull()
    act(() => {
      darkTab!.click()
    })
    const darkCards = document.querySelectorAll<HTMLButtonElement>('[data-mindmap-skin-card]')
    const expectedDarkCount = MINDMAP_SKIN_CATALOG.filter(s => s.category === 'dark').length
    expect(darkCards.length).toBe(expectedDarkCount)

    // 点击“霓虹赛博”立即回调切换，且面板保持开启便于连续试穿不同皮肤
    const cyberCard = document.querySelector<HTMLButtonElement>('[data-mindmap-skin-card="cyber-neon"]')
    expect(cyberCard).not.toBeNull()
    act(() => {
      cyberCard!.click()
    })
    expect(onSelectTheme).toHaveBeenCalledWith('cyber-neon')
    expect(document.querySelector('[data-mindmap-skin-picker="1"]')).not.toBeNull()

    // 点击关闭按钮后正常收起
    const closeBtn = document.querySelector<HTMLButtonElement>('button[aria-label="关闭皮肤面板"]')
    expect(closeBtn).not.toBeNull()
    act(() => {
      closeBtn!.click()
    })
    expect(trigger!.getAttribute('aria-expanded')).toBe('false')
  })
})
