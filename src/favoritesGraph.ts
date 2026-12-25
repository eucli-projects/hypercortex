import type { HyperCortexFavoritesDocV1 } from './favorites'

export type FolderRefIssue = 'missing-source' | 'missing-target' | 'self-reference' | 'cycle'

function normalizeFolderId(folderId: string): string {
  return String(folderId || '').trim()
}

function getReferencedFolderIds(doc: HyperCortexFavoritesDocV1, folderId: string): string[] {
  const fid = normalizeFolderId(folderId)
  if (!fid) return []
  const refs = Array.isArray(doc.refsByFolderId?.[fid]) ? doc.refsByFolderId[fid] : []
  const out: string[] = []
  for (const ref of refs) {
    if (!ref || ref.kind !== 'folder') continue
    const targetId = normalizeFolderId(ref.targetId)
    if (!targetId) continue
    out.push(targetId)
  }
  return out
}

export function canReachFolder(doc: HyperCortexFavoritesDocV1, fromFolderId: string, targetFolderId: string): boolean {
  const fromId = normalizeFolderId(fromFolderId)
  const targetId = normalizeFolderId(targetFolderId)
  if (!fromId || !targetId) return false
  if (fromId === targetId) return true

  const queue = [fromId]
  const visited = new Set<string>()

  while (queue.length) {
    const current = queue.shift() || ''
    if (!current || visited.has(current)) continue
    visited.add(current)

    for (const nextId of getReferencedFolderIds(doc, current)) {
      if (nextId === targetId) return true
      if (!visited.has(nextId)) queue.push(nextId)
    }
  }

  return false
}

export function getFolderRefIssue(doc: HyperCortexFavoritesDocV1, sourceFolderId: string, targetFolderId: string): FolderRefIssue | null {
  const sourceId = normalizeFolderId(sourceFolderId)
  const targetId = normalizeFolderId(targetFolderId)
  if (!sourceId || !doc.folders[sourceId]) return 'missing-source'
  if (!targetId || !doc.folders[targetId]) return 'missing-target'
  if (sourceId === targetId) return 'self-reference'
  if (canReachFolder(doc, targetId, sourceId)) return 'cycle'
  return null
}

function normalizeRootFolderId(doc: HyperCortexFavoritesDocV1): string {
  return normalizeFolderId(doc.rootFolderId) || 'root'
}

function folderExistsInDoc(doc: HyperCortexFavoritesDocV1, folderId: string, rootId: string): boolean {
  return folderId === rootId || Boolean(doc.folders?.[folderId])
}

export function hasDirectFolderRef(doc: HyperCortexFavoritesDocV1, parentFolderId: string, childFolderId: string): boolean {
  const parentId = normalizeFolderId(parentFolderId)
  const childId = normalizeFolderId(childFolderId)
  if (!parentId || !childId) return false
  return getReferencedFolderIds(doc, parentId).includes(childId)
}

/**
 * 从根收藏夹出发按广度优先寻找到达目标收藏夹的最短真实祖先路径；
 * 只经过实体存在的收藏夹，遇到异常环路自动止步，不可达或目标缺失返回 null。
 */
export function findFolderPathFromRoot(doc: HyperCortexFavoritesDocV1, targetFolderId: string): string[] | null {
  const rootId = normalizeRootFolderId(doc)
  const targetId = normalizeFolderId(targetFolderId)
  if (!targetId) return null
  if (targetId === rootId) return [rootId]
  if (!doc.folders?.[targetId]) return null

  const queue: string[] = [rootId]
  const visited = new Set<string>([rootId])
  const parentById = new Map<string, string>()

  for (let head = 0; head < queue.length; head++) {
    const current = queue[head]
    for (const nextId of getReferencedFolderIds(doc, current)) {
      if (!doc.folders?.[nextId] || visited.has(nextId)) continue
      visited.add(nextId)
      parentById.set(nextId, current)
      if (nextId === targetId) {
        const path: string[] = [targetId]
        let cursor = current
        while (cursor !== rootId) {
          path.push(cursor)
          cursor = parentById.get(cursor) || rootId
        }
        path.push(rootId)
        path.reverse()
        return path
      }
      queue.push(nextId)
    }
  }

  return null
}

/**
 * 校验一条候选祖先路径在文档中是否真实成立：
 * 以根开头、无重复节点、节点实体均存在，且每步均为真实父子收藏夹引用。
 * 当目标已被确认不可从根到达（孤立分支）时，可通过 allowOrphanHead 仅放行首段 root -> orphan 边。
 */
export function isValidFolderPath(
  doc: HyperCortexFavoritesDocV1,
  path: readonly string[],
  options?: { allowOrphanHead?: boolean },
): boolean {
  const rootId = normalizeRootFolderId(doc)
  if (!path.length) return false
  if (normalizeFolderId(path[0]) !== rootId) return false

  const seen = new Set<string>()
  const normalized: string[] = []
  for (const raw of path) {
    const id = normalizeFolderId(raw)
    if (!id || seen.has(id) || !folderExistsInDoc(doc, id, rootId)) return false
    seen.add(id)
    normalized.push(id)
  }

  const startEdge = options?.allowOrphanHead ? 1 : 0
  for (let i = startEdge; i < normalized.length - 1; i++) {
    if (!hasDirectFolderRef(doc, normalized[i], normalized[i + 1])) return false
  }
  return true
}

/**
 * 解析目标收藏夹从根出发的真实祖先路径（去重且严格以文档为权威事实源）：
 * - 若调用方给出的 preferredPath 在当前文档中仍是合法无环路径（例如多父级 DAG 中用户刚走过的分支），直接保留；
 * - 否则回落到文档中从根到目标的最短真实路径；
 * - 目标存在但已脱离根树（孤立收藏夹）时，保留合法的孤立内部链路或收敛为 [root, targetId]。
 */
export function resolveFolderAncestorPath(
  doc: HyperCortexFavoritesDocV1,
  targetFolderId: string,
  preferredPath?: readonly string[],
): string[] {
  const rootId = normalizeRootFolderId(doc)
  const targetId = normalizeFolderId(targetFolderId) || rootId
  if (targetId === rootId || !doc.folders?.[targetId]) return [rootId]

  const preferred = preferredPath ? preferredPath.map(normalizeFolderId).filter(Boolean) : []
  if (preferred.length >= 2 && preferred[preferred.length - 1] === targetId && isValidFolderPath(doc, preferred)) {
    return preferred
  }

  const canonical = findFolderPathFromRoot(doc, targetId)
  if (canonical) return canonical

  if (
    preferred.length >= 2 &&
    preferred[preferred.length - 1] === targetId &&
    isValidFolderPath(doc, preferred, { allowOrphanHead: true })
  ) {
    return preferred
  }
  return [rootId, targetId]
}

export function wouldCreateFolderReferenceCycle(doc: HyperCortexFavoritesDocV1, sourceFolderId: string, targetFolderId: string): boolean {
  const issue = getFolderRefIssue(doc, sourceFolderId, targetFolderId)
  return issue === 'self-reference' || issue === 'cycle'
}
