import * as React from 'react'

import { CustomScrollField } from './CustomScrollField'
import type { ListChildItem } from './listDocument'
import { ChevronIcon, DotsIcon, PlusIcon } from './listIcons'

export type ListDragMeta =
  | { level: 1; rowId: string }
  | { level: 2; parentId: string; childId: string }

export type ListDragOverIndicator = {
  level: 1 | 2
  id: string
  position: 'top' | 'bottom'
}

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
  dragMetaRef: React.MutableRefObject<ListDragMeta | null>
  draggingId: string | null
  dragOver: ListDragOverIndicator | null
  onDragMetaChange: (meta: ListDragMeta | null) => void
  onDragOverChange: (next: ListDragOverIndicator | null) => void
  onReorderChild: (fromChildId: string, targetChildId: string, placeBefore: boolean) => void
  onTextChange: (next: string) => void
  onFocusText: () => void
  onToggleFold: (focusAfterExpand: boolean) => void
  onInsertBelow: () => void
  onOpenMenu: (anchor: HTMLElement) => void
}

/**
 * 方案 D 二级子项条目：
 * - 严格两级结构（从 1 开始编号），无三级嵌套；
 * - 右侧提供与一级同款单向旋转箭头，原地平滑收放自身多行内容（零 DOM 重建、零背景闪白）；
 * - 支持在非输入区域按住直接同父拖拽重排。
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
    dragMetaRef,
    draggingId,
    dragOver,
    onDragMetaChange,
    onDragOverChange,
    onReorderChild,
    onTextChange,
    onFocusText,
    onToggleFold,
    onInsertBelow,
    onOpenMenu,
  } = props

  const foldWrapRef = React.useRef<HTMLDivElement | null>(null)
  const extraLines = Math.max(0, child.text.split(/\r?\n/).length - 1)
  const isDragging = draggingId === child.id
  const dragOverPos = dragOver?.level === 2 && dragOver.id === child.id ? dragOver.position : null

  const classNames = [
    'hc-list-sub-row',
    !readonly ? 'is-editing-drag' : '',
    isFolded ? 'is-folded' : '',
    isJustAdded ? 'hc-list-row-enter' : '',
    isMenuOpen ? 'is-menu-open' : '',
    isDragging ? 'is-dragging' : '',
    dragOverPos === 'top' ? 'is-drag-over-top' : '',
    dragOverPos === 'bottom' ? 'is-drag-over-bottom' : '',
  ]
    .filter(Boolean)
    .join(' ')

  const isCompatibleDrag = () => {
    const active = dragMetaRef.current
    return Boolean(active && active.level === 2 && active.parentId === parentId && active.childId !== child.id)
  }

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (readonly) return
    const target = e.target as HTMLElement | null
    if (target?.closest('textarea, input, button, .hc-custom-scrollbar')) {
      e.currentTarget.draggable = false
      return
    }
    e.stopPropagation()
    e.currentTarget.draggable = true
  }

  const handleMouseUp = (e: React.MouseEvent<HTMLDivElement>) => {
    e.currentTarget.draggable = false
  }

  const handleDragStart = (e: React.DragEvent<HTMLDivElement>) => {
    if (readonly || !e.currentTarget.draggable) {
      e.preventDefault()
      return
    }
    e.stopPropagation()
    onDragMetaChange({ level: 2, parentId, childId: child.id })
    e.dataTransfer.effectAllowed = 'move'
    try {
      e.dataTransfer.setData('text/plain', child.id)
    } catch {
      // 某些受限环境忽略自定义拖放载荷，内部由 dragMetaRef 持有。
    }
  }

  const handleDragEnd = (e: React.DragEvent<HTMLDivElement>) => {
    e.stopPropagation()
    e.currentTarget.draggable = false
    onDragMetaChange(null)
    onDragOverChange(null)
  }

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!isCompatibleDrag()) return
    e.preventDefault()
    e.stopPropagation()
    const rect = e.currentTarget.getBoundingClientRect()
    const position: 'top' | 'bottom' = e.clientY < rect.top + rect.height / 2 ? 'top' : 'bottom'
    if (dragOver?.level !== 2 || dragOver.id !== child.id || dragOver.position !== position) {
      onDragOverChange({ level: 2, id: child.id, position })
    }
  }

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      if (dragOver?.level === 2 && dragOver.id === child.id) {
        onDragOverChange(null)
      }
    }
  }

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    if (!isCompatibleDrag()) return
    e.preventDefault()
    e.stopPropagation()
    const active = dragMetaRef.current
    const placeBefore = dragOverPos === 'top'
    onDragMetaChange(null)
    onDragOverChange(null)
    if (active && active.level === 2) {
      onReorderChild(active.childId, child.id, placeBefore)
    }
  }

  const foldBtnTitle = isFolded ? '展开全部多行内容' : '收起为仅显示第一行'
  const showReadFoldBtn = readonly && (child.text.includes('\n') || isFolded)

  return (
    <div
      data-list-sub-row="1"
      data-tone={child.tone}
      data-folded={isFolded ? '1' : '0'}
      className={classNames}
      onMouseDown={handleMouseDown}
      onMouseUp={handleMouseUp}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <div
        className="hc-list-sub-index"
        data-list-sub-index={String(index + 1)}
        title={readonly ? undefined : '按住非输入区拖动调整子项顺序'}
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
            onSurfaceMouseDown={() => {
              if (isFolded) onToggleFold(!readonly)
            }}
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
