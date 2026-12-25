import type { HyperCortexFavoritesNavV1 } from '../core'
import type { HyperCortexFavoritesDocV1 } from '../favorites'
import { hasDirectFolderRef, resolveFolderAncestorPath } from '../favoritesGraph'

// 收藏夹导航栏的状态机：纯逻辑，不依赖 React。
// 层级位置以「从根到当前收藏夹的唯一祖先路径」表达；后退/前进以「历史访问位置栈」表达。
// 顶部路径下拉只消费当前位置的祖先路径，前进/后退只消费访问历史栈，两者彻底解耦、互不污染。

export const FAVORITES_NAV_ROOT = 'root'
const MAX_HISTORY = 128

function normalizeFolderId(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizePath(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const out: string[] = []
  for (const item of value) {
    const id = normalizeFolderId(item)
    if (!id || out.includes(id)) continue
    out.push(id)
  }
  if (!out.length) return []
  if (out[0] !== FAVORITES_NAV_ROOT) out.unshift(FAVORITES_NAV_ROOT)
  return out
}

// 兼容读取旧版持久化单文件夹 ID（读旧写新：归一化后仅输出路径数组，装载文档调和时自动补全完整祖先链）。
function normalizePathOrLegacyId(value: unknown): string[] {
  if (Array.isArray(value)) return normalizePath(value)
  const id = normalizeFolderId(value)
  if (!id) return []
  return id === FAVORITES_NAV_ROOT ? [FAVORITES_NAV_ROOT] : [FAVORITES_NAV_ROOT, id]
}

function samePath(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index])
}

function samePathList(a: readonly (readonly string[])[], b: readonly (readonly string[])[]): boolean {
  return a.length === b.length && a.every((item, index) => samePath(item, b[index]))
}

function stripTopSamePath(stack: string[][], target: readonly string[]): string[][] {
  let end = stack.length
  while (end > 0 && samePath(stack[end - 1], target)) end--
  return end === stack.length ? stack : stack.slice(0, end)
}

function pushHistory(stack: readonly string[][], entry: string[]): string[][] {
  const next = stack.slice()
  if (!next.length || !samePath(next[next.length - 1], entry)) {
    next.push(entry)
  }
  if (next.length > MAX_HISTORY) next.splice(0, next.length - MAX_HISTORY)
  return next
}

function normalizeHistoryStack(value: unknown): string[][] {
  if (!Array.isArray(value)) return []
  const out: string[][] = []
  for (const item of value) {
    const path = normalizePathOrLegacyId(item)
    if (!path.length) continue
    if (out.length > 0 && samePath(out[out.length - 1], path)) continue
    out.push(path)
  }
  return out.length > MAX_HISTORY ? out.slice(out.length - MAX_HISTORY) : out
}

export function createFavoritesNav(): HyperCortexFavoritesNavV1 {
  return { currentPath: [FAVORITES_NAV_ROOT], back: [], forward: [] }
}

/** 从当前层级路径派生当前浏览的收藏夹标识（单一事实源，不平行存储）。 */
export function currentFavoritesFolderId(state: Pick<HyperCortexFavoritesNavV1, 'currentPath'> | null | undefined): string {
  const path = state?.currentPath
  if (!Array.isArray(path) || !path.length) return FAVORITES_NAV_ROOT
  for (let i = path.length - 1; i >= 0; i--) {
    const id = normalizeFolderId(path[i])
    if (id) return id
  }
  return FAVORITES_NAV_ROOT
}

export function normalizeFavoritesNav(raw: unknown): HyperCortexFavoritesNavV1 {
  const rec = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null
  if (!rec) return createFavoritesNav()
  const rawCurrent = normalizePath(rec.currentPath)
  const legacyCurrent = rawCurrent.length ? [] : normalizePathOrLegacyId(rec.currentFolderId)
  const currentPath = rawCurrent.length ? rawCurrent : legacyCurrent.length ? legacyCurrent : [FAVORITES_NAV_ROOT]
  const back = stripTopSamePath(normalizeHistoryStack(rec.back), currentPath)
  const forward = stripTopSamePath(normalizeHistoryStack(rec.forward), currentPath)
  return { currentPath, back, forward }
}

/**
 * 顶部路径下拉消费的真实祖先层级路径（从根到当前收藏夹，保证无重复且绝不混入浏览历史）。
 * 传入收藏夹文档时实时按文档图结构校验与解析，防止过期或被移动后的伪祖先残留。
 */
export function favoritesNavTrail(state: HyperCortexFavoritesNavV1, doc?: HyperCortexFavoritesDocV1 | null): string[] {
  const normalized = normalizePath(state.currentPath)
  const path = normalized.length ? normalized : [FAVORITES_NAV_ROOT]
  if (!doc) return path
  return resolveFolderAncestorPath(doc, path[path.length - 1], path)
}

/**
 * 导航到目标收藏夹（统一覆盖下钻子夹、顶部路径下拉回跳祖先、跨分支直跳三类场景）：
 * - 层级路径按真实父子关系收敛（回跳祖先截断、下钻延伸、跨分支直跳以文档解析真实祖先链）；
 * - 浏览历史将离开前的当前位置压入 back 并清空 forward，与层级路径互不污染。
 */
export function navigateFavoritesNav(
  state: HyperCortexFavoritesNavV1,
  folderId: string,
  doc?: HyperCortexFavoritesDocV1 | null,
): HyperCortexFavoritesNavV1 {
  const target = normalizeFolderId(folderId)
  if (!target) return state

  const currentTrail = favoritesNavTrail(state, doc)
  const currentId = currentTrail[currentTrail.length - 1]
  if (target === currentId) return state

  const rootId = normalizeFolderId(doc?.rootFolderId) || FAVORITES_NAV_ROOT
  if (doc && target !== rootId && !doc.folders?.[target]) return state

  const ancestorIndex = currentTrail.indexOf(target)
  let nextPath: string[]
  if (target === rootId) {
    nextPath = [rootId]
  } else if (ancestorIndex >= 0) {
    const prefix = currentTrail.slice(0, ancestorIndex + 1)
    nextPath = doc ? resolveFolderAncestorPath(doc, target, prefix) : prefix
  } else if (doc) {
    const preferred = hasDirectFolderRef(doc, currentId, target) ? [...currentTrail, target] : undefined
    nextPath = resolveFolderAncestorPath(doc, target, preferred)
  } else {
    nextPath = [...currentTrail, target]
  }

  if (samePath(nextPath, state.currentPath)) return state
  return {
    currentPath: nextPath,
    back: pushHistory(state.back, currentTrail),
    forward: [],
  }
}

/** 后退：回到访问历史上最近一处位置并还原其层级路径；没有来路时原样返回。 */
export function goBackFavoritesNav(
  state: HyperCortexFavoritesNavV1,
  doc?: HyperCortexFavoritesDocV1 | null,
): HyperCortexFavoritesNavV1 {
  if (!state.back.length) return state
  const currentTrail = favoritesNavTrail(state, doc)
  const back = state.back.slice()
  const popped = normalizePath(back.pop())
  const basePrev = popped.length ? popped : [FAVORITES_NAV_ROOT]
  const prevPath = doc ? resolveFolderAncestorPath(doc, basePrev[basePrev.length - 1], basePrev) : basePrev
  return {
    currentPath: prevPath,
    back,
    forward: pushHistory(state.forward, currentTrail),
  }
}

/** 前进：回到回程上最近一处位置并还原其层级路径；没有回程时原样返回。 */
export function goForwardFavoritesNav(
  state: HyperCortexFavoritesNavV1,
  doc?: HyperCortexFavoritesDocV1 | null,
): HyperCortexFavoritesNavV1 {
  if (!state.forward.length) return state
  const currentTrail = favoritesNavTrail(state, doc)
  const forward = state.forward.slice()
  const popped = normalizePath(forward.pop())
  const baseNext = popped.length ? popped : [FAVORITES_NAV_ROOT]
  const nextPath = doc ? resolveFolderAncestorPath(doc, baseNext[baseNext.length - 1], baseNext) : baseNext
  return {
    currentPath: nextPath,
    back: pushHistory(state.back, currentTrail),
    forward,
  }
}

/**
 * 与最新收藏夹文档调和：
 * - 当前位置对应的收藏夹实体被删除则回根，移动或脱链则收敛为新真实路径；
 * - 历史中目标实体已失效的条目剔除，仍存在的条目同步修正祖先路径，合并因删项产生的连续重复并清理与当前重复的栈顶。
 */
export function reconcileFavoritesNav(
  state: HyperCortexFavoritesNavV1,
  doc: HyperCortexFavoritesDocV1,
): HyperCortexFavoritesNavV1 {
  const rootId = normalizeFolderId(doc.rootFolderId) || FAVORITES_NAV_ROOT
  const exists = (id: string) => id === rootId || Boolean(doc.folders?.[id])

  const currentId = currentFavoritesFolderId(state)
  const currentPath = exists(currentId) ? resolveFolderAncestorPath(doc, currentId, state.currentPath) : [rootId]

  const reconcileStack = (stack: readonly string[][]): string[][] => {
    const out: string[][] = []
    for (const rawEntry of stack) {
      const normalized = normalizePath(rawEntry)
      if (!normalized.length) continue
      const targetId = normalized[normalized.length - 1]
      if (!exists(targetId)) continue
      const resolved = resolveFolderAncestorPath(doc, targetId, normalized)
      if (out.length > 0 && samePath(out[out.length - 1], resolved)) continue
      out.push(resolved)
    }
    return stripTopSamePath(out, currentPath)
  }

  const back = reconcileStack(state.back)
  const forward = reconcileStack(state.forward)
  if (samePath(currentPath, state.currentPath) && samePathList(back, state.back) && samePathList(forward, state.forward)) {
    return state
  }
  return { currentPath, back, forward }
}
