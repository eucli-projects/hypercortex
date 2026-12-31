import { describe, expect, it, vi } from 'vitest'
import {
  createBrowserDownloadsAdapter,
  createDownloadsStore,
  type DownloadsBackendAdapter,
} from './downloadsStore'
import type { AppDownloadItem, AppDownloadSettings, AppDownloadsPayload } from './downloadModel'

function makeItem(overrides: Partial<AppDownloadItem> = {}): AppDownloadItem {
  return {
    id: 'dl-1',
    fileName: 'export.png',
    filePath: 'D:\\data\\downloads\\export.png',
    url: 'blob:http://tauri.localhost/1',
    status: 'completed',
    bytesSize: 2048,
    startedAtMs: 1000,
    finishedAtMs: 1100,
    fileExists: true,
    ...overrides,
  }
}

describe('downloadsStore 状态与通知流', () => {
  it('桌面端初始化加载历史记录不刷屏提示，仅在后续完成或失败转换时触发提示', async () => {
    const toasts: string[] = []
    const handlers: {
      onDownloadsUpdated?: (p: AppDownloadsPayload) => void
      onSettingsUpdated?: (s: AppDownloadSettings) => void
    } = {}

    const initialPayload: AppDownloadsPayload = {
      downloadDir: 'D:\\data\\downloads',
      activeCount: 0,
      items: [makeItem({ id: 'dl-old', fileName: 'old.png', status: 'completed' })],
    }
    const adapter: DownloadsBackendAdapter = {
      desktopSupported: true,
      list: vi.fn(async () => initialPayload),
      getSettings: vi.fn(async () => ({
        downloadDir: 'D:\\data\\downloads',
        defaultDownloadDir: 'D:\\data\\downloads',
        customDownloadDir: null,
        isCustom: false,
      })),
      openFile: vi.fn(async () => {}),
      revealFile: vi.fn(async () => {}),
      openDir: vi.fn(async () => {}),
      remove: vi.fn(async () => ({ downloadDir: 'D:\\data\\downloads', activeCount: 0, items: [] })),
      clear: vi.fn(async () => ({ downloadDir: 'D:\\data\\downloads', activeCount: 0, items: [] })),
      pause: vi.fn(async () => {}),
      resume: vi.fn(async () => {}),
      cancel: vi.fn(async () => {}),
      pickDir: vi.fn(async () => null),
      resetDir: vi.fn(async () => null),
      subscribeEvents: nextHandlers => {
        handlers.onDownloadsUpdated = nextHandlers.onDownloadsUpdated
        handlers.onSettingsUpdated = nextHandlers.onSettingsUpdated
        return () => {}
      },
    }

    const store = createDownloadsStore({ adapter, onToast: msg => toasts.push(msg) })
    const listener = vi.fn()
    const unsub = store.subscribe(listener)

    await Promise.resolve()
    await Promise.resolve()

    expect(store.getSnapshot().loaded).toBe(true)
    expect(store.getSnapshot().hasUnread).toBe(false)
    expect(store.getSnapshot().payload.items).toHaveLength(1)
    expect(toasts).toEqual([])

    handlers.onDownloadsUpdated?.({
      downloadDir: 'D:\\data\\downloads',
      activeCount: 1,
      items: [
        makeItem({ id: 'dl-new', fileName: '导图.xmind', status: 'inProgress', fileExists: false }),
        makeItem({ id: 'dl-old', fileName: 'old.png', status: 'completed' }),
      ],
    })
    expect(toasts).toEqual([])
    expect(store.getSnapshot().hasUnread).toBe(true)
    store.markAllRead()
    expect(store.getSnapshot().hasUnread).toBe(false)

    handlers.onDownloadsUpdated?.({
      downloadDir: 'D:\\data\\downloads',
      activeCount: 0,
      items: [
        makeItem({ id: 'dl-new', fileName: '导图.xmind', status: 'completed', fileExists: true }),
        makeItem({ id: 'dl-old', fileName: 'old.png', status: 'completed' }),
      ],
    })
    expect(toasts).toEqual(['已下载：导图.xmind'])

    handlers.onDownloadsUpdated?.({
      downloadDir: 'D:\\data\\downloads',
      activeCount: 0,
      items: [
        makeItem({ id: 'dl-fail', fileName: 'broken.mp4', status: 'failed', error: '磁盘已满', fileExists: false }),
        makeItem({ id: 'dl-cancel', fileName: 'canceled.mp4', status: 'failed', error: '已取消', fileExists: false }),
      ],
    })
    expect(toasts).toEqual(['已下载：导图.xmind', '下载失败：broken.mp4（磁盘已满）'])

    handlers.onSettingsUpdated?.({
      downloadDir: 'E:\\MyDownloads',
      defaultDownloadDir: 'D:\\data\\downloads',
      customDownloadDir: 'E:\\MyDownloads',
      isCustom: true,
    })
    expect(store.getSnapshot().settings?.isCustom).toBe(true)

    unsub()
    store.dispose()
  })

  it('浏览器模式记录触发的下载、支持直接打开文件并支持单条移除与清空', async () => {
    const toasts: string[] = []
    const opened: string[] = []
    const browserAdapter = createBrowserDownloadsAdapter(
      () => 1_700_000_000_000,
      url => opened.push(url),
    )
    const store = createDownloadsStore({
      adapter: browserAdapter,
      onToast: msg => toasts.push(msg),
      onBrowserAppend: browserAdapter.appendCompleted,
    })

    store.recordBrowserDownload({ fileName: '展示图片.png', bytesSize: 4096, url: 'blob:http://127.0.0.1:1488/a.png' })
    expect(store.getSnapshot().payload.items).toHaveLength(1)
    expect(store.getSnapshot().hasUnread).toBe(true)
    expect(store.getSnapshot().payload.items[0].fileName).toBe('展示图片.png')
    expect(store.getSnapshot().payload.items[0].bytesSize).toBe(4096)
    expect(toasts).toEqual(['已下载：展示图片.png'])

    const id = store.getSnapshot().payload.items[0].id
    await store.openFile(id)
    expect(opened).toEqual(['blob:http://127.0.0.1:1488/a.png'])

    await store.remove(id)
    expect(store.getSnapshot().payload.items).toHaveLength(0)

    store.recordBrowserDownload({ fileName: '导图.svg', bytesSize: 1024 })
    await store.clear()
    expect(store.getSnapshot().payload.items).toHaveLength(0)

    await expect(store.revealFile('missing')).rejects.toThrow('桌面客户端')
    await expect(store.openDir()).rejects.toThrow('桌面客户端')
  })
})
