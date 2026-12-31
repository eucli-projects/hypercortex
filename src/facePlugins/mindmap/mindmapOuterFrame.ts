import { isShortRightClick, type Point2D } from './mindmapContextMenu'
import {
  WORLD_OUTER_FRAME_PADDING_X,
  WORLD_OUTER_FRAME_PADDING_Y,
  attachOuterFrameLayoutHook,
  didOuterFrameTitleHeightChange,
  type OuterFrameLayoutHookHost,
} from './mindmapOuterFrameLayout'

/** 外框配色预设：在浅色暖石与暗色导图画布下均保持克制对比与清晰层级。 */
export type MindmapOuterFrameColorPreset = {
  id: string
  label: string
  strokeColor: string
  fill: string
  textFill: string
}

export const MINDMAP_OUTER_FRAME_PRESETS: readonly MindmapOuterFrameColorPreset[] = [
  {
    id: 'blue',
    label: '天青蓝',
    strokeColor: '#2563eb',
    fill: 'rgba(37, 99, 235, 0.08)',
    textFill: '#2563eb',
  },
  {
    id: 'emerald',
    label: '翡翠绿',
    strokeColor: '#1f8a5b',
    fill: 'rgba(31, 138, 91, 0.08)',
    textFill: '#1f8a5b',
  },
  {
    id: 'amber',
    label: '琥珀金',
    strokeColor: '#c07a1c',
    fill: 'rgba(192, 122, 28, 0.09)',
    textFill: '#c07a1c',
  },
  {
    id: 'terracotta',
    label: '陶土红',
    strokeColor: '#c04b3b',
    fill: 'rgba(192, 75, 59, 0.08)',
    textFill: '#c04b3b',
  },
  {
    id: 'violet',
    label: '暮光紫',
    strokeColor: '#7c52b8',
    fill: 'rgba(124, 82, 184, 0.08)',
    textFill: '#7c52b8',
  },
  {
    id: 'slate',
    label: '石墨灰',
    strokeColor: '#64748b',
    fill: 'rgba(100, 116, 139, 0.09)',
    textFill: '#64748b',
  },
] as const

const OUTER_FRAME_CSS_KEY = 'hc-mindmap-outer-frame'
const OUTER_FRAME_DRAG_THRESHOLD_PX = 5
const OUTER_FRAME_HIT_STROKE_PX = 16
const DEFAULT_DASHED_STROKE = '5,5'
const SOLID_STROKE = 'none'

const OUTER_FRAME_INTERACTION_CSS = `
[data-mindmap-canvas-shell="1"][data-readonly="0"] .smm-outer-frame-container rect.hc-outer-frame-rect,
[data-mindmap-canvas-shell="1"][data-readonly="0"] .smm-outer-frame-container rect.hc-outer-frame-hit,
[data-mindmap-canvas-shell="1"][data-readonly="0"] .smm-outer-frame-container g.hc-outer-frame-text {
  cursor: pointer;
}
.smm-outer-frame-container rect.hc-outer-frame-hit {
  vector-effect: non-scaling-stroke;
}
[data-mindmap-canvas-shell="1"][data-readonly="0"] .smm-outer-frame-container rect.hc-outer-frame-rect {
  transition: stroke-width 120ms ease, filter 120ms ease;
}
[data-mindmap-canvas-shell="1"][data-readonly="0"] .smm-outer-frame-container rect.hc-outer-frame-rect.hc-outer-frame-hover {
  stroke-width: 2.5px;
  filter: drop-shadow(0 0 4px rgba(37, 99, 235, 0.24));
}
[data-mindmap-canvas-shell="1"][data-readonly="0"] .smm-outer-frame-container rect.hc-outer-frame-rect.hc-outer-frame-active {
  stroke-width: 3px !important;
  filter: drop-shadow(0 0 7px rgba(37, 99, 235, 0.34));
}
.outer-frame-text-edit-warp {
  color: #1f2937 !important;
  background-color: #ffffff !important;
  border: 1.5px solid #2563eb;
  border-radius: 6px;
  box-shadow: 0 8px 24px rgba(15, 23, 42, 0.18) !important;
}
`

export type MindmapOuterFrameData = {
  groupId?: string
  text?: string
  radius?: number
  strokeWidth?: number
  strokeColor?: string
  strokeDasharray?: string
  fill?: string
  textFill?: string
  [key: string]: unknown
}

export type MindmapOuterFrameNodeLike = {
  uid?: string
  isRoot?: boolean
  parent?: MindmapOuterFrameNodeLike | null
  children?: MindmapOuterFrameNodeLike[]
  getData: (key: string) => unknown
}

type SvgElementLike = {
  cacheStyle?: { dasharray?: string }
  node?: { getBoundingClientRect?: () => DOMRect }
  x?: (v?: number) => any
  y?: (v?: number) => any
  width?: (v?: number) => any
  height?: (v?: number) => any
  size?: (w: number, h: number) => SvgElementLike
  radius?: (r: number) => SvgElementLike
  stroke?: (opt: Record<string, unknown>) => SvgElementLike
  fill?: (opt: Record<string, unknown>) => SvgElementLike
  addClass?: (cls: string) => SvgElementLike
  removeClass?: (cls: string) => SvgElementLike
  on?: (event: string, fn: (e: any) => void) => SvgElementLike
  remove?: () => void
  clear?: () => void
  children?: () => unknown[]
  insertAfter?: (target: SvgElementLike) => SvgElementLike
}

type ActiveOuterFrameRecord = {
  el: SvgElementLike
  node: MindmapOuterFrameNodeLike
  range: [number, number]
  textNode: SvgElementLike
}

type OuterFramePluginLike = {
  draw?: { rect?: () => SvgElementLike }
  isNotRenderOuterFrames?: boolean
  textNodeList?: SvgElementLike[]
  outerFrameElList?: SvgElementLike[]
  activeOuterFrame?: ActiveOuterFrameRecord | null
  textEditNode?: HTMLElement | null
  showTextEdit?: boolean
  getStyle?: (node: MindmapOuterFrameNodeLike) => MindmapOuterFrameData
  getText?: (node: MindmapOuterFrameNodeLike) => string
  getRangeNodeList?: (node: MindmapOuterFrameNodeLike, range: [number, number]) => MindmapOuterFrameNodeLike[]
  getNodeRangeFirstNode?: (node: MindmapOuterFrameNodeLike, range: [number, number]) => MindmapOuterFrameNodeLike | undefined
  styleOuterFrame?: (el: SvgElementLike, style: MindmapOuterFrameData) => void
  renderText?: (str: string, rect: SvgElementLike, textNode: SvgElementLike, node: MindmapOuterFrameNodeLike, range: [number, number]) => void
  createText?: (el: SvgElementLike, cur: MindmapOuterFrameNodeLike, range: [number, number]) => SvgElementLike
  showEditTextBox?: (g: SvgElementLike) => void
  hideEditTextBox?: () => void
  setIsShowTextEdit?: (val: boolean) => void
  setActiveOuterFrame?: (el: SvgElementLike, node: MindmapOuterFrameNodeLike, range: [number, number], textNode: SvgElementLike) => void
  clearActiveOuterFrame?: () => void
  clearTextNodes?: () => void
  updateOuterFrameStyle?: () => void
  updateActiveOuterFrame?: (config?: Record<string, unknown>) => void
  removeActiveOuterFrame?: () => void
  renderOuterFrames?: () => void
}

export type MindmapOuterFrameHost = OuterFrameLayoutHookHost & {
  el?: HTMLElement | null
  opt?: {
    layout?: string
    readonly?: boolean
    defaultOuterFrameText?: string
    outerFramePaddingX?: number
    outerFramePaddingY?: number
  }
  draw?: {
    transform?: () => { scaleX?: number; scaleY?: number }
  }
  outerFrame?: OuterFramePluginLike | null
  command?: {
    pause?: () => void
    recovery?: () => void
    originAddHistory?: () => void
  }
  keyCommand?: {
    addShortcut?: (key: string, fn: () => void) => void
    removeShortcut?: (key: string, fn?: () => void) => void
  }
  execCommand: (name: string, ...args: unknown[]) => void
  render?: () => void
  appendCss?: (key: string, css: string) => void
  removeAppendCss?: (key: string) => void
  getElRectInfo?: () => void
  on: (event: string, handler: (...args: any[]) => void) => void
  off: (event: string, handler: (...args: any[]) => void) => void
  emit?: (event: string, ...args: unknown[]) => void
}

export type MindmapOuterFrameContextMenuEvent = {
  x: number
  y: number
  hasText: boolean
  dashed: boolean
  strokeColor: string
}

export type AttachMindmapOuterFrameOptions = {
  containerEl: HTMLElement | null
  isReadonly: () => boolean
  isVisible?: () => boolean
  getRightDownPos: () => Point2D | null
  onContextMenu: (event: MindmapOuterFrameContextMenuEvent) => void
  onDeactivate?: () => void
}

export type MindmapOuterFrameController = {
  /** 从节点反查并激活其所属外框。 */
  selectNodeOuterFrame: (node: MindmapOuterFrameNodeLike | null | undefined) => boolean
  /** 从节点直接移除其所属整组外框（同 groupId 的全部兄弟节点）。 */
  removeNodeOuterFrame: (node: MindmapOuterFrameNodeLike | null | undefined) => boolean
  /** 批量移除多个选中节点关联的全部外框（单步原子历史并自动重排）。 */
  removeNodesOuterFrames: (nodes: readonly MindmapOuterFrameNodeLike[]) => boolean
  /** 进入当前选中外框的标题行内编辑。 */
  editActiveOuterFrameText: () => void
  /** 清空当前选中外框的标题并立即隐藏标题徽章。 */
  clearActiveOuterFrameText: () => void
  /** 在虚线与实线边框之间切换当前选中外框。 */
  toggleActiveOuterFrameDashed: () => void
  /** 为当前选中外框应用配色预设。 */
  applyActiveOuterFrameColor: (preset: MindmapOuterFrameColorPreset) => void
  /** 删除当前选中外框。 */
  removeActiveOuterFrame: () => void
  /** 当前是否正处于外框标题行内编辑中。 */
  isTextEditing: () => boolean
  /** 卸载全部增强绑定并还原导图插件原始方法。 */
  detach: () => void
}

function readOuterFrameData(node: MindmapOuterFrameNodeLike | null | undefined): MindmapOuterFrameData | null {
  if (!node || typeof node.getData !== 'function') return null
  const raw = node.getData('outerFrame')
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  return raw as MindmapOuterFrameData
}

/** 判断节点当前是否属于某个外框。 */
export function nodeHasOuterFrame(node: MindmapOuterFrameNodeLike | null | undefined): boolean {
  return readOuterFrameData(node) !== null
}

/** 收集节点所属外框对应的全部同组节点（按 groupId 聚合，并兼容无 groupId 的单节点旧数据）。 */
export function collectOuterFrameGroupNodes(node: MindmapOuterFrameNodeLike | null | undefined): MindmapOuterFrameNodeLike[] {
  const data = readOuterFrameData(node)
  if (!node || !data) return []
  const groupId = typeof data.groupId === 'string' && data.groupId ? data.groupId : ''
  const siblings = node.parent?.children
  if (!groupId || !Array.isArray(siblings) || siblings.length === 0) return [node]
  const matched = siblings.filter(sibling => {
    const siblingData = readOuterFrameData(sibling)
    return siblingData?.groupId === groupId
  })
  return matched.length > 0 ? matched : [node]
}

/** 判断外框边框样式是否为虚线。 */
export function isOuterFrameDashed(style: Pick<MindmapOuterFrameData, 'strokeDasharray'> | null | undefined): boolean {
  const dash = String(style?.strokeDasharray ?? '').trim()
  return Boolean(dash) && dash !== SOLID_STROKE
}

/** 判断导图当前是否正处于外框标题行内编辑态。 */
export function isOuterFrameTextEditing(mind: Pick<MindmapOuterFrameHost, 'outerFrame'> | null | undefined): boolean {
  return Boolean(mind?.outerFrame?.showTextEdit)
}

function commitOuterFrameMutation(
  mind: MindmapOuterFrameHost,
  nodes: MindmapOuterFrameNodeLike[],
  buildNextData: (node: MindmapOuterFrameNodeLike) => Record<string, unknown> | null,
  options: { suppressReRender?: boolean } = {},
): boolean {
  if (nodes.length === 0) return false
  const outerFrame = mind.outerFrame
  const hasBatchHistory =
    typeof mind.command?.pause === 'function' &&
    typeof mind.command?.recovery === 'function' &&
    typeof mind.command?.originAddHistory === 'function'

  if (options.suppressReRender && outerFrame) {
    outerFrame.isNotRenderOuterFrames = true
  }
  if (hasBatchHistory) mind.command!.pause!()
  try {
    for (const child of nodes) {
      mind.execCommand('SET_NODE_DATA', child, { outerFrame: buildNextData(child) })
    }
  } finally {
    if (hasBatchHistory) {
      mind.command!.recovery!()
      mind.command!.originAddHistory!()
    }
    if (options.suppressReRender && outerFrame) {
      outerFrame.isNotRenderOuterFrames = false
    }
  }
  return true
}

type RenderedFrameEntry = ActiveOuterFrameRecord & {
  hitRect: SvgElementLike | null
}

/**
 * 挂载思维导图外框增强控制器：
 * - 为每个外框追加非缩放透明宽命中环、悬停/选中高亮与双击标题直编，彻底解决细边框难选中问题；
 * - 为外框边框、宽命中环与标题徽章统一接入右键菜单（屏蔽右键拖画布误触）；
 * - 严格阻断只读态下的外框激活、编辑与删除；
 * - 修复 simple-mind-map 原生插件的 3 处缺陷：清空标题不擦除 SVG、多节点外框更新拆散历史并延迟失活、暗色模式编辑框白字白底及 Esc 无响应。
 */
export function attachMindmapOuterFrame(
  mind: MindmapOuterFrameHost,
  options: AttachMindmapOuterFrameOptions,
): MindmapOuterFrameController {
  const outerFrame = mind.outerFrame
  if (!outerFrame) {
    return {
      selectNodeOuterFrame: () => false,
      removeNodeOuterFrame: () => false,
      removeNodesOuterFrames: () => false,
      editActiveOuterFrameText: () => {},
      clearActiveOuterFrameText: () => {},
      toggleActiveOuterFrameDashed: () => {},
      applyActiveOuterFrameColor: () => {},
      removeActiveOuterFrame: () => {},
      isTextEditing: () => false,
      detach: () => {},
    }
  }

  mind.appendCss?.(OUTER_FRAME_CSS_KEY, OUTER_FRAME_INTERACTION_CSS)
  const detachLayoutHook = attachOuterFrameLayoutHook(mind, {
    paddingX: WORLD_OUTER_FRAME_PADDING_X,
    paddingY: WORLD_OUTER_FRAME_PADDING_Y,
  })

  const origRenderOuterFrames = outerFrame.renderOuterFrames
  const origCreateText = outerFrame.createText
  const origSetActive = outerFrame.setActiveOuterFrame
  const origClearActive = outerFrame.clearActiveOuterFrame
  const origRenderText = outerFrame.renderText
  const origUpdateActive = outerFrame.updateActiveOuterFrame
  const origUpdateStyle = outerFrame.updateOuterFrameStyle
  const origRemoveActive = outerFrame.removeActiveOuterFrame
  const origShowEditTextBox = outerFrame.showEditTextBox

  const renderedFrames: RenderedFrameEntry[] = []
  let mousedownPos: Point2D | null = null
  let exceededDragThreshold = false
  let preEditText = ''
  let boundTextEditEl: HTMLElement | null = null

  const isBeyondClickThreshold = (event?: { clientX?: number; clientY?: number }): boolean => {
    if (!mousedownPos || !event || typeof event.clientX !== 'number' || typeof event.clientY !== 'number') {
      return false
    }
    return Math.hypot(event.clientX - mousedownPos.x, event.clientY - mousedownPos.y) > OUTER_FRAME_DRAG_THRESHOLD_PX
  }

  const clearHitRects = () => {
    while (renderedFrames.length > 0) {
      renderedFrames.pop()?.hitRect?.remove?.()
    }
  }

  const readFirstNodeStyle = (node: MindmapOuterFrameNodeLike, range: [number, number]): MindmapOuterFrameData => {
    const first = outerFrame.getNodeRangeFirstNode?.(node, range)
    if (!first || typeof outerFrame.getStyle !== 'function') {
      return { strokeDasharray: DEFAULT_DASHED_STROKE, strokeColor: MINDMAP_OUTER_FRAME_PRESETS[0].strokeColor }
    }
    return outerFrame.getStyle(first)
  }

  const readFirstNodeText = (node: MindmapOuterFrameNodeLike, range: [number, number]): string => {
    const first = outerFrame.getNodeRangeFirstNode?.(node, range)
    if (!first || typeof outerFrame.getText !== 'function') return ''
    return outerFrame.getText(first)
  }

  const handleTextEditKeydown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || !outerFrame.showTextEdit) return
    event.preventDefault()
    event.stopPropagation()
    const editNode = outerFrame.textEditNode
    if (editNode) {
      editNode.style.display = 'none'
      editNode.innerHTML = ''
    }
    outerFrame.setIsShowTextEdit?.(false)
    const active = outerFrame.activeOuterFrame
    if (active) {
      const displayText = preEditText || mind.opt?.defaultOuterFrameText || '外框'
      outerFrame.renderText?.(displayText, active.el, active.textNode, active.node, active.range)
    }
    mind.emit?.('hide_text_edit')
    options.containerEl?.focus?.({ preventScroll: true })
  }

  const ensureTextEditEscapeBinding = () => {
    const editNode = outerFrame.textEditNode
    if (!editNode || editNode === boundTextEditEl) return
    boundTextEditEl?.removeEventListener('keydown', handleTextEditKeydown, true)
    boundTextEditEl = editNode
    boundTextEditEl.addEventListener('keydown', handleTextEditKeydown, true)
  }

  const activateOuterFrame = (
    el: SvgElementLike,
    node: MindmapOuterFrameNodeLike,
    range: [number, number],
    textNode: SvgElementLike,
  ) => {
    if (options.isReadonly()) return
    origSetActive?.call(outerFrame, el, node, range, textNode)
    const style = readFirstNodeStyle(node, range)
    el.stroke?.({ dasharray: style.strokeDasharray || DEFAULT_DASHED_STROKE })
    el.addClass?.('hc-outer-frame-active')
    if (!outerFrame.showTextEdit) {
      options.containerEl?.focus?.({ preventScroll: true })
    }
  }

  const openFrameContextMenu = (
    event: MouseEvent,
    el: SvgElementLike,
    cur: MindmapOuterFrameNodeLike,
    range: [number, number],
    textNode: SvgElementLike,
  ) => {
    event.stopPropagation?.()
    event.preventDefault?.()
    if (options.isReadonly() || options.isVisible?.() === false) return
    const upPos = { x: event.clientX, y: event.clientY }
    if (!isShortRightClick(options.getRightDownPos(), upPos)) return
    activateOuterFrame(el, cur, range, textNode)
    const style = readFirstNodeStyle(cur, range)
    const text = readFirstNodeText(cur, range)
    options.onContextMenu({
      x: event.clientX,
      y: event.clientY,
      hasText: Boolean(text),
      dashed: isOuterFrameDashed(style),
      strokeColor: String(style.strokeColor || MINDMAP_OUTER_FRAME_PRESETS[0].strokeColor),
    })
  }

  const editActiveOuterFrameText = () => {
    if (options.isReadonly()) return
    const active = outerFrame.activeOuterFrame
    if (!active) return
    const currentText = readFirstNodeText(active.node, active.range)
    const hasRenderedChildren = Boolean(active.textNode.children && active.textNode.children().length > 0)
    if (!currentText && !hasRenderedChildren) {
      const placeholder = mind.opt?.defaultOuterFrameText || '外框'
      outerFrame.renderText?.(placeholder, active.el, active.textNode, active.node, active.range)
    }
    outerFrame.showEditTextBox?.(active.textNode)
  }

  // 修复 outerFrameText.js:140 空串提前 return 未清空旧 SVG 文本徽章的问题。
  outerFrame.renderText = (str, rect, textNode, node, range) => {
    if (!str) {
      textNode?.clear?.()
      return
    }
    origRenderText?.call(outerFrame, str, rect, textNode, node, range)
  }

  // 选中态改由高亮边框与外发光呈现，保留外框自身真实虚实线，使切换虚实线所见即所得；
  // 拖动画布过程中松手在原外框上触发的 click 严格忽略，防止平移画布误选中外框。
  outerFrame.setActiveOuterFrame = (el, node, range, textNode) => {
    if (options.isReadonly() || exceededDragThreshold) return
    activateOuterFrame(el, node, range, textNode)
  }

  const wrappedClearActive = () => {
    const prevEl = outerFrame.activeOuterFrame?.el
    const hadActive = Boolean(outerFrame.activeOuterFrame)
    origClearActive?.call(outerFrame)
    prevEl?.removeClass?.('hc-outer-frame-active')
    prevEl?.removeClass?.('hc-outer-frame-hover')
    if (hadActive) options.onDeactivate?.()
  }
  outerFrame.clearActiveOuterFrame = wrappedClearActive

  const focusOuterFrameTextEditor = (selectAll: boolean) => {
    const editNode = outerFrame.textEditNode
    if (!editNode || !outerFrame.showTextEdit) return
    editNode.focus?.()
    if (typeof window === 'undefined' || typeof document === 'undefined') return
    const selection = window.getSelection?.()
    if (!selection || typeof document.createRange !== 'function') return
    const range = document.createRange()
    range.selectNodeContents(editNode)
    if (!selectAll) range.collapse(false)
    selection.removeAllRanges()
    selection.addRange(range)
  }

  outerFrame.showEditTextBox = g => {
    if (options.isReadonly()) return
    const active = outerFrame.activeOuterFrame
    preEditText = active ? readFirstNodeText(active.node, active.range) : ''
    const defaultText = mind.opt?.defaultOuterFrameText || '外框'
    const shouldSelectAll = !preEditText || preEditText === defaultText
    origShowEditTextBox?.call(outerFrame, g)
    ensureTextEditEscapeBinding()
    focusOuterFrameTextEditor(shouldSelectAll)
    // 从右键菜单触发编辑时，菜单在点击回调返回后才卸载焦点陷阱，需在微任务补聚焦一次确保立即可键入。
    void Promise.resolve().then(() => {
      if (outerFrame.showTextEdit) focusOuterFrameTextEditor(shouldSelectAll)
    })
  }

  outerFrame.updateOuterFrameStyle = () => {
    const active = outerFrame.activeOuterFrame
    if (!active) return
    const firstNode = outerFrame.getNodeRangeFirstNode?.(active.node, active.range)
    if (!firstNode) return
    const styleConfig = readFirstNodeStyle(active.node, active.range)
    outerFrame.styleOuterFrame?.(active.el, styleConfig)
    active.el.addClass?.('hc-outer-frame-active')
    const entry = renderedFrames.find(item => item.el === active.el)
    if (entry?.hitRect && typeof styleConfig.radius === 'number') {
      entry.hitRect.radius?.(styleConfig.radius)
    }
    const text = readFirstNodeText(active.node, active.range)
    outerFrame.renderText?.(text, active.el, active.textNode, active.node, active.range)
  }

  const atomicUpdateActiveOuterFrame = (config: Record<string, unknown> = {}) => {
    if (options.isReadonly()) return
    const active = outerFrame.activeOuterFrame
    if (!active) return
    const nodes = outerFrame.getRangeNodeList?.(active.node, active.range) ?? []
    if (nodes.length === 0) return
    const prevText = readFirstNodeText(active.node, active.range)
    const nextText = typeof config.text === 'string' ? config.text : prevText
    const needsRelayout = typeof config.text === 'string' && didOuterFrameTitleHeightChange(prevText, nextText)
    let nextDash = DEFAULT_DASHED_STROKE
    commitOuterFrameMutation(
      mind,
      nodes,
      child => {
        const merged = { ...(readOuterFrameData(child) ?? {}), ...config }
        nextDash = String(merged.strokeDasharray ?? DEFAULT_DASHED_STROKE)
        return merged
      },
      { suppressReRender: !needsRelayout },
    )
    if (needsRelayout) {
      mind.render?.()
      return
    }
    active.el.cacheStyle = { dasharray: nextDash }
    outerFrame.updateOuterFrameStyle?.()
  }
  outerFrame.updateActiveOuterFrame = atomicUpdateActiveOuterFrame

  const removeActiveOuterFrame = () => {
    if (options.isReadonly()) return
    const active = outerFrame.activeOuterFrame
    if (!active) return
    const nodes = outerFrame.getRangeNodeList?.(active.node, active.range) ?? []
    if (nodes.length === 0) return
    commitOuterFrameMutation(mind, nodes, () => null, { suppressReRender: false })
    mind.emit?.('outer_frame_delete')
    mind.render?.()
  }
  outerFrame.removeActiveOuterFrame = removeActiveOuterFrame

  outerFrame.createText = (el, cur, range) => {
    const textNode = origCreateText!.call(outerFrame, el, cur, range)
    el.addClass?.('hc-outer-frame-rect')
    textNode.addClass?.('hc-outer-frame-text')

    const style = readFirstNodeStyle(cur, range)
    let hitRect: SvgElementLike | null = null
    if (typeof outerFrame.draw?.rect === 'function') {
      const x = Number(el.x?.() ?? 0)
      const y = Number(el.y?.() ?? 0)
      const w = Number(el.width?.() ?? 0)
      const h = Number(el.height?.() ?? 0)
      hitRect = outerFrame.draw
        .rect()
        .size?.(w, h)
        .x?.(x)
        .y?.(y)
        .radius?.(Number(style.radius ?? 5))
        .fill?.({ color: 'none' })
        .stroke?.({ color: 'transparent', width: OUTER_FRAME_HIT_STROKE_PX })
        .addClass?.('hc-outer-frame-hit') ?? null
      hitRect?.insertAfter?.(el)
    }

    const bindHover = (target: SvgElementLike | null) => {
      target?.on?.('mouseenter', () => {
        if (!options.isReadonly()) el.addClass?.('hc-outer-frame-hover')
      })
      target?.on?.('mouseleave', () => {
        el.removeClass?.('hc-outer-frame-hover')
      })
    }
    bindHover(el)
    bindHover(hitRect)
    bindHover(textNode)

    hitRect?.on?.('click', (event: MouseEvent) => {
      event.stopPropagation?.()
      if (options.isReadonly()) return
      if (exceededDragThreshold || isBeyondClickThreshold(event)) return
      activateOuterFrame(el, cur, range, textNode)
    })

    const handleFrameDblclick = (event: MouseEvent) => {
      event.stopPropagation?.()
      if (options.isReadonly()) return
      activateOuterFrame(el, cur, range, textNode)
      editActiveOuterFrameText()
    }
    el.on?.('dblclick', handleFrameDblclick)
    hitRect?.on?.('dblclick', handleFrameDblclick)

    const handleContextMenu = (event: MouseEvent) => openFrameContextMenu(event, el, cur, range, textNode)
    el.on?.('contextmenu', handleContextMenu)
    hitRect?.on?.('contextmenu', handleContextMenu)
    textNode.on?.('contextmenu', handleContextMenu)

    renderedFrames.push({ el, node: cur, range, textNode, hitRect })
    return textNode
  }

  const wrappedRenderOuterFrames = () => {
    if (outerFrame.isNotRenderOuterFrames) {
      origRenderOuterFrames?.call(outerFrame)
      return
    }
    clearHitRects()
    if (Array.isArray(outerFrame.textNodeList) && outerFrame.textNodeList.length > 0) {
      outerFrame.clearTextNodes?.()
      outerFrame.textNodeList = []
    }
    const container = options.containerEl
    if (container && container.clientWidth > 0 && container.clientHeight > 0) {
      try {
        mind.getElRectInfo?.()
      } catch {
        /* 容器尺寸读取异常时维持上次位置 */
      }
    }
    // simple-mind-map 原生 OuterFrame.js 用 (top - outerFramePaddingY - ...) / scaleY 计算边距，
    // 缩小画布时会把内边距成倍放大导致压盖周围节点；这里按当前缩放乘回，使外框内边距在世界坐标系恒定。
    const opt = mind.opt
    const transform = mind.draw?.transform?.()
    const scaleX = typeof transform?.scaleX === 'number' && transform.scaleX > 0 ? transform.scaleX : 1
    const scaleY = typeof transform?.scaleY === 'number' && transform.scaleY > 0 ? transform.scaleY : 1
    const prevPadX = opt?.outerFramePaddingX
    const prevPadY = opt?.outerFramePaddingY
    if (opt) {
      opt.outerFramePaddingX = WORLD_OUTER_FRAME_PADDING_X * scaleX
      opt.outerFramePaddingY = WORLD_OUTER_FRAME_PADDING_Y * scaleY
    }
    try {
      origRenderOuterFrames?.call(outerFrame)
    } finally {
      if (opt) {
        if (prevPadX === undefined) delete opt.outerFramePaddingX
        else opt.outerFramePaddingX = prevPadX
        if (prevPadY === undefined) delete opt.outerFramePaddingY
        else opt.outerFramePaddingY = prevPadY
      }
    }
  }
  outerFrame.renderOuterFrames = wrappedRenderOuterFrames

  const handleMousedown = (event?: { clientX?: number; clientY?: number }) => {
    exceededDragThreshold = false
    if (event && typeof event.clientX === 'number' && typeof event.clientY === 'number') {
      mousedownPos = { x: event.clientX, y: event.clientY }
    } else {
      mousedownPos = null
    }
  }

  const handleDrag = (event?: { clientX?: number; clientY?: number }) => {
    if (!event || typeof event.clientX !== 'number' || typeof event.clientY !== 'number' || !mousedownPos) {
      exceededDragThreshold = true
      return
    }
    if (isBeyondClickThreshold(event)) exceededDragThreshold = true
  }

  const handleDrawClick = (event?: { clientX?: number; clientY?: number }) => {
    if (exceededDragThreshold || isBeyondClickThreshold(event)) return
    wrappedClearActive()
  }

  // 重绑导图事件与删除快捷键，使插件全部路径统一经由增强包装器。
  if (origRenderOuterFrames) {
    mind.off('node_tree_render_end', origRenderOuterFrames)
    mind.off('data_change', origRenderOuterFrames)
  }
  if (origClearActive) {
    mind.off('draw_click', origClearActive)
    mind.off('node_click', origClearActive)
  }
  if (origRemoveActive) {
    mind.keyCommand?.removeShortcut?.('Del|Backspace', origRemoveActive)
  }

  const handleAfterExecCommand = (name: string) => {
    if (name === 'ADD_OUTER_FRAME') {
      mind.render?.()
    }
  }

  mind.on('node_tree_render_end', wrappedRenderOuterFrames)
  mind.on('data_change', wrappedRenderOuterFrames)
  mind.on('afterExecCommand', handleAfterExecCommand)
  mind.on('mousedown', handleMousedown)
  mind.on('drag', handleDrag)
  mind.on('draw_click', handleDrawClick)
  mind.on('node_click', wrappedClearActive)
  mind.keyCommand?.addShortcut?.('Del|Backspace', removeActiveOuterFrame)

  // 若导图构造期同步完成了首轮渲染，立刻重跑一次外框渲染，为已存在的历史外框挂载宽命中环与右键菜单。
  if (Array.isArray(outerFrame.outerFrameElList) && outerFrame.outerFrameElList.length > 0) {
    wrappedRenderOuterFrames()
  }

  const removeNodesOuterFrames = (targets: readonly MindmapOuterFrameNodeLike[]): boolean => {
    if (options.isReadonly() || !Array.isArray(targets) || targets.length === 0) return false
    const uniqueNodes = new Set<MindmapOuterFrameNodeLike>()
    for (const node of targets) {
      for (const member of collectOuterFrameGroupNodes(node)) uniqueNodes.add(member)
    }
    const allNodes = Array.from(uniqueNodes)
    if (allNodes.length === 0) return false
    commitOuterFrameMutation(mind, allNodes, () => null, { suppressReRender: false })
    mind.emit?.('outer_frame_delete')
    mind.render?.()
    return true
  }

  return {
    selectNodeOuterFrame(target) {
      if (options.isReadonly() || !target || !nodeHasOuterFrame(target)) return false
      const matched = renderedFrames.find(entry => {
        const rangeNodes = outerFrame.getRangeNodeList?.(entry.node, entry.range) ?? []
        return rangeNodes.includes(target)
      })
      if (!matched) return false
      activateOuterFrame(matched.el, matched.node, matched.range, matched.textNode)
      return true
    },

    removeNodeOuterFrame(target) {
      return target ? removeNodesOuterFrames([target]) : false
    },

    removeNodesOuterFrames,

    editActiveOuterFrameText,

    clearActiveOuterFrameText() {
      atomicUpdateActiveOuterFrame({ text: '' })
    },

    toggleActiveOuterFrameDashed() {
      const active = outerFrame.activeOuterFrame
      if (!active || options.isReadonly()) return
      const currentStyle = readFirstNodeStyle(active.node, active.range)
      const nextDash = isOuterFrameDashed(currentStyle) ? SOLID_STROKE : DEFAULT_DASHED_STROKE
      atomicUpdateActiveOuterFrame({ strokeDasharray: nextDash })
    },

    applyActiveOuterFrameColor(preset) {
      atomicUpdateActiveOuterFrame({
        strokeColor: preset.strokeColor,
        fill: preset.fill,
        textFill: preset.textFill,
      })
    },

    removeActiveOuterFrame,

    isTextEditing() {
      return isOuterFrameTextEditing(mind)
    },

    detach() {
      detachLayoutHook()
      clearHitRects()
      boundTextEditEl?.removeEventListener('keydown', handleTextEditKeydown, true)
      boundTextEditEl = null
      mind.off('node_tree_render_end', wrappedRenderOuterFrames)
      mind.off('data_change', wrappedRenderOuterFrames)
      mind.off('afterExecCommand', handleAfterExecCommand)
      mind.off('mousedown', handleMousedown)
      mind.off('drag', handleDrag)
      mind.off('draw_click', handleDrawClick)
      mind.off('node_click', wrappedClearActive)
      mind.keyCommand?.removeShortcut?.('Del|Backspace', removeActiveOuterFrame)

      outerFrame.renderOuterFrames = origRenderOuterFrames
      outerFrame.createText = origCreateText
      outerFrame.setActiveOuterFrame = origSetActive
      outerFrame.clearActiveOuterFrame = origClearActive
      outerFrame.renderText = origRenderText
      outerFrame.updateActiveOuterFrame = origUpdateActive
      outerFrame.updateOuterFrameStyle = origUpdateStyle
      outerFrame.removeActiveOuterFrame = origRemoveActive
      outerFrame.showEditTextBox = origShowEditTextBox

      if (origRenderOuterFrames) {
        mind.on('node_tree_render_end', origRenderOuterFrames)
        mind.on('data_change', origRenderOuterFrames)
      }
      if (origClearActive) {
        mind.on('draw_click', origClearActive)
        mind.on('node_click', origClearActive)
      }
      if (origRemoveActive) {
        mind.keyCommand?.addShortcut?.('Del|Backspace', origRemoveActive)
      }
      mind.removeAppendCss?.(OUTER_FRAME_CSS_KEY)
    },
  }
}
