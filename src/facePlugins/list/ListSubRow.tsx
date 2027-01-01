import * as React from 'react'

import { CustomScrollField } from './CustomScrollField'
import type { ListChildItem } from './listDocument'
import { ChevronIcon, DotsIcon, PlusIcon } from './listIcons'
import { shouldHandleReadToggleClick } from './listReadToggle'
import type { ListDragOverIndicator, ListPointerHandlers } from './useListPointerDnd'

export type ListSubRowProps = {
  parentId: string
  child: ListChildItem
  index: number
  readonly: boolean
  isFolded: boolean
  maxHeightPx: number
  isJustAdded: boolean
  isMenuOpen: boolean
  autoFocus: boolean
  onAutoFocusConsumed: () => void
  isDragging: boolean
  dragOver: ListDragOverIndicator | null
  pointerHandlers: ListPointerHandlers
  onTextChange: (next: string) => void
  onFocusText: () => void
  onToggleFold: (focusAfterExpand: boolean) => void
  onWrappedMultiLineChange?: (childId: string, wrapped: boolean) => void
  onInsertBelow: () => void
  onOpenMenu: (anchor: HTMLElement) => void
}

/**
 * 二级子项条目：
 * - 严格两级结构（从 1 开始编号），无三级嵌套；
 * - 右侧提供与一级同款单向旋转箭头，原地平滑收放自身多行内容（纯临时界面状态，不持久化）；
 * - 采用指针事件支持在序号与非输入边缘直接同父拖拽重排（兼容桌面端 WebView2）。
 */
export function ListSubRow(props: ListSubRowProps): React.ReactNode {
  const {
    parentId,
    child,
    index,
    readonly,
    isFolded,
    maxHeightPx,
    isJustAdded,
    isMenuOpen,
    autoFocus,
    onAutoFocusConsumed,
    isDragging,
    dragOver,
    pointerHandlers,
    onTextChange,
    onFocusText,
    onToggleFold,
    onWrappedMultiLineChange,
    onInsertBelow,
    onOpenMenu,
  } = props

  const foldWrapRef = React.useRef<HTMLDivElement | null>(null)
  const [isWrappedMultiLine, setIsWrappedMultiLine] = React.useState(false)
  const extraLines = Math.max(0, child.text.split(/\r?\n/).length - 1)
  const hasMultiLineContent = extraLines > 0 || isWrappedMultiLine
  const isReadToggleable = readonly && hasMultiLineContent
  const dragOverPos = dragOver?.level === 2 && dragOver.id === child.id ? dragOver.position : null

  const handleMultiLineChange = React.useCallback(
    (multiLine: boolean) => {
      setIsWrappedMultiLine(multiLine)
      onWrappedMultiLineChange?.(child.id, multiLine)
    },
    [child.id, onWrappedMultiLineChange],
  )

  const classNames = [
    'hc-list-sub-row',
    !readonly ? 'is-editing-drag' : '',
    isReadToggleable ? 'is-read-toggleable' : '',
    isFolded ? 'is-folded' : '',
    isJustAdded ? 'hc-list-row-enter' : '',
    isMenuOpen ? 'is-menu-open' : '',
    isDragging ? 'is-dragging' : '',
    dragOverPos === 'top' ? 'is-drag-over-top' : '',
    dragOverPos === 'bottom' ? 'is-drag-over-bottom' : '',
  ]
    .filter(Boolean)
    .join(' ')

  const foldBtnTitle = isFolded ? '展开全部多行内容' : '收起为仅显示第一行'
  // 阅读态下只有真正的多行内容（含自动折行长段）需要展开/收起入口；单行只读文本无需展示收放箭头。
  const showReadFoldBtn = isReadToggleable

  return (
    <div
      data-list-sub-row="1"
      data-list-sub-id={child.id}
      data-list-parent-id={parentId}
      data-tone={child.tone}
      data-folded={isFolded ? '1' : '0'}
      className={classNames}
      onClick={
        readonly
          ? e => {
              e.stopPropagation()
              if (!isReadToggleable) return
              if (!shouldHandleReadToggleClick(e)) return
              onToggleFold(false)
            }
          : undefined
      }
      {...pointerHandlers}
    >
      <div
        className="hc-list-sub-index"
        data-list-sub-index={String(index + 1)}
        title={readonly ? undefined : '按住序号或空白边缘拖动调整子项顺序'}
      >
        {index + 1}
      </div>

      <div className="hc-list-sub-body">
        <div ref={foldWrapRef} className="hc-list-sub-fold-wrap">
          <CustomScrollField
            value={child.text}
            readonly={readonly}
            maxHeightPx={maxHeightPx}
            foldWrapRef={foldWrapRef}
            autoFocus={autoFocus}
            onAutoFocusConsumed={onAutoFocusConsumed}
            placeholder={index === 0 ? '输入二级子项（支持多行），点右侧 + 继续追加 2、3、4…' : '输入二级子项…'}
            ariaLabel={`二级子项 ${index + 1}`}
            onFocus={onFocusText}
            onChange={onTextChange}
            onMultiLineChange={handleMultiLineChange}
            onSurfaceMouseDown={
              !readonly
                ? () => {
                    if (isFolded) onToggleFold(true)
                  }
                : undefined
            }
            onKeyDown={e => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault()
                onInsertBelow()
              }
            }}
          />
        </div>

        <span
          className={`hc-list-sub-fold-badge${extraLines > 0 ? ' has-extra' : ''}`}
          title="点击展开余下多行"
          onClick={e => {
            e.stopPropagation()
            if (isFolded) onToggleFold(!readonly)
          }}
        >
          {extraLines > 0 ? `+${extraLines} 行` : ''}
        </span>
      </div>

      {!readonly ? (
        <div className="hc-list-row-actions">
          <button
            type="button"
            data-list-sub-fold-btn="1"
            className={`hc-list-action-btn is-fold${isFolded ? '' : ' is-expanded'}`}
            title={foldBtnTitle}
            aria-label={foldBtnTitle}
            aria-expanded={!isFolded}
            onClick={e => {
              e.stopPropagation()
              onToggleFold(false)
            }}
          >
            <ChevronIcon />
          </button>

          <button
            type="button"
            className="hc-list-action-btn is-add"
            title="在下方新增子项"
            aria-label="在下方新增子项"
            onClick={e => {
              e.stopPropagation()
              onInsertBelow()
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
              onOpenMenu(e.currentTarget)
            }}
          >
            <DotsIcon />
          </button>
        </div>
      ) : showReadFoldBtn ? (
        <div className="hc-list-row-actions">
          <button
            type="button"
            data-list-sub-fold-btn="1"
            className={`hc-list-action-btn is-fold${isFolded ? '' : ' is-expanded'}`}
            title={foldBtnTitle}
            aria-label={foldBtnTitle}
            aria-expanded={!isFolded}
            onClick={e => {
              e.stopPropagation()
              onToggleFold(false)
            }}
          >
            <ChevronIcon />
          </button>
        </div>
      ) : null}
    </div>
  )
}
