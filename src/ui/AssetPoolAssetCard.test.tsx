// @vitest-environment jsdom
import * as React from 'react'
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

import type { AssetEntry } from '../assetTypes'
import { AssetCard } from './AssetPoolAssetCard'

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

function makeAsset(overrides: Partial<AssetEntry> = {}): AssetEntry {
  return {
    assetId: '2474c8909523fee2621d26eb3957a4624ffadb517697c76528a1f02b369eb882',
    ext: 'mp4',
    kind: 'video',
    mime: 'video/mp4',
    size: 79_300_000,
    fileName: '2474c8909523.mp4',
    relPath: 'assets/2474c8909523.mp4',
    displayName: '世界模型-飞天闪客',
    sourceName: 'raw.mp4',
    createdAtMs: 1000,
    updatedAtMs: 1000,
    modifiedMs: 1000,
    ...overrides,
  }
}

describe('AssetCard 附件下载按钮行为', () => {
  it('普通浏览模式下每张附件卡片都呈现下载按钮，点击仅触发下载不误打开预览', () => {
    const onDownload = vi.fn()
    const onOpenAsset = vi.fn()
    const asset = makeAsset()

    host = document.createElement('div')
    document.body.appendChild(host)
    activeRoot = createRoot(host)

    act(() => {
      activeRoot!.render(
        React.createElement(AssetCard, {
          gateway: {
            clipboard: { writeText: vi.fn(async () => {}) },
            host: { toast: vi.fn(async () => {}) },
          } as any,
          asset,
          selectionMode: false,
          selected: false,
          picked: false,
          onDelete: vi.fn(),
          onDownload,
          onToggleSelected: vi.fn(),
          onRebuildThumbnail: vi.fn(),
          onThumbnailLoadError: vi.fn(),
          onOpenAsset,
        }),
      )
    })

    const downloadBtn = host.querySelector<HTMLButtonElement>('button[aria-label="下载附件"]')!
    expect(downloadBtn).not.toBeNull()
    expect(downloadBtn.disabled).toBe(false)

    act(() => {
      downloadBtn.click()
    })

    expect(onDownload).toHaveBeenCalledTimes(1)
    expect(onDownload).toHaveBeenCalledWith(asset)
    expect(onOpenAsset).not.toHaveBeenCalled()
  })

  it('下载进行中禁用按钮避免重复触发，多选与拾取模式下隐藏下载按钮', () => {
    const asset = makeAsset()
    host = document.createElement('div')
    document.body.appendChild(host)
    activeRoot = createRoot(host)

    act(() => {
      activeRoot!.render(
        React.createElement(AssetCard, {
          gateway: {} as any,
          asset,
          selectionMode: false,
          selected: false,
          picked: false,
          downloading: true,
          onDelete: vi.fn(),
          onDownload: vi.fn(),
          onToggleSelected: vi.fn(),
          onRebuildThumbnail: vi.fn(),
          onThumbnailLoadError: vi.fn(),
        }),
      )
    })

    const busyBtn = host.querySelector<HTMLButtonElement>('button[aria-label="下载附件"]')!
    expect(busyBtn.disabled).toBe(true)

    act(() => {
      activeRoot!.render(
        React.createElement(AssetCard, {
          gateway: {} as any,
          asset,
          selectionMode: true,
          selected: false,
          picked: false,
          onDelete: vi.fn(),
          onDownload: vi.fn(),
          onToggleSelected: vi.fn(),
          onRebuildThumbnail: vi.fn(),
          onThumbnailLoadError: vi.fn(),
        }),
      )
    })

    expect(host.querySelector('button[aria-label="下载附件"]')).toBeNull()
  })
})
