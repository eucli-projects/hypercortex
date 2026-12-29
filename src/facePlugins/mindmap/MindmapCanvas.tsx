import * as React from 'react'

import { buildAssetMarkerBlock } from '../../assetMarker'
import type { VaultScope } from '../../core'
import type { AssetsService } from '../../gateway/types'
import type { HyperCortexNoteResourceRef } from '../../noteSchema'
import { filesFromClipboardData } from '../../services/pastedAssetUpload'
import { ContextMenu } from '../../ui/ContextMenu'
import { useImageViewerController } from '../../ui/preview/useImageViewerController'
import { areMindmapDataEquivalent, parseMindmapForRender, serializeMindmap, type MindmapNode } from './mindmapContent'
import { buildMindmapNodeContextMenuItems, isShortRightClick, type Point2D } from './mindmapContextMenu'
import { MindMap } from './mindmapEngine'
import { MindmapMediaDialogs, type MindmapVideoPreview } from './MindmapMediaDialogs'
import { createMindmapAssetResolver, type MindmapAssetResolver } from './mindmapNodeAssets'
import { buildMindmapNodeContent } from './mindmapNodeRefs'
import { appendAssetMarkersToNodeText } from './mindmapPasteUpload'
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
import { attachMindmapSmoothZoom, type MindmapSmoothZoomController } from './mindmapSmoothZoom'
import { mindmapThemeConfig } from './mindmapTheme'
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
  scope?: VaultScope
  onContentChange?: (next: string) => void
  onOpenRef?: (noteId: string, faceId?: string) => void
  resolveRefTitle?: (noteId: string) => string
  onUploadFiles?: (files: File[]) => Promise<HyperCortexNoteResourceRef[]>
  onResourcesAdded?: (resources: HyperCortexNoteResourceRef[]) => void
  onPlayingChange?: (playing: boolean) => void
  onToast?: (message: string) => Promise<void> | void
  onSelectLayout?: (layout: string) => void
  onSelectTheme?: (theme: string) => void
  onToggleRainbowLines?: (next: boolean) => void
}

type MindmapNodeMenuState = {
  x: number
  y: number
  isRoot: boolean
  hasChildren: boolean
  expanded: boolean
  node: MindmapRichNodeLike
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
  const containerRef = React.useRef<HTMLDivElement>(null)
  const mindRef = React.useRef<MindMap | null>(null)
  const assetResolverRef = React.useRef<MindmapAssetResolver | null>(null)
  const richNodesRef = React.useRef<MindmapRichNodeController | null>(null)
  const smoothZoomRef = React.useRef<MindmapSmoothZoomController | null>(null)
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
  const [nodeMenu, setNodeMenu] = React.useState<MindmapNodeMenuState | null>(null)
  const nodeMenuOpen = Boolean(nodeMenu) && !props.readonly && props.visible !== false
  const nodeMenuOpenRef = React.useRef(nodeMenuOpen)
  nodeMenuOpenRef.current = nodeMenuOpen

  const toastCb = React.useCallback((message: string) => propsRef.current.onToast?.(message), [])
  const imageViewer = useImageViewerController({ toast: toastCb })
  const openImageViewerRef = React.useRef(imageViewer.controller.actions.openImageViewer)
  openImageViewerRef.current = imageViewer.controller.actions.openImageViewer

  const closeNodeMenu = React.useCallback(() => {
    setNodeMenu(null)
  }, [])

  const prevDisplayRef = React.useRef({
    layout: props.layout,
    theme: props.theme,
    rainbowLines: props.rainbowLines ?? true,
    scale: props.scale,
  })

  React.useEffect(() => {
    const el = containerRef.current
    if (!el) return
    let mind: MindMap | null = null
    let observer: ResizeObserver | null = null
    let detachRichNodes: (() => void) | null = null
    let disposed = false
    let didDragCanvas = false
    let hadInitialViewport = false
    const instanceId = instanceIdRef.current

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
        contextMenuOpen: nodeMenuOpenRef.current,
        isTextEditing: Boolean(current.renderer?.textEdit?.isShowTextEdit?.()),
        containerEl: el,
        editNodeClassList: current.editNodeClassList,
      })
      if (!command) return
      event.preventDefault()
      event.stopPropagation()
      current.execCommand(command)
    }

    const handleAssetPaste = (event: ClipboardEvent) => {
      const current = mindRef.current
      const upload = propsRef.current.onUploadFiles
      if (!current || !upload || propsRef.current.readonly || propsRef.current.visible === false || nodeMenuOpenRef.current) {
        return
      }
      if (document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]')) {
        const overlays = Array.from(document.querySelectorAll('[role="dialog"], [role="alertdialog"], [role="menu"]'))
        if (overlays.some(ov => !ov.closest('[aria-hidden="true"], [hidden], .MuiModal-hidden'))) return
      }
      const files = filesFromClipboardData(event.clipboardData)
      if (!files.length) return
      event.preventDefault()
      event.stopPropagation()

      const activeList = current.renderer?.activeNodeList
      const activeNode = Array.isArray(activeList) && activeList.length > 0 ? activeList[0] : null
      const uid = lastActiveUidRef.current
      const target = activeNode || (uid ? current.renderer?.findNodeByUid?.(uid) : null) || current.renderer?.root || null
      if (!target) return

      void upload(files)
        .then(uploaded => {
          if (!uploaded?.length || mindRef.current !== current) return
          propsRef.current.onResourcesAdded?.(uploaded)
          const markerBlock = buildAssetMarkerBlock(uploaded)
          if (!markerBlock) return
          const existingText = String(target.getData('text') ?? '')
          current.execCommand('SET_NODE_TEXT', target, appendAssetMarkersToNodeText(existingText, markerBlock))
        })
        .catch(err => {
          void propsRef.current.onToast?.(`粘贴附件上传失败：${String(err?.message || err || '未知错误')}`)
        })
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
          // 关闭构造期延迟入栈，改为绑定 data_change 前同步写入初始历史，
          // 既保证首次编辑即可撤销，又彻底避免初始化 100ms 后误发 data_change。
          addHistoryOnInit: false,
          layout: initial.layout,
          theme: 'default',
          themeConfig: mindmapThemeConfig(initial.theme),
          rainbowLinesConfig: { open: initial.rainbowLines ?? true },
          mousewheelAction: 'zoom',
          mousewheelZoomActionReverse: true,
          // 接管滚轮缩放：改为帧率无关的连续顺滑缩放，并同步维护拖拽锚点防止边拖边滚乱跳。
          customHandleMousewheel: (event: WheelEvent) => {
            smoothZoomRef.current?.handleWheel(event)
          },
          // 编辑态：左键拖拽节点/框选多选，右键拖动画布（短按节点弹出右键菜单）；
          // 阅读态：左键直接拖动画布，并经 mousemove 桥接同时保留右键拖动画布。
          useLeftKeySelectionRightKeyDrag: !readonly,
          // 键盘快捷键作用域统一交由 customCheckEnableShortcut 守卫（编辑态可见且无遮罩时放行），
          // 不因鼠标移出画布而让方向键失效，同时规避隐藏页签与阅读态误接管。
          enableShortcutOnlyWhenMouseInSvg: false,
          customCheckEnableShortcut: (event: KeyboardEvent) =>
            shouldEnableMindmapLibraryShortcut(event, {
              readonly: propsRef.current.readonly,
              visible: propsRef.current.visible,
              contextMenuOpen: nodeMenuOpenRef.current,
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
      hadInitialViewport = Boolean(initialViewport)
      lastAppliedViewportRef.current = initialViewport
      lastCommittedViewportRef.current = initialViewport
      userMovedViewportRef.current = false
      detachRichNodes = richNodes.attach(mind, { isReadonly: () => propsRef.current.readonly })
      smoothZoomRef.current = attachMindmapSmoothZoom(mind, {
        minScale: MIN_SCALE,
        maxScale: MAX_SCALE,
        scheduleFrame: cb => window.requestAnimationFrame(cb),
        cancelFrame: id => window.cancelAnimationFrame(id),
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
        rainbowLines: initial.rainbowLines ?? true,
        scale: initial.scale,
      }

      if (!readonly) {
        stripOverriddenMindmapShortcuts(mind)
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
        setNodeMenu(null)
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
          !smoothZoomRef.current?.isAnimating()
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
          const hasChildren = Array.isArray(node.children) && node.children.length > 0
          const expanded = node.getData('expand') !== false
          setNodeMenu({
            x: event.clientX,
            y: event.clientY,
            isRoot: Boolean(node.isRoot),
            hasChildren,
            expanded,
            node,
          })
        })
        mind.on('draw_click', () => setNodeMenu(null))
        mind.on('before_show_text_edit', () => setNodeMenu(null))
        el.addEventListener('dblclick', handleBlankDblclick)
        el.addEventListener('mousedown', handleRightMousedown, true)
        window.addEventListener('keydown', handleDeclaredShortcut, true)
        window.addEventListener('paste', handleAssetPaste, true)
      } else {
        // 阅读态左键由导图库原生拖动画布；此处补桥接单按右键移动，确保右键同样可拖动画布。
        mind.on('mousemove', (event: MouseEvent, state: { isLeftMousedown?: boolean; isRightMousedown?: boolean; isMiddleMousedown?: boolean }) => {
          if (state?.isRightMousedown && !state.isLeftMousedown && !state.isMiddleMousedown) {
            event.preventDefault?.()
            mind?.event?.emit?.('drag', event, state)
          }
        })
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

      observer?.disconnect()
      observer = null
    }

    init()
    if (!mind) {
      observer = new ResizeObserver(() => init())
      observer.observe(el)
    }

    return () => {
      disposed = true
      observer?.disconnect()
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
      smoothZoomRef.current?.detach()
      smoothZoomRef.current = null
      detachRichNodes?.()
      detachRichNodes = null
      richNodesRef.current = null
      disposeInteractions()
      assetResolver.dispose()
      assetResolverRef.current = null
      el.removeEventListener('dblclick', handleBlankDblclick)
      el.removeEventListener('mousedown', handleRightMousedown, true)
      window.removeEventListener('keydown', handleDeclaredShortcut, true)
      window.removeEventListener('paste', handleAssetPaste, true)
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
      if (props.layout !== prev.layout) mind.setLayout(props.layout)
      if (props.theme !== prev.theme) {
        mind.setThemeConfig(mindmapThemeConfig(props.theme))
        richNodesRef.current?.refreshRichNodes()
      }
      if (nextRainbow !== prev.rainbowLines) {
        mind.rainbowLines?.updateRainLinesConfig?.({ open: nextRainbow })
      }
      if (props.scale !== prev.scale) {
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
    prevDisplayRef.current = { layout: props.layout, theme: props.theme, rainbowLines: nextRainbow, scale: props.scale }
  }, [props.layout, props.theme, props.rainbowLines, props.scale, props.viewport])

  React.useEffect(() => {
    if (!props.visible) {
      setNodeMenu(null)
      return
    }
    const mind = mindRef.current
    if (!mind) return
    const frame = window.requestAnimationFrame(() => {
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
    void current.export(format, true, fileName).catch(err => {
      void propsRef.current.onToast?.(`导图导出失败：${String(err?.message || err || '未知错误')}`)
    })
  }, [])

  const nodeMenuItems = React.useMemo(() => {
    const target = nodeMenu?.node
    const expanded = nodeMenu?.expanded ?? true
    const hasChildren = Boolean(nodeMenu?.hasChildren)
    return buildMindmapNodeContextMenuItems({
      isRoot: Boolean(nodeMenu?.isRoot),
      hasChildren,
      expanded,
      onEditNode: () => {
        if (!target || propsRef.current.readonly) return
        richNodesRef.current?.editNode(target)
      },
      onInsertChild: () => {
        if (!target || propsRef.current.readonly) return
        mindRef.current?.execCommand('INSERT_CHILD_NODE', true, [target])
      },
      onInsertSibling: () => {
        if (!target || target.isRoot || propsRef.current.readonly) return
        mindRef.current?.execCommand('INSERT_NODE', true, [target])
      },
      onToggleExpand: () => {
        if (!target || !hasChildren || propsRef.current.readonly) return
        mindRef.current?.execCommand('SET_NODE_EXPAND', target, !expanded)
      },
      onCopy: () => {
        if (!target || propsRef.current.readonly) return
        mindRef.current?.renderer.copy?.()
      },
      onCut: () => {
        if (!target || target.isRoot || propsRef.current.readonly) return
        mindRef.current?.renderer.cut?.()
      },
      onPaste: () => {
        if (!target || propsRef.current.readonly) return
        mindRef.current?.renderer.paste?.()
      },
      onAddGeneralization: () => {
        if (!target || target.isRoot || propsRef.current.readonly) return
        mindRef.current?.execCommand('ADD_GENERALIZATION')
      },
      onAddAssociativeLine: () => {
        if (!target || propsRef.current.readonly) return
        mindRef.current?.associativeLine?.createLine?.(target)
      },
      onAddOuterFrame: () => {
        if (!target || target.isRoot || propsRef.current.readonly) return
        mindRef.current?.execCommand('ADD_OUTER_FRAME', [target])
      },
      onRemoveNode: () => {
        if (!target || target.isRoot || propsRef.current.readonly) return
        mindRef.current?.execCommand('REMOVE_NODE', [target])
      },
      onRemoveCurrentNode: () => {
        if (!target || target.isRoot || propsRef.current.readonly) return
        mindRef.current?.execCommand('REMOVE_CURRENT_NODE', [target])
      },
    })
  }, [nodeMenu])

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', minHeight: CANVAS_MIN_HEIGHT }}>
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
          onExport={handleExport}
        />
      </div>
      {!props.readonly ? (
        <ContextMenu
          open={nodeMenuOpen}
          x={nodeMenu?.x ?? 0}
          y={nodeMenu?.y ?? 0}
          items={nodeMenuItems}
          onClose={closeNodeMenu}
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
      />
    </div>
  )
}
