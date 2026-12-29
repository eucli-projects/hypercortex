import type { MindMap } from './mindmapEngine'
import { nodeTextHasRef } from './mindmapNodeRefs'

export type MindmapRichNodeLike = {
  uid?: string
  isRoot?: boolean
  children?: MindmapRichNodeLike[]
  getData: (key: string) => unknown
  getStyle?: (prop: string, root?: boolean) => string
  isUseCustomNodeContent?: () => boolean
  reRender?: (recreateTypes?: string[], opt?: Record<string, unknown>) => boolean
}

type TextEditShowParams = {
  node: MindmapRichNodeLike
  e?: Event | null
  isInserting?: boolean
  isFromKeyDown?: boolean
  isFromScale?: boolean
}

type TextEditLike = {
  isShowTextEdit?: () => boolean
  getCurrentEditNode?: () => MindmapRichNodeLike | null
  show?: (params: TextEditShowParams) => Promise<void> | void
  hideEditTextBox?: () => void
  updateTextEditNode?: () => void
}

type MindmapTimerHandle = number | ReturnType<typeof setTimeout>

type MindMapRichHost = Pick<MindMap, 'on' | 'off' | 'render' | 'reRender'> & {
  renderer?: {
    root?: MindmapRichNodeLike | null
    isRendering?: boolean
    findNodeByUid?: (uid: string) => MindmapRichNodeLike | null
    renderTimer?: MindmapTimerHandle | null
    emitNodeActiveEventTimer?: MindmapTimerHandle | null
    textEdit?: TextEditLike
  }
}

/**
 * 清理 simple-mind-map 挂起的内部渲染定时器：
 * 库自身 destroy() 会将 this.el 置空但未取消 renderer.renderTimer，快速切换阅读/编辑态时
 * 残余 0ms 回调会再次构造自定义节点并触发 measureCustomNodeContentSize 空指针异常。
 */
export function cancelPendingMindmapTimers(mind: MindMapRichHost | null | undefined): void {
  const renderer = mind?.renderer
  if (!renderer) return
  if (renderer.renderTimer != null) {
    window.clearTimeout(renderer.renderTimer as number)
    renderer.renderTimer = null
  }
  if (renderer.emitNodeActiveEventTimer != null) {
    window.clearTimeout(renderer.emitNodeActiveEventTimer as number)
    renderer.emitNodeActiveEventTimer = null
  }
}

export type MindmapRichNodeController = {
  /** 当前节点是否正处于行内文本编辑态（仅该节点退回原始文本，其余节点保持富渲染）。 */
  isNodeEditing: (node: MindmapRichNodeLike | null | undefined) => boolean
  /** 绑定到导图实例：拦截自定义节点进入/退出文本编辑的生命周期。返回解绑函数。 */
  attach: (mind: MindMapRichHost, options: { isReadonly: () => boolean }) => () => void
  /** 原地刷新非编辑中的占位符节点（不丢选中态，不打断正在编辑的节点）。 */
  refreshRichNodes: () => void
  /** 主动打开指定节点的行内文本编辑框（如右键「编辑节点」）。 */
  editNode: (node: MindmapRichNodeLike) => void
  /** 外部重置整棵树数据时清空残留编辑标记。 */
  resetEditingState: () => void
}

function getNodeUid(node: MindmapRichNodeLike | null | undefined): string {
  if (!node) return ''
  return String(node.getData?.('uid') ?? node.uid ?? '')
}

function reRenderSingleNode(mind: MindMapRichHost, node: MindmapRichNodeLike | null | undefined): void {
  if (!node || typeof node.reRender !== 'function') return
  const sizeChanged = Boolean(node.reRender())
  if (sizeChanged) {
    mind.render?.()
  }
}

function waitNextRender(mind: MindMapRichHost): Promise<void> {
  if (typeof mind.render !== 'function') return Promise.resolve()
  return new Promise<void>(resolve => {
    mind.render(() => resolve())
  })
}

function collectTreeNodes(root: MindmapRichNodeLike | null | undefined): MindmapRichNodeLike[] {
  if (!root) return []
  const result: MindmapRichNodeLike[] = []
  const stack: MindmapRichNodeLike[] = [root]
  while (stack.length > 0) {
    const current = stack.pop()!
    result.push(current)
    const children = current.children
    if (Array.isArray(children)) {
      for (let i = children.length - 1; i >= 0; i--) {
        const child = children[i]
        if (child && typeof child === 'object') stack.push(child)
      }
    }
  }
  return result
}

/**
 * 思维导图逐节点富渲染与行内编辑协同控制器：
 * - 非编辑态节点始终按富内容渲染（图片/视频/音频/文档/笔记引用）；
 * - 当某个富内容节点进入文本编辑（双击 / F2 / 右键编辑）时，仅该节点临时退回原始文本供原生编辑框编辑；
 * - 结束或取消编辑时立刻将该节点恢复为富内容渲染；
 * - 异步附件就绪或主题切换时原地刷新非编辑态节点，不丢失选中态且同步修正活动编辑框位置。
 */
export function createMindmapRichNodeController(): MindmapRichNodeController {
  let editingNodeUid: string | null = null
  let pendingToken = 0
  let pendingRefreshAfterRender = false
  let attachedMind: MindMapRichHost | null = null

  const isNodeEditing = (node: MindmapRichNodeLike | null | undefined): boolean => {
    if (!editingNodeUid || !node) return false
    const uid = getNodeUid(node)
    return Boolean(uid) && uid === editingNodeUid
  }

  const refreshRichNodes = (): void => {
    const mind = attachedMind
    if (!mind) return
    // 导图正处于异步布局渲染周期中（如 LogicalStructure 的 asyncRun 微任务阶段）时，
    // root 尚未落位或 isRendering 仍为 true；此时若贸然调 mind.reRender() 会被随后的 onRenderEnd 清掉重绘标记。
    // 挂起至 node_tree_render_end 后立刻执行原地刷新即可 100% 消除热缓存资源卡在「加载中…」的竞态。
    const root = mind.renderer?.root
    if (mind.renderer?.isRendering || !root) {
      pendingRefreshAfterRender = true
      return
    }
    pendingRefreshAfterRender = false
    if (typeof root.reRender !== 'function') {
      if (typeof mind.reRender === 'function') mind.reRender()
      else mind.render?.()
      return
    }

    let anySizeChanged = false
    for (const node of collectTreeNodes(root)) {
      if (isNodeEditing(node)) continue
      if (typeof node.reRender !== 'function') continue
      const rawText = String(node.getData?.('text') ?? '')
      if (!node.isUseCustomNodeContent?.() && !nodeTextHasRef(rawText)) continue
      if (node.reRender()) anySizeChanged = true
    }

    if (anySizeChanged) {
      mind.render?.(() => {
        if (mind.renderer?.textEdit?.isShowTextEdit?.()) {
          mind.renderer.textEdit.updateTextEditNode?.()
        }
      })
    }
  }

  return {
    isNodeEditing,

    attach(mind, options) {
      attachedMind = mind
      pendingRefreshAfterRender = false
      const textEdit = mind.renderer?.textEdit
      const originalShow = typeof textEdit?.show === 'function' ? textEdit.show : null

      if (textEdit && originalShow) {
        textEdit.show = async params => {
          const node = params?.node
          if (!node || options.isReadonly()) {
            return await originalShow.call(textEdit, params)
          }

          if (!params.isFromScale && textEdit.isShowTextEdit?.()) {
            const currentEdit = textEdit.getCurrentEditNode?.()
            if (currentEdit && currentEdit !== node) {
              textEdit.hideEditTextBox?.()
            }
          }

          if (!node.isUseCustomNodeContent?.()) {
            return await originalShow.call(textEdit, params)
          }

          const uid = getNodeUid(node)
          if (!uid) return await originalShow.call(textEdit, params)

          editingNodeUid = uid
          const token = ++pendingToken
          const sizeChanged = Boolean(node.reRender?.())
          if (sizeChanged) {
            await waitNextRender(mind)
          }

          if (token !== pendingToken || editingNodeUid !== uid) {
            const staleLive = mind.renderer?.findNodeByUid?.(uid) ?? node
            reRenderSingleNode(mind, staleLive)
            return
          }

          const liveNode = mind.renderer?.findNodeByUid?.(uid) ?? node
          await originalShow.call(textEdit, { ...params, node: liveNode })

          if (token === pendingToken && editingNodeUid === uid && !textEdit.isShowTextEdit?.()) {
            editingNodeUid = null
            reRenderSingleNode(mind, liveNode)
          }
        }
      }

      const handleHideTextEdit = (_editEl: unknown, _activeList: unknown, currentNode?: MindmapRichNodeLike) => {
        const prevUid = editingNodeUid
        editingNodeUid = null
        pendingToken += 1
        const target = currentNode || (prevUid ? mind.renderer?.findNodeByUid?.(prevUid) : null)
        if (target) reRenderSingleNode(mind, target)
      }

      const handleTreeRenderEnd = () => {
        if (!pendingRefreshAfterRender) return
        refreshRichNodes()
      }

      mind.on('hide_text_edit', handleHideTextEdit)
      mind.on('node_tree_render_end', handleTreeRenderEnd)

      return () => {
        mind.off?.('hide_text_edit', handleHideTextEdit)
        mind.off?.('node_tree_render_end', handleTreeRenderEnd)
        if (textEdit && originalShow) {
          textEdit.show = originalShow
        }
        editingNodeUid = null
        pendingToken += 1
        pendingRefreshAfterRender = false
        if (attachedMind === mind) attachedMind = null
      }
    },

    refreshRichNodes,

    editNode(node) {
      const show = attachedMind?.renderer?.textEdit?.show
      if (typeof show === 'function') {
        void show({ node })
      }
    },

    resetEditingState() {
      editingNodeUid = null
      pendingToken += 1
    },
  }
}

export type MindmapNodeInteractionCallbacks = {
  isReadonly: () => boolean
  onOpenRef: (noteId: string, faceId?: string) => void
  onOpenImage: (rootEl: Element, imgEl: HTMLImageElement) => void
  onOpenVideo: (video: { src: string; title: string }) => void
  onPlayingChange: (playing: boolean) => void
}

/**
 * 统一绑定导图画布内的节点媒体与引用交互（阅读态与编辑态共享单一事实源）：
 * - 阅读态：单击链接/图片/视频卡片直接触发跳转或预览；
 * - 编辑态：普通单击透传给导图（选中/双击编辑节点），Ctrl/Cmd+点击触发跳转或预览，
 *   视频卡片上的显式播放按钮与音频控件直接可操作且不触发拖拽或文本编辑。
 */
const DRAG_CLICK_SUPPRESS_PX = 5

export function bindMindmapNodeInteractions(
  el: HTMLElement,
  callbacks: MindmapNodeInteractionCallbacks,
): () => void {
  let leftDownPos: { x: number; y: number } | null = null

  const handleMousedownCapture = (event: MouseEvent) => {
    const target = event.target as HTMLElement | null
    if (target?.closest?.('audio[data-mindmap-asset-audio], [data-mindmap-asset-video-play]')) {
      event.stopPropagation()
      leftDownPos = null
      return
    }
    if (event.button === 0) {
      leftDownPos = { x: event.clientX, y: event.clientY }
    } else {
      leftDownPos = null
    }
  }

  const stopDirectControlPropagation = (event: Event) => {
    const target = event.target as HTMLElement | null
    if (target?.closest?.('audio[data-mindmap-asset-audio], [data-mindmap-asset-video-play]')) {
      event.stopPropagation()
    }
  }

  const handleClick = (event: MouseEvent) => {
    const downPos = leftDownPos
    leftDownPos = null
    const target = event.target as HTMLElement | null
    if (!target) return

    // 阅读态左键拖动画布后松手可能在同一图片/链接上补发 click，位移超阈值时抑制误触预览或跳转。
    if (downPos && Math.hypot(event.clientX - downPos.x, event.clientY - downPos.y) > DRAG_CLICK_SUPPRESS_PX) {
      event.preventDefault()
      event.stopPropagation()
      return
    }

    const playTrigger = target.closest?.('[data-mindmap-asset-video-play]') as HTMLElement | null
    if (playTrigger) {
      event.preventDefault()
      event.stopPropagation()
      playTrigger.blur?.()
      const videoHost = playTrigger.closest?.('[data-mindmap-asset-video]') as HTMLElement | null
      const src = videoHost?.getAttribute('data-mindmap-asset-video') || ''
      const title = videoHost?.getAttribute('data-mindmap-asset-title') || '视频预览'
      if (src) callbacks.onOpenVideo({ src, title })
      return
    }

    const allowDirect = callbacks.isReadonly() || event.ctrlKey || event.metaKey
    if (!allowDirect) return

    const anchor = target.closest?.('a[data-mindmap-ref-note]') as HTMLElement | null
    if (anchor) {
      event.preventDefault()
      event.stopPropagation()
      const noteId = anchor.getAttribute('data-mindmap-ref-note') || ''
      const faceId = anchor.getAttribute('data-mindmap-ref-face') || undefined
      if (noteId) callbacks.onOpenRef(noteId, faceId)
      return
    }

    const img = target.closest?.('img[data-mindmap-asset-image]') as HTMLImageElement | null
    if (img) {
      event.preventDefault()
      event.stopPropagation()
      // 优先以 SVG 画布作为图集根，避开 simple-mind-map 离屏测量缓存 div 里的克隆图片造成重复计数。
      callbacks.onOpenImage(img.closest('svg') || el, img)
      return
    }

    const videoTrigger = target.closest?.('[data-mindmap-asset-video]') as HTMLElement | null
    if (videoTrigger) {
      event.preventDefault()
      event.stopPropagation()
      videoTrigger.blur?.()
      const src = videoTrigger.getAttribute('data-mindmap-asset-video') || ''
      const title = videoTrigger.getAttribute('data-mindmap-asset-title') || '视频预览'
      if (src) callbacks.onOpenVideo({ src, title })
    }
  }

  const handlePlay = (event: Event) => {
    if (event.target instanceof HTMLAudioElement) callbacks.onPlayingChange(true)
  }
  const handlePauseOrEnd = (event: Event) => {
    if (event.target instanceof HTMLAudioElement) callbacks.onPlayingChange(false)
  }

  el.addEventListener('mousedown', handleMousedownCapture, true)
  el.addEventListener('dblclick', stopDirectControlPropagation, true)
  el.addEventListener('click', handleClick, true)
  el.addEventListener('play', handlePlay, true)
  el.addEventListener('pause', handlePauseOrEnd, true)
  el.addEventListener('ended', handlePauseOrEnd, true)

  return () => {
    el.removeEventListener('mousedown', handleMousedownCapture, true)
    el.removeEventListener('dblclick', stopDirectControlPropagation, true)
    el.removeEventListener('click', handleClick, true)
    el.removeEventListener('play', handlePlay, true)
    el.removeEventListener('pause', handlePauseOrEnd, true)
    el.removeEventListener('ended', handlePauseOrEnd, true)
  }
}
