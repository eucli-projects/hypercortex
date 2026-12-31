/**
 * 顶部栏中段跨面胶囊的居中对齐计算与 DOM 实时同步：
 * - 以当前活动「笔记显示区域」的水平中点为目标（无显示区时退回顶部栏中点）；
 * - 在顶部栏左侧与右侧按钮之间的可用走廊内计算水平偏移，确保视觉精准居中且绝不与左右按钮重叠；
 * - 全部经 ResizeObserver / MutationObserver 与回调 ref 驱动，不引入 React useEffect 或定时器。
 */

export type TopbarCenterAlignMetrics = {
  toolbarLeft: number
  toolbarWidth: number
  corridorLeft: number
  corridorWidth: number
  contentWidth: number
  stageCenterX?: number | null
}

/**
 * 计算中段胶囊相对于「走廊默认居中位置」所需的水平位移（px）。
 * 返回 0 表示无需偏移（或尺寸尚未就绪）。
 */
export function computeTopbarCenterShift(metrics: TopbarCenterAlignMetrics): number {
  const { toolbarLeft, toolbarWidth, corridorLeft, corridorWidth, contentWidth, stageCenterX } = metrics
  if (
    !Number.isFinite(toolbarWidth) ||
    !Number.isFinite(corridorWidth) ||
    !Number.isFinite(contentWidth) ||
    toolbarWidth <= 0 ||
    corridorWidth <= 0 ||
    contentWidth <= 0
  ) {
    return 0
  }

  const effectiveContentWidth = Math.min(contentWidth, corridorWidth)
  const targetCenter =
    typeof stageCenterX === 'number' && Number.isFinite(stageCenterX)
      ? stageCenterX
      : toolbarLeft + toolbarWidth / 2

  const idealLeftInCorridor = targetCenter - corridorLeft - effectiveContentWidth / 2
  const maxLeftInCorridor = Math.max(0, corridorWidth - effectiveContentWidth)
  const clampedLeftInCorridor = Math.max(0, Math.min(maxLeftInCorridor, idealLeftInCorridor))
  const naturalCenterLeftInCorridor = (corridorWidth - effectiveContentWidth) / 2
  const shift = Math.round(clampedLeftInCorridor - naturalCenterLeftInCorridor)
  return Object.is(shift, -0) ? 0 : shift
}

export type TopbarCenterAlignController = {
  setToolbar: (el: HTMLElement | null) => void
  setCorridor: (el: HTMLElement | null) => void
  setStage: (el: HTMLElement | null) => void
  clearStageIfMatch: (el: HTMLElement) => void
  sync: () => void
  dispose: () => void
}

const TARGET_SELECTOR = '[data-note-face-bar="1"]'

export function createTopbarCenterAlignController(): TopbarCenterAlignController {
  let toolbarEl: HTMLElement | null = null
  let corridorEl: HTMLElement | null = null
  let stageEl: HTMLElement | null = null
  let observedTargetEl: HTMLElement | null = null
  let resizeObserver: ResizeObserver | null = null
  let mutationObserver: MutationObserver | null = null

  const applyShiftToTarget = (target: HTMLElement, shift: number) => {
    const nextTransform = shift === 0 ? '' : `translate3d(${shift}px, 0, 0)`
    if (target.style.transform !== nextTransform) {
      target.style.transform = nextTransform
    }
  }

  const sync = () => {
    if (!toolbarEl || !corridorEl) return
    const target = corridorEl.querySelector<HTMLElement>(TARGET_SELECTOR)
    if (target !== observedTargetEl) {
      if (observedTargetEl && resizeObserver) {
        resizeObserver.unobserve(observedTargetEl)
      }
      observedTargetEl = target
      if (observedTargetEl && resizeObserver) {
        resizeObserver.observe(observedTargetEl)
      }
    }
    if (!target) return

    const toolbarRect = toolbarEl.getBoundingClientRect()
    const corridorRect = corridorEl.getBoundingClientRect()
    const corridorStyle = typeof window !== 'undefined' ? window.getComputedStyle(corridorEl) : null
    const padLeft = corridorStyle ? Number.parseFloat(corridorStyle.paddingLeft) || 0 : 0
    const padRight = corridorStyle ? Number.parseFloat(corridorStyle.paddingRight) || 0 : 0
    const targetRect = target.getBoundingClientRect()
    const stageRect = stageEl ? stageEl.getBoundingClientRect() : null
    const stageCenterX =
      stageRect && stageRect.width > 0 ? stageRect.left + stageRect.width / 2 : null

    const shift = computeTopbarCenterShift({
      toolbarLeft: toolbarRect.left,
      toolbarWidth: toolbarRect.width,
      corridorLeft: corridorRect.left + padLeft,
      corridorWidth: Math.max(0, corridorRect.width - padLeft - padRight),
      contentWidth: targetRect.width,
      stageCenterX,
    })
    applyShiftToTarget(target, shift)
  }

  const rebuildObservers = () => {
    resizeObserver?.disconnect()
    mutationObserver?.disconnect()
    observedTargetEl = null

    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(sync)
      if (toolbarEl) resizeObserver.observe(toolbarEl)
      if (corridorEl) resizeObserver.observe(corridorEl)
      if (stageEl) resizeObserver.observe(stageEl)
    } else {
      resizeObserver = null
    }

    if (typeof MutationObserver !== 'undefined' && corridorEl) {
      mutationObserver = new MutationObserver(sync)
      mutationObserver.observe(corridorEl, { childList: true, subtree: true })
    } else {
      mutationObserver = null
    }

    sync()
  }

  return {
    setToolbar(el) {
      if (toolbarEl === el) return
      toolbarEl = el
      rebuildObservers()
    },
    setCorridor(el) {
      if (corridorEl === el) return
      corridorEl = el
      rebuildObservers()
    },
    setStage(el) {
      if (stageEl === el) return
      stageEl = el
      rebuildObservers()
    },
    clearStageIfMatch(el) {
      if (stageEl !== el) return
      stageEl = null
      rebuildObservers()
    },
    sync,
    dispose() {
      resizeObserver?.disconnect()
      resizeObserver = null
      mutationObserver?.disconnect()
      mutationObserver = null
      observedTargetEl = null
      toolbarEl = null
      corridorEl = null
      stageEl = null
    },
  }
}
