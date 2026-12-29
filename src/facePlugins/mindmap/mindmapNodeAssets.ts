import { pickAssetDisplayName } from '../../assetDisplayName'
import type { ParsedAssetMarker } from '../../assetMarker'
import { kindFromMime, mimeFromExt, type VaultScope } from '../../core'
import type { AssetsService } from '../../gateway/types'

export type MindmapAssetMediaKind = 'image' | 'video' | 'audio' | 'document'

export type MindmapAssetEntry = {
  status: 'loading' | 'ready' | 'error'
  kind: MindmapAssetMediaKind
  blobUrl?: string
  displayName: string
  naturalWidth?: number
  naturalHeight?: number
}

export type MindmapAssetResolver = {
  resolve: (parsed: ParsedAssetMarker) => MindmapAssetEntry
  dispose: () => void
}

const DEFAULT_IMAGE_WIDTH = 220
const MAX_IMAGE_WIDTH = 340
const MAX_IMAGE_HEIGHT = 260
const DEFAULT_IMAGE_HEIGHT = 140

/** 依据附件扩展名推断媒体类别（图片 / 视频 / 音频 / 文档）。 */
export function inferMindmapAssetKind(ext: string): MindmapAssetMediaKind {
  const mime = mimeFromExt(ext)
  const kind = mime ? kindFromMime(mime) : 'document'
  if (kind === 'image' || kind === 'video' || kind === 'audio') return kind
  return 'document'
}

/** 按比例约束导图节点图片展示尺寸，避免超大原图撑爆导图布局。 */
export function computeMindmapImageSize(
  markerWidth: number | undefined,
  naturalWidth: number | undefined,
  naturalHeight: number | undefined,
): { width: number; height: number } {
  const targetWidth = Math.min(
    MAX_IMAGE_WIDTH,
    Math.max(48, Math.round(markerWidth && markerWidth > 0 ? markerWidth : DEFAULT_IMAGE_WIDTH)),
  )
  const nw = Number(naturalWidth || 0)
  const nh = Number(naturalHeight || 0)
  if (!(nw > 0 && nh > 0)) {
    return { width: targetWidth, height: Math.min(MAX_IMAGE_HEIGHT, Math.round(targetWidth * 0.65) || DEFAULT_IMAGE_HEIGHT) }
  }
  let width = targetWidth
  let height = Math.round((width * nh) / nw)
  if (height > MAX_IMAGE_HEIGHT) {
    height = MAX_IMAGE_HEIGHT
    width = Math.max(32, Math.round((height * nw) / nh))
  }
  return { width, height }
}

function measureImageDimensions(src: string): Promise<{ width: number; height: number } | null> {
  if (typeof Image === 'undefined') return Promise.resolve(null)
  return new Promise(resolve => {
    const img = new Image()
    img.onload = () => {
      const w = Number(img.naturalWidth || 0)
      const h = Number(img.naturalHeight || 0)
      resolve(w > 0 && h > 0 ? { width: w, height: h } : null)
    }
    img.onerror = () => resolve(null)
    img.src = src
  })
}

/**
 * 思维导图节点附件异步解析缓存器：
 * simple-mind-map 同步调用 customCreateNodeContent 并立即测量尺寸，因此首帧返回占位态并触发异步加载，
 * 资源（及图片真实宽高）就绪后写入缓存并回调 onResolved 触发一次重绘。
 */
export function createMindmapAssetResolver(opts: {
  assets?: AssetsService
  scope?: VaultScope
  onResolved: () => void
}): MindmapAssetResolver {
  const cache = new Map<string, MindmapAssetEntry>()
  let disposed = false
  let indexPromise: Promise<Record<string, { displayName?: string }> | null> | null = null

  const loadIndexMap = (): Promise<Record<string, { displayName?: string }> | null> => {
    if (!opts.assets || !opts.scope) return Promise.resolve(null)
    if (!indexPromise) {
      indexPromise = opts.assets
        .ensureAssetsIndex(opts.scope)
        .then(res => (res?.assets as Record<string, { displayName?: string }> | undefined) ?? null)
        .catch(() => null)
    }
    return indexPromise
  }

  const notify = () => {
    if (!disposed) opts.onResolved()
  }

  return {
    resolve(parsed: ParsedAssetMarker): MindmapAssetEntry {
      const kind = inferMindmapAssetKind(parsed.ext)
      const fallbackName = parsed.nameIsDefault
        ? pickAssetDisplayName({ explicitName: '', ext: parsed.ext }) || parsed.ref
        : parsed.displayName

      // 无网关（如纯静态历史预览）直接给出可读的静态徽标，不发异步请求。
      if (!opts.assets || !opts.scope) {
        return { status: 'ready', kind: 'document', displayName: fallbackName }
      }

      const cached = cache.get(parsed.ref)
      if (cached) {
        return parsed.nameIsDefault ? cached : { ...cached, displayName: parsed.displayName }
      }

      const loadingEntry: MindmapAssetEntry = {
        status: 'loading',
        kind,
        displayName: fallbackName,
      }
      cache.set(parsed.ref, loadingEntry)

      const assets = opts.assets
      const scope = opts.scope
      void (async () => {
        try {
          if (kind === 'document') {
            const indexMap = await loadIndexMap()
            if (disposed) return
            const indexedName = String(indexMap?.[parsed.ref]?.displayName || '').trim()
            cache.set(parsed.ref, { status: 'ready', kind: 'document', displayName: indexedName || fallbackName })
            notify()
            return
          }

          const [indexMap, blobUrl] = await Promise.all([
            loadIndexMap(),
            assets.getAssetBlobUrl(scope, parsed.assetId, parsed.ext),
          ])
          if (disposed) return
          const indexedName = String(indexMap?.[parsed.ref]?.displayName || '').trim()
          const resolvedName = indexedName || fallbackName

          if (kind === 'image') {
            const dims = await measureImageDimensions(blobUrl)
            if (disposed) return
            cache.set(parsed.ref, {
              status: 'ready',
              kind: 'image',
              blobUrl,
              displayName: resolvedName,
              naturalWidth: dims?.width,
              naturalHeight: dims?.height,
            })
            notify()
            return
          }

          cache.set(parsed.ref, {
            status: 'ready',
            kind,
            blobUrl,
            displayName: resolvedName,
          })
          notify()
        } catch {
          if (disposed) return
          cache.set(parsed.ref, { status: 'error', kind, displayName: fallbackName })
          notify()
        }
      })()

      return loadingEntry
    },
    dispose() {
      disposed = true
      cache.clear()
    },
  }
}
