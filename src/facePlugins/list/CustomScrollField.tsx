import * as React from 'react'

export type CustomScrollFieldProps = {
  value: string
  readonly: boolean
  placeholder?: string
  maxHeightPx: number
  autoFocus?: boolean
  onAutoFocusConsumed?: () => void
  onChange?: (next: string) => void
  onFocus?: () => void
  onKeyDown?: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void
  onSurfaceMouseDown?: () => void
  /** 当自然高度跨越单行折叠阈值时通知外层，支持无换行符但自动折行的长段落。 */
  onMultiLineChange?: (multiLine: boolean) => void
  /** 二级子项折叠动画外层容器引用：同步测量真实高度写入 --hc-fold-open-h，避免零闪白收放时硬编码像素。 */
  foldWrapRef?: React.RefObject<HTMLDivElement | null>
  ariaLabel?: string
}

const SINGLE_LINE_FOLD_THRESHOLD_PX = 32

/**
 * 带自定义悬浮细胶囊滚动条的自增高输入 / 阅读字段（零 useEffect、零原生定时器）：
 * - 彻底隐藏浏览器原生滚动条，改用与当前色标呼应的悬浮细胶囊滑块；
 * - 支持滚轮、滑轨点击定位、直接拖拽滑块（阻止事件冒泡，绝不误触发整行拖拽排序）；
 * - 内容不超限高时完全隐藏滚动条并自由随内容增高；超过限高后锁定 maxHeightPx 开启条内滚动。
 */
export function CustomScrollField(props: CustomScrollFieldProps): React.ReactNode {
  const {
    value,
    readonly,
    placeholder,
    maxHeightPx,
    autoFocus = false,
    onAutoFocusConsumed,
    onChange,
    onFocus,
    onKeyDown,
    onSurfaceMouseDown,
    onMultiLineChange,
    foldWrapRef,
    ariaLabel,
  } = props

  const hostRef = React.useRef<HTMLDivElement | null>(null)
  const scrollerRef = React.useRef<HTMLElement | null>(null)
  const trackRef = React.useRef<HTMLDivElement | null>(null)
  const thumbRef = React.useRef<HTMLDivElement | null>(null)
  const resizeObserverRef = React.useRef<ResizeObserver | null>(null)
  const dragCleanupRef = React.useRef<(() => void) | null>(null)
  const mouseDownInScrollbarRef = React.useRef(false)
  const lastMultiLineRef = React.useRef<boolean | null>(null)
  const onMultiLineChangeRef = React.useRef(onMultiLineChange)
  onMultiLineChangeRef.current = onMultiLineChange
  const maxHeightRef = React.useRef(maxHeightPx)
  maxHeightRef.current = maxHeightPx

  const syncLayout = React.useCallback(() => {
    const host = hostRef.current
    const scroller = scrollerRef.current
    const track = trackRef.current
    const thumb = thumbRef.current
    if (!host || !scroller) return

    const limitPx = maxHeightRef.current
    let naturalPx = 24
    if (scroller instanceof HTMLTextAreaElement) {
      const savedTop = scroller.scrollTop
      scroller.style.height = 'auto'
      naturalPx = Math.max(24, scroller.scrollHeight)
      scroller.style.height = `${Math.min(naturalPx, limitPx)}px`
      scroller.scrollTop = savedTop
    } else {
      naturalPx = Math.max(24, scroller.scrollHeight)
    }

    if (foldWrapRef?.current) {
      foldWrapRef.current.style.setProperty('--hc-fold-open-h', `${Math.min(naturalPx, limitPx)}px`)
    }
    if (onMultiLineChangeRef.current) {
      const isMultiLine = naturalPx > SINGLE_LINE_FOLD_THRESHOLD_PX
      if (lastMultiLineRef.current !== isMultiLine) {
        lastMultiLineRef.current = isMultiLine
        onMultiLineChangeRef.current(isMultiLine)
      }
    }

    if (!track || !thumb) return
    const clientH = scroller.clientHeight
    const scrollH = scroller.scrollHeight
    const overflow = scrollH > clientH + 2 && clientH > 0
    host.classList.toggle('has-overflow', overflow)
    if (!overflow) return

    const trackH = track.clientHeight || Math.max(20, clientH - 4)
    const thumbH = Math.max(22, Math.round((clientH / scrollH) * trackH))
    const maxScroll = Math.max(1, scrollH - clientH)
    const maxTop = Math.max(0, trackH - thumbH)
    const top = Math.round((scroller.scrollTop / maxScroll) * maxTop)
    thumb.style.height = `${thumbH}px`
    thumb.style.transform = `translateY(${top}px)`
  }, [foldWrapRef])

  // 稳定回调 ref 管理外层 ResizeObserver 与卸载时的全局拖拽监听清理。
  const handleHostRef = React.useCallback(
    (node: HTMLDivElement | null) => {
      resizeObserverRef.current?.disconnect()
      resizeObserverRef.current = null
      hostRef.current = node
      if (!node) {
        dragCleanupRef.current?.()
        dragCleanupRef.current = null
        return
      }
      if (typeof ResizeObserver !== 'undefined') {
        const observer = new ResizeObserver(() => syncLayout())
        observer.observe(node)
        resizeObserverRef.current = observer
      }
      syncLayout()
    },
    [syncLayout],
  )

  // 当文本值、限高像素、模式或待聚焦标记变化时，React 在提交阶段同步触发回调 ref 完成测量与聚焦。
  const handleScrollerRef = React.useCallback(
    (node: HTMLElement | null) => {
      scrollerRef.current = node
      if (!node) return
      syncLayout()
      if (autoFocus && node instanceof HTMLTextAreaElement) {
        onAutoFocusConsumed?.()
        node.focus()
        const len = node.value.length
        node.setSelectionRange(len, len)
      }
    },
    // value 与 maxHeightPx 变更后需要重新测量高度与自定义滑块，依赖列表显式覆盖。
    [autoFocus, maxHeightPx, onAutoFocusConsumed, readonly, syncLayout, value],
  )

  const handleTrackMouseDown = React.useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      e.stopPropagation()
      if (e.target === thumbRef.current) return
      e.preventDefault()
      const scroller = scrollerRef.current
      const track = trackRef.current
      if (!scroller || !track) return
      const rect = track.getBoundingClientRect()
      const ratio = Math.min(1, Math.max(0, (e.clientY - rect.top) / Math.max(1, rect.height)))
      scroller.scrollTop = ratio * Math.max(0, scroller.scrollHeight - scroller.clientHeight)
      syncLayout()
    },
    [syncLayout],
  )

  const handleThumbMouseDown = React.useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      e.preventDefault()
      e.stopPropagation()
      const host = hostRef.current
      const scroller = scrollerRef.current
      const track = trackRef.current
      const thumb = thumbRef.current
      if (!host || !scroller || !track || !thumb) return

      dragCleanupRef.current?.()
      host.classList.add('is-thumb-dragging')
      const startY = e.clientY
      const startScrollTop = scroller.scrollTop
      const trackH = track.clientHeight || Math.max(20, scroller.clientHeight - 4)
      const thumbH = thumb.getBoundingClientRect().height || 22
      const maxTop = Math.max(1, trackH - thumbH)
      const maxScroll = Math.max(1, scroller.scrollHeight - scroller.clientHeight)

      const onMove = (ev: MouseEvent) => {
        const dy = ev.clientY - startY
        scroller.scrollTop = Math.min(maxScroll, Math.max(0, startScrollTop + (dy / maxTop) * maxScroll))
        syncLayout()
      }
      const cleanup = () => {
        host.classList.remove('is-thumb-dragging')
        window.removeEventListener('mousemove', onMove)
        window.removeEventListener('mouseup', cleanup)
        if (dragCleanupRef.current === cleanup) {
          dragCleanupRef.current = null
        }
      }
      dragCleanupRef.current = cleanup
      window.addEventListener('mousemove', onMove)
      window.addEventListener('mouseup', cleanup)
    },
    [syncLayout],
  )

  const handleHostMouseDownCapture = React.useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as Element | null
    mouseDownInScrollbarRef.current = Boolean(target?.closest('.hc-custom-scrollbar'))
  }, [])

  const handleHostClickCapture = React.useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (!mouseDownInScrollbarRef.current) return
    mouseDownInScrollbarRef.current = false
    e.stopPropagation()
  }, [])

  return (
    <div
      ref={handleHostRef}
      className="hc-scroll-host"
      onMouseDownCapture={handleHostMouseDownCapture}
      onClickCapture={handleHostClickCapture}
      onMouseDown={onSurfaceMouseDown}
    >
      {readonly ? (
        <div
          ref={handleScrollerRef}
          data-custom-scroller="1"
          className={`hc-list-read-text${value.trim() ? '' : ' is-empty'}`}
          style={{ maxHeight: `${maxHeightPx}px` }}
          onScroll={syncLayout}
        >
          {value.trim() ? value : '（空白条目）'}
        </div>
      ) : (
        <textarea
          ref={handleScrollerRef}
          rows={1}
          data-custom-scroller="1"
          className="hc-list-input"
          aria-label={ariaLabel}
          style={{ maxHeight: `${maxHeightPx}px` }}
          value={value}
          placeholder={placeholder}
          onFocus={onFocus}
          onChange={e => {
            onChange?.(e.target.value)
            syncLayout()
          }}
          onScroll={syncLayout}
          onKeyDown={onKeyDown}
        />
      )}

      <div
        ref={trackRef}
        className="hc-custom-scrollbar"
        aria-hidden="true"
        onMouseDown={handleTrackMouseDown}
        onClick={e => e.stopPropagation()}
      >
        <div
          ref={thumbRef}
          className="hc-custom-scrollbar-thumb"
          onMouseDown={handleThumbMouseDown}
        />
      </div>
    </div>
  )
}
