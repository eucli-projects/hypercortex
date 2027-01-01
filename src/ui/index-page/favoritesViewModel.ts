import { pickAssetDisplayName } from '../../assetDisplayName'
import { resolveAssetRef, type AssetLookup } from '../../assetLookup'
import type { AssetEntry } from '../../assetTypes'
import type { NoteMeta } from '../../core'
import type { EntityIcon } from '../../entityIcon'
import { getFolderById, getRefsByFolderId, type FavoriteItemRef, type HyperCortexFavoritesDocV1 } from '../../favorites'
import { assetToneFromKind, stableToneFromString, type HyperCortexToneId } from '../uiTones'

export type ResolvedFavoriteItem =
  | {
      kind: 'folder'
      ref: FavoriteItemRef
      folderId: string
      title: string
      subtitle: string
      typeLabel: '收藏夹'
      badgePrimary: string
      badgeSecondary?: string
      tone: HyperCortexToneId
      icon?: EntityIcon
      targetRef: string
    }
  | {
      kind: 'note'
      ref: FavoriteItemRef
      note: NoteMeta
      title: string
      subtitle: string
      typeLabel: '笔记'
      badgePrimary: string
      badgeSecondary?: string
      tone: HyperCortexToneId
      icon?: EntityIcon
      targetRef: string
    }
  | {
      kind: 'asset'
      ref: FavoriteItemRef
      asset: AssetEntry
      title: string
      subtitle: string
      typeLabel: '附件'
      badgePrimary: string
      badgeSecondary?: string
      tone: HyperCortexToneId
      icon?: EntityIcon
      thumbnailUrl?: string
      targetRef: string
    }

export function formatTimeAgo(ts: number): string {
  if (!Number.isFinite(ts) || ts <= 0) return '时间未知'
  const delta = Math.max(0, Date.now() - ts)
  const minute = 60 * 1000
  const hour = 60 * minute
  const day = 24 * hour
  if (delta < minute) return '刚刚更新'
  if (delta < hour) return `${Math.floor(delta / minute)} 分钟前`
  if (delta < day) return `${Math.floor(delta / hour)} 小时前`
  if (delta < day * 30) return `${Math.floor(delta / day)} 天前`
  return new Date(ts).toLocaleDateString('zh-CN')
}

export function formatCountLabel(count: number, singular: string): string {
  const safe = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0
  return `${safe} 个${singular}`
}

export function formatFileSize(size: number): string {
  if (!Number.isFinite(size) || size <= 0) return '未知大小'
  const units = ['B', 'KB', 'MB', 'GB']
  let value = size
  let unitIndex = 0
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024
    unitIndex += 1
  }
  const text = value >= 10 || unitIndex === 0 ? value.toFixed(0) : value.toFixed(1)
  return `${text} ${units[unitIndex]}`
}

/** 过滤失效引用并将当前收藏夹内条目规整为三视角共用的统一展示模型。 */
export function resolveVisibleFavoriteItems(params: {
  doc: HyperCortexFavoritesDocV1
  refs: readonly FavoriteItemRef[]
  noteIndex?: Record<string, NoteMeta>
  assetLookup: AssetLookup
}): ResolvedFavoriteItem[] {
  const { doc, refs, noteIndex, assetLookup } = params
  const items: ResolvedFavoriteItem[] = []

  for (const ref of refs) {
    if (ref.kind === 'folder') {
      const folder = getFolderById(doc, ref.targetId)
      if (!folder) continue
      const refCount = getRefsByFolderId(doc, folder.id).length
      items.push({
        kind: 'folder',
        ref,
        folderId: folder.id,
        title: String(folder.title || '').trim() || '未命名收藏夹',
        subtitle: String(folder.description || '').trim(),
        typeLabel: '收藏夹',
        badgePrimary: formatCountLabel(refCount, '项目'),
        tone: stableToneFromString(folder.id || folder.title || 'folder'),
        icon: folder.icon,
        targetRef: folder.id,
      })
      continue
    }

    if (ref.kind === 'note') {
      const note = noteIndex?.[ref.targetId]
      if (!note) continue
      items.push({
        kind: 'note',
        ref,
        note,
        title: String(note.title || '').trim() || '未命名笔记',
        subtitle: String(note.description || '').trim(),
        typeLabel: '笔记',
        badgePrimary: formatTimeAgo(note.updatedAtMs),
        tone: 'lavender',
        icon: note.icon,
        targetRef: note.dir,
      })
      continue
    }

    if (ref.kind === 'asset') {
      const asset = resolveAssetRef(assetLookup, ref.targetId)
      if (!asset) continue
      const name = pickAssetDisplayName({
        explicitName: asset.displayName,
        indexName: asset.sourceName || asset.fileName,
        ext: asset.ext,
      })
      items.push({
        kind: 'asset',
        ref,
        asset,
        title: name,
        subtitle: String(asset.remark || asset.relPath || asset.fileName || '').trim(),
        typeLabel: '附件',
        badgePrimary: formatFileSize(asset.size),
        badgeSecondary: formatTimeAgo(asset.modifiedMs),
        tone: assetToneFromKind(asset.kind),
        icon: asset.icon,
        thumbnailUrl: asset.thumbnailUrl || undefined,
        targetRef: asset.assetId,
      })
    }
  }

  return items
}

/**
 * 在可见子集内把 activeId 移动到 overId 位置，同时原地保留隐藏/失效引用的槽位，
 * 产出完整有序标识数组交给 reorderRefsInFolder 落盘，与右侧收藏夹栏顺序严格单一事实源。
 */
export function reorderVisibleFavoriteRefIds(
  allRefs: readonly FavoriteItemRef[],
  visibleRefs: readonly FavoriteItemRef[],
  activeId: string,
  overId: string,
): string[] | null {
  const from = visibleRefs.findIndex(ref => ref.id === activeId)
  const to = visibleRefs.findIndex(ref => ref.id === overId)
  if (from < 0 || to < 0 || from === to) return null

  const reorderedVisible = visibleRefs.map(ref => ref.id)
  const [moved] = reorderedVisible.splice(from, 1)
  reorderedVisible.splice(to, 0, moved)

  const visibleSet = new Set(reorderedVisible)
  let cursor = 0
  return allRefs.map(ref => (visibleSet.has(ref.id) ? reorderedVisible[cursor++] : ref.id))
}
