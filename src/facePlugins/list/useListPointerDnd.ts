import * as React from 'react'

export type ListDragMeta =
  | { level: 1; id: string }
  | { level: 2; parentId: string; id: string }

export type ListDragOverIndicator = {
  level: 1 | 2
  id: string
  position: 'top' | 'bottom'
}

export type ListPointerHandlers = {
  onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void
  onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => void
  onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => void
  onPointerCancel: (e: React.PointerEvent<HTMLDivElement>) => void
  onLostPointerCapture: (e: React.PointerEvent<HTMLDivElement>) => void
}

type ActivePointerSession = ListDragMeta & {
  pointerId: number
  startX: number
  startY: number
  activated: boolean
  element: HTMLDivElement
}

const DRAG_ACTIVATION_DISTANCE_PX = 5
const NO_DRAG_TARGET_SELECTOR = 'textarea, input, button, a, select, .hc-custom-scrollbar, .hc-list-sub-fold-badge'

function resolveVerticalHalf(clientY: number, el: Element): 'top' | 'bottom' {
  const rect = el.getBoundingClientRect()
  return clientY < rect.top + rect.height / 2 ? 'top' : 'bottom'
}

function escapeAttrValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
}

/**
 * 根据指针坐标解析同级合法落点：
 * 1) 优先用 document.elementFromPoint 命中行元素；
 * 2) 若指针落在相邻卡片间距缝隙中，按纵坐标就近回退到同级兄弟行，消除缝隙死区；
 * 3) 严格隔离一级与二级，且二级严禁跨父重排。
 */
export function resolveListDropTarget(
  clientX: number,
  clientY: number,
  active: ListDragMeta,
  rootEl: HTMLElement | null,
): ListDragOverIndicator | null {
  const hit = typeof document.elementFromPoint === 'function' ? document.elementFromPoint(clientX, clientY) : null

  if (active.level === 1) {
    const hitRow = hit instanceof Element ? hit.closest<HTMLElement>('[data-list-row-id]') : null
    if (hitRow && (!rootEl || rootEl.contains(hitRow))) {
      const targetId = hitRow.dataset.listRowId || ''
      if (targetId && targetId !== active.id) {
        return { level: 1, id: targetId, position: resolveVerticalHalf(clientY, hitRow) }
      }
      if (targetId === active.id) return null
    }

    if (!rootEl) return null
    const siblings = Array.from(rootEl.querySelectorAll<HTMLElement>('[data-list-row-id]'))
    return pickClosestSiblingByY(siblings, clientY, el => el.dataset.listRowId || '', active.id, 1)
  }

  const hitSub = hit instanceof Element ? hit.closest<HTMLElement>('[data-list-sub-id]') : null
  if (hitSub && (!rootEl || rootEl.contains(hitSub))) {
    const targetParentId = hitSub.dataset.listParentId || ''
    if (targetParentId !== active.parentId) return null
    const targetId = hitSub.dataset.listSubId || ''
    if (targetId && targetId !== active.id) {
      return { level: 2, id: targetId, position: resolveVerticalHalf(clientY, hitSub) }
    }
    if (targetId === active.id) return null
  }

  if (!rootEl) return null
  const parentSelector = `[data-list-sub-id][data-list-parent-id="${escapeAttrValue(active.parentId)}"]`
  const siblings = Array.from(rootEl.querySelectorAll<HTMLElement>(parentSelector))
  // 只有指针仍在同父子列表垂直包围盒（含小幅缓冲）内才做缝隙回退，防止跨父误吸附。
  if (siblings.length === 0) return null
  let minTop = Number.POSITIVE_INFINITY
  let maxBottom = Number.NEGATIVE_INFINITY
  for (const el of siblings) {
    const rect = el.getBoundingClientRect()
    if (rect.height <= 0) continue
    if (rect.top < minTop) minTop = rect.top
    if (rect.bottom > maxBottom) maxBottom = rect.bottom
  }
  if (!Number.isFinite(minTop) || clientY < minTop - 12 || clientY > maxBottom + 12) {
    return null
  }
  return pickClosestSiblingByY(siblings, clientY, el => el.dataset.listSubId || '', active.id, 2)
}

function pickClosestSiblingByY(
  siblings: HTMLElement[],
  clientY: number,
  getId: (el: HTMLElement) => string,
  activeId: string,
  level: 1 | 2,
): ListDragOverIndicator | null {
  let bestEl: HTMLElement | null = null
  let bestDist = Number.POSITIVE_INFINITY
  for (const el of siblings) {
    const rect = el.getBoundingClientRect()
    if (rect.height <= 0) continue
    const mid = rect.top + rect.height / 2
    const dist = Math.abs(clientY - mid)
    if (dist < bestDist) {
      bestDist = dist
      bestEl = el
    }
  }
  if (!bestEl) return null
  const targetId = getId(bestEl)
  if (!targetId || targetId === activeId) return null
  return { level, id: targetId, position: resolveVerticalHalf(clientY, bestEl) }
}

/**
 * 列表面指针事件拖拽控制器（零 HTML5 draggable、零 useEffect、零定时器）：
 * 使用 Pointer Events + setPointerCapture 绕开 Tauri/WebView2 原生文件拖放对 HTML5 DnD 的拦截，
 * 在桌面端与浏览器中统一提供流畅、防误触、同级严格隔离的拖拽排序体验。
 */
export function useListPointerDnd(params: {
  readonly: boolean
  rootRef: React.RefObject<HTMLDivElement | null>
  onReorderRow: (fromId: string, targetId: string, placeBefore: boolean) => void
  onReorderChild: (parentId: string, fromChildId: string, targetChildId: string, placeBefore: boolean) => void
}) {
  const { readonly, rootRef, onReorderRow, onReorderChild } = params

  const sessionRef = React.useRef<ActivePointerSession | null>(null)
  const dragOverRef = React.useRef<ListDragOverIndicator | null>(null)
  const [dragging, setDragging] = React.useState<ListDragMeta | null>(null)
  const [dragOver, setDragOver] = React.useState<ListDragOverIndicator | null>(null)

  const updateDragOver = React.useCallback((next: ListDragOverIndicator | null) => {
    const prev = dragOverRef.current
    if (prev?.level === next?.level && prev?.id === next?.id && prev?.position === next?.position) {
      return
    }
    dragOverRef.current = next
    setDragOver(next)
  }, [])

  const finishSession = React.useCallback(
    (commit: boolean) => {
      const active = sessionRef.current
      const target = dragOverRef.current
      sessionRef.current = null
      dragOverRef.current = null
      setDragging(null)
      setDragOver(null)

      if (!active) return
      try {
        if (typeof active.element.hasPointerCapture === 'function' && active.element.hasPointerCapture(active.pointerId)) {
          active.element.releasePointerCapture(active.pointerId)
        }
      } catch {
        // 节点卸载或指针已由系统释放时忽略。
      }

      if (!commit || !active.activated || !target || target.level !== active.level || target.id === active.id) {
        return
      }
      const placeBefore = target.position === 'top'
      if (active.level === 1) {
        onReorderRow(active.id, target.id, placeBefore)
      } else {
        onReorderChild(active.parentId, active.id, target.id, placeBefore)
      }
    },
    [onReorderChild, onReorderRow],
  )

  const createHandlers = React.useCallback(
    (meta: ListDragMeta): ListPointerHandlers => ({
      onPointerDown: e => {
        if (readonly || e.button !== 0) return
        const target = e.target as Element | null
        if (target?.closest(NO_DRAG_TARGET_SELECTOR)) return
        if (meta.level === 1 && target?.closest('[data-list-sub-row="1"]')) return

        e.stopPropagation()
        e.preventDefault()

        const element = e.currentTarget
        const pointerId = e.pointerId
        try {
          if (typeof element.setPointerCapture === 'function') {
            element.setPointerCapture(pointerId)
          }
        } catch {
          // 合成事件或无真实指针 ID 的环境允许继续靠事件流完成拖拽。
        }

        sessionRef.current = {
          ...meta,
          pointerId,
          startX: e.clientX,
          startY: e.clientY,
          activated: false,
          element,
        }
        updateDragOver(null)
      },
      onPointerMove: e => {
        const active = sessionRef.current
        if (!active || active.pointerId !== e.pointerId || active.level !== meta.level || active.id !== meta.id) {
          return
        }
        e.stopPropagation()

        if (!active.activated) {
          const dist = Math.hypot(e.clientX - active.startX, e.clientY - active.startY)
          if (dist < DRAG_ACTIVATION_DISTANCE_PX) return
          active.activated = true
          setDragging(meta)
        }

        const nextTarget = resolveListDropTarget(e.clientX, e.clientY, active, rootRef.current)
        updateDragOver(nextTarget)
      },
      onPointerUp: e => {
        const active = sessionRef.current
        if (!active || active.pointerId !== e.pointerId || active.level !== meta.level || active.id !== meta.id) {
          return
        }
        e.stopPropagation()
        if (active.activated) {
          const finalTarget = resolveListDropTarget(e.clientX, e.clientY, active, rootRef.current)
          if (finalTarget) {
            dragOverRef.current = finalTarget
          }
        }
        finishSession(true)
      },
      onPointerCancel: e => {
        const active = sessionRef.current
        if (!active || active.pointerId !== e.pointerId || active.level !== meta.level || active.id !== meta.id) {
          return
        }
        e.stopPropagation()
        finishSession(false)
      },
      onLostPointerCapture: e => {
        const active = sessionRef.current
        if (!active || active.pointerId !== e.pointerId || active.level !== meta.level || active.id !== meta.id) {
          return
        }
        finishSession(false)
      },
    }),
    [finishSession, readonly, rootRef, updateDragOver],
  )

  return {
    dragging,
    dragOver,
    isDraggingAny: dragging !== null,
    createHandlers,
  }
}
