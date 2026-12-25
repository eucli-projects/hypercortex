import { assetRefKeyFromTabKey, noteIdFromTabKey, noteTabKey, tabKind, type TabKey } from '../tabKey'
import type { PageId } from './workspacePages'

// 全局导航位置与前进/后退历史状态机：纯函数模块，零 React 依赖。
// 单一事实源：以 { current, back, forward } 统一表达当前位置、来路与未来，
// 详情位置完整携带 tabKey、全局唯一选中归属（左侧标签栏 / 右侧收藏夹栏）及右侧当时的收藏夹位置。

export type DetailSelectionSource = 'tabs' | 'favorites'
export type DetailPageId = 'note-detail' | 'asset-detail'
export type NonDetailPageId = Exclude<PageId, DetailPageId>

export type PageNavLocation = {
  page: NonDetailPageId
}

export type DetailNavLocation = {
  page: DetailPageId
  tabKey: TabKey
  selectionSource: DetailSelectionSource
  /** 归属右侧收藏夹栏时记录当时所在的收藏夹 ID。 */
  favoritesFolderId?: string
}

export type GlobalNavLocation = PageNavLocation | DetailNavLocation

export type GlobalNavHistoryState = {
  current: GlobalNavLocation
  back: GlobalNavLocation[]
  forward: GlobalNavLocation[]
}

export type GlobalNavAvailability = {
  /** 页面是否处于模态窗展示模式（模态页不进入全局页面历史）。 */
  isPageModal: (page: PageId) => boolean
  /** 草稿转正解析：已转正草稿 ID → 真实笔记 ID；其余原样返回。 */
  resolveNoteId: (noteId: string) => string
  /** 笔记索引已就绪时才裁剪本体缺失的笔记历史，避免初始化阶段误清。 */
  notesReady: boolean
  hasNote: (noteId: string) => boolean
  /** 附件索引已就绪时才裁剪本体缺失的附件历史。 */
  assetsReady: boolean
  hasAsset: (assetRefKey: string) => boolean
  /** 当前工作区左侧标签栏已打开的 tabKey 集合。 */
  openTabKeys: ReadonlySet<string>
  /** 收藏夹文档已就绪时才裁剪失效的右侧收藏夹 ID。 */
  favoritesReady: boolean
  hasFavoritesFolder: (folderId: string) => boolean
}

export type DetailSelectionRestoreContext = {
  currentFavoritesFolderId: string
  openTabKeys: ReadonlySet<string>
  hasFavoritesFolder: (folderId: string) => boolean
  hasFavoritesEntry: (folderId: string, tabKey: string) => boolean
}

export type DetailSelectionRestorePlan = {
  selectionSource: DetailSelectionSource
  targetFavoritesFolderId?: string
}

export const GLOBAL_NAV_MAX_HISTORY = 128

export function isDetailPageId(page: PageId): page is DetailPageId {
  return page === 'note-detail' || page === 'asset-detail'
}

export function isDetailNavLocation(loc: GlobalNavLocation): loc is DetailNavLocation {
  return isDetailPageId(loc.page)
}

export function normalizeGlobalNavLocation(loc: GlobalNavLocation): GlobalNavLocation | null {
  if (!loc || !loc.page) return null
  if (!isDetailNavLocation(loc)) {
    return { page: loc.page }
  }

  const key = String(loc.tabKey || '').trim()
  if (!key) return null
  const kind = tabKind(key)
  if (loc.page === 'note-detail') {
    if (kind !== 'note' || !noteIdFromTabKey(key)) return null
  } else if (kind !== 'asset' || !assetRefKeyFromTabKey(key)) {
    return null
  }

  const selectionSource: DetailSelectionSource = loc.selectionSource === 'favorites' ? 'favorites' : 'tabs'
  if (selectionSource === 'tabs') {
    return { page: loc.page, tabKey: key, selectionSource: 'tabs' }
  }
  const folderId = String(loc.favoritesFolderId || '').trim()
  return folderId
    ? { page: loc.page, tabKey: key, selectionSource: 'favorites', favoritesFolderId: folderId }
    : { page: loc.page, tabKey: key, selectionSource: 'favorites' }
}

export function createGlobalNavHistory(initial?: GlobalNavLocation): GlobalNavHistoryState {
  const normalized = initial ? normalizeGlobalNavLocation(initial) : null
  return {
    current: normalized ?? { page: 'home' },
    back: [],
    forward: [],
  }
}

/** 两条位置是否指向同一页面或同一详情目标（不区分侧栏选中归属）。 */
export function isSameNavTarget(a: GlobalNavLocation, b: GlobalNavLocation): boolean {
  if (a.page !== b.page) return false
  if (!isDetailNavLocation(a) || !isDetailNavLocation(b)) return true
  return a.tabKey === b.tabKey
}

/** 两条位置是否完全一致（包含详情选中归属与右侧收藏夹位置）。 */
export function isSameNavLocation(a: GlobalNavLocation, b: GlobalNavLocation): boolean {
  if (!isSameNavTarget(a, b)) return false
  if (!isDetailNavLocation(a) || !isDetailNavLocation(b)) return true
  if (a.selectionSource !== b.selectionSource) return false
  if (a.selectionSource === 'favorites') {
    return (a.favoritesFolderId || '') === (b.favoritesFolderId || '')
  }
  return true
}

function trimStack(stack: GlobalNavLocation[]): GlobalNavLocation[] {
  if (stack.length <= GLOBAL_NAV_MAX_HISTORY) return stack
  return stack.slice(stack.length - GLOBAL_NAV_MAX_HISTORY)
}

/** 折叠相邻相同目标并移除栈顶与当前位置重复的条目，维持历史栈硬不变量。 */
function compactStackAgainstCurrent(stack: readonly GlobalNavLocation[], current: GlobalNavLocation): GlobalNavLocation[] {
  const out: GlobalNavLocation[] = []
  for (const item of stack) {
    const prev = out.length > 0 ? out[out.length - 1] : null
    if (prev && isSameNavTarget(prev, item)) continue
    out.push(item)
  }
  while (out.length > 0 && isSameNavTarget(out[out.length - 1], current)) {
    out.pop()
  }
  return trimStack(out)
}

function areStacksEqual(a: readonly GlobalNavLocation[], b: readonly GlobalNavLocation[]): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i += 1) {
    if (!isSameNavLocation(a[i], b[i])) return false
  }
  return true
}

/** 统一导航转移：切到普通页、切换详情目标或原地更新同一详情的选中归属。 */
export function navigateGlobalNav(
  state: GlobalNavHistoryState,
  nextRaw: GlobalNavLocation,
  opts?: { recordHistory?: boolean },
): GlobalNavHistoryState {
  const next = normalizeGlobalNavLocation(nextRaw)
  if (!next) return state
  if (isSameNavLocation(state.current, next)) return state

  // 同一详情内容仅变更选中归属侧或右侧收藏夹位置：原地更新 current，不造假步也不清空 forward。
  if (isSameNavTarget(state.current, next)) {
    return { current: next, back: state.back, forward: state.forward }
  }

  if (opts?.recordHistory === false) {
    const nextBack = compactStackAgainstCurrent(state.back, next)
    const nextForward = compactStackAgainstCurrent(state.forward, next)
    return { current: next, back: nextBack, forward: nextForward }
  }

  const nextBack = trimStack(
    state.back.length > 0 && isSameNavTarget(state.back[state.back.length - 1], state.current)
      ? state.back.slice()
      : [...state.back, state.current],
  )
  return {
    current: next,
    back: nextBack,
    forward: [],
  }
}

function rewriteLocationNoteId(loc: GlobalNavLocation, oldKey: string, newKey: string): GlobalNavLocation {
  if (!isDetailNavLocation(loc) || loc.page !== 'note-detail') return loc
  if (loc.tabKey !== oldKey) return loc
  return { ...loc, tabKey: newKey }
}

/** 草稿保存转正：无损重写 current、back、forward 中的草稿键，并重整相邻重复项。 */
export function rewriteGlobalNavNoteId(
  state: GlobalNavHistoryState,
  oldNoteId: string,
  newNoteId: string,
): GlobalNavHistoryState {
  const fromId = String(oldNoteId || '').trim()
  const toId = String(newNoteId || '').trim()
  if (!fromId || !toId || fromId === toId) return state

  const oldKey = noteTabKey(fromId)
  const newKey = noteTabKey(toId)

  const nextCurrent = rewriteLocationNoteId(state.current, oldKey, newKey)
  const mappedBack = state.back.map(item => rewriteLocationNoteId(item, oldKey, newKey))
  const mappedForward = state.forward.map(item => rewriteLocationNoteId(item, oldKey, newKey))

  const nextBack = compactStackAgainstCurrent(mappedBack, nextCurrent)
  const nextForward = compactStackAgainstCurrent(mappedForward, nextCurrent)

  if (
    isSameNavLocation(state.current, nextCurrent) &&
    areStacksEqual(state.back, nextBack) &&
    areStacksEqual(state.forward, nextForward)
  ) {
    return state
  }
  return { current: nextCurrent, back: nextBack, forward: nextForward }
}

function remapCurrentLocation(loc: GlobalNavLocation, availability: GlobalNavAvailability): GlobalNavLocation {
  if (!isDetailNavLocation(loc)) return loc

  let nextKey = loc.tabKey
  if (loc.page === 'note-detail') {
    const rawId = noteIdFromTabKey(loc.tabKey)
    const resolvedId = rawId ? availability.resolveNoteId(rawId) : ''
    if (resolvedId && resolvedId !== rawId) nextKey = noteTabKey(resolvedId)
  }

  let nextFolderId = loc.favoritesFolderId
  if (loc.selectionSource === 'favorites' && nextFolderId && availability.favoritesReady) {
    if (!availability.hasFavoritesFolder(nextFolderId)) nextFolderId = undefined
  }

  if (nextKey === loc.tabKey && nextFolderId === loc.favoritesFolderId) return loc
  if (loc.selectionSource === 'favorites') {
    return nextFolderId
      ? { page: loc.page, tabKey: nextKey, selectionSource: 'favorites', favoritesFolderId: nextFolderId }
      : { page: loc.page, tabKey: nextKey, selectionSource: 'favorites' }
  }
  return { page: loc.page, tabKey: nextKey, selectionSource: 'tabs' }
}

/** 校验并重映射单条历史记录：不可达返回 null，可达返回规范化后的条目。 */
function reconcileHistoryEntry(
  rawEntry: GlobalNavLocation,
  availability: GlobalNavAvailability,
): GlobalNavLocation | null {
  const entry = normalizeGlobalNavLocation(rawEntry)
  if (!entry) return null

  if (!isDetailNavLocation(entry)) {
    if (availability.isPageModal(entry.page)) return null
    return entry
  }

  if (entry.page === 'note-detail') {
    const rawId = noteIdFromTabKey(entry.tabKey)
    if (!rawId) return null
    const resolvedId = availability.resolveNoteId(rawId)
    if (!resolvedId) return null
    const resolvedKey = noteTabKey(resolvedId)
    if (availability.notesReady && !availability.hasNote(resolvedId)) return null
    if (entry.selectionSource === 'tabs') {
      if (!availability.openTabKeys.has(resolvedKey)) return null
      return resolvedKey === entry.tabKey ? entry : { page: 'note-detail', tabKey: resolvedKey, selectionSource: 'tabs' }
    }
    const folderId =
      entry.favoritesFolderId && (!availability.favoritesReady || availability.hasFavoritesFolder(entry.favoritesFolderId))
        ? entry.favoritesFolderId
        : undefined
    if (resolvedKey === entry.tabKey && folderId === entry.favoritesFolderId) return entry
    return folderId
      ? { page: 'note-detail', tabKey: resolvedKey, selectionSource: 'favorites', favoritesFolderId: folderId }
      : { page: 'note-detail', tabKey: resolvedKey, selectionSource: 'favorites' }
  }

  const refKey = assetRefKeyFromTabKey(entry.tabKey)
  if (!refKey) return null
  if (availability.assetsReady && !availability.hasAsset(refKey)) return null
  if (entry.selectionSource === 'tabs') {
    if (!availability.openTabKeys.has(entry.tabKey)) return null
    return entry
  }
  const folderId =
    entry.favoritesFolderId && (!availability.favoritesReady || availability.hasFavoritesFolder(entry.favoritesFolderId))
      ? entry.favoritesFolderId
      : undefined
  if (folderId === entry.favoritesFolderId) return entry
  return folderId
    ? { page: 'asset-detail', tabKey: entry.tabKey, selectionSource: 'favorites', favoritesFolderId: folderId }
    : { page: 'asset-detail', tabKey: entry.tabKey, selectionSource: 'favorites' }
}

/**
 * 与当前仓库实况调和全局历史栈：
 * 1. 清理不可达条目（已删笔记/附件、已关闭的左侧标签、转为模态窗的页面）；
 * 2. 将转正草稿键映射为真实笔记键，并清除已删除的右侧收藏夹 ID；
 * 3. 折叠相邻重复项与与 current 重复的栈顶项，使按钮可用态与可回溯性严格等价。
 * 无变化时返回原引用。
 */
export function reconcileGlobalNavHistory(
  state: GlobalNavHistoryState,
  availability: GlobalNavAvailability,
): GlobalNavHistoryState {
  const nextCurrent = remapCurrentLocation(state.current, availability)

  const filteredBack: GlobalNavLocation[] = []
  for (const item of state.back) {
    const resolved = reconcileHistoryEntry(item, availability)
    if (resolved) filteredBack.push(resolved)
  }
  const nextBack = compactStackAgainstCurrent(filteredBack, nextCurrent)

  const filteredForward: GlobalNavLocation[] = []
  for (const item of state.forward) {
    const resolved = reconcileHistoryEntry(item, availability)
    if (resolved) filteredForward.push(resolved)
  }
  const nextForward = compactStackAgainstCurrent(filteredForward, nextCurrent)

  if (
    isSameNavLocation(state.current, nextCurrent) &&
    areStacksEqual(state.back, nextBack) &&
    areStacksEqual(state.forward, nextForward)
  ) {
    return state
  }
  return { current: nextCurrent, back: nextBack, forward: nextForward }
}

/**
 * 执行一步后退或前进：先按最新实况调和历史栈，再弹出有效目标并将当前有效位置压入反方向栈。
 * 保证当且仅当调和后对应栈非空时返回非空 target。
 */
export function stepGlobalNavHistory(
  state: GlobalNavHistoryState,
  direction: 'back' | 'forward',
  availability: GlobalNavAvailability,
): { state: GlobalNavHistoryState; target: GlobalNavLocation | null } {
  const reconciled = reconcileGlobalNavHistory(state, availability)
  const sourceStack = direction === 'back' ? reconciled.back : reconciled.forward
  if (sourceStack.length === 0) {
    return { state: reconciled, target: null }
  }

  const nextSource = sourceStack.slice(0, -1)
  const target = sourceStack[sourceStack.length - 1]

  const oppositeBase = direction === 'back' ? reconciled.forward : reconciled.back
  const currentIfReachable = reconcileHistoryEntry(reconciled.current, availability)
  const rawOpposite =
    currentIfReachable && !isSameNavTarget(currentIfReachable, target)
      ? [...oppositeBase, currentIfReachable]
      : oppositeBase
  const nextOpposite = compactStackAgainstCurrent(rawOpposite, target)
  const compactedSource = compactStackAgainstCurrent(nextSource, target)

  const nextState: GlobalNavHistoryState =
    direction === 'back'
      ? { current: target, back: compactedSource, forward: nextOpposite }
      : { current: target, back: nextOpposite, forward: compactedSource }

  return { state: nextState, target }
}

/**
 * 裁定恢复某条详情历史时的全局选中归属与右侧收藏夹切换目标（四级优先级）：
 * 1. tabs 来源直接还原到左侧标签栏；
 * 2. favorites 来源优先还原到记录时的收藏夹（须仍存在且仍包含该条目）；
 * 3. 若原收藏夹已失效或已移除该引用，但右侧当前目录仍含该条目，则留在当前目录高亮；
 * 4. 否则若左侧标签栏已开该条目则回落左侧；若仅本体存在则保持 favorites 不污染左侧栏。
 */
export function resolveDetailSelectionRestore(
  entry: DetailNavLocation,
  ctx: DetailSelectionRestoreContext,
): DetailSelectionRestorePlan {
  if (entry.selectionSource === 'tabs') {
    return { selectionSource: 'tabs' }
  }

  const recordedFolderId = String(entry.favoritesFolderId || '').trim()
  if (
    recordedFolderId &&
    ctx.hasFavoritesFolder(recordedFolderId) &&
    ctx.hasFavoritesEntry(recordedFolderId, entry.tabKey)
  ) {
    return { selectionSource: 'favorites', targetFavoritesFolderId: recordedFolderId }
  }

  const currentFolderId = String(ctx.currentFavoritesFolderId || '').trim()
  if (
    currentFolderId &&
    ctx.hasFavoritesFolder(currentFolderId) &&
    ctx.hasFavoritesEntry(currentFolderId, entry.tabKey)
  ) {
    return { selectionSource: 'favorites', targetFavoritesFolderId: currentFolderId }
  }

  if (ctx.openTabKeys.has(entry.tabKey)) {
    return { selectionSource: 'tabs' }
  }

  return { selectionSource: 'favorites' }
}
