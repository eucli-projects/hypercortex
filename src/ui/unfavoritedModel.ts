import { pickAssetDisplayName } from '../assetDisplayName'
import { buildAssetLookup } from '../assetLookup'
import { assetRefKey, type AssetEntry } from '../assetTypes'
import type { NoteMeta } from '../core'
import { isDraftNoteId } from '../drafts'
import { getAllFolders, getRefsByFolderId, type FavoriteFolder, type HyperCortexFavoritesDocV1 } from '../favorites'
import { filterAllNotes } from './AllNotesPage'
import { folderDisplayTitle } from './favoritesTree'
import type { NoteCardInfo } from './noteCardInfo'

export type UnfavoritedCategory = 'notes' | 'assets' | 'folders'

export type UnfavoritedFolderItem = {
  folder: FavoriteFolder
  title: string
  description: string
  itemCount: number
  updatedAtMs: number
}

export type UnfavoritedSnapshot = {
  notes: NoteMeta[]
  assets: AssetEntry[]
  folders: UnfavoritedFolderItem[]
}

function tokenizeQuery(rawQuery: string): string[] {
  return String(rawQuery || '')
    .trim()
    .toLowerCase()
    .split(/\s+/g)
    .filter(Boolean)
}

function assetSortTimestamp(asset: AssetEntry): number {
  return Number(asset.updatedAtMs || asset.modifiedMs || asset.uploadedAtMs || asset.createdAtMs || 0)
}

/**
 * 收集全库未被任何有效收藏夹引用的实体快照（单一事实源，纯派生零冗余）：
 * - 仅统计目标收藏夹实体仍然存在的有效引用桶，自动忽略悬空脏引用；
 * - 笔记排除内存草稿；附件同时兼容 `id.ext` 与旧版裸 `assetId`；收藏夹排除根收藏夹自身；
 * - 三类结果统一按最近更新时间倒序排列。
 */
export function collectUnfavoritedItems(input: {
  notes: readonly NoteMeta[]
  assetIndex?: Record<string, any> | null
  favoritesDoc: HyperCortexFavoritesDocV1 | null
}): UnfavoritedSnapshot {
  const { notes, assetIndex, favoritesDoc } = input
  if (!favoritesDoc) {
    return { notes: [], assets: [], folders: [] }
  }

  const referencedNoteIds = new Set<string>()
  const referencedAssetIds = new Set<string>()
  const referencedFolderIds = new Set<string>()

  for (const [folderId, refs] of Object.entries(favoritesDoc.refsByFolderId || {})) {
    if (!favoritesDoc.folders?.[folderId]) continue
    for (const ref of Array.isArray(refs) ? refs : []) {
      const targetId = String(ref?.targetId || '').trim()
      if (!targetId) continue
      if (ref.kind === 'note') referencedNoteIds.add(targetId)
      else if (ref.kind === 'asset') referencedAssetIds.add(targetId)
      else if (ref.kind === 'folder') referencedFolderIds.add(targetId)
    }
  }

  const unfavoritedNotes = (notes || [])
    .filter(note => note && !isDraftNoteId(note.id) && !referencedNoteIds.has(note.id))
    .slice()
    .sort((a, b) => Number(b.updatedAtMs || b.createdAtMs || 0) - Number(a.updatedAtMs || a.createdAtMs || 0))

  const lookup = buildAssetLookup(assetIndex || undefined)
  const seenAssetKeys = new Set<string>()
  const unfavoritedAssets: AssetEntry[] = []
  for (const asset of Object.values(lookup.byKey)) {
    const key = assetRefKey(asset)
    if (!key || seenAssetKeys.has(key)) continue
    seenAssetKeys.add(key)
    if (referencedAssetIds.has(key) || referencedAssetIds.has(asset.assetId)) continue
    unfavoritedAssets.push(asset)
  }
  unfavoritedAssets.sort((a, b) => assetSortTimestamp(b) - assetSortTimestamp(a))

  const rootId = String(favoritesDoc.rootFolderId || 'root').trim() || 'root'
  const unfavoritedFolders: UnfavoritedFolderItem[] = getAllFolders(favoritesDoc)
    .filter(folder => folder.id !== rootId && !referencedFolderIds.has(folder.id))
    .map(folder => ({
      folder,
      title: folderDisplayTitle(folder.id, folder.title),
      description: String(folder.description || '').trim(),
      itemCount: getRefsByFolderId(favoritesDoc, folder.id).length,
      updatedAtMs: Number(folder.updatedAtMs || folder.createdAtMs || 0),
    }))
    .sort((a, b) => b.updatedAtMs - a.updatedAtMs)

  return {
    notes: unfavoritedNotes,
    assets: unfavoritedAssets,
    folders: unfavoritedFolders,
  }
}

export function filterUnfavoritedNotes(
  notes: readonly NoteMeta[],
  noteCardInfoById: Record<string, NoteCardInfo>,
  rawQuery: string,
): NoteMeta[] {
  return filterAllNotes(notes, noteCardInfoById, rawQuery)
}

export function filterUnfavoritedAssets(assets: readonly AssetEntry[], rawQuery: string): AssetEntry[] {
  const terms = tokenizeQuery(rawQuery)
  if (!terms.length) return [...assets]
  return assets.filter(asset => {
    const displayName = pickAssetDisplayName({
      explicitName: asset.displayName,
      indexName: asset.sourceName || asset.fileName,
      ext: asset.ext,
    })
    const haystack = [
      displayName,
      assetRefKey(asset),
      asset.sourceName || '',
      asset.fileName || '',
      asset.ext || '',
      asset.remark || '',
      ...(asset.tags || []),
    ]
      .join(' ')
      .toLowerCase()
    return terms.every(term => haystack.includes(term))
  })
}

export function filterUnfavoritedFolders(
  folders: readonly UnfavoritedFolderItem[],
  rawQuery: string,
): UnfavoritedFolderItem[] {
  const terms = tokenizeQuery(rawQuery)
  if (!terms.length) return [...folders]
  return folders.filter(item => {
    const haystack = `${item.title} ${item.description}`.toLowerCase()
    return terms.every(term => haystack.includes(term))
  })
}
