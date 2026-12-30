/** 宿主 faceViewState 中用于缓存列表面展开/折叠临时状态的唯一键名。 */
export const LIST_VIEW_STATE_KEY = 'listFoldState'

export type ListViewStateSnapshot = {
  readonly expandedRowIds: readonly string[]
  readonly expandedChildIds: readonly string[]
}

export const EMPTY_LIST_VIEW_STATE: ListViewStateSnapshot = {
  expandedRowIds: [],
  expandedChildIds: [],
}

function normalizeIdList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of raw) {
    if (typeof item !== 'string') continue
    const trimmed = item.trim()
    if (!trimmed || seen.has(trimmed)) continue
    seen.add(trimmed)
    out.push(trimmed)
  }
  return out
}

/** 从宿主共享的 faceViewState 读取并校验列表展开缓存；缺失或非法时回退全收起默认态。 */
export function readListViewState(viewState: Record<string, unknown> | undefined): ListViewStateSnapshot {
  const raw = viewState?.[LIST_VIEW_STATE_KEY]
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return EMPTY_LIST_VIEW_STATE
  }
  const rec = raw as Record<string, unknown>
  const expandedRowIds = normalizeIdList(rec.expandedRowIds)
  const expandedChildIds = normalizeIdList(rec.expandedChildIds)
  if (expandedRowIds.length === 0 && expandedChildIds.length === 0) {
    return EMPTY_LIST_VIEW_STATE
  }
  return { expandedRowIds, expandedChildIds }
}

/** 生成写回宿主 faceViewState 的增量补丁对象。 */
export function writeListViewStatePatch(snapshot: ListViewStateSnapshot): Record<string, unknown> {
  return { [LIST_VIEW_STATE_KEY]: snapshot }
}

function addId(list: readonly string[], id: string): readonly string[] {
  if (!id || list.includes(id)) return list
  return [...list, id]
}

function removeId(list: readonly string[], id: string): readonly string[] {
  if (!list.includes(id)) return list
  return list.filter(item => item !== id)
}

function removeManyIds(list: readonly string[], ids: readonly string[]): readonly string[] {
  if (list.length === 0 || ids.length === 0) return list
  const removeSet = new Set(ids)
  const next = list.filter(item => !removeSet.has(item))
  return next.length === list.length ? list : next
}

export function setRowExpanded(
  state: ListViewStateSnapshot,
  rowId: string,
  expanded: boolean,
): ListViewStateSnapshot {
  const nextRows = expanded ? addId(state.expandedRowIds, rowId) : removeId(state.expandedRowIds, rowId)
  return nextRows === state.expandedRowIds ? state : { ...state, expandedRowIds: nextRows }
}

export function setChildExpanded(
  state: ListViewStateSnapshot,
  childId: string,
  expanded: boolean,
): ListViewStateSnapshot {
  const nextChildren = expanded ? addId(state.expandedChildIds, childId) : removeId(state.expandedChildIds, childId)
  return nextChildren === state.expandedChildIds ? state : { ...state, expandedChildIds: nextChildren }
}

export function collapseRowChildren(
  state: ListViewStateSnapshot,
  childIds: readonly string[],
): ListViewStateSnapshot {
  const nextChildren = removeManyIds(state.expandedChildIds, childIds)
  return nextChildren === state.expandedChildIds ? state : { ...state, expandedChildIds: nextChildren }
}

export function expandParentAndChild(
  state: ListViewStateSnapshot,
  parentId: string,
  childId: string,
): ListViewStateSnapshot {
  const nextRows = addId(state.expandedRowIds, parentId)
  const nextChildren = addId(state.expandedChildIds, childId)
  if (nextRows === state.expandedRowIds && nextChildren === state.expandedChildIds) return state
  return { expandedRowIds: nextRows, expandedChildIds: nextChildren }
}

export function removeRowFromFoldState(
  state: ListViewStateSnapshot,
  rowId: string,
  childIds: readonly string[],
): ListViewStateSnapshot {
  const nextRows = removeId(state.expandedRowIds, rowId)
  const nextChildren = removeManyIds(state.expandedChildIds, childIds)
  if (nextRows === state.expandedRowIds && nextChildren === state.expandedChildIds) return state
  return { expandedRowIds: nextRows, expandedChildIds: nextChildren }
}

export function removeChildFromFoldState(
  state: ListViewStateSnapshot,
  parentId: string,
  childId: string,
  collapseParent: boolean,
): ListViewStateSnapshot {
  const nextRows = collapseParent ? removeId(state.expandedRowIds, parentId) : state.expandedRowIds
  const nextChildren = removeId(state.expandedChildIds, childId)
  if (nextRows === state.expandedRowIds && nextChildren === state.expandedChildIds) return state
  return { expandedRowIds: nextRows, expandedChildIds: nextChildren }
}
