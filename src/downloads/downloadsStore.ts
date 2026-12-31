import {
  EMPTY_DOWNLOADS_PAYLOAD,
  normalizeDownloadsPayload,
  type AppDownloadItem,
  type AppDownloadSettings,
  type AppDownloadsPayload,
  type DownloadStatus,
} from './downloadModel'

export type DownloadsStoreSnapshot = {
  payload: AppDownloadsPayload
  settings: AppDownloadSettings | null
  desktopSupported: boolean
  loaded: boolean
  hasUnread: boolean
}

export type BrowserDownloadRecordInput = {
  fileName: string
  bytesSize?: number | null
  url?: string
}

export type DownloadsService = {
  readonly desktopSupported: boolean
  getSnapshot: () => DownloadsStoreSnapshot
  subscribe: (listener: () => void) => () => void
  refresh: () => Promise<AppDownloadsPayload>
  refreshSettings: () => Promise<AppDownloadSettings | null>
  openFile: (id: string) => Promise<void>
  revealFile: (id: string) => Promise<void>
  openDir: () => Promise<void>
  remove: (id: string) => Promise<AppDownloadsPayload>
  clear: () => Promise<AppDownloadsPayload>
  pause: (id: string) => Promise<void>
  resume: (id: string) => Promise<void>
  cancel: (id: string) => Promise<void>
  pickDir: () => Promise<AppDownloadSettings | null>
  resetDir: () => Promise<AppDownloadSettings | null>
  markAllRead: () => void
  recordBrowserDownload: (input: BrowserDownloadRecordInput) => void
  dispose: () => void
}

export type DownloadsBackendAdapter = {
  desktopSupported: boolean
  list: () => Promise<AppDownloadsPayload>
  getSettings: () => Promise<AppDownloadSettings | null>
  openFile: (id: string) => Promise<void>
  revealFile: (id: string) => Promise<void>
  openDir: () => Promise<void>
  remove: (id: string) => Promise<AppDownloadsPayload>
  clear: () => Promise<AppDownloadsPayload>
  pause: (id: string) => Promise<void>
  resume: (id: string) => Promise<void>
  cancel: (id: string) => Promise<void>
  pickDir: () => Promise<AppDownloadSettings | null>
  resetDir: () => Promise<AppDownloadSettings | null>
  subscribeEvents?: (handlers: {
    onDownloadsUpdated: (payload: AppDownloadsPayload) => void
    onSettingsUpdated: (settings: AppDownloadSettings) => void
  }) => () => void
}

const MAX_BROWSER_RECORDS = 200
const BROWSER_DESKTOP_ONLY_MESSAGE = '当前为浏览器预览模式，文件保存在浏览器默认下载目录；在桌面客户端中可直接定位本地文件或打开目录'

export function createBrowserDownloadsAdapter(
  now: () => number = () => Date.now(),
  openUrl: (url: string) => void = url => {
    if (typeof window !== 'undefined') window.open(url, '_blank', 'noopener,noreferrer')
  },
): DownloadsBackendAdapter & {
  appendCompleted: (input: BrowserDownloadRecordInput) => AppDownloadsPayload
} {
  let records: AppDownloadItem[] = []
  let seq = 0

  const snapshot = (): AppDownloadsPayload => ({
    items: [...records],
    activeCount: 0,
    downloadDir: '',
  })

  return {
    desktopSupported: false,
    async list() {
      return snapshot()
    },
    async getSettings() {
      return null
    },
    async openFile(id: string) {
      const target = records.find(item => item.id === id)
      if (!target) throw new Error('下载记录不存在')
      if (!target.url) throw new Error('浏览器预览模式无法直接打开该文件，请在浏览器下载列表中打开')
      openUrl(target.url)
    },
    async revealFile() {
      throw new Error(BROWSER_DESKTOP_ONLY_MESSAGE)
    },
    async openDir() {
      throw new Error(BROWSER_DESKTOP_ONLY_MESSAGE)
    },
    async remove(id: string) {
      records = records.filter(item => item.id !== id)
      return snapshot()
    },
    async clear() {
      records = []
      return snapshot()
    },
    async pause() {
      throw new Error(BROWSER_DESKTOP_ONLY_MESSAGE)
    },
    async resume() {
      throw new Error(BROWSER_DESKTOP_ONLY_MESSAGE)
    },
    async cancel() {
      throw new Error(BROWSER_DESKTOP_ONLY_MESSAGE)
    },
    async pickDir() {
      throw new Error(BROWSER_DESKTOP_ONLY_MESSAGE)
    },
    async resetDir() {
      throw new Error(BROWSER_DESKTOP_ONLY_MESSAGE)
    },
    appendCompleted(input: BrowserDownloadRecordInput) {
      seq += 1
      const ts = now()
      const item: AppDownloadItem = {
        id: `web-dl-${ts}-${seq}`,
        fileName: String(input.fileName || 'download'),
        filePath: '',
        url: String(input.url || ''),
        status: 'completed',
        bytesSize: typeof input.bytesSize === 'number' && Number.isFinite(input.bytesSize) && input.bytesSize >= 0
          ? input.bytesSize
          : null,
        startedAtMs: ts,
        finishedAtMs: ts,
        error: null,
        fileExists: true,
      }
      records = [item, ...records].slice(0, MAX_BROWSER_RECORDS)
      return snapshot()
    },
  }
}

export function createDownloadsStore(options: {
  adapter: DownloadsBackendAdapter
  onToast?: (message: string) => void
  now?: () => number
  onBrowserAppend?: (input: BrowserDownloadRecordInput) => AppDownloadsPayload
}): DownloadsService {
  const { adapter, onToast, onBrowserAppend } = options
  const listeners = new Set<() => void>()
  let snapshot: DownloadsStoreSnapshot = {
    payload: EMPTY_DOWNLOADS_PAYLOAD,
    settings: null,
    desktopSupported: adapter.desktopSupported,
    loaded: !adapter.desktopSupported,
    hasUnread: false,
  }
  let initialized = false
  let transitionsReady = !adapter.desktopSupported
  let seenStatuses = new Map<string, DownloadStatus>()
  let unsubscribeEvents: (() => void) | null = null

  const emitChange = () => {
    for (const listener of listeners) {
      listener()
    }
  }

  const updateSnapshot = (next: Partial<DownloadsStoreSnapshot>) => {
    snapshot = { ...snapshot, ...next }
    emitChange()
  }

  const applyPayload = (rawPayload: Partial<AppDownloadsPayload> | null | undefined, allowNotify: boolean) => {
    const normalized = normalizeDownloadsPayload(rawPayload)
    let markUnread = false
    if (!transitionsReady) {
      seenStatuses = new Map(normalized.items.map(item => [item.id, item.status]))
      transitionsReady = true
    } else if (allowNotify) {
      for (const item of normalized.items) {
        const previous = seenStatuses.get(item.id)
        if (!previous || item.status !== previous) {
          markUnread = true
        }
        if (onToast) {
          if (item.status === 'completed' && previous !== 'completed') {
            onToast(`已下载：${item.fileName}`)
          } else if (item.status === 'failed' && previous !== 'failed' && item.error !== '已取消') {
            const reason = item.error ? `（${item.error}）` : ''
            onToast(`下载失败：${item.fileName}${reason}`)
          }
        }
      }
      seenStatuses = new Map(normalized.items.map(item => [item.id, item.status]))
    } else {
      seenStatuses = new Map(normalized.items.map(item => [item.id, item.status]))
    }
    updateSnapshot({
      payload: normalized,
      loaded: true,
      hasUnread: markUnread ? true : snapshot.hasUnread,
    })
    return normalized
  }

  const ensureInitialized = () => {
    if (initialized) return
    initialized = true
    if (adapter.subscribeEvents) {
      unsubscribeEvents = adapter.subscribeEvents({
        onDownloadsUpdated: nextPayload => {
          applyPayload(nextPayload, true)
        },
        onSettingsUpdated: nextSettings => {
          updateSnapshot({ settings: nextSettings })
        },
      })
    }
    if (adapter.desktopSupported) {
      void adapter.list().then(
        payload => applyPayload(payload, false),
        () => {
          updateSnapshot({ loaded: true })
        },
      )
      void adapter.getSettings().then(
        settings => updateSnapshot({ settings }),
        () => {},
      )
    }
  }

  return {
    desktopSupported: adapter.desktopSupported,
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener)
      ensureInitialized()
      return () => {
        listeners.delete(listener)
      }
    },
    async refresh() {
      ensureInitialized()
      const payload = await adapter.list()
      return applyPayload(payload, false)
    },
    async refreshSettings() {
      ensureInitialized()
      const settings = await adapter.getSettings()
      updateSnapshot({ settings })
      return settings
    },
    openFile: id => adapter.openFile(id),
    revealFile: id => adapter.revealFile(id),
    openDir: () => adapter.openDir(),
    async remove(id) {
      const payload = await adapter.remove(id)
      return applyPayload(payload, false)
    },
    async clear() {
      const payload = await adapter.clear()
      return applyPayload(payload, false)
    },
    pause: id => adapter.pause(id),
    resume: id => adapter.resume(id),
    cancel: id => adapter.cancel(id),
    async pickDir() {
      const next = await adapter.pickDir()
      if (next) updateSnapshot({ settings: next })
      return next
    },
    async resetDir() {
      const next = await adapter.resetDir()
      if (next) updateSnapshot({ settings: next })
      return next
    },
    markAllRead() {
      if (!snapshot.hasUnread) return
      updateSnapshot({ hasUnread: false })
    },
    recordBrowserDownload(input) {
      if (adapter.desktopSupported || !onBrowserAppend) return
      const payload = onBrowserAppend(input)
      applyPayload(payload, true)
    },
    dispose() {
      unsubscribeEvents?.()
      unsubscribeEvents = null
      listeners.clear()
    },
  }
}
