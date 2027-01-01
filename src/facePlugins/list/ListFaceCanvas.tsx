import * as React from 'react'

import { CustomScrollField } from './CustomScrollField'
import {
  deleteListChild,
  deleteListItem,
  duplicateListChild,
  duplicateListItem,
  insertListChild,
  insertListItem,
  moveListChild,
  moveListItem,
  reorderListChild,
  reorderListItem,
  setListChildTone,
  setListItemTone,
  updateListChildText,
  updateListItemText,
  type ListTone,
} from './listDocument'
import { AppendRowIcon, ChevronIcon, DotsIcon, FoldAllIcon, PlusIcon, PrependRowIcon } from './listIcons'
import { shouldHandleReadToggleClick } from './listReadToggle'
import { ListRowMenu } from './ListRowMenu'
import { DEFAULT_LIST_MAX_VISIBLE_LINES, resolveListLineMaxHeightPx } from './listSettings'
import { LIST_FACE_SCOPED_CSS } from './listStyles'
import { ListSubRow } from './ListSubRow'
import {
  collapseRowChildren,
  EMPTY_LIST_VIEW_STATE,
  expandParentAndChild,
  removeChildFromFoldState,
  removeRowFromFoldState,
  setChildExpanded,
  setRowExpanded,
  type ListViewStateSnapshot,
} from './listViewState'
import { useListDocumentHistory, type ListDocumentHistory } from './useListDocumentHistory'
import { useListPointerDnd } from './useListPointerDnd'

type OpenMenuTarget =
  | { level: 1; rowId: string; anchorEl: HTMLElement }
  | { level: 2; parentId: string; childId: string; anchorEl: HTMLElement }

export type ListFaceCanvasProps = {
  content: string
  readonly: boolean
  maxVisibleLines?: number
  onChange?: (next: string) => void
  /** 可选外部历史控制器（由编辑视窗注入以便与顶部工具栏撤回/重做按钮共用同一撤回栈）。 */
  history?: ListDocumentHistory
  /** 可选外部临时展开缓存（由阅读/编辑视窗接入宿主 faceViewState，实现切模式不丢展开态）。 */
  foldState?: ListViewStateSnapshot
  onFoldStateChange?: (next: ListViewStateSnapshot) => void
}

function buildDeletePreview(text: string): string {
  const trimmed = text.trim()
  if (!trimmed) return ''
  return trimmed.length > 14 ? `${trimmed.slice(0, 14)}…` : trimmed
}

/**
 * 列表面核心画布（方案 A 暖石内嵌下沉 + 纯内存临时展开态 + 指针事件拖拽，零 useEffect，零原生定时器）：
 * - 空气感暖石条带 + 保留两级清晰编号（一级 01/02…，二级 1/2…）；
 * - 展开与收起状态完全留存内存临时态（默认全部收起），绝不持久化进笔记 JSON；
 * - 无额外拖拽手柄，经 Pointer Events 在序号与卡片非输入边缘直接拖放调序（同级严格隔离、兼容桌面 WebView2）；
 * - 右上角双圆按钮分别在开头/末尾加一级行；一级展开时于 ^ 左侧呈现「一键收起展开子项」「顶部加子项」「底部加子项」；
 * - ⋯ 菜单四色色标 + 上下移 + 复制 + 免确认删除 + 底部撤回胶囊与 Ctrl+Z/Y。
 */
export function ListFaceCanvas(props: ListFaceCanvasProps): React.ReactNode {
  const {
    content,
    readonly,
    maxVisibleLines = DEFAULT_LIST_MAX_VISIBLE_LINES,
    onChange,
    foldState: controlledFoldState,
    onFoldStateChange,
  } = props

  const internalHistory = useListDocumentHistory({ content, onChange })
  const history = props.history ?? internalHistory
  const { doc } = history

  const rootRef = React.useRef<HTMLDivElement | null>(null)
  const [pendingFocusId, setPendingFocusId] = React.useState<string | null>(null)
  const [justAddedId, setJustAddedId] = React.useState<string | null>(null)
  const [openMenu, setOpenMenu] = React.useState<OpenMenuTarget | null>(null)
  const [wrappedChildIds, setWrappedChildIds] = React.useState<ReadonlySet<string>>(() => new Set())

  const handleChildWrappedChange = React.useCallback((childId: string, wrapped: boolean) => {
    setWrappedChildIds(prev => {
      if (prev.has(childId) === wrapped) return prev
      const next = new Set(prev)
      if (wrapped) next.add(childId)
      else next.delete(childId)
      return next
    })
  }, [])

  // 纯内存临时展开状态：接入宿主 faceViewState 时由宿主跨阅读/编辑模式共享缓存，独立挂载时回退本地态（初始全收起）。
  const [internalFoldState, setInternalFoldState] = React.useState<ListViewStateSnapshot>(EMPTY_LIST_VIEW_STATE)
  const activeFoldState = onFoldStateChange ? (controlledFoldState ?? EMPTY_LIST_VIEW_STATE) : internalFoldState
  const foldStateRef = React.useRef(activeFoldState)
  foldStateRef.current = activeFoldState

  const expandedRowIds = React.useMemo(() => new Set(activeFoldState.expandedRowIds), [activeFoldState.expandedRowIds])
  const expandedChildIds = React.useMemo(() => new Set(activeFoldState.expandedChildIds), [activeFoldState.expandedChildIds])

  const updateFoldState = React.useCallback(
    (updater: (prev: ListViewStateSnapshot) => ListViewStateSnapshot) => {
      const next = updater(foldStateRef.current)
      if (next === foldStateRef.current) return
      foldStateRef.current = next
      if (onFoldStateChange) {
        onFoldStateChange(next)
      } else {
        setInternalFoldState(next)
      }
    },
    [onFoldStateChange],
  )

  const l1MaxHeightPx = resolveListLineMaxHeightPx(maxVisibleLines, 1)
  const l2MaxHeightPx = resolveListLineMaxHeightPx(maxVisibleLines, 2)

  const consumeAutoFocus = React.useCallback(() => {
    setPendingFocusId(null)
  }, [])

  /* ==================== 一级操作 ==================== */
  const handleInsertRowAt = React.useCallback(
    (index: number) => {
      if (readonly) return
      setOpenMenu(null)
      const { doc: nextDoc, createdId } = insertListItem(doc, index)
      setJustAddedId(createdId)
      setPendingFocusId(createdId)
      history.commitStructural(nextDoc)
    },
    [doc, history, readonly],
  )

  const handleDeleteRow = React.useCallback(
    (rowId: string) => {
      if (readonly) return
      const target = doc.items.find(item => item.id === rowId)
      if (!target) return
      setOpenMenu(null)
      setJustAddedId(null)
      const preview = buildDeletePreview(target.text)
      const childInfo = target.children.length > 0 ? `（含 ${target.children.length} 条子项）` : ''
      const message = preview ? `已删除「${preview}」${childInfo}` : `已删除空白行${childInfo}`
      updateFoldState(prev => removeRowFromFoldState(prev, rowId, target.children.map(c => c.id)))
      history.commitStructural(deleteListItem(doc, rowId), {
        banner: { message, canUndo: true },
      })
    },
    [doc, history, readonly, updateFoldState],
  )

  const handleMoveRow = React.useCallback(
    (rowId: string, delta: number) => {
      if (readonly) return
      setJustAddedId(null)
      history.commitStructural(moveListItem(doc, rowId, delta))
    },
    [doc, history, readonly],
  )

  const handleDuplicateRow = React.useCallback(
    (rowId: string) => {
      if (readonly) return
      const { doc: nextDoc, createdId } = duplicateListItem(doc, rowId)
      if (!createdId) return
      setJustAddedId(createdId)
      setPendingFocusId(createdId)
      history.commitStructural(nextDoc)
    },
    [doc, history, readonly],
  )

  const handleSetRowTone = React.useCallback(
    (rowId: string, tone: ListTone) => {
      if (readonly) return
      history.commitStructural(setListItemTone(doc, rowId, tone))
    },
    [doc, history, readonly],
  )

  const handleReorderRow = React.useCallback(
    (fromId: string, targetId: string, placeBefore: boolean) => {
      if (readonly) return
      setJustAddedId(null)
      history.commitStructural(reorderListItem(doc, fromId, targetId, placeBefore))
    },
    [doc, history, readonly],
  )

  const handleToggleRowExpand = React.useCallback(
    (rowId: string) => {
      setOpenMenu(null)
      const row = doc.items.find(item => item.id === rowId)
      if (!row) return

      if (expandedRowIds.has(rowId)) {
        updateFoldState(prev => setRowExpanded(prev, rowId, false))
        return
      }

      // 编辑态展开尚无子项的空母项：自动生出第 1 条空白子项并展开聚焦，方便直接录入。
      if (!readonly && row.children.length === 0) {
        const { doc: nextDoc, createdId } = insertListChild(doc, rowId, 0)
        if (createdId) {
          updateFoldState(prev => expandParentAndChild(prev, rowId, createdId))
          setJustAddedId(createdId)
          setPendingFocusId(createdId)
          history.commitStructural(nextDoc)
          return
        }
      }

      updateFoldState(prev => setRowExpanded(prev, rowId, true))
    },
    [doc, expandedRowIds, history, readonly, updateFoldState],
  )

  const handleFoldAllChildren = React.useCallback(
    (rowId: string) => {
      setOpenMenu(null)
      const row = doc.items.find(item => item.id === rowId)
      if (!row || row.children.length === 0) return
      updateFoldState(prev => collapseRowChildren(prev, row.children.map(c => c.id)))
    },
    [doc.items, updateFoldState],
  )

  /* ==================== 二级子项操作 ==================== */
  const handleInsertChildAt = React.useCallback(
    (parentId: string, index: number) => {
      if (readonly) return
      setOpenMenu(null)
      const { doc: nextDoc, createdId } = insertListChild(doc, parentId, index)
      if (!createdId) return
      updateFoldState(prev => expandParentAndChild(prev, parentId, createdId))
      setJustAddedId(createdId)
      setPendingFocusId(createdId)
      history.commitStructural(nextDoc)
    },
    [doc, history, readonly, updateFoldState],
  )

  const handleDeleteChild = React.useCallback(
    (parentId: string, childId: string) => {
      if (readonly) return
      const parent = doc.items.find(item => item.id === parentId)
      const target = parent?.children.find(child => child.id === childId)
      if (!parent || !target) return
      setOpenMenu(null)
      setJustAddedId(null)
      updateFoldState(prev => removeChildFromFoldState(prev, parentId, childId, parent.children.length <= 1))
      const preview = buildDeletePreview(target.text)
      const message = preview ? `已删除子项「${preview}」` : '已删除空白子项'
      history.commitStructural(deleteListChild(doc, parentId, childId), {
        banner: { message, canUndo: true },
      })
    },
    [doc, history, readonly, updateFoldState],
  )

  const handleMoveChild = React.useCallback(
    (parentId: string, childId: string, delta: number) => {
      if (readonly) return
      setJustAddedId(null)
      history.commitStructural(moveListChild(doc, parentId, childId, delta))
    },
    [doc, history, readonly],
  )

  const handleDuplicateChild = React.useCallback(
    (parentId: string, childId: string) => {
      if (readonly) return
      const { doc: nextDoc, createdId } = duplicateListChild(doc, parentId, childId)
      if (!createdId) return
      updateFoldState(prev => expandParentAndChild(prev, parentId, createdId))
      setJustAddedId(createdId)
      setPendingFocusId(createdId)
      history.commitStructural(nextDoc)
    },
    [doc, history, readonly, updateFoldState],
  )

  const handleSetChildTone = React.useCallback(
    (parentId: string, childId: string, tone: ListTone) => {
      if (readonly) return
      history.commitStructural(setListChildTone(doc, parentId, childId, tone))
    },
    [doc, history, readonly],
  )

  const handleReorderChild = React.useCallback(
    (parentId: string, fromChildId: string, targetChildId: string, placeBefore: boolean) => {
      if (readonly) return
      setJustAddedId(null)
      history.commitStructural(reorderListChild(doc, parentId, fromChildId, targetChildId, placeBefore))
    },
    [doc, history, readonly],
  )

  const handleToggleChildFold = React.useCallback(
    (childId: string, focusAfterExpand: boolean) => {
      setOpenMenu(null)
      const willExpand = !expandedChildIds.has(childId)
      updateFoldState(prev => setChildExpanded(prev, childId, willExpand))
      if (willExpand && focusAfterExpand) {
        setPendingFocusId(childId)
      }
    },
    [expandedChildIds, updateFoldState],
  )

  const pointerDnd = useListPointerDnd({
    readonly,
    rootRef,
    onReorderRow: handleReorderRow,
    onReorderChild: handleReorderChild,
  })

  /* ==================== 键盘撤回/重做 ==================== */
  const handleRootKeyDown = React.useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (readonly) return
      const mod = e.ctrlKey || e.metaKey
      if (!mod) return
      const lower = e.key.toLowerCase()
      if (lower === 'z' && !e.shiftKey && history.canUndo) {
        e.preventDefault()
        history.undo()
        return
      }
      if ((lower === 'y' || (lower === 'z' && e.shiftKey)) && history.canRedo) {
        e.preventDefault()
        history.redo()
      }
    },
    [history, readonly],
  )

  /* ==================== 当前展开的 ⋯ 菜单上下文 ==================== */
  const menuContext = React.useMemo(() => {
    if (!openMenu) return null
    if (openMenu.level === 1) {
      const idx = doc.items.findIndex(item => item.id === openMenu.rowId)
      if (idx < 0) return null
      const row = doc.items[idx]
      return {
        anchorEl: openMenu.anchorEl,
        level: 1 as const,
        currentTone: row.tone,
        canMoveUp: idx > 0,
        canMoveDown: idx < doc.items.length - 1,
        onSelectTone: (tone: ListTone) => handleSetRowTone(row.id, tone),
        onMoveUp: () => handleMoveRow(row.id, -1),
        onMoveDown: () => handleMoveRow(row.id, 1),
        onDuplicate: () => handleDuplicateRow(row.id),
        onDelete: () => handleDeleteRow(row.id),
      }
    }
    const parent = doc.items.find(item => item.id === openMenu.parentId)
    if (!parent) return null
    const cIdx = parent.children.findIndex(c => c.id === openMenu.childId)
    if (cIdx < 0) return null
    const child = parent.children[cIdx]
    return {
      anchorEl: openMenu.anchorEl,
      level: 2 as const,
      currentTone: child.tone,
      canMoveUp: cIdx > 0,
      canMoveDown: cIdx < parent.children.length - 1,
      onSelectTone: (tone: ListTone) => handleSetChildTone(parent.id, child.id, tone),
      onMoveUp: () => handleMoveChild(parent.id, child.id, -1),
      onMoveDown: () => handleMoveChild(parent.id, child.id, 1),
      onDuplicate: () => handleDuplicateChild(parent.id, child.id),
      onDelete: () => handleDeleteChild(parent.id, child.id),
    }
  }, [
    doc.items,
    handleDeleteChild,
    handleDeleteRow,
    handleDuplicateChild,
    handleDuplicateRow,
    handleMoveChild,
    handleMoveRow,
    handleSetChildTone,
    handleSetRowTone,
    openMenu,
  ])

  const totalChildren = doc.items.reduce((sum, item) => sum + item.children.length, 0)

  return (
    <div
      ref={rootRef}
      className={`hc-list-root${readonly ? ' is-readonly' : ''}${pointerDnd.isDraggingAny ? ' is-pointer-dragging' : ''}`}
      onKeyDown={handleRootKeyDown}
    >
      <style data-hc-list-styles="1">{LIST_FACE_SCOPED_CSS}</style>

      <div className="hc-list-topbar">
        <span className="hc-list-count-pill">
          {totalChildren > 0 ? `${doc.items.length} 条 · ${totalChildren} 子项` : `${doc.items.length} 条`}
        </span>

        {!readonly ? (
          <div className="hc-list-quick-add-group">
            <button
              type="button"
              className="hc-list-circle-btn"
              title="在开头加一行"
              aria-label="在开头加一行"
              onClick={() => handleInsertRowAt(0)}
            >
              <PrependRowIcon />
            </button>
            <button
              type="button"
              className="hc-list-circle-btn"
              title="在末尾加一行"
              aria-label="在末尾加一行"
              onClick={() => handleInsertRowAt(doc.items.length)}
            >
              <AppendRowIcon />
            </button>
          </div>
        ) : null}
      </div>

      {doc.items.length === 0 ? (
        <div className="hc-list-empty">
          <div>{readonly ? '列表暂无条目' : '列表已清空（可按 Ctrl+Z 撤回刚删除的条目）'}</div>
          {!readonly ? (
            <button
              type="button"
              className="hc-list-empty-btn"
              onClick={() => handleInsertRowAt(0)}
            >
              + 添加第一行
            </button>
          ) : null}
        </div>
      ) : (
        <div className="hc-list-items">
          {doc.items.map((row, rowIdx) => {
            const isExpanded = expandedRowIds.has(row.id) && row.children.length > 0
            const nonEmptyChildCount = row.children.filter(c => c.text.trim().length > 0).length
            const showCountPill = !isExpanded && nonEmptyChildCount > 0
            const hasExpandedChild = row.children.some(
              child =>
                expandedChildIds.has(child.id) &&
                (!readonly || child.text.includes('\n') || wrappedChildIds.has(child.id)),
            )
            const isReadToggleable = readonly && row.children.length > 0
            const isRowMenuOpen = openMenu?.level === 1 && openMenu.rowId === row.id
            const isRowDragging = pointerDnd.dragging?.level === 1 && pointerDnd.dragging.id === row.id
            const rowDragOverPos =
              pointerDnd.dragOver?.level === 1 && pointerDnd.dragOver.id === row.id
                ? pointerDnd.dragOver.position
                : null

            const rowClasses = [
              'hc-list-row',
              !readonly ? 'is-editing-drag' : '',
              isReadToggleable ? 'is-read-toggleable' : '',
              justAddedId === row.id ? 'hc-list-row-enter' : '',
              isRowMenuOpen ? 'is-menu-open' : '',
              isRowDragging ? 'is-dragging' : '',
              rowDragOverPos === 'top' ? 'is-drag-over-top' : '',
              rowDragOverPos === 'bottom' ? 'is-drag-over-bottom' : '',
            ]
              .filter(Boolean)
              .join(' ')

            const expandTitle = isExpanded
              ? '收起二级子列表'
              : nonEmptyChildCount > 0
                ? `展开 ${nonEmptyChildCount} 条子项`
                : '展开并添加二级子项'

            const foldAllTitle = hasExpandedChild ? '一键收起已展开的子项' : '暂无已展开的子项'
            const rowNumStr = String(rowIdx + 1).padStart(2, '0')
            const rowPointerHandlers = pointerDnd.createHandlers({ level: 1, id: row.id })

            return (
              <div
                key={row.id}
                data-list-row="1"
                data-list-row-id={row.id}
                data-tone={row.tone}
                className={rowClasses}
                onClick={
                  isReadToggleable
                    ? e => {
                        if (e.target instanceof Element && e.target.closest('[data-list-sub-row="1"]')) return
                        if (!shouldHandleReadToggleClick(e)) return
                        handleToggleRowExpand(row.id)
                      }
                    : undefined
                }
                {...rowPointerHandlers}
              >
                <div className="hc-list-row-head">
                  <div
                    className="hc-list-row-index"
                    data-list-row-index={rowNumStr}
                    title={readonly ? undefined : '按住序号或空白边缘拖动排序'}
                  >
                    {rowNumStr}
                  </div>

                  <div className="hc-list-row-body">
                    <CustomScrollField
                      value={row.text}
                      readonly={readonly}
                      maxHeightPx={l1MaxHeightPx}
                      autoFocus={pendingFocusId === row.id}
                      onAutoFocusConsumed={consumeAutoFocus}
                      placeholder={
                        rowIdx === 0 && doc.items.length === 1
                          ? '输入这一行内容；点右侧 ⌄ 展开二级，点 + 加新行…'
                          : '输入内容…'
                      }
                      ariaLabel={`条目 ${rowNumStr}`}
                      onFocus={history.resetTypingSession}
                      onChange={nextText => history.commitTyping(`L1:${row.id}`, updateListItemText(doc, row.id, nextText))}
                      onKeyDown={e => {
                        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                          e.preventDefault()
                          handleInsertRowAt(rowIdx + 1)
                        }
                      }}
                    />
                  </div>

                  {!readonly ? (
                    <div className="hc-list-row-actions">
                      {isExpanded ? (
                        <>
                          <button
                            type="button"
                            data-list-fold-all-children-btn="1"
                            className="hc-list-action-btn"
                            title={foldAllTitle}
                            aria-label="一键收起已展开的子项"
                            disabled={!hasExpandedChild}
                            onClick={e => {
                              e.stopPropagation()
                              handleFoldAllChildren(row.id)
                            }}
                          >
                            <FoldAllIcon />
                          </button>

                          <button
                            type="button"
                            data-list-prepend-child-btn="1"
                            className="hc-list-action-btn is-add"
                            title="在子列表顶部新增子项"
                            aria-label="在子列表顶部新增子项"
                            onClick={e => {
                              e.stopPropagation()
                              handleInsertChildAt(row.id, 0)
                            }}
                          >
                            <PrependRowIcon />
                          </button>

                          <button
                            type="button"
                            data-list-append-child-btn="1"
                            className="hc-list-action-btn is-add"
                            title="在子列表底部新增子项"
                            aria-label="在子列表底部新增子项"
                            onClick={e => {
                              e.stopPropagation()
                              handleInsertChildAt(row.id, row.children.length)
                            }}
                          >
                            <AppendRowIcon />
                          </button>
                        </>
                      ) : null}

                      <button
                        type="button"
                        data-list-expand-btn="1"
                        className={`hc-list-action-btn is-expand${isExpanded ? ' is-expanded' : ''}${showCountPill ? ' has-children' : ''}`}
                        title={expandTitle}
                        aria-label={expandTitle}
                        aria-expanded={isExpanded}
                        onClick={e => {
                          e.stopPropagation()
                          handleToggleRowExpand(row.id)
                        }}
                      >
                        {showCountPill ? <span className="hc-list-expand-count">{nonEmptyChildCount}</span> : null}
                        <ChevronIcon />
                      </button>

                      <button
                        type="button"
                        className="hc-list-action-btn is-add"
                        title="在下方新增一行"
                        aria-label="在下方新增一行"
                        onClick={e => {
                          e.stopPropagation()
                          handleInsertRowAt(rowIdx + 1)
                        }}
                      >
                        <PlusIcon />
                      </button>

                      <button
                        type="button"
                        className="hc-list-action-btn"
                        title="更多操作"
                        aria-label="更多操作"
                        onClick={e => {
                          e.stopPropagation()
                          setOpenMenu({ level: 1, rowId: row.id, anchorEl: e.currentTarget })
                        }}
                      >
                        <DotsIcon />
                      </button>
                    </div>
                  ) : row.children.length > 0 ? (
                    <div className="hc-list-row-actions">
                      {isExpanded ? (
                        <button
                          type="button"
                          data-list-fold-all-children-btn="1"
                          className="hc-list-action-btn"
                          title={foldAllTitle}
                          aria-label="一键收起已展开的子项"
                          disabled={!hasExpandedChild}
                          onClick={e => {
                            e.stopPropagation()
                            handleFoldAllChildren(row.id)
                          }}
                        >
                          <FoldAllIcon />
                        </button>
                      ) : null}

                      <button
                        type="button"
                        data-list-expand-btn="1"
                        className={`hc-list-action-btn is-expand${isExpanded ? ' is-expanded' : ''}${showCountPill ? ' has-children' : ''}`}
                        title={expandTitle}
                        aria-label={expandTitle}
                        aria-expanded={isExpanded}
                        onClick={e => {
                          e.stopPropagation()
                          handleToggleRowExpand(row.id)
                        }}
                      >
                        {showCountPill ? <span className="hc-list-expand-count">{nonEmptyChildCount}</span> : null}
                        <ChevronIcon />
                      </button>
                    </div>
                  ) : null}
                </div>

                {row.children.length > 0 ? (
                  <div className={`hc-list-sub-wrap${isExpanded ? ' is-open' : ''}`}>
                    <div className="hc-list-sub-wrap-inner">
                      <div className="hc-list-sub-list">
                        {row.children.map((child, cIdx) => {
                          const isChildFolded = !expandedChildIds.has(child.id)
                          const isChildMenuOpen =
                            openMenu?.level === 2 && openMenu.parentId === row.id && openMenu.childId === child.id
                          const isChildDragging =
                            pointerDnd.dragging?.level === 2 &&
                            pointerDnd.dragging.parentId === row.id &&
                            pointerDnd.dragging.id === child.id

                          return (
                            <ListSubRow
                              key={child.id}
                              parentId={row.id}
                              child={child}
                              index={cIdx}
                              readonly={readonly}
                              isFolded={isChildFolded}
                              maxHeightPx={l2MaxHeightPx}
                              isJustAdded={justAddedId === child.id}
                              isMenuOpen={isChildMenuOpen}
                              autoFocus={pendingFocusId === child.id}
                              onAutoFocusConsumed={consumeAutoFocus}
                              isDragging={isChildDragging}
                              dragOver={pointerDnd.dragOver}
                              pointerHandlers={pointerDnd.createHandlers({
                                level: 2,
                                parentId: row.id,
                                id: child.id,
                              })}
                              onTextChange={nextText =>
                                history.commitTyping(`L2:${row.id}:${child.id}`, updateListChildText(doc, row.id, child.id, nextText))
                              }
                              onFocusText={history.resetTypingSession}
                              onToggleFold={focusAfterExpand => handleToggleChildFold(child.id, focusAfterExpand)}
                              onWrappedMultiLineChange={handleChildWrappedChange}
                              onInsertBelow={() => handleInsertChildAt(row.id, cIdx + 1)}
                              onOpenMenu={anchor =>
                                setOpenMenu({ level: 2, parentId: row.id, childId: child.id, anchorEl: anchor })
                              }
                            />
                          )
                        })}
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            )
          })}
        </div>
      )}

      {menuContext ? (
        <ListRowMenu
          anchorEl={menuContext.anchorEl}
          level={menuContext.level}
          currentTone={menuContext.currentTone}
          canMoveUp={menuContext.canMoveUp}
          canMoveDown={menuContext.canMoveDown}
          onClose={() => setOpenMenu(null)}
          onSelectTone={menuContext.onSelectTone}
          onMoveUp={menuContext.onMoveUp}
          onMoveDown={menuContext.onMoveDown}
          onDuplicate={menuContext.onDuplicate}
          onDelete={menuContext.onDelete}
        />
      ) : null}

      {!readonly && history.banner ? (
        <div className="hc-list-undo-banner" role="status" aria-live="polite">
          <span>{history.banner.message}</span>
          {history.banner.canUndo ? (
            <button
              type="button"
              data-list-undo-banner-btn="1"
              className="hc-list-undo-banner-btn"
              onClick={history.undo}
            >
              撤回
            </button>
          ) : null}
          <button
            type="button"
            className="hc-list-undo-banner-close"
            aria-label="关闭撤回提示"
            onClick={history.dismissBanner}
          >
            ×
          </button>
        </div>
      ) : null}
    </div>
  )
}
