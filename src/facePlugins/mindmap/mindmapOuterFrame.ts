import { isShortRightClick, type Point2D } from './mindmapContextMenu'
import { attachOuterFrameLayoutHook, type OuterFrameLayoutHookHost } from './mindmapOuterFrameLayout'
import {
  DEFAULT_OUTER_FRAME_STYLE,
  MINDMAP_OUTER_FRAME_PRESETS,
  WORLD_OUTER_FRAME_PADDING_X,
  WORLD_OUTER_FRAME_PADDING_Y,
  collectOuterFrameGroupNodes,
  collectTreeOuterFrames,
  computeOuterFrameWorldRects,
  createOuterFrameGroupId,
  didOuterFrameTitleHeightChange,
  encodeNodeOuterFramesPatch,
  isOuterFrameDashed,
  mergeOuterFrameStyle,
  nodeHasOuterFrame,
  pickNextOuterFramePreset,
  readNodeOuterFrames,
  resolveNewOuterFrameTargets,
  type MindmapOuterFrameColorPreset,
  type MindmapOuterFrameData,
  type MindmapOuterFrameNodeLike,
  type TreeOuterFrameGroup,
} from './mindmapOuterFrameModel'

export {
  MINDMAP_OUTER_FRAME_PRESETS,
  collectOuterFrameGroupNodes,
  isOuterFrameDashed,
  nodeHasOuterFrame,
  type MindmapOuterFrameColorPreset,
  type MindmapOuterFrameData,
  type MindmapOuterFrameNodeLike,
}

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
  click?: (fn: (e: any) => void) => SvgElementLike
  remove?: () => void
  clear?: () => void
  children?: () => unknown[]
  insertAfter?: (target: SvgElementLike) => SvgElementLike
}

type GroupAnchorNode = MindmapOuterFrameNodeLike & {
  __hcOuterFrameGroupId: string
  __hcOuterFrameNodes: MindmapOuterFrameNodeLike[]
}

type ActiveOuterFrameRecord = {
  el: SvgElementLike
  node: MindmapOuterFrameNodeLike
  range: [number, number]
  textNode: SvgElementLike
  groupId?: string
}

type OuterFramePluginLike = {
  draw?: {
    rect?: () => SvgElementLike
    group?: () => SvgElementLike
  }
  isNotRenderOuterFrames?: boolean
  textNodeList?: SvgElementLike[]
  outerFrameElList?: SvgElementLike[]
  activeOuterFrame?: ActiveOuterFrameRecord | null
  textEditNode?: HTMLElement | null
  showTextEdit?: boolean
  addOuterFrame?: (appointNodes?: unknown, config?: Record<string, unknown>) => void
  createOuterFrameEl?: (x: number, y: number, width: number, height: number, styleConfig?: MindmapOuterFrameData) => SvgElementLike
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
  clearOuterFrameElList?: () => void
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
  renderer?: OuterFrameLayoutHookHost['renderer'] & {
    root?: MindmapOuterFrameNodeLike | null
    activeNodeList?: MindmapOuterFrameNodeLike[]
  }
  outerFrame?: OuterFramePluginLike | null
  command?: {
    add?: (name: string, fn: (...args: any[]) => void) => void
    remove?: (name: string, fn?: (...args: any[]) => void) => void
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
  /** 从节点反查并激活其所属外框（若隶属多个外框，优先激活最内层/顶层外框）。 */
  selectNodeOuterFrame: (node: MindmapOuterFrameNodeLike | null | undefined) => boolean
  /** 从节点直接移除其关联的全部外框。 */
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
  /** 删除当前选中外框（多框交叠时仅删当前选中的这一道外框）。 */
  removeActiveOuterFrame: () => void
  /** 当前是否正处于外框标题行内编辑中。 */
  isTextEditing: () => boolean
  /** 卸载全部增强绑定并还原导图插件原始方法。 */
  detach: () => void
}

/** 判断导图当前是否正处于外框标题行内编辑态。 */
export function isOuterFrameTextEditing(mind: Pick<MindmapOuterFrameHost, 'outerFrame'> | null | undefined): boolean {
  return Boolean(mind?.outerFrame?.showTextEdit)
}

function isGroupAnchorNode(node: unknown): node is GroupAnchorNode {
  return Boolean(node) && typeof node === 'object' && typeof (node as GroupAnchorNode).__hcOuterFrameGroupId === 'string'
}

function readGroupStyleFromNodes(groupId: string, nodes: readonly MindmapOuterFrameNodeLike[]): MindmapOuterFrameData {
  for (const member of nodes) {
    const found = readNodeOuterFrames(member).find(f => f.groupId === groupId)
    if (found) return mergeOuterFrameStyle(found)
  }
  if (nodes.length > 0) {
    const fallback = readNodeOuterFrames(nodes[0])[0]
    if (fallback) return mergeOuterFrameStyle(fallback)
  }
  return { ...DEFAULT_OUTER_FRAME_STYLE, groupId }
}

function createGroupAnchor(group: TreeOuterFrameGroup): GroupAnchorNode {
  return {
    __hcOuterFrameGroupId: group.groupId,
    __hcOuterFrameNodes: group.nodes,
    getData(key: string) {
      if (key === 'outerFrame') return readGroupStyleFromNodes(group.groupId, group.nodes)
      return group.nodes[0]?.getData(key)
    },
  }
}

function commitNodePatchesAtomically(
  mind: MindmapOuterFrameHost,
  nodes: readonly MindmapOuterFrameNodeLike[],
  buildPatch: (node: MindmapOuterFrameNodeLike) => Record<string, unknown>,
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
      mind.execCommand('SET_NODE_DATA', child, buildPatch(child))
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

function normalizeNodeArray(input: unknown): MindmapOuterFrameNodeLike[] {
  if (!input) return []
  return Array.isArray(input) ? (input as MindmapOuterFrameNodeLike[]) : [input as MindmapOuterFrameNodeLike]
}

type RenderedFrameEntry = {
  el: SvgElementLike
  hitRect: SvgElementLike | null
  textNode: SvgElementLike
  anchor: GroupAnchorNode
  group: TreeOuterFrameGroup
}

/**
 * 挂载思维导图自由外框增强控制器：
 * - 接管 ADD_OUTER_FRAME 与渲染管线，支持同级套框、部分交叠与跨分支自由成框；
 * - 为每个外框生成世界坐标恒定边距、非缩放宽命中环、悬停/选中高亮与右键专属菜单；
 * - 独立编辑/删除任一道外框均只影响当前外框，不误伤同一节点上共存的其他外框；
 * - 严格阻断只读态交互，并修复原生插件清空标题残留、菜单关闭失焦与 Esc 无响应问题。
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
  const origAddOuterFrame = outerFrame.addOuterFrame
  const origSetActive = outerFrame.setActiveOuterFrame
  const origClearActive = outerFrame.clearActiveOuterFrame
  const origRenderText = outerFrame.renderText
  const origUpdateActive = outerFrame.updateActiveOuterFrame
  const origUpdateStyle = outerFrame.updateOuterFrameStyle
  const origRemoveActive = outerFrame.removeActiveOuterFrame
  const origShowEditTextBox = outerFrame.showEditTextBox
  const origGetNodeRangeFirstNode = outerFrame.getNodeRangeFirstNode
  const origGetRangeNodeList = outerFrame.getRangeNodeList
  const origGetStyle = outerFrame.getStyle
  const origGetText = outerFrame.getText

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

  const resolveActiveGroupNodes = (node: MindmapOuterFrameNodeLike, range: [number, number]): MindmapOuterFrameNodeLike[] => {
    if (isGroupAnchorNode(node)) return node.__hcOuterFrameNodes
    return origGetRangeNodeList?.call(outerFrame, node, range) ?? []
  }

  const resolveActiveGroupId = (node: MindmapOuterFrameNodeLike): string => {
    if (isGroupAnchorNode(node)) return node.__hcOuterFrameGroupId
    return ''
  }

  const readAnchorStyle = (node: MindmapOuterFrameNodeLike, range: [number, number]): MindmapOuterFrameData => {
    if (isGroupAnchorNode(node)) {
      return readGroupStyleFromNodes(node.__hcOuterFrameGroupId, node.__hcOuterFrameNodes)
    }
    const first = origGetNodeRangeFirstNode?.call(outerFrame, node, range)
    return mergeOuterFrameStyle(first ? readNodeOuterFrames(first)[0] : null)
  }

  const readAnchorText = (node: MindmapOuterFrameNodeLike, range: [number, number]): string => {
    const style = readAnchorStyle(node, range)
    return typeof style.text === 'string' ? style.text : ''
  }

  outerFrame.getNodeRangeFirstNode = (node, range) => {
    if (isGroupAnchorNode(node)) return node
    return origGetNodeRangeFirstNode?.call(outerFrame, node, range)
  }

  outerFrame.getRangeNodeList = (node, range) => resolveActiveGroupNodes(node, range)

  outerFrame.getStyle = node => {
    if (isGroupAnchorNode(node)) {
      return readGroupStyleFromNodes(node.__hcOuterFrameGroupId, node.__hcOuterFrameNodes)
    }
    return origGetStyle ? origGetStyle.call(outerFrame, node) : mergeOuterFrameStyle(readNodeOuterFrames(node)[0])
  }

  outerFrame.getText = node => {
    if (isGroupAnchorNode(node)) {
      const style = readGroupStyleFromNodes(node.__hcOuterFrameGroupId, node.__hcOuterFrameNodes)
      return typeof style.text === 'string' ? style.text : ''
    }
    return origGetText ? origGetText.call(outerFrame, node) : String(readNodeOuterFrames(node)[0]?.text ?? '')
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
    const style = readAnchorStyle(node, range)
    el.stroke?.({ dasharray: style.strokeDasharray || DEFAULT_DASHED_STROKE })
    el.addClass?.('hc-outer-frame-active')
    if (!outerFrame.showTextEdit) {
      options.containerEl?.focus?.({ preventScroll: true })
    }
  }

  const openFrameContextMenu = (
    event: MouseEvent,
    el: SvgElementLike,
    anchor: GroupAnchorNode,
    textNode: SvgElementLike,
  ) => {
    event.stopPropagation?.()
    event.preventDefault?.()
    if (options.isReadonly() || options.isVisible?.() === false) return
    const upPos = { x: event.clientX, y: event.clientY }
    if (!isShortRightClick(options.getRightDownPos(), upPos)) return
    activateOuterFrame(el, anchor, [0, 0], textNode)
    const style = readAnchorStyle(anchor, [0, 0])
    const text = readAnchorText(anchor, [0, 0])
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
    const currentText = readAnchorText(active.node, active.range)
    const hasRenderedChildren = Boolean(active.textNode.children && active.textNode.children().length > 0)
    if (!currentText && !hasRenderedChildren) {
      const placeholder = mind.opt?.defaultOuterFrameText || '外框'
      outerFrame.renderText?.(placeholder, active.el, active.textNode, active.node, active.range)
    }
    outerFrame.showEditTextBox?.(active.textNode)
  }

  outerFrame.renderText = (str, rect, textNode, node, range) => {
    if (!str) {
      textNode?.clear?.()
      return
    }
    origRenderText?.call(outerFrame, str, rect, textNode, node, range)
  }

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
    preEditText = active ? readAnchorText(active.node, active.range) : ''
    const defaultText = mind.opt?.defaultOuterFrameText || '外框'
    const shouldSelectAll = !preEditText || preEditText === defaultText
    origShowEditTextBox?.call(outerFrame, g)
    ensureTextEditEscapeBinding()
    focusOuterFrameTextEditor(shouldSelectAll)
    void Promise.resolve().then(() => {
      if (outerFrame.showTextEdit) focusOuterFrameTextEditor(shouldSelectAll)
    })
  }

  outerFrame.updateOuterFrameStyle = () => {
    const active = outerFrame.activeOuterFrame
    if (!active) return
    const styleConfig = readAnchorStyle(active.node, active.range)
    outerFrame.styleOuterFrame?.(active.el, styleConfig)
    active.el.addClass?.('hc-outer-frame-active')
    const entry = renderedFrames.find(item => item.el === active.el)
    if (entry?.hitRect && typeof styleConfig.radius === 'number') {
      entry.hitRect.radius?.(styleConfig.radius)
    }
    const text = readAnchorText(active.node, active.range)
    outerFrame.renderText?.(text, active.el, active.textNode, active.node, active.range)
  }

  const atomicUpdateActiveOuterFrame = (config: Record<string, unknown> = {}) => {
    if (options.isReadonly()) return
    const active = outerFrame.activeOuterFrame
    if (!active) return
    const groupId = resolveActiveGroupId(active.node)
    const nodes = resolveActiveGroupNodes(active.node, active.range)
    if (nodes.length === 0) return

    const prevText = readAnchorText(active.node, active.range)
    const nextText = typeof config.text === 'string' ? config.text : prevText
    const needsRelayout = typeof config.text === 'string' && didOuterFrameTitleHeightChange(prevText, nextText)
    let nextDash = DEFAULT_DASHED_STROKE

    commitNodePatchesAtomically(
      mind,
      nodes,
      child => {
        const currentList = readNodeOuterFrames(child)
        const updatedList = currentList.map(frame => {
          const matches = groupId ? frame.groupId === groupId || !frame.groupId : true
          if (!matches) return frame
          const merged = { ...frame, ...config }
          nextDash = String(merged.strokeDasharray ?? DEFAULT_DASHED_STROKE)
          return merged
        })
        return encodeNodeOuterFramesPatch(updatedList)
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
    const groupId = resolveActiveGroupId(active.node)
    const nodes = resolveActiveGroupNodes(active.node, active.range)
    if (nodes.length === 0) return

    commitNodePatchesAtomically(
      mind,
      nodes,
      child => {
        const remaining = groupId
          ? readNodeOuterFrames(child).filter(frame => frame.groupId !== groupId && Boolean(frame.groupId))
          : []
        return encodeNodeOuterFramesPatch(remaining)
      },
      { suppressReRender: false },
    )
    mind.emit?.('outer_frame_delete')
    mind.render?.()
  }
  outerFrame.removeActiveOuterFrame = removeActiveOuterFrame

  const freeAddOuterFrame = (appointNodes?: unknown, config: Record<string, unknown> = {}) => {
    if (options.isReadonly()) return
    const explicit = normalizeNodeArray(appointNodes)
    const rawList = explicit.length > 0 ? explicit : mind.renderer?.activeNodeList ?? []
    const exactCandidates = resolveNewOuterFrameTargets(rawList, { exact: true })
    if (exactCandidates.length === 0) return
    const isExactMultiSelect = exactCandidates.length > 1
    const targets = isExactMultiSelect ? exactCandidates : resolveNewOuterFrameTargets(exactCandidates, { exact: false })
    if (targets.length === 0) return

    // 若本次框选目标已隶属于其他外框，自动选用不同色系预设，让交叠/套框一眼可辨。
    const existingStrokeColors: string[] = []
    for (const target of targets) {
      for (const existing of readNodeOuterFrames(target)) {
        existingStrokeColors.push(String(existing.strokeColor || DEFAULT_OUTER_FRAME_STYLE.strokeColor))
      }
    }
    const autoColorPatch =
      existingStrokeColors.length > 0 && !config.strokeColor
        ? (() => {
            const preset = pickNextOuterFramePreset(existingStrokeColors)
            return { strokeColor: preset.strokeColor, fill: preset.fill, textFill: preset.textFill }
          })()
        : {}

    const groupId = createOuterFrameGroupId()
    const newFrame: MindmapOuterFrameData = {
      ...autoColorPatch,
      ...(isExactMultiSelect ? { scope: 'exact' as const } : {}),
      ...config,
      groupId,
    }

    commitNodePatchesAtomically(
      mind,
      targets,
      child => {
        // 给旧版无 groupId 的单框补齐稳定 groupId，防止与新增外框混并。
        const existingList = readNodeOuterFrames(child).map(frame =>
          frame.groupId ? frame : { ...frame, groupId: createOuterFrameGroupId() },
        )
        return encodeNodeOuterFramesPatch([...existingList, newFrame])
      },
      { suppressReRender: false },
    )
    mind.render?.()
  }
  outerFrame.addOuterFrame = freeAddOuterFrame

  const renderAllOuterFrames = () => {
    if (outerFrame.isNotRenderOuterFrames) {
      outerFrame.isNotRenderOuterFrames = false
      return
    }
    wrappedClearActive()
    clearHitRects()
    if (Array.isArray(outerFrame.textNodeList) && outerFrame.textNodeList.length > 0) {
      outerFrame.clearTextNodes?.()
      outerFrame.textNodeList = []
    }
    if (typeof outerFrame.clearOuterFrameElList === 'function') {
      outerFrame.clearOuterFrameElList()
    } else if (Array.isArray(outerFrame.outerFrameElList)) {
      outerFrame.outerFrameElList.forEach(item => item.remove?.())
      outerFrame.outerFrameElList = []
    }

    const root = mind.renderer?.root
    if (!root) return

    const groups = collectTreeOuterFrames(root)
    if (groups.length === 0) return

    const computedRects = computeOuterFrameWorldRects(groups, {
      paddingX: WORLD_OUTER_FRAME_PADDING_X,
      paddingY: WORLD_OUTER_FRAME_PADDING_Y,
    })

    for (const item of computedRects) {
      const { group, x, y, width, height } = item
      const style = group.style
      const anchor = createGroupAnchor(group)

      let el: SvgElementLike | null = null
      if (typeof outerFrame.createOuterFrameEl === 'function') {
        el = outerFrame.createOuterFrameEl(x, y, width, height, style)
      } else if (typeof outerFrame.draw?.rect === 'function') {
        el = outerFrame.draw.rect().size?.(width, height).x?.(x).y?.(y) ?? null
        if (el) {
          outerFrame.styleOuterFrame?.(el, style)
          el.cacheStyle = { dasharray: String(style.strokeDasharray ?? DEFAULT_DASHED_STROKE) }
          outerFrame.outerFrameElList?.push(el)
        }
      }
      if (!el) continue
      el.addClass?.('hc-outer-frame-rect')

      let hitRect: SvgElementLike | null = null
      if (typeof outerFrame.draw?.rect === 'function') {
        hitRect =
          outerFrame.draw
            .rect()
            .size?.(width, height)
            .x?.(x)
            .y?.(y)
            .radius?.(Number(style.radius ?? DEFAULT_OUTER_FRAME_STYLE.radius))
            .fill?.({ color: 'none' })
            .stroke?.({ color: 'transparent', width: OUTER_FRAME_HIT_STROKE_PX })
            .addClass?.('hc-outer-frame-hit') ?? null
        hitRect?.insertAfter?.(el)
      }

      const textNode = outerFrame.draw?.group?.()
      if (!textNode) continue
      textNode.addClass?.('hc-outer-frame-text')
      outerFrame.textNodeList?.push(textNode)

      const text = typeof style.text === 'string' ? style.text : ''
      if (text) {
        outerFrame.renderText?.(text, el, textNode, anchor, [0, 0])
      }

      const bindHover = (target: SvgElementLike | null) => {
        target?.on?.('mouseenter', () => {
          if (!options.isReadonly()) el?.addClass?.('hc-outer-frame-hover')
        })
        target?.on?.('mouseleave', () => {
          el?.removeClass?.('hc-outer-frame-hover')
        })
      }
      bindHover(el)
      bindHover(hitRect)
      bindHover(textNode)

      const handleClick = (event: MouseEvent) => {
        event.stopPropagation?.()
        if (options.isReadonly()) return
        if (exceededDragThreshold || isBeyondClickThreshold(event)) return
        activateOuterFrame(el!, anchor, [0, 0], textNode)
      }
      el.on?.('click', handleClick)
      hitRect?.on?.('click', handleClick)
      if (typeof textNode.click === 'function') textNode.click(handleClick)
      else textNode.on?.('click', handleClick)

      const handleDblclick = (event: MouseEvent) => {
        event.stopPropagation?.()
        if (options.isReadonly()) return
        activateOuterFrame(el!, anchor, [0, 0], textNode)
        editActiveOuterFrameText()
      }
      el.on?.('dblclick', handleDblclick)
      hitRect?.on?.('dblclick', handleDblclick)
      textNode.on?.('dblclick', handleDblclick)

      const handleContextMenu = (event: MouseEvent) => openFrameContextMenu(event, el!, anchor, textNode)
      el.on?.('contextmenu', handleContextMenu)
      hitRect?.on?.('contextmenu', handleContextMenu)
      textNode.on?.('contextmenu', handleContextMenu)

      renderedFrames.push({ el, hitRect, textNode, anchor, group })
    }
  }
  outerFrame.renderOuterFrames = renderAllOuterFrames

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
  if (origAddOuterFrame) {
    // simple-mind-map Command.js:95 对 remove(name, fn) 误用 .find 代替 .findIndex，传无参 remove(name) 彻底规避。
    mind.command?.remove?.('ADD_OUTER_FRAME')
    mind.command?.add?.('ADD_OUTER_FRAME', freeAddOuterFrame)
  }

  mind.on('node_tree_render_end', renderAllOuterFrames)
  mind.on('data_change', renderAllOuterFrames)
  mind.on('mousedown', handleMousedown)
  mind.on('drag', handleDrag)
  mind.on('draw_click', handleDrawClick)
  mind.on('node_click', wrappedClearActive)
  mind.keyCommand?.addShortcut?.('Del|Backspace', removeActiveOuterFrame)

  if (Array.isArray(outerFrame.outerFrameElList) && outerFrame.outerFrameElList.length > 0) {
    renderAllOuterFrames()
  }

  const removeNodesOuterFrames = (targets: readonly MindmapOuterFrameNodeLike[]): boolean => {
    if (options.isReadonly() || !Array.isArray(targets) || targets.length === 0) return false
    const groupIdsToRemove = new Set<string>()
    const legacyNodes = new Set<MindmapOuterFrameNodeLike>()
    for (const target of targets) {
      const frames = readNodeOuterFrames(target)
      for (const frame of frames) {
        if (typeof frame.groupId === 'string' && frame.groupId) groupIdsToRemove.add(frame.groupId)
        else legacyNodes.add(target)
      }
    }
    if (groupIdsToRemove.size === 0 && legacyNodes.size === 0) return false

    const affectedNodes = new Set<MindmapOuterFrameNodeLike>(legacyNodes)
    const treeRoot = mind.renderer?.root ?? null
    for (const target of targets) {
      for (const member of collectOuterFrameGroupNodes(target, treeRoot)) {
        affectedNodes.add(member)
      }
    }
    const allNodes = Array.from(affectedNodes)
    if (allNodes.length === 0) return false

    commitNodePatchesAtomically(
      mind,
      allNodes,
      child => {
        const remaining = readNodeOuterFrames(child).filter(frame => {
          if (typeof frame.groupId === 'string' && frame.groupId) {
            return !groupIdsToRemove.has(frame.groupId)
          }
          return !legacyNodes.has(child)
        })
        return encodeNodeOuterFramesPatch(remaining)
      },
      { suppressReRender: false },
    )
    mind.emit?.('outer_frame_delete')
    mind.render?.()
    return true
  }

  return {
    selectNodeOuterFrame(target) {
      if (options.isReadonly() || !target || !nodeHasOuterFrame(target)) return false
      // 倒序查找：优先命中面积最小（最内层/顶层）的所属外框。
      for (let i = renderedFrames.length - 1; i >= 0; i--) {
        const entry = renderedFrames[i]
        if (entry.group.nodes.includes(target)) {
          activateOuterFrame(entry.el, entry.anchor, [0, 0], entry.textNode)
          return true
        }
      }
      return false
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
      const currentStyle = readAnchorStyle(active.node, active.range)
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
      mind.off('node_tree_render_end', renderAllOuterFrames)
      mind.off('data_change', renderAllOuterFrames)
      mind.off('mousedown', handleMousedown)
      mind.off('drag', handleDrag)
      mind.off('draw_click', handleDrawClick)
      mind.off('node_click', wrappedClearActive)
      mind.keyCommand?.removeShortcut?.('Del|Backspace', removeActiveOuterFrame)

      if (origAddOuterFrame) {
        mind.command?.remove?.('ADD_OUTER_FRAME')
        mind.command?.add?.('ADD_OUTER_FRAME', origAddOuterFrame)
      }

      outerFrame.renderOuterFrames = origRenderOuterFrames
      outerFrame.addOuterFrame = origAddOuterFrame
      outerFrame.setActiveOuterFrame = origSetActive
      outerFrame.clearActiveOuterFrame = origClearActive
      outerFrame.renderText = origRenderText
      outerFrame.updateActiveOuterFrame = origUpdateActive
      outerFrame.updateOuterFrameStyle = origUpdateStyle
      outerFrame.removeActiveOuterFrame = origRemoveActive
      outerFrame.showEditTextBox = origShowEditTextBox
      outerFrame.getNodeRangeFirstNode = origGetNodeRangeFirstNode
      outerFrame.getRangeNodeList = origGetRangeNodeList
      outerFrame.getStyle = origGetStyle
      outerFrame.getText = origGetText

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
