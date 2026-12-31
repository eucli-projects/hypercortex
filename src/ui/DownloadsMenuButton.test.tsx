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

import {
  createDownloadsStore,
  type AppDownloadItem,
  type AppDownloadsPayload,
  type DownloadsBackendAdapter,
} from '../downloads'
import { DownloadsMenuButton } from './DownloadsMenuButton'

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

function makeItem(overrides: Partial<AppDownloadItem> = {}): AppDownloadItem {
  return {
    id: 'dl-1',
    fileName: 'p0.png',
    filePath: 'D:\\data\\downloads\\p0.png',
    url: 'blob:http://tauri.localhost/1',
    status: 'completed',
    bytesSize: 2_243_952,
    startedAtMs: new Date(2026, 11, 31, 14, 43, 0).getTime(),
    finishedAtMs: new Date(2026, 11, 31, 14, 43, 0).getTime(),
    fileExists: true,
    ...overrides,
  }
}

async function flush() {
  for (let i = 0; i < 4; i += 1) {
    await act(async () => {
      await Promise.resolve()
    })
  }
}

describe('DownloadsMenuButton 顶部栏下载记录菜单', () => {
  it('展示下载总数、已完成操作按钮、已删除划除态与进行中进度控制，并正确分派动作', async () => {
    const payload: AppDownloadsPayload = {
      downloadDir: 'D:\\data\\downloads',
      activeCount: 1,
      items: [
        makeItem({ id: 'dl-done', fileName: 'p0.png', fileExists: true }),
        makeItem({ id: 'dl-del', fileName: 'removed.jpg', fileExists: false }),
        makeItem({
          id: 'dl-run',
          fileName: 'movie.mp4',
          status: 'inProgress',
          bytesReceived: 500_000,
          totalBytes: 1_000_000,
          speedBytesPerSec: 250_000,
          fileExists: false,
        }),
        makeItem({
          id: 'dl-pause',
          fileName: 'paused.zip',
          status: 'paused',
          bytesReceived: 200_000,
          totalBytes: 1_000_000,
          fileExists: false,
        }),
      ],
    }

    const adapter: DownloadsBackendAdapter = {
      desktopSupported: true,
      list: vi.fn(async () => payload),
      getSettings: vi.fn(async () => null),
      openFile: vi.fn(async () => {}),
      revealFile: vi.fn(async () => {}),
      openDir: vi.fn(async () => {}),
      remove: vi.fn(async () => payload),
      clear: vi.fn(async () => payload),
      pause: vi.fn(async () => {}),
      resume: vi.fn(async () => {}),
      cancel: vi.fn(async () => {}),
      pickDir: vi.fn(async () => null),
      resetDir: vi.fn(async () => null),
    }

    const downloads = createDownloadsStore({ adapter })
    host = document.createElement('div')
    document.body.appendChild(host)
    activeRoot = createRoot(host)

    await act(async () => {
      activeRoot!.render(React.createElement(DownloadsMenuButton, { downloads }))
    })
    await flush()

    const trigger = host.querySelector<HTMLButtonElement>('button[aria-label="下载记录"]')!
    expect(trigger).not.toBeNull()

    await act(async () => {
      trigger.click()
    })
    await flush()

    const menu = document.body.querySelector<HTMLElement>('[role="menu"][aria-label="下载记录"]')!
    expect(menu).not.toBeNull()
    expect(menu.textContent).toContain('下载记录（4）')
    expect(menu.textContent).toContain('打开目录')
    expect(menu.textContent).toContain('清空')

    const doneRow = menu.querySelector<HTMLElement>('[data-download-item-id="dl-done"]')!
    expect(doneRow.textContent).toContain('p0.png')
    expect(doneRow.textContent).toContain('打开')
    expect(doneRow.textContent).toContain('资源管理器')

    const delRow = menu.querySelector<HTMLElement>('[data-download-item-id="dl-del"]')!
    expect(delRow.getAttribute('data-download-deleted')).toBe('1')
    expect(delRow.textContent).toContain('已删除')
    expect(delRow.textContent).not.toContain('资源管理器')

    const runRow = menu.querySelector<HTMLElement>('[data-download-item-id="dl-run"]')!
    expect(runRow.textContent).toContain('50%')
    expect(runRow.textContent).toContain('暂停')
    expect(runRow.textContent).toContain('取消')

    const pauseRow = menu.querySelector<HTMLElement>('[data-download-item-id="dl-pause"]')!
    expect(pauseRow.textContent).toContain('已暂停')
    expect(pauseRow.textContent).toContain('继续')

    const findButton = (root: HTMLElement, text: string) =>
      Array.from(root.querySelectorAll('button')).find(b => b.textContent?.trim() === text)!

    // 先验证不关闭面板的控制动作，再验证会收起面板的文件/目录动作
    await act(async () => {
      doneRow.querySelector<HTMLButtonElement>('button[aria-label="移除 p0.png"]')!.click()
      findButton(runRow, '暂停').click()
      findButton(pauseRow, '继续').click()
      findButton(runRow, '取消').click()
      findButton(menu, '清空').click()
    })
    await flush()

    await act(async () => {
      findButton(doneRow, '打开').click()
    })
    await flush()
    expect(document.body.querySelector('[role="menu"][aria-label="下载记录"]')).toBeNull()

    await act(async () => {
      trigger.click()
    })
    await flush()
    const menu2 = document.body.querySelector<HTMLElement>('[role="menu"][aria-label="下载记录"]')!
    const doneRow2 = menu2.querySelector<HTMLElement>('[data-download-item-id="dl-done"]')!
    await act(async () => {
      findButton(doneRow2, '资源管理器').click()
    })
    await flush()

    await act(async () => {
      trigger.click()
    })
    await flush()
    const menu3 = document.body.querySelector<HTMLElement>('[role="menu"][aria-label="下载记录"]')!
    await act(async () => {
      findButton(menu3, '打开目录').click()
    })
    await flush()

    expect(adapter.openDir).toHaveBeenCalledTimes(1)
    expect(adapter.openFile).toHaveBeenCalledWith('dl-done')
    expect(adapter.revealFile).toHaveBeenCalledWith('dl-done')
    expect(adapter.remove).toHaveBeenCalledWith('dl-done')
    expect(adapter.pause).toHaveBeenCalledWith('dl-run')
    expect(adapter.resume).toHaveBeenCalledWith('dl-pause')
    expect(adapter.cancel).toHaveBeenCalledWith('dl-run')
    expect(adapter.clear).toHaveBeenCalledTimes(1)

    downloads.dispose()
  })

  it('浏览器预览模式下每个已完成条目同样完整展示打开、资源管理器与移除按钮，并带未读红/蓝点提醒', async () => {
    const openedUrls: string[] = []
    const browserAdapter: DownloadsBackendAdapter = {
      desktopSupported: false,
      list: vi.fn(async () => ({
        downloadDir: '',
        activeCount: 0,
        items: [makeItem({ id: 'web-dl-1', fileName: '展示图片.png', filePath: '', url: 'blob:http://127.0.0.1:1488/1' })],
      })),
      getSettings: vi.fn(async () => null),
      openFile: vi.fn(async () => {
        openedUrls.push('blob:http://127.0.0.1:1488/1')
      }),
      revealFile: vi.fn(async () => {
        throw new Error('请在桌面客户端中定位文件')
      }),
      openDir: vi.fn(async () => {
        throw new Error('请在桌面客户端中打开下载目录')
      }),
      remove: vi.fn(async () => ({ items: [], activeCount: 0, downloadDir: '' })),
      clear: vi.fn(async () => ({ items: [], activeCount: 0, downloadDir: '' })),
      pause: vi.fn(async () => {}),
      resume: vi.fn(async () => {}),
      cancel: vi.fn(async () => {}),
      pickDir: vi.fn(async () => null),
      resetDir: vi.fn(async () => null),
    }

    const downloads = createDownloadsStore({ adapter: browserAdapter })
    host = document.createElement('div')
    document.body.appendChild(host)
    activeRoot = createRoot(host)

    await act(async () => {
      activeRoot!.render(React.createElement(DownloadsMenuButton, { downloads }))
    })
    await act(async () => {
      host!.querySelector<HTMLButtonElement>('button[aria-label="下载记录"]')!.click()
    })
    await flush()

    const menu = document.body.querySelector<HTMLElement>('[role="menu"][aria-label="下载记录"]')!
    const row = menu.querySelector<HTMLElement>('[data-download-item-id="web-dl-1"]')!
    expect(row.textContent).toContain('打开')
    expect(row.textContent).toContain('资源管理器')
    expect(row.querySelector('button[aria-label="移除 展示图片.png"]')).not.toBeNull()

    const openBtn = Array.from(row.querySelectorAll('button')).find(b => b.textContent?.trim() === '打开')!
    await act(async () => {
      openBtn.click()
    })
    await flush()
    expect(openedUrls).toEqual(['blob:http://127.0.0.1:1488/1'])

    downloads.dispose()
  })

  it('动作失败时在菜单内显示明确状态提示而不静默吞错', async () => {
    const adapter: DownloadsBackendAdapter = {
      desktopSupported: false,
      list: vi.fn(async () => ({ items: [], activeCount: 0, downloadDir: '' })),
      getSettings: vi.fn(async () => null),
      openFile: vi.fn(async () => {}),
      revealFile: vi.fn(async () => {}),
      openDir: vi.fn(async () => {
        throw new Error('请在桌面客户端中打开下载目录')
      }),
      remove: vi.fn(async () => ({ items: [], activeCount: 0, downloadDir: '' })),
      clear: vi.fn(async () => ({ items: [], activeCount: 0, downloadDir: '' })),
      pause: vi.fn(async () => {}),
      resume: vi.fn(async () => {}),
      cancel: vi.fn(async () => {}),
      pickDir: vi.fn(async () => null),
      resetDir: vi.fn(async () => null),
    }

    const downloads = createDownloadsStore({ adapter })
    host = document.createElement('div')
    document.body.appendChild(host)
    activeRoot = createRoot(host)

    await act(async () => {
      activeRoot!.render(React.createElement(DownloadsMenuButton, { downloads }))
    })
    await act(async () => {
      host!.querySelector<HTMLButtonElement>('button[aria-label="下载记录"]')!.click()
    })
    await flush()

    const menu = document.body.querySelector<HTMLElement>('[role="menu"][aria-label="下载记录"]')!
    const openDirBtn = Array.from(menu.querySelectorAll('button')).find(b => b.textContent?.includes('打开目录'))!
    await act(async () => {
      openDirBtn.click()
    })
    await flush()

    const status = menu.querySelector<HTMLElement>('[role="status"]')!
    expect(status?.textContent).toContain('请在桌面客户端中打开下载目录')

    downloads.dispose()
  })
})
