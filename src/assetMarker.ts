import { pickAssetDisplayName } from './assetDisplayName'
import type { HyperCortexNoteResourceRef } from './noteSchema'

/** 附件占位符匹配正则：支持 {{asset:ref}}、{{asset:ref||width}} 与 {{asset:ref|显示名|width}}。 */
export const ASSET_MARKER_PATTERN = /\{\{asset:([^}\n]+?)\}\}/g

export type ParsedAssetMarker = {
  ref: string
  assetId: string
  ext: string
  displayName: string
  nameIsDefault: boolean
  width?: number
}

/** 解析附件占位符正文（不含外层 {{asset: 与 }}）；非法或缺少 ref 返回 null。 */
export function parseAssetMarkerBody(bodyRaw: string): ParsedAssetMarker | null {
  const body = String(bodyRaw || '').trim()
  if (!body) return null

  let refText = body
  let explicitName = ''
  let widthStr = ''

  const dbl = body.indexOf('||')
  if (dbl >= 0) {
    refText = body.slice(0, dbl).trim()
    widthStr = body.slice(dbl + 2).trim()
  } else {
    const parts = body.split('|')
    refText = String(parts[0] || '').trim()
    explicitName = String(parts[1] || '').trim()
    widthStr = String(parts[2] || '').trim()
  }

  const ref = String(refText || '').trim()
  if (!ref) return null
  const dotIdx = ref.lastIndexOf('.')
  const assetId = dotIdx > 0 ? ref.slice(0, dotIdx) : ref
  const ext = dotIdx > 0 ? ref.slice(dotIdx + 1).toLowerCase() : ''
  const name0 = String(explicitName || '').trim()
  const nameIsDefault = !name0
  const displayName = name0 || pickAssetDisplayName({ explicitName: '', ext }) || ref
  const widthNum = widthStr ? Number(widthStr) : NaN
  const width = Number.isFinite(widthNum) && widthNum > 0 ? widthNum : undefined
  return { ref, assetId, ext, displayName: nameIsDefault ? ref : displayName, nameIsDefault, width }
}

// 资产引用标记的生成规则：协议双实现——后端 backend-go/helpers.go 的 assetMarker 是数据侧实现
// （上传结果携带的 marker），默认宽度规则（图片 320、视频 480）改动时两端必须同步。
export function buildAssetMarker(asset: Pick<HyperCortexNoteResourceRef, 'assetId' | 'ext' | 'kind'>): string {
  const assetId = String(asset.assetId || '').trim()
  const ext = String(asset.ext || '').trim().toLowerCase()
  const ref = ext ? `${assetId}.${ext}` : assetId
  const defaultWidth = asset.kind === 'image' ? 320 : asset.kind === 'video' ? 480 : 0
  return defaultWidth ? `{{asset:${ref}||${defaultWidth}}}` : `{{asset:${ref}}}`
}

export function buildAssetMarkerBlock(assets: Pick<HyperCortexNoteResourceRef, 'assetId' | 'ext' | 'kind'>[]): string {
  return assets.map(buildAssetMarker).filter(Boolean).join('\n')
}

export function formatAssetMarkerInsertion(markerBlock: string, before: string, after: string): string {
  const insert = String(markerBlock || '')
  if (!insert) return ''
  const prefix = before && !/\s$/.test(before) ? '\n' : ''
  const suffix = after && !/^\s/.test(after) ? '\n' : ''
  return `${prefix}${insert}${suffix}`
}
