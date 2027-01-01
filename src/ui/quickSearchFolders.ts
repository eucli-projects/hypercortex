import type { FavoriteFolder, HyperCortexFavoritesDocV1 } from '../favorites'
import { getAllFolders, getRefsByFolderId } from '../favorites'
import { canReachFolder, resolveFolderAncestorPath } from '../favoritesGraph'
import { folderDisplayTitle } from './favoritesTree'

export type FolderSearchField = 'title' | 'description'

export const FOLDER_SEARCH_FIELD_OPTIONS: readonly { key: FolderSearchField; label: string }[] = [
  { key: 'title', label: '名称' },
  { key: 'description', label: '简介' },
]

export type FolderSearchFilters = {
  fields: FolderSearchField[]
  parentFolderId: string
  updatedFromMs: number
  updatedToMs: number
}

export const EMPTY_FOLDER_FILTERS: FolderSearchFilters = {
  fields: [],
  parentFolderId: '',
  updatedFromMs: 0,
  updatedToMs: 0,
}

export type FavoriteFolderSearchHit = {
  folder: FavoriteFolder
  title: string
  description: string
  /** 祖先路径显示名称（不含当前收藏夹自身），例如 ['根目录', '研发项目']。 */
  breadcrumbTitles: string[]
  itemCount: number
  matchedFields: FolderSearchField[]
}

export function hasFolderFilters(filters: FolderSearchFilters): boolean {
  return (
    filters.fields.length > 0 ||
    !!filters.parentFolderId ||
    filters.updatedFromMs > 0 ||
    filters.updatedToMs > 0
  )
}

export function countFolderFilters(filters: FolderSearchFilters): number {
  return (
    filters.fields.length +
    (filters.parentFolderId ? 1 : 0) +
    (filters.updatedFromMs || filters.updatedToMs ? 1 : 0)
  )
}

function tokenizeQuery(query: string): string[] {
  const trimmed = String(query || '').trim().toLowerCase()
  if (!trimmed) return []
  return trimmed.split(/\s+/g).filter(Boolean)
}

function resolveRank(titleLower: string, rawQueryLower: string, matchedFields: readonly FolderSearchField[]): number {
  if (!rawQueryLower) return 0
  if (titleLower === rawQueryLower) return 4
  if (titleLower.startsWith(rawQueryLower)) return 3
  if (matchedFields.includes('title')) return 2
  return 1
}

function buildBreadcrumbTitles(doc: HyperCortexFavoritesDocV1, folderId: string): string[] {
  const path = resolveFolderAncestorPath(doc, folderId)
  if (path.length <= 1) return []
  return path.slice(0, -1).map(ancestorId => {
    const ancestor = doc.folders?.[ancestorId]
    return folderDisplayTitle(ancestorId, ancestor?.title)
  })
}

/**
 * 收藏夹快速搜索核心引擎（纯函数、同步零延迟、与文档图结构同源）：
 * - 支持空格分词（所有词须在启用维度中全部命中）、名称/简介维度隔离、所属上级收藏夹递归筛选与更新时间区间过滤；
 * - 结果按相关性（精确 > 前缀 > 名称包含 > 仅简介）与更新时间倒序稳定排序。
 */
export function queryFavoriteFolders(
  doc: HyperCortexFavoritesDocV1 | null,
  query: string,
  filters: FolderSearchFilters,
): FavoriteFolderSearchHit[] {
  if (!doc) return []

  const tokens = tokenizeQuery(query)
  const rawQueryLower = tokens.join(' ')
  const activeFields: readonly FolderSearchField[] =
    filters.fields.length > 0 ? filters.fields : ['title', 'description']
  const searchTitle = activeFields.includes('title')
  const searchDescription = activeFields.includes('description')
  const parentId = String(filters.parentFolderId || '').trim()

  const scored: { hit: FavoriteFolderSearchHit; rank: number; updatedAtMs: number; createdAtMs: number }[] = []

  for (const folder of getAllFolders(doc)) {
    if (parentId) {
      if (folder.id === parentId || !canReachFolder(doc, parentId, folder.id)) continue
    }

    const updatedAtMs = Number(folder.updatedAtMs || folder.createdAtMs || 0)
    if (filters.updatedFromMs > 0 && updatedAtMs < filters.updatedFromMs) continue
    if (filters.updatedToMs > 0 && updatedAtMs > filters.updatedToMs) continue

    const title = folderDisplayTitle(folder.id, folder.title)
    const description = String(folder.description || '').trim()
    const titleLower = title.toLowerCase()
    const descLower = description.toLowerCase()

    let titleHit = false
    let descHit = false
    if (tokens.length > 0) {
      let allMatched = true
      for (const token of tokens) {
        const hitInTitle = searchTitle && titleLower.includes(token)
        const hitInDesc = searchDescription && descLower.includes(token)
        if (!hitInTitle && !hitInDesc) {
          allMatched = false
          break
        }
        if (hitInTitle) titleHit = true
        if (hitInDesc) descHit = true
      }
      if (!allMatched) continue
    }

    const matchedFields: FolderSearchField[] = []
    if (titleHit) matchedFields.push('title')
    if (descHit) matchedFields.push('description')

    const hit: FavoriteFolderSearchHit = {
      folder,
      title,
      description,
      breadcrumbTitles: buildBreadcrumbTitles(doc, folder.id),
      itemCount: getRefsByFolderId(doc, folder.id).length,
      matchedFields,
    }

    scored.push({
      hit,
      rank: resolveRank(titleLower, rawQueryLower, matchedFields),
      updatedAtMs,
      createdAtMs: Number(folder.createdAtMs || 0),
    })
  }

  scored.sort((a, b) => {
    if (b.rank !== a.rank) return b.rank - a.rank
    if (b.updatedAtMs !== a.updatedAtMs) return b.updatedAtMs - a.updatedAtMs
    return a.createdAtMs - b.createdAtMs
  })

  return scored.map(entry => entry.hit)
}
