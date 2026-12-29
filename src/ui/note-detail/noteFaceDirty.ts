import type { HyperCortexNoteFaceManifestV2 } from '../../noteFaces'
import type { HyperCortexNoteManifestV1 } from '../../noteSchema'

/**
 * 笔记面集合与落盘基线的单一判定模块：
 * - 新增尚未落盘的面使会话面集合偏离基线，直接参与整体未保存（dirty）判定；
 * - 删除面时据此区分「仅移除内存中未保存面」与「请求后端删除已落盘面」。
 */

/** 判断当前会话的面集合是否偏离已落盘基线。 */
export function hasFaceSetDiff(faces: readonly string[], baselineFaceIds: ReadonlySet<string>): boolean {
  const current = new Set(faces)
  if (current.size !== baselineFaceIds.size) return true
  for (const faceId of current) {
    if (!baselineFaceIds.has(faceId)) return true
  }
  return false
}

/** 计算笔记所有面的未保存状态：面集合偏离基线，或当前任一存在面的内容 store 为脏。 */
export function computeFacesDirty(input: {
  faces: readonly string[]
  baselineFaceIds: ReadonlySet<string>
  stores: Readonly<Record<string, { isDirty: () => boolean } | undefined>>
}): boolean {
  if (hasFaceSetDiff(input.faces, input.baselineFaceIds)) return true
  return input.faces.some(faceId => !!input.stores[faceId]?.isDirty())
}

/** 判断指定面是否已经落盘在笔记包目录中（用于区分后端删除与内存移除）。 */
export function isFacePersistedOnDisk(input: {
  isDraft: boolean
  noteDir: string
  faceId: string
  baselineFaceIds: ReadonlySet<string>
}): boolean {
  if (input.isDraft) return false
  if (!String(input.noteDir || '').trim()) return false
  const targetId = String(input.faceId || '').trim()
  return !!targetId && input.baselineFaceIds.has(targetId)
}

/**
 * 已落盘面变更返回最新盘上清单时，保留本会话尚未落盘的新增面，
 * 避免删除一个已落盘面时把用户刚新增但未保存的另一个面一并冲掉。
 */
export function mergeUnsavedFacesIntoManifest(input: {
  persistedManifest: HyperCortexNoteManifestV1
  previousBaselineFaceIds: ReadonlySet<string>
  currentFaces: readonly string[]
  currentFaceManifests: Readonly<Record<string, HyperCortexNoteFaceManifestV2>>
  deletedFaceId?: string
}): HyperCortexNoteManifestV1 {
  const { persistedManifest, previousBaselineFaceIds, currentFaces, currentFaceManifests, deletedFaceId } = input
  const unsavedIds: string[] = []
  for (const faceId of currentFaces) {
    if (faceId === deletedFaceId) continue
    if (previousBaselineFaceIds.has(faceId)) continue
    if (persistedManifest.faces[faceId]) continue
    if (!currentFaceManifests[faceId]) continue
    unsavedIds.push(faceId)
  }
  if (unsavedIds.length === 0) return persistedManifest

  const mergedFaces: Record<string, HyperCortexNoteFaceManifestV2> = { ...persistedManifest.faces }
  for (const faceId of unsavedIds) {
    mergedFaces[faceId] = currentFaceManifests[faceId]
  }
  const baseOrder = persistedManifest.faceOrder?.length
    ? persistedManifest.faceOrder
    : Object.keys(persistedManifest.faces)
  return {
    ...persistedManifest,
    faces: mergedFaces,
    faceOrder: [...baseOrder, ...unsavedIds],
  }
}
