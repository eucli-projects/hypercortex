import { describe, expect, it } from 'vitest'

import {
  collapseRowChildren,
  EMPTY_LIST_VIEW_STATE,
  expandParentAndChild,
  LIST_VIEW_STATE_KEY,
  readListViewState,
  removeChildFromFoldState,
  removeRowFromFoldState,
  setChildExpanded,
  setRowExpanded,
  writeListViewStatePatch,
} from './listViewState'

describe('listViewState 列表面宿主视窗缓存编解码与状态迁移', () => {
  it('缺省或非法宿主 viewState 安全回退为空集合，并清洗重复与非法项', () => {
    expect(readListViewState(undefined)).toEqual(EMPTY_LIST_VIEW_STATE)
    expect(readListViewState({})).toEqual(EMPTY_LIST_VIEW_STATE)
    expect(readListViewState({ [LIST_VIEW_STATE_KEY]: 'invalid' })).toEqual(EMPTY_LIST_VIEW_STATE)

    const sanitized = readListViewState({
      [LIST_VIEW_STATE_KEY]: {
        expandedRowIds: ['r1', '', 123, 'r1', ' r2 '],
        expandedChildIds: ['c1', null, 'c1'],
      },
    })
    expect(sanitized).toEqual({
      expandedRowIds: ['r1', 'r2'],
      expandedChildIds: ['c1'],
    })
  })

  it('支持展开/收起、一键折叠子项与删除清理并输出标准宿主补丁', () => {
    let state = EMPTY_LIST_VIEW_STATE
    state = expandParentAndChild(state, 'r1', 'c1')
    state = setChildExpanded(state, 'c2', true)
    state = setRowExpanded(state, 'r2', true)
    expect(state).toEqual({ expandedRowIds: ['r1', 'r2'], expandedChildIds: ['c1', 'c2'] })

    const patch = writeListViewStatePatch(state)
    expect(readListViewState(patch)).toEqual(state)

    state = collapseRowChildren(state, ['c1', 'c2'])
    expect(state).toEqual({ expandedRowIds: ['r1', 'r2'], expandedChildIds: [] })

    state = expandParentAndChild(state, 'r1', 'c1')
    state = removeChildFromFoldState(state, 'r1', 'c1', true)
    expect(state).toEqual({ expandedRowIds: ['r2'], expandedChildIds: [] })

    state = expandParentAndChild(state, 'r2', 'c9')
    state = removeRowFromFoldState(state, 'r2', ['c9'])
    expect(state).toEqual(EMPTY_LIST_VIEW_STATE)
  })
})
