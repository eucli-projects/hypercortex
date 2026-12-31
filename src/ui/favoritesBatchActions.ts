import type { AssetLookup } from '../assetLookup'
import { resolveAssetRef } from '../assetLookup'
import type { AssetEntry } from '../assetTypes'
import type { NoteMeta } from '../core'
import {
  addRef,
  getFolderById,
  getRefsByFolderId,
  moveRef,
  type FavoriteItemRef,
  type HyperCortexFavoritesDocV1,
} from '../favorites'
import { getFolderRefIssue, wouldCreateFolderReferenceCycle } from '../favoritesGraph'

// 收藏夹侧边栏多选与批量操作纯领域逻辑：
// 选区状态以当前目录标识为域，切目录或条目被删后自动收敛，不依赖副作用同步。

export type FavoritesMultiSelectState = {
  active: boolean
  folderId: string
  selectedRefIds: string[]
  anchorRefId: string | null
}

export type BatchRefItem = {
  kind: FavoriteItemRef['kind']
  targetId: string
}

export type BatchFavoriteResult = {
  doc: HyperCortexFavoritesDocV1
  addedCount: number
  skippedExistingCount: number
  skippedCycleCount: number
}

export type BatchMoveResult = {
  doc: HyperCortexFavoritesDocV1
  movedRefCount: number
  skippedRefCount: number
  skippedTargetCount: number
}

export type BatchEntityTargets = {
  folders: { refId: string; folderId: string; title: string }[]
  notes: { refId: string; note: NoteMeta }[]
  assets: { refId: string; asset: AssetEntry }[]
  staleRefIds: string[]
  totalEntityCount: number
}

export function createMultiSelectState(): FavoritesMultiSelectState {
  return { active: false, folderId: '', selectedRefIds: [], anchorRefId: null }
}

export function enterMultiSelect(folderId: string): FavoritesMultiSelectState {
  return { active: true, folderId: String(folderId || '').trim(), selectedRefIds: [], anchorRefId: null }
}

export function exitMultiSelect(): FavoritesMultiSelectState {
  return createMultiSelectState()
}

export function clearMultiSelectSelection(
  state: FavoritesMultiSelectState,
  currentFolderId: string,
): FavoritesMultiSelectState {
  if (!state.active) return state
  return {
    active: true,
    folderId: String(currentFolderId || '').trim(),
    selectedRefIds: [],
    anchorRefId: null,
  }
}

/**
 * 派生当前目录内的有效已选引用列表（保持界面呈现顺序）：
 * - 非多选模式或跨目录后自动视为空，杜绝误删不可见目录条目；
 * - 已被删除或移出的引用自动剔除。
 */
export function resolveSelectedRefs(
  state: FavoritesMultiSelectState,
  currentFolderId: string,
  visibleRefs: readonly FavoriteItemRef[],
): FavoriteItemRef[] {
  const fid = String(currentFolderId || '').trim()
  if (!state.active || !fid || state.folderId !== fid || !state.selectedRefIds.length) return []
  const selectedSet = new Set(state.selectedRefIds)
  return visibleRefs.filter(ref => selectedSet.has(ref.id))
}

function orderIdsByVisibleRefs(ids: ReadonlySet<string>, visibleRefs: readonly FavoriteItemRef[]): string[] {
  return visibleRefs.filter(ref => ids.has(ref.id)).map(ref => ref.id)
}

/**
 * 切换条目勾选态，支持 Shift 连续区间勾选。
 */
export function toggleMultiSelectRef(
  state: FavoritesMultiSelectState,
  currentFolderId: string,
  visibleRefs: readonly FavoriteItemRef[],
  refId: string,
  options?: { shiftKey?: boolean },
): FavoritesMultiSelectState {
  const fid = String(currentFolderId || '').trim()
  const id = String(refId || '').trim()
  if (!fid || !id) return state
  const targetIndex = visibleRefs.findIndex(ref => ref.id === id)
  if (targetIndex < 0) return state

  const sameFolder = state.active && state.folderId === fid
  const nextSet = new Set<string>(sameFolder ? resolveSelectedRefs(state, fid, visibleRefs).map(ref => ref.id) : [])
  const anchorIndex = sameFolder && state.anchorRefId ? visibleRefs.findIndex(ref => ref.id === state.anchorRefId) : -1

  if (options?.shiftKey && anchorIndex >= 0) {
    const start = Math.min(anchorIndex, targetIndex)
    const end = Math.max(anchorIndex, targetIndex)
    for (let i = start; i <= end; i++) {
      nextSet.add(visibleRefs[i].id)
    }
    return {
      active: true,
      folderId: fid,
      selectedRefIds: orderIdsByVisibleRefs(nextSet, visibleRefs),
      anchorRefId: id,
    }
  }

  if (nextSet.has(id)) nextSet.delete(id)
  else nextSet.add(id)

  return {
    active: true,
    folderId: fid,
    selectedRefIds: orderIdsByVisibleRefs(nextSet, visibleRefs),
    anchorRefId: id,
  }
}

/** 全选 / 取消全选当前目录全部可见条目。 */
export function toggleSelectAllRefs(
  state: FavoritesMultiSelectState,
  currentFolderId: string,
  visibleRefs: readonly FavoriteItemRef[],
): FavoritesMultiSelectState {
  const fid = String(currentFolderId || '').trim()
  if (!fid) return state
  const effective = resolveSelectedRefs(state, fid, visibleRefs)
  const allSelected = visibleRefs.length > 0 && effective.length === visibleRefs.length
  return {
    active: true,
    folderId: fid,
    selectedRefIds: allSelected ? [] : visibleRefs.map(ref => ref.id),
    anchorRefId: null,
  }
}

/**
 * 多选模式下的右键目标裁定（所见即所得）：
 * - 右键已勾选条目：保留整组已勾选集合，批量菜单作用于全部已勾选项；
 * - 右键未勾选条目：将勾选收敛为该项自身，并针对该项弹出批量菜单。
 */
export function resolveMultiSelectContextMenu(
  state: FavoritesMultiSelectState,
  currentFolderId: string,
  visibleRefs: readonly FavoriteItemRef[],
  clickedRefId: string,
): { nextState: FavoritesMultiSelectState; targetRefs: FavoriteItemRef[] } {
  const fid = String(currentFolderId || '').trim()
  const clicked = visibleRefs.find(ref => ref.id === clickedRefId)
  if (!clicked || !fid) return { nextState: state, targetRefs: [] }

  const effective = resolveSelectedRefs(state, fid, visibleRefs)
  if (effective.some(ref => ref.id === clicked.id)) {
    return { nextState: state, targetRefs: effective }
  }

  const nextState: FavoritesMultiSelectState = {
    active: true,
    folderId: fid,
    selectedRefIds: [clicked.id],
    anchorRefId: clicked.id,
  }
  return { nextState, targetRefs: [clicked] }
}

/**
 * 判断目标收藏夹对批量待操作项是否“全员循环受阻”：
 * 只有当每一个待操作项都是会形成自环或循环的收藏夹时才灰化禁用；
 * 只要存在至少一个合法项（如笔记、附件或无循环收藏夹），仍允许选中并在执行时跳过非法项。
 */
export function isFolderBlockedForAllBatchItems(
  doc: HyperCortexFavoritesDocV1,
  targetFolderId: string,
  items: readonly BatchRefItem[],
): boolean {
  if (!items.length) return false
  for (const item of items) {
    if (item.kind !== 'folder') return false
    const issue = getFolderRefIssue(doc, targetFolderId, item.targetId)
    if (issue !== 'cycle' && issue !== 'self-reference') return false
  }
  return true
}

/** 批量「收藏到…」：将所选条目复制到多个目标收藏夹（纯增量语义，跳过已存在与循环目标）。 */
export function batchFavoriteRefs(
  doc: HyperCortexFavoritesDocV1,
  refs: readonly FavoriteItemRef[],
  targetFolderIds: readonly string[],
): BatchFavoriteResult {
  const uniqueFolders: string[] = []
  const seenFolders = new Set<string>()
  for (const raw of targetFolderIds) {
    const fid = String(raw || '').trim()
    if (!fid || seenFolders.has(fid) || !doc.folders[fid]) continue
    seenFolders.add(fid)
    uniqueFolders.push(fid)
  }

  const uniqueItems: BatchRefItem[] = []
  const seenItems = new Set<string>()
  for (const ref of refs) {
    const tid = String(ref?.targetId || '').trim()
    if (!tid) continue
    const key = `${ref.kind}:${tid}`
    if (seenItems.has(key)) continue
    seenItems.add(key)
    uniqueItems.push({ kind: ref.kind, targetId: tid })
  }

  let next = doc
  let addedCount = 0
  let skippedExistingCount = 0
  let skippedCycleCount = 0

  for (const folderId of uniqueFolders) {
    for (const item of uniqueItems) {
      const existingRefs = getRefsByFolderId(next, folderId)
      if (existingRefs.some(r => r.kind === item.kind && r.targetId === item.targetId)) {
        skippedExistingCount++
        continue
      }
      if (item.kind === 'folder' && wouldCreateFolderReferenceCycle(next, folderId, item.targetId)) {
        skippedCycleCount++
        continue
      }
      const added = addRef(next, folderId, item.kind, item.targetId)
      if (added) {
        next = added.doc
        addedCount++
      }
    }
  }

  return { doc: next, addedCount, skippedExistingCount, skippedCycleCount }
}

/** 批量「移动到…」：复用单源 moveRef 逐条迁出，无法迁入任何目标的条目原样保留不丢失。 */
export function batchMoveRefs(
  doc: HyperCortexFavoritesDocV1,
  refIds: readonly string[],
  targetFolderIds: readonly string[],
): BatchMoveResult {
  const uniqueRefIds = Array.from(new Set(refIds.map(id => String(id || '').trim()).filter(Boolean)))
  let next = doc
  let movedRefCount = 0
  let skippedRefCount = 0
  let skippedTargetCount = 0

  for (const refId of uniqueRefIds) {
    const res = moveRef(next, refId, targetFolderIds)
    if (res.outcome === 'moved') {
      next = res.doc
      movedRefCount++
      skippedTargetCount += res.skippedCount
    } else if (res.outcome === 'no-target') {
      skippedRefCount++
    }
  }

  return { doc: next, movedRefCount, skippedRefCount, skippedTargetCount }
}

/** 解析批量选中的实体目标（按类型与实体标识去重，隔离根目录与已丢失条目）。 */
export function resolveBatchEntityTargets(
  doc: HyperCortexFavoritesDocV1,
  refs: readonly FavoriteItemRef[],
  noteIndex: Record<string, NoteMeta>,
  assetLookup: AssetLookup,
): BatchEntityTargets {
  const folders: BatchEntityTargets['folders'] = []
  const notes: BatchEntityTargets['notes'] = []
  const assets: BatchEntityTargets['assets'] = []
  const staleRefIds: string[] = []

  const seenFolders = new Set<string>()
  const seenNotes = new Set<string>()
  const seenAssets = new Set<string>()

  for (const ref of refs) {
    if (ref.kind === 'folder') {
      const folderId = String(ref.targetId || '').trim()
      if (!folderId || folderId === doc.rootFolderId) continue
      const folder = getFolderById(doc, folderId)
      if (!folder) {
        staleRefIds.push(ref.id)
        continue
      }
      if (seenFolders.has(folderId)) continue
      seenFolders.add(folderId)
      folders.push({ refId: ref.id, folderId, title: folder.title || '未命名收藏夹' })
      continue
    }
    if (ref.kind === 'note') {
      const note = noteIndex[ref.targetId]
      if (!note) {
        staleRefIds.push(ref.id)
        continue
      }
      if (seenNotes.has(note.id)) continue
      seenNotes.add(note.id)
      notes.push({ refId: ref.id, note })
      continue
    }
    if (ref.kind === 'asset') {
      const asset = resolveAssetRef(assetLookup, ref.targetId)
      if (!asset) {
        staleRefIds.push(ref.id)
        continue
      }
      const assetKey = asset.ext ? `${asset.assetId}.${asset.ext}` : asset.assetId
      if (seenAssets.has(assetKey)) continue
      seenAssets.add(assetKey)
      assets.push({ refId: ref.id, asset })
      continue
    }
    staleRefIds.push(ref.id)
  }

  return {
    folders,
    notes,
    assets,
    staleRefIds,
    totalEntityCount: folders.length + notes.length + assets.length,
  }
}

function joinKindParts(folderCount: number, noteCount: number, assetCount: number): string {
  const parts: string[] = []
  if (folderCount > 0) parts.push(`${folderCount} 个收藏夹`)
  if (noteCount > 0) parts.push(`${noteCount} 条笔记`)
  if (assetCount > 0) parts.push(`${assetCount} 个附件`)
  return parts.join('、')
}

export function summarizeBatchRefKinds(refs: readonly FavoriteItemRef[]): string {
  let folders = 0
  let notes = 0
  let assets = 0
  for (const ref of refs) {
    if (ref.kind === 'folder') folders++
    else if (ref.kind === 'note') notes++
    else if (ref.kind === 'asset') assets++
  }
  return joinKindParts(folders, notes, assets)
}

export function summarizeBatchEntities(targets: BatchEntityTargets): string {
  return joinKindParts(targets.folders.length, targets.notes.length, targets.assets.length)
}

export function formatBatchFavoriteToast(result: BatchFavoriteResult): string {
  const { addedCount, skippedExistingCount, skippedCycleCount } = result
  if (addedCount > 0) {
    const skipParts: string[] = []
    if (skippedExistingCount > 0) skipParts.push(`${skippedExistingCount} 项已存在`)
    if (skippedCycleCount > 0) skipParts.push(`${skippedCycleCount} 项会形成循环引用`)
    return skipParts.length ? `已收藏 ${addedCount} 条引用（跳过 ${skipParts.join('、')}）` : `已收藏 ${addedCount} 条引用`
  }
  if (skippedCycleCount > 0 && skippedExistingCount === 0) return '未能收藏：所选目标会形成循环引用'
  if (skippedExistingCount > 0 && skippedCycleCount === 0) return '所选条目均已在目标收藏夹中'
  if (skippedCycleCount > 0 && skippedExistingCount > 0) return '未能新增收藏：目标均已存在或会形成循环引用'
  return '未能收藏到目标收藏夹'
}

export function formatBatchMoveToast(result: BatchMoveResult): string {
  const { movedRefCount, skippedRefCount, skippedTargetCount } = result
  if (movedRefCount <= 0) return '移动失败：没有可用的目标收藏夹'
  if (skippedRefCount > 0) return `已移动 ${movedRefCount} 项，${skippedRefCount} 项无法移入目标已保留`
  if (skippedTargetCount > 0) return `已移动 ${movedRefCount} 项，部分目标因循环引用已跳过`
  return `已移动 ${movedRefCount} 项`
}

export function formatBatchDeleteEntitiesToast(summary: {
  deletedCount: number
  failedCount: number
  trashEnabled: boolean
}): string {
  const { deletedCount, failedCount, trashEnabled } = summary
  if (deletedCount <= 0 && failedCount > 0) return `删除失败（${failedCount} 个对象未成功删除）`
  if (deletedCount <= 0) return '没有可删除的对象'
  if (failedCount > 0) {
    return trashEnabled
      ? `已将 ${deletedCount} 个对象移入回收站，${failedCount} 个失败`
      : `已永久删除 ${deletedCount} 个对象，${failedCount} 个失败`
  }
  return trashEnabled
    ? `已将 ${deletedCount} 个对象移入回收站并清除其收藏引用`
    : `已永久删除 ${deletedCount} 个对象并清除其收藏引用`
}
