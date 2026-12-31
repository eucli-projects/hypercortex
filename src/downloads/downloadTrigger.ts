import { buildCleanDownloadFileName } from './downloadModel'
import type { DownloadsService } from './downloadsStore'

const MAX_RETAINED_TEMP_BLOB_URLS = 40
const retainedTempBlobUrls: string[] = []

function dataUrlToBlob(dataUrl: string): Blob {
  const commaIdx = dataUrl.indexOf(',')
  if (commaIdx < 0) return new Blob([dataUrl], { type: 'application/octet-stream' })
  const header = dataUrl.slice(0, commaIdx)
  const payload = dataUrl.slice(commaIdx + 1)
  const mime = (header.match(/^data:([^;,]+)/i) || [])[1] || 'application/octet-stream'
  if (/;base64$/i.test(header)) {
    const binary = atob(payload)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i)
    }
    return new Blob([bytes], { type: mime })
  }
  return new Blob([decodeURIComponent(payload)], { type: mime })
}

function retainTempBlobUrl(url: string): void {
  retainedTempBlobUrls.push(url)
  while (retainedTempBlobUrls.length > MAX_RETAINED_TEMP_BLOB_URLS) {
    const evicted = retainedTempBlobUrls.shift()
    if (evicted) URL.revokeObjectURL(evicted)
  }
}

export function clearRetainedDownloadBlobUrls(): void {
  while (retainedTempBlobUrls.length > 0) {
    const url = retainedTempBlobUrls.shift()
    if (url) URL.revokeObjectURL(url)
  }
}

function summarizeDownloadUrl(raw: string): string {
  const trimmed = String(raw || '').trim()
  if (/^data:/i.test(trimmed)) {
    const commaIdx = trimmed.indexOf(',')
    return (commaIdx >= 0 ? trimmed.slice(0, commaIdx) : trimmed).slice(0, 120)
  }
  return trimmed.slice(0, 512)
}

export function triggerUrlDownload(input: {
  url: string
  fileName: string
  bytesSize?: number | null
  downloads?: Pick<DownloadsService, 'desktopSupported' | 'recordBrowserDownload'>
  doc?: Document
}): { fileName: string; bytesSize: number | null } {
  const rawUrl = String(input.url || '').trim()
  if (!rawUrl) throw new Error('下载地址不能为空')

  const cleanFileName = buildCleanDownloadFileName(input.fileName, undefined, 'download')
  let resolvedHref = rawUrl
  let resolvedBytesSize =
    typeof input.bytesSize === 'number' && Number.isFinite(input.bytesSize) && input.bytesSize >= 0
      ? input.bytesSize
      : null

  if (/^data:/i.test(rawUrl) && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    const blob = dataUrlToBlob(rawUrl)
    if (resolvedBytesSize === null) resolvedBytesSize = blob.size
    resolvedHref = URL.createObjectURL(blob)
    retainTempBlobUrl(resolvedHref)
  }

  const targetDoc = input.doc || document
  const anchor = targetDoc.createElement('a')
  anchor.href = resolvedHref
  anchor.download = cleanFileName
  anchor.style.display = 'none'
  const mount = targetDoc.body || targetDoc.documentElement
  mount.appendChild(anchor)
  try {
    anchor.click()
  } finally {
    anchor.remove()
  }

  if (input.downloads && !input.downloads.desktopSupported) {
    input.downloads.recordBrowserDownload({
      fileName: cleanFileName,
      bytesSize: resolvedBytesSize,
      url: /^blob:/i.test(resolvedHref) ? resolvedHref : summarizeDownloadUrl(rawUrl),
    })
  }

  return { fileName: cleanFileName, bytesSize: resolvedBytesSize }
}

/** 直接通过 Blob 触发下载（跳过 Base64 编码开销，适用于视频截帧等大尺寸二进制产物）。 */
export function triggerBlobDownload(input: {
  blob: Blob
  fileName: string
  downloads?: Pick<DownloadsService, 'desktopSupported' | 'recordBrowserDownload'>
  doc?: Document
}): { fileName: string; bytesSize: number | null } {
  const url = URL.createObjectURL(input.blob)
  retainTempBlobUrl(url)
  return triggerUrlDownload({
    url,
    fileName: input.fileName,
    bytesSize: input.blob.size,
    downloads: input.downloads,
    doc: input.doc,
  })
}
