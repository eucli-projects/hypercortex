import * as React from 'react'

import type { VaultScope } from '../../core'
import { triggerUrlDownload, type DownloadsService } from '../../downloads'
import type { AssetsService, ClipboardGateway } from '../../gateway/types'
import type { HyperCortexNoteResourceRef } from '../../noteSchema'
import { ContextMenu } from '../../ui/ContextMenu'
import { useColorPreset } from '../../ui/colorPresetContext'
import { useImageViewerController } from '../../ui/preview/useImageViewerController'
import { areMindmapDataEquivalent, parseMindmapForRender, serializeMindmap, type MindmapNode } from './mindmapContent'
import { attachMindmapClipboard, type MindmapClipboardController } from './mindmapClipboard'
import { attachMindmapDragAndSelectPolicy } from './mindmapCanvasDrag'
import {
  buildMindmapNodeContextMenuItems,
  buildMindmapOuterFrameContextMenuItems,
  isShortRightClick,
  type Point2D,
} from './mindmapContextMenu'
import { MindMap } from './mindmapEngine'
import { attachMindmapGridNavigation, type MindmapGridNavController } from './mindmapGridNavigation'
import { MindmapMediaDialogs, type MindmapVideoPreview } from './MindmapMediaDialogs'
import { createMindmapAssetResolver, type MindmapAssetResolver } from './mindmapNodeAssets'
import { buildMindmapNodeContent } from './mindmapNodeRefs'
import {
  attachMindmapOuterFrame,
  nodeHasOuterFrame,
  type MindmapOuterFrameController,
  type MindmapOuterFrameNodeLike,
} from './mindmapOuterFrame'
import {
  bindMindmapNodeInteractions,
  cancelPendingMindmapTimers,
  createMindmapRichNodeController,
  type MindmapRichNodeController,
  type MindmapRichNodeLike,
} from './mindmapRichNodeLifecycle'
import {
  resolveMindmapDeclaredShortcutCommand,
  shouldEnableMindmapLibraryShortcut,
  stripOverriddenMindmapShortcuts,
} from './mindmapShortcuts'
import { attachMindmapSmoothPan, type MindmapSmoothPanController } from './mindmapSmoothPan'
import { attachMindmapSmoothZoom, type MindmapSmoothZoomController } from './mindmapSmoothZoom'
import { useCustomMindmapSkins } from './customMindmapSkinsContext'
import { buildMindmapSurfacePalette, mindmapRainbowColors, mindmapThemeConfig } from './mindmapTheme'
import {
  applyMindmapViewport,
  areMindmapViewportsEquivalent,
  buildMindmapInitialViewData,
  captureMindmapViewport,
  type MindmapViewportSnapshot,
} from './mindmapViewport'
import { MindmapFloatingToolbar, type MindmapExportFormat } from './toolbar'

export type MindmapCanvasProps = {
  content: string
  readonly: boolean
  layout: string
  theme: string
  rainbowLines?: boolean
  scale: number
  visible?: boolean
  shortcuts?: Record<string, string>
  viewport?: MindmapViewportSnapshot | null
  onViewportChange?: (snapshot: MindmapViewportSnapshot) => void
  assets?: AssetsService
  clipboard?: ClipboardGateway
  scope?: VaultScope
  onContentChange?: (next: string) => void
  onOpenRef?: (noteId: string, faceId?: string) => void
  resolveRefTitle?: (noteId: string) => string
  onUploadFiles?: (files: File[]) => Promise<HyperCortexNoteResourceRef[]>
  onResourcesAdded?: (resources: HyperCortexNoteResourceRef[]) => void
  onPlayingChange?: (playing: boolean) => void
  onToast?: (message: string) => Promise<void> | void
  onDownloadFile?: (url: string, fileName: string) => void
  downloads?: DownloadsService
  onSelectLayout?: (layout: string) => void
  onSelectTheme?: (theme: string) => void
  onToggleRainbowLines?: (next: boolean) => void
  /** 自定义最小画布高度（Diff/小窗嵌套场景可低于默认 520px）。 */
  minHeight?: number
  /** 隐藏悬浮工具条上的导出按钮（用于只读差异对照视图）。 */
  hideExport?: boolean
}

type MindmapContextMenuState =
  | {
      kind: 'node'
      x: number
      y: number
      isRoot: boolean
      hasChildren: boolean
      expanded: boolean
      hasOuterFrame: boolean
      node: MindmapRichNodeLike
      selectedNodes: MindmapRichNodeLike[]
    }
  | {
      kind: 'outerFrame'
      x: number
      y: number
      hasText: boolean
      dashed: boolean
      strokeColor: string
    }

const MIN_SCALE = 0.2
const MAX_SCALE = 4
const CANVAS_MIN_HEIGHT = 520

let nextCanvasInstanceId = 1

/**
 * 思维导图面画布：内嵌导图库实例，并在画布内提供悬浮工具条、节点右键菜单与媒体预览弹窗。
 * 阅读态与编辑态统一按节点渲染笔记引用与附件占位符（图片、视频、音频、文档徽标）；
 * 编辑态仅将当前进入行内文本编辑的单个节点退回原始文本，退出后自动恢复富渲染。
 */
export function MindmapCanvas(props: MindmapCanvasProps): React.ReactNode {
  const colorPreset = useColorPreset()
  const colorPresetRef = React.useRef(colorPreset)
  colorPresetRef.current = colorPreset
  const { customSkins } = useCustomMindmapSkins()
  const customSkinsRef = React.useRef(customSkins)
  customSkinsRef.current = customSkins
  const surfacePalette = React.useMemo(
    () => buildMindmapSurfacePalette(props.theme, colorPreset, customSkins),
    [colorPreset, customSkins, props.theme],
  )
  const containerRef = React.useRef<HTMLDivElement>(null)
  const mindRef = React.useRef<MindMap | null>(null)
  const assetResolverRef = React.useRef<MindmapAssetResolver | null>(null)
  const richNodesRef = React.useRef<MindmapRichNodeController | null>(null)
  const gridNavRef = React.useRef<MindmapGridNavController | null>(null)
  const outerFrameRef = React.useRef<MindmapOuterFrameController | null>(null)
  const smoothPanRef = React.useRef<MindmapSmoothPanController | null>(null)
  const smoothZoomRef = React.useRef<MindmapSmoothZoomController | null>(null)
  const clipboardControllerRef = React.useRef<MindmapClipboardController | null>(null)
  const syncCanvasSizeRef = React.useRef<(() => boolean) | null>(null)
  const instanceIdRef = React.useRef(0)
  if (instanceIdRef.current === 0) instanceIdRef.current = nextCanvasInstanceId++
  const lastCommittedViewportRef = React.useRef<MindmapViewportSnapshot | null>(props.viewport ?? null)
  const lastAppliedViewportRef = React.useRef<MindmapViewportSnapshot | null>(props.viewport ?? null)
  const userMovedViewportRef = React.useRef(false)
  const applyingExternalViewportRef = React.useRef(false)
  const lastSentRef = React.useRef('')
  // 外部 setData 后的语义基线：用于识别导图引擎延迟 100ms 发出的水合回声，避免无改动标脏。
  const pendingSyncBaselineRef = React.useRef<MindmapNode | null>(null)
  const propsRef = React.useRef(props)
  propsRef.current = props
  const [viewScale, setViewScale] = React.useState(() => props.viewport?.scale ?? props.scale)
  const [activeNodeCount, setActiveNodeCount] = React.useState(0)
  const [canUndo, setCanUndo] = React.useState(false)
  const [canRedo, setCanRedo] = React.useState(false)
  const [videoPreview, setVideoPreview] = React.useState<MindmapVideoPreview | null>(null)
  const lastActiveUidRef = React.useRef('')
  const rightDownPosRef = React.useRef<Point2D | null>(null)
  const [contextMenu, setContextMenu] = React.useState<MindmapContextMenuState | null>(null)
  const contextMenuOpen = Boolean(contextMenu) && !props.readonly && props.visible !== false
  const contextMenuOpenRef = React.useRef(contextMenuOpen)
  contextMenuOpenRef.current = contextMenuOpen

  const toastCb = React.useCallback((message: string) => propsRef.current.onToast?.(message), [])
  const imageViewer = useImageViewerController({ toast: toastCb })
  const openImageViewerRef = React.useRef(imageViewer.controller.actions.openImageViewer)
  openImageViewerRef.current = imageViewer.controller.actions.openImageViewer

  const closeContextMenu = React.useCallback(() => {
    setContextMenu(null)
  }, [])

  const prevDisplayRef = React.useRef({
    layout: props.layout,
    theme: props.theme,
    colorPresetId: colorPreset.id,
    customSkins,
    rainbowLines: props.rainbowLines ?? true,
    scale: props.scale,
  })

  React.useEffect(() => {
    const el = containerRef.current
    if (!el) return
    let mind: MindMap | null = null
    let observer: ResizeObserver | null = null
    let detachRichNodes: (() => void) | null = null
    let detachDragPolicy: (() => void) | null = null
    let disposed = false
    let didDragCanvas = false
    let hadInitialViewport = false
    let lastSyncedWidth = 0
    let lastSyncedHeight = 0
    const instanceId = instanceIdRef.current

    const readContainerSize = (): { width: number; height: number } => {
      const rect = el.getBoundingClientRect()
      const width = rect.width > 0 ? rect.width : el.clientWidth
      const height = rect.height > 0 ? rect.height : el.clientHeight
      return { width, height }
    }

    const syncCanvasSize = (): boolean => {
      if (!mind || disposed) return false
      const { width, height } = readContainerSize()
      if (width <= 0 || height <= 0) return false
      if (Math.abs(width - lastSyncedWidth) < 0.5 && Math.abs(height - lastSyncedHeight) < 0.5) {
        return false
      }
      lastSyncedWidth = width
      lastSyncedHeight = height
      try {
        mind.resize?.()
      } catch {
        /* 容器尺寸同步失败忽略 */
      }
      return true
    }
    syncCanvasSizeRef.current = syncCanvasSize

    const commitViewport = () => {
      if (!mind) return
      const snapshot = captureMindmapViewport(mind, instanceId)
      if (!snapshot || areMindmapViewportsEquivalent(snapshot, lastCommittedViewportRef.current)) return
      lastCommittedViewportRef.current = snapshot
      propsRef.current.onViewportChange?.(snapshot)
    }

    const richNodes = createMindmapRichNodeController()
    richNodesRef.current = richNodes

    const disposeInteractions = bindMindmapNodeInteractions(el, {
      isReadonly: () => propsRef.current.readonly,
      onOpenRef: (noteId, faceId) => propsRef.current.onOpenRef?.(noteId, faceId),
      onOpenImage: (rootEl, imgEl) => openImageViewerRef.current(rootEl, imgEl),
      onOpenVideo: video => setVideoPreview(video),
      onPlayingChange: playing => propsRef.current.onPlayingChange?.(playing),
    })

    const assetResolver = createMindmapAssetResolver({
      assets: propsRef.current.assets,
      scope: propsRef.current.scope,
      onResolved: () => {
        try {
          richNodes.refreshRichNodes()
        } catch {
          /* 资源就绪重绘失败忽略 */
        }
      },
    })
    assetResolverRef.current = assetResolver

    const handleBlankDblclick = () => {
      const current = mindRef.current
      if (!current || propsRef.current.readonly) return
      const uid = lastActiveUidRef.current
      const anchor = (uid ? current.renderer?.findNodeByUid?.(uid) : null) || current.renderer?.root || null
      if (!anchor) return
      current.execCommand('INSERT_CHILD_NODE', true, [anchor])
    }

    const handleRightMousedown = (event: MouseEvent) => {
      if (event.button === 2) {
        rightDownPosRef.current = { x: event.clientX, y: event.clientY }
      }
    }

    const handleDeclaredShortcut = (event: KeyboardEvent) => {
      const current = mindRef.current
      if (!current) return
      const command = resolveMindmapDeclaredShortcutCommand(event, propsRef.current.shortcuts, {
        readonly: propsRef.current.readonly,
        visible: propsRef.current.visible,
        contextMenuOpen: contextMenuOpenRef.current,
        isTextEditing: Boolean(
          current.renderer?.textEdit?.isShowTextEdit?.() || outerFrameRef.current?.isTextEditing(),
        ),
        containerEl: el,
        editNodeClassList: current.editNodeClassList,
      })
      if (!command) return
      event.preventDefault()
      event.stopPropagation()
      current.execCommand(command)
    }

    const init = () => {
      if (mind || el.clientWidth <= 0 || el.clientHeight <= 0) return
      const initial = propsRef.current
      const readonly = initial.readonly
      const initialViewport = initial.viewport ?? null
      const initialViewData = initialViewport
        ? buildMindmapInitialViewData(initialViewport, el.clientWidth, el.clientHeight)
        : undefined
      try {
        mind = new MindMap({
          el,
          data: parseMindmapForRender(initial.content),
          viewData: initialViewData,
          readonly,
          // 必须保持 isShowCreateChildBtnIcon 为默认 true：simple-mind-map 仅在首个节点构造时
          // 往全局 MindMapNode.prototype 混入 removeQuickCreateChildBtn 等方法；若首个只读实例传入 false，
          // 随后切到编辑态刷新数据会抛出 this.removeQuickCreateChildBtn is not a function。
          // 只读态改由容器级样式隐藏加号按钮 + customQuickCreateChildBtnClick 空实现双重兜底。
          customQuickCreateChildBtnClick: readonly ? () => {} : null,
          // 关闭构造期延迟入栈，改为绑定 data_change 前同步写入初始历史，
          // 既保证首次编辑即可撤销，又彻底避免初始化 100ms 后误发 data_change。
          addHistoryOnInit: false,
          layout: initial.layout,
          theme: 'default',
          themeConfig: mindmapThemeConfig(initial.theme, colorPresetRef.current, customSkinsRef.current),
          rainbowLinesConfig: (() => {
            const colors = mindmapRainbowColors(initial.theme, customSkinsRef.current)
            return colors ? { open: initial.rainbowLines ?? true, colorsList: [...colors] } : { open: initial.rainbowLines ?? true }
          })(),
          outerFramePaddingX: 10,
          outerFramePaddingY: 10,
          mousewheelAction: 'zoom',
          mousewheelZoomActionReverse: true,
          // 接管滚轮缩放：改为帧率无关的连续顺滑缩放，并同步维护拖拽锚点防止边拖边滚乱跳。
          customHandleMousewheel: (event: WheelEvent) => {
            smoothPanRef.current?.cancel()
            smoothZoomRef.current?.handleWheel(event)
          },
          // 阅读态与编辑态统一由左键拖动画布（编辑态左键拖非根节点仍走节点拖拽），
          // 同时经 attachMindmapDragAndSelectPolicy 保留右键拖动画布并把框选严格收敛到 Ctrl+左键。
          useLeftKeySelectionRightKeyDrag: false,
          // 禁用导图库自带的 navigator.clipboard.read 读取，彻底避免桌面端 WebView2 权限弹窗；
          // 复制、剪切、粘贴统一由 attachMindmapClipboard 通过标准 paste 事件与原生剪贴板承接。
          disabledClipboard: true,
          // 键盘快捷键作用域统一交由 customCheckEnableShortcut 守卫（编辑态放行全部快捷键，阅读态仅放行方向键浏览），
          // 不因鼠标移出画布而让方向键失效，同时规避隐藏页签、弹窗遮罩与阅读态误触发编辑命令。
          enableShortcutOnlyWhenMouseInSvg: false,
          customCheckEnableShortcut: (event: KeyboardEvent) =>
            shouldEnableMindmapLibraryShortcut(event, {
              readonly: propsRef.current.readonly,
              visible: propsRef.current.visible,
              contextMenuOpen: contextMenuOpenRef.current,
              containerEl: el,
              editNodeClassList: mindRef.current?.editNodeClassList,
            }),
          isUseCustomNodeContent: true,
          customCreateNodeContent: (node: MindmapRichNodeLike) => {
            if (disposed) return null
            if (!propsRef.current.readonly && richNodes.isNodeEditing(node)) return null
            const nodeColor = typeof node.getStyle === 'function' ? String(node.getStyle('color') || '').trim() : ''
            return buildMindmapNodeContent(
              String(node.getData('text') ?? ''),
              noteId => propsRef.current.resolveRefTitle?.(noteId) || noteId,
              {
                theme: propsRef.current.theme,
                colorPreset: colorPresetRef.current,
                customSkins: customSkinsRef.current,
                interactiveMode: propsRef.current.readonly ? 'read' : 'edit',
                textColor: nodeColor || undefined,
                resolveAsset: (_ref, parsed) => assetResolver.resolve(parsed),
              },
            )
          },
        })
      } catch {
        mind = null
        return
      }
      mindRef.current = mind
      if (readonly) {
        mind.appendCss?.(
          'hc-mindmap-readonly-ui',
          '[data-mindmap-canvas-shell="1"][data-readonly="1"] .smm-quick-create-child-btn { display: none; pointer-events: none; }',
        )
      }
      hadInitialViewport = Boolean(initialViewport)
      lastAppliedViewportRef.current = initialViewport
      lastCommittedViewportRef.current = initialViewport
      userMovedViewportRef.current = false
      detachRichNodes = richNodes.attach(mind, { isReadonly: () => propsRef.current.readonly })
      detachDragPolicy = attachMindmapDragAndSelectPolicy(mind)
      gridNavRef.current = attachMindmapGridNavigation(mind)
      outerFrameRef.current = attachMindmapOuterFrame(mind, {
        containerEl: el,
        isReadonly: () => propsRef.current.readonly,
        isVisible: () => propsRef.current.visible !== false,
        getRightDownPos: () => {
          const pos = rightDownPosRef.current
          rightDownPosRef.current = null
          return pos
        },
        onContextMenu: event => {
          setContextMenu({ kind: 'outerFrame', ...event })
        },
        onDeactivate: () => {
          setContextMenu(prev => (prev?.kind === 'outerFrame' ? null : prev))
        },
      })
      const scheduleAnimationFrame = (cb: FrameRequestCallback) => window.requestAnimationFrame(cb)
      const cancelAnimationFrameById = (id: number) => window.cancelAnimationFrame(id)
      smoothZoomRef.current = attachMindmapSmoothZoom(mind, {
        minScale: MIN_SCALE,
        maxScale: MAX_SCALE,
        scheduleFrame: scheduleAnimationFrame,
        cancelFrame: cancelAnimationFrameById,
        onSettled: () => {
          userMovedViewportRef.current = true
          commitViewport()
        },
      })
      smoothPanRef.current = attachMindmapSmoothPan(mind, {
        scheduleFrame: scheduleAnimationFrame,
        cancelFrame: cancelAnimationFrameById,
        onBeforeStart: () => {
          smoothZoomRef.current?.cancel()
        },
        onSettled: () => {
          userMovedViewportRef.current = true
          commitViewport()
        },
      })
      lastSentRef.current = initial.content
      pendingSyncBaselineRef.current = null
      prevDisplayRef.current = {
        layout: initial.layout,
        theme: initial.theme,
        colorPresetId: colorPresetRef.current.id,
        customSkins: customSkinsRef.current,
        rainbowLines: initial.rainbowLines ?? true,
        scale: initial.scale,
      }

      if (!readonly) {
        stripOverriddenMindmapShortcuts(mind)
        clipboardControllerRef.current = attachMindmapClipboard(mind, {
          isActive: () => !propsRef.current.readonly && propsRef.current.visible !== false && !contextMenuOpenRef.current,
          clipboard: propsRef.current.clipboard,
          onUploadFiles: propsRef.current.onUploadFiles,
          onResourcesAdded: propsRef.current.onResourcesAdded,
          onToast: propsRef.current.onToast,
          resolvePasteTarget: () => {
            const current = mindRef.current
            if (!current) return null
            const activeList = current.renderer?.activeNodeList
            const activeNode = Array.isArray(activeList) && activeList.length > 0 ? activeList[0] : null
            const uid = lastActiveUidRef.current
            return activeNode || (uid ? current.renderer?.findNodeByUid?.(uid) : null) || current.renderer?.root || null
          },
        })
        mind.command?.originAddHistory?.()
      }

      mind.on('data_change', (data: unknown) => {
        if (propsRef.current.readonly) return
        const baseline = pendingSyncBaselineRef.current
        if (baseline) {
          pendingSyncBaselineRef.current = null
          if (data && typeof data === 'object' && areMindmapDataEquivalent(baseline, data as MindmapNode)) {
            return
          }
        }
        const next = serializeMindmap(data)
        lastSentRef.current = next
        propsRef.current.onContentChange?.(next)
      })
      mind.on('back_forward', (index: number, len: number) => {
        setCanUndo(Number(index) > 0)
        setCanRedo(Number(index) < Number(len) - 1)
      })
      mind.on('scale', () => {
        setContextMenu(null)
        const current = (mindRef.current as unknown as { view?: { scale?: number } })?.view?.scale
        if (typeof current === 'number' && Number.isFinite(current)) setViewScale(current)
        if (!applyingExternalViewportRef.current && !smoothZoomRef.current?.isAnimating()) {
          userMovedViewportRef.current = true
          commitViewport()
        }
      })
      mind.on('translate', () => {
        if (
          !applyingExternalViewportRef.current &&
          !didDragCanvas &&
          !smoothZoomRef.current?.isAnimating() &&
          !smoothPanRef.current?.isAnimating()
        ) {
          userMovedViewportRef.current = true
          commitViewport()
        }
      })
      mind.on('drag', () => {
        didDragCanvas = true
        userMovedViewportRef.current = true
      })
      mind.on('mouseup', () => {
        if (!didDragCanvas) return
        didDragCanvas = false
        commitViewport()
      })
      mind.on('node_active', (_node: unknown, activeNodeList: unknown) => {
        const list = Array.isArray(activeNodeList) ? activeNodeList : []
        setActiveNodeCount(list.length)
        const first = list[0] as MindmapRichNodeLike | undefined
        const uid = String(first?.getData?.('uid') ?? '')
        if (uid) lastActiveUidRef.current = uid
      })

      if (!readonly) {
        mind.on('node_contextmenu', (event: MouseEvent, node: MindmapRichNodeLike) => {
          const downPos = rightDownPosRef.current
          rightDownPosRef.current = null
          if (propsRef.current.readonly || propsRef.current.visible === false || !node) return
          if (!isShortRightClick(downPos, { x: event.clientX, y: event.clientY })) return
          const activeList = Array.isArray(mind?.renderer?.activeNodeList)
            ? (mind.renderer.activeNodeList as MindmapRichNodeLike[])
            : []
          const selectedNodes = activeList.length > 1 && activeList.includes(node) ? [...activeList] : [node]
          const nonRootNodes = selectedNodes.filter(item => !item.isRoot)
          const expandableNodes = selectedNodes.filter(item => Array.isArray(item.children) && item.children.length > 0)
          const hasChildren = expandableNodes.length > 0
          const expanded =
            selectedNodes.length > 1
              ? expandableNodes.some(item => item.getData('expand') !== false)
              : node.getData('expand') !== false
          setContextMenu({
            kind: 'node',
            x: event.clientX,
            y: event.clientY,
            isRoot: nonRootNodes.length === 0,
            hasChildren,
            expanded,
            hasOuterFrame: nonRootNodes.some(item => nodeHasOuterFrame(item as MindmapOuterFrameNodeLike)),
            node,
            selectedNodes,
          })
        })
        mind.on('draw_click', () => setContextMenu(null))
        mind.on('before_show_text_edit', () => setContextMenu(null))
        el.addEventListener('dblclick', handleBlankDblclick)
        el.addEventListener('mousedown', handleRightMousedown, true)
        window.addEventListener('keydown', handleDeclaredShortcut, true)
      }

      if (initialViewport) {
        setViewScale(initialViewport.scale)
      } else {
        if (initial.scale !== 1) {
          try {
            applyingExternalViewportRef.current = true
            mind.view.setScale(initial.scale)
          } catch {
            /* 缩放失败不影响渲染 */
          } finally {
            applyingExternalViewportRef.current = false
          }
        }
        setViewScale(initial.scale)
      }

      const initialSize = readContainerSize()
      lastSyncedWidth = initialSize.width
      lastSyncedHeight = initialSize.height
    }

    init()
    observer = new ResizeObserver(() => {
      if (!mind) init()
      else syncCanvasSize()
    })
    observer.observe(el)

    return () => {
      disposed = true
      syncCanvasSizeRef.current = null
      observer?.disconnect()
      smoothPanRef.current?.cancel()
      smoothZoomRef.current?.cancel()
      if (mind) {
        const current = captureMindmapViewport(mind, instanceId)
        const movedFromDefault =
          current !== null &&
          (Math.abs(current.scale - propsRef.current.scale) > 1e-4 ||
            Math.abs(current.x) > 1e-4 ||
            Math.abs(current.y) > 1e-4)
        if (userMovedViewportRef.current || hadInitialViewport || movedFromDefault) {
          commitViewport()
        }
      }
      smoothPanRef.current?.detach()
      smoothPanRef.current = null
      outerFrameRef.current?.detach()
      outerFrameRef.current = null
      gridNavRef.current?.detach()
      gridNavRef.current = null
      smoothZoomRef.current?.detach()
      smoothZoomRef.current = null
      detachDragPolicy?.()
      detachDragPolicy = null
      detachRichNodes?.()
      detachRichNodes = null
      richNodesRef.current = null
      disposeInteractions()
      assetResolver.dispose()
      assetResolverRef.current = null
      clipboardControllerRef.current?.detach()
      clipboardControllerRef.current = null
      el.removeEventListener('dblclick', handleBlankDblclick)
      el.removeEventListener('mousedown', handleRightMousedown, true)
      window.removeEventListener('keydown', handleDeclaredShortcut, true)
      cancelPendingMindmapTimers(mind)
      mind?.destroy?.()
      mindRef.current = null
    }
  }, [])

  React.useEffect(() => {
    const mind = mindRef.current
    if (!mind) return
    if (props.content === lastSentRef.current) return
    const parsed = parseMindmapForRender(props.content)
    lastSentRef.current = props.content
    gridNavRef.current?.clearMemory()
    smoothPanRef.current?.cancel()
    smoothZoomRef.current?.cancel()
    richNodesRef.current?.resetEditingState()
    mind.setData(parsed)
    if (propsRef.current.readonly) {
      pendingSyncBaselineRef.current = null
      return
    }
    const hydrated = mind.getData?.()
    pendingSyncBaselineRef.current = (hydrated && typeof hydrated === 'object' ? hydrated : parsed) as MindmapNode
  }, [props.content])

  // 合并布局、主题、彩虹线条、默认缩放与外部补刷视角同步为单次检查，避免分散监听并保持副作用收敛。
  React.useEffect(() => {
    const mind = mindRef.current
    const prev = prevDisplayRef.current
    const nextRainbow = props.rainbowLines ?? true
    if (mind) {
      if (props.layout !== prev.layout) {
        gridNavRef.current?.clearMemory()
        mind.setLayout(props.layout)
      }
      if (props.theme !== prev.theme || colorPreset.id !== prev.colorPresetId || customSkins !== prev.customSkins) {
        const nextColors = mindmapRainbowColors(props.theme, customSkins)
        if (mind.opt) {
          mind.opt.rainbowLinesConfig = nextColors
            ? { open: nextRainbow, colorsList: [...nextColors] }
            : { open: nextRainbow }
        }
        mind.setThemeConfig(mindmapThemeConfig(props.theme, colorPreset, customSkins))
        richNodesRef.current?.refreshRichNodes()
      }
      if (nextRainbow !== prev.rainbowLines) {
        const nextColors = mindmapRainbowColors(props.theme, customSkins)
        mind.rainbowLines?.updateRainLinesConfig?.(
          nextColors ? { open: nextRainbow, colorsList: [...nextColors] } : { open: nextRainbow },
        )
      }
      if (props.scale !== prev.scale) {
        smoothPanRef.current?.cancel()
        smoothZoomRef.current?.cancel()
        try {
          mind.view.setScale(props.scale)
        } catch {
          /* 缩放失败不影响渲染 */
        }
      }
      if (
        props.viewport &&
        props.viewport !== lastAppliedViewportRef.current &&
        props.viewport.sourceId !== instanceIdRef.current &&
        !userMovedViewportRef.current
      ) {
        smoothPanRef.current?.cancel()
        smoothZoomRef.current?.cancel()
        applyingExternalViewportRef.current = true
        try {
          const appliedScale = applyMindmapViewport(mind, props.viewport)
          lastAppliedViewportRef.current = props.viewport
          lastCommittedViewportRef.current = props.viewport
          setViewScale(appliedScale)
        } finally {
          applyingExternalViewportRef.current = false
        }
      }
    }
    if (props.scale !== prev.scale) setViewScale(props.scale)
    prevDisplayRef.current = {
      layout: props.layout,
      theme: props.theme,
      colorPresetId: colorPreset.id,
      customSkins,
      rainbowLines: nextRainbow,
      scale: props.scale,
    }
  }, [colorPreset, customSkins, props.layout, props.theme, props.rainbowLines, props.scale, props.viewport])

  React.useEffect(() => {
    if (!props.visible) {
      setContextMenu(null)
      return
    }
    const mind = mindRef.current
    if (!mind) return
    const frame = window.requestAnimationFrame(() => {
      const resized = syncCanvasSizeRef.current?.() ?? false
      if (resized) return
      try {
        mind.render?.()
      } catch {
        /* 重渲染失败忽略 */
      }
    })
    return () => window.cancelAnimationFrame(frame)
  }, [props.visible])

  const applyScale = React.useCallback((next: number) => {
    const clamped = Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.round(next * 10) / 10))
    smoothPanRef.current?.cancel()
    smoothZoomRef.current?.cancel()
    try {
      mindRef.current?.view.setScale(clamped)
    } catch {
      /* 缩放失败不影响渲染 */
    }
    setViewScale(clamped)
  }, [])

  const handleAddChild = React.useCallback(() => {
    mindRef.current?.execCommand('INSERT_CHILD_NODE')
  }, [])

  const handleUndo = React.useCallback(() => {
    mindRef.current?.execCommand('BACK')
  }, [])

  const handleRedo = React.useCallback(() => {
    mindRef.current?.execCommand('FORWARD')
  }, [])

  const handleFitView = React.useCallback(() => {
    smoothPanRef.current?.cancel()
    smoothZoomRef.current?.cancel()
    try {
      mindRef.current?.view.fit()
    } catch {
      /* 适配失败忽略 */
    }
  }, [])

  const handleCenterRoot = React.useCallback(() => {
    smoothZoomRef.current?.cancel()
    try {
      mindRef.current?.renderer.setRootNodeCenter?.()
    } catch {
      /* 居中失败忽略 */
    }
  }, [])

  const handleExport = React.useCallback((format: MindmapExportFormat) => {
    const current = mindRef.current
    if (!current?.export) return
    const rootText = String(current.renderer?.root?.getData?.('text') ?? '').trim()
    const fileName = (rootText || '思维导图').replace(/[\\/:*?"<>|\r\n]+/g, ' ').trim().slice(0, 60) || '思维导图'
    void current
      .export(format, false, fileName)
      .then(result => {
        const exportedUrl = typeof result === 'string' ? result : ''
        if (!exportedUrl) throw new Error('未生成导出内容')
        const fullFileName = `${fileName}.${format}`
        if (propsRef.current.onDownloadFile) {
          propsRef.current.onDownloadFile(exportedUrl, fullFileName)
        } else {
          triggerUrlDownload({ url: exportedUrl, fileName: fullFileName })
        }
      })
      .catch(err => {
        void propsRef.current.onToast?.(`导图导出失败：${String(err?.message || err || '未知错误')}`)
      })
  }, [])

  const contextMenuItems = React.useMemo(() => {
    if (!contextMenu) return []
    if (contextMenu.kind === 'outerFrame') {
      return buildMindmapOuterFrameContextMenuItems({
        hasText: contextMenu.hasText,
        dashed: contextMenu.dashed,
        strokeColor: contextMenu.strokeColor,
        onEditTitle: () => {
          if (propsRef.current.readonly) return
          outerFrameRef.current?.editActiveOuterFrameText()
        },
        onClearTitle: () => {
          if (propsRef.current.readonly) return
          outerFrameRef.current?.clearActiveOuterFrameText()
        },
        onToggleDashed: () => {
          if (propsRef.current.readonly) return
          outerFrameRef.current?.toggleActiveOuterFrameDashed()
        },
        onSelectColor: preset => {
          if (propsRef.current.readonly) return
          outerFrameRef.current?.applyActiveOuterFrameColor(preset)
        },
        onRemoveOuterFrame: () => {
          if (propsRef.current.readonly) return
          outerFrameRef.current?.removeActiveOuterFrame()
        },
      })
    }
    const target = contextMenu.node
    const selectedNodes = contextMenu.selectedNodes
    const nonRootNodes = selectedNodes.filter(item => !item.isRoot)
    const isMulti = selectedNodes.length > 1
    const expanded = contextMenu.expanded
    const hasChildren = contextMenu.hasChildren
    return buildMindmapNodeContextMenuItems({
      isRoot: contextMenu.isRoot,
      hasChildren,
      expanded,
      selectedCount: selectedNodes.length,
      hasOuterFrame: contextMenu.hasOuterFrame,
      onEditNode: () => {
        if (!target || isMulti || propsRef.current.readonly) return
        richNodesRef.current?.editNode(target)
      },
      onInsertChild: () => {
        if (selectedNodes.length === 0 || propsRef.current.readonly) return
        mindRef.current?.execCommand('INSERT_CHILD_NODE', !isMulti, selectedNodes)
      },
      onInsertSibling: () => {
        if (nonRootNodes.length === 0 || propsRef.current.readonly) return
        mindRef.current?.execCommand('INSERT_NODE', !isMulti, nonRootNodes)
      },
      onToggleExpand: () => {
        if (!hasChildren || propsRef.current.readonly) return
        const expandable = selectedNodes.filter(item => Array.isArray(item.children) && item.children.length > 0)
        for (const item of expandable) {
          mindRef.current?.execCommand('SET_NODE_EXPAND', item, !expanded)
        }
      },
      onCopy: () => {
        if (!target || propsRef.current.readonly) return
        clipboardControllerRef.current?.copy()
      },
      onCut: () => {
        if (nonRootNodes.length === 0 || propsRef.current.readonly) return
        clipboardControllerRef.current?.cut()
      },
      onPaste: () => {
        if (!target || propsRef.current.readonly) return
        void clipboardControllerRef.current?.pasteFromMenu(target)
      },
      onAddGeneralization: () => {
        if (nonRootNodes.length === 0 || propsRef.current.readonly) return
        mindRef.current?.execCommand('ADD_GENERALIZATION')
      },
      onAddAssociativeLine: () => {
        if (!target || isMulti || propsRef.current.readonly) return
        mindRef.current?.associativeLine?.createLine?.(target)
      },
      onAddOuterFrame: () => {
        if (nonRootNodes.length === 0 || propsRef.current.readonly) return
        mindRef.current?.execCommand('ADD_OUTER_FRAME', nonRootNodes)
      },
      onSelectOuterFrame: () => {
        if (!target || target.isRoot || isMulti || propsRef.current.readonly) return
        outerFrameRef.current?.selectNodeOuterFrame(target as MindmapOuterFrameNodeLike)
      },
      onRemoveOuterFrame: () => {
        if (nonRootNodes.length === 0 || propsRef.current.readonly) return
        outerFrameRef.current?.removeNodesOuterFrames(nonRootNodes as MindmapOuterFrameNodeLike[])
      },
      onRemoveNode: () => {
        if (nonRootNodes.length === 0 || propsRef.current.readonly) return
        mindRef.current?.execCommand('REMOVE_NODE', nonRootNodes)
      },
      onRemoveCurrentNode: () => {
        if (nonRootNodes.length === 0 || propsRef.current.readonly) return
        mindRef.current?.execCommand('REMOVE_CURRENT_NODE', nonRootNodes)
      },
    })
  }, [contextMenu])

  return (
    <div
      data-mindmap-canvas-shell="1"
      data-readonly={props.readonly ? '1' : '0'}
      data-skin={surfacePalette.skinId}
      data-color-preset={surfacePalette.presetId}
      style={{ position: 'relative', width: '100%', height: '100%', minHeight: props.minHeight ?? CANVAS_MIN_HEIGHT, backgroundColor: surfacePalette.canvasBg }}
    >
      <div
        ref={containerRef}
        tabIndex={-1}
        style={{ position: 'absolute', inset: 0, overflow: 'hidden', outline: 'none', cursor: props.readonly ? 'grab' : undefined }}
      />
      <div style={{ position: 'absolute', top: 8, right: 8, zIndex: 2 }}>
        <MindmapFloatingToolbar
          scale={viewScale}
          onZoomIn={() => applyScale(viewScale + 0.1)}
          onZoomOut={() => applyScale(viewScale - 0.1)}
          onResetZoom={() => applyScale(1)}
          onFitView={handleFitView}
          onCenterRoot={handleCenterRoot}
          onAddChild={props.readonly ? undefined : handleAddChild}
          addChildDisabled={activeNodeCount === 0}
          onUndo={props.readonly ? undefined : handleUndo}
          onRedo={props.readonly ? undefined : handleRedo}
          canUndo={canUndo}
          canRedo={canRedo}
          layout={props.layout}
          theme={props.theme}
          rainbowLines={props.rainbowLines ?? true}
          onSelectLayout={props.onSelectLayout}
          onSelectTheme={props.onSelectTheme}
          onToggleRainbowLines={props.onToggleRainbowLines}
          onExport={props.hideExport ? undefined : handleExport}
        />
      </div>
      {!props.readonly ? (
        <ContextMenu
          open={contextMenuOpen}
          x={contextMenu?.x ?? 0}
          y={contextMenu?.y ?? 0}
          items={contextMenuItems}
          onClose={closeContextMenu}
          disableRestoreFocus
        />
      ) : null}
      <MindmapMediaDialogs
        imageOpen={imageViewer.modal === 'image'}
        imageController={imageViewer.controller}
        imageViewer={imageViewer.imageViewer}
        video={videoPreview}
        onCloseVideo={() => setVideoPreview(null)}
        onPlayingChange={props.onPlayingChange}
        downloads={props.downloads}
      />
    </div>
  )
}
