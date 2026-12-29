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
  resolveMindmapDeclaredShortcutCommand,
  shouldEnableMindmapLibraryShortcut,
  stripOverriddenMindmapShortcuts,
} from './mindmapShortcuts'
import { mindmapThemeConfig } from './mindmapTheme'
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

type MindMapNodeLike = {
  isRoot?: boolean
  children?: unknown[]
  getData: (key: string) => unknown
}

type MindmapNodeMenuState = {
  x: number
  y: number
  isRoot: boolean
  hasChildren: boolean
  expanded: boolean
  node: MindMapNodeLike
}

const MIN_SCALE = 0.2
const MAX_SCALE = 4
const CANVAS_MIN_HEIGHT = 520

/**
 * 思维导图面画布：内嵌导图库实例，并在画布内提供悬浮工具条、节点右键菜单与媒体预览弹窗。
 * 编辑态支持方向键导航、声明式快捷键、右键完整编辑/表达能力与粘贴上传附件；
 * 阅读态把节点文本里的笔记引用与附件占位符渲染为可交互链接、图片、视频、音频或文档徽标。
 */
export function MindmapCanvas(props: MindmapCanvasProps): React.ReactNode {
  const containerRef = React.useRef<HTMLDivElement>(null)
  const mindRef = React.useRef<MindMap | null>(null)
  const assetResolverRef = React.useRef<MindmapAssetResolver | null>(null)
  const lastSentRef = React.useRef('')
  // 外部 setData 后的语义基线：用于识别导图引擎延迟 100ms 发出的水合回声，避免无改动标脏。
  const pendingSyncBaselineRef = React.useRef<MindmapNode | null>(null)
  const propsRef = React.useRef(props)
  propsRef.current = props
  const [viewScale, setViewScale] = React.useState(props.scale)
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
    rainbowLines: Boolean(props.rainbowLines),
    scale: props.scale,
  })

  React.useEffect(() => {
    const el = containerRef.current
    if (!el) return
    let mind: MindMap | null = null
    let frame = 0
    let observer: ResizeObserver | null = null

    const assetResolver = createMindmapAssetResolver({
      assets: propsRef.current.assets,
      scope: propsRef.current.scope,
      onResolved: () => {
        try {
          // 必须调用 reRender 清空节点缓存池，才会重新执行 customCreateNodeContent 替换加载中占位。
          if (typeof mindRef.current?.reRender === 'function') mindRef.current.reRender()
          else mindRef.current?.render?.()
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
      try {
        mind = new MindMap({
          el,
          data: parseMindmapForRender(initial.content),
          readonly,
          // 关闭构造期延迟入栈，改为绑定 data_change 前同步写入初始历史，
          // 既保证首次编辑即可撤销，又彻底避免初始化 100ms 后误发 data_change。
          addHistoryOnInit: false,
          layout: initial.layout,
          theme: 'default',
          themeConfig: mindmapThemeConfig(initial.theme),
          rainbowLinesConfig: { open: Boolean(initial.rainbowLines) },
          mousewheelAction: 'zoom',
          mousewheelZoomActionReverse: true,
          // 左键：拖拽节点 / 空白处框选多选；右键：拖动画布（短按节点弹出右键菜单）。
          useLeftKeySelectionRightKeyDrag: true,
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
          isUseCustomNodeContent: readonly,
          customCreateNodeContent: readonly
            ? (node: MindMapNodeLike) =>
                buildMindmapNodeContent(
                  String(node.getData('text') ?? ''),
                  noteId => propsRef.current.resolveRefTitle?.(noteId) || noteId,
                  {
                    theme: propsRef.current.theme,
                    resolveAsset: (_ref, parsed) => assetResolver.resolve(parsed),
                  },
                )
            : undefined,
        })
      } catch {
        mind = null
        return
      }
      mindRef.current = mind
      lastSentRef.current = initial.content
      pendingSyncBaselineRef.current = null
      prevDisplayRef.current = {
        layout: initial.layout,
        theme: initial.theme,
        rainbowLines: Boolean(initial.rainbowLines),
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
      })
      mind.on('node_active', (_node: unknown, activeNodeList: unknown) => {
        const list = Array.isArray(activeNodeList) ? activeNodeList : []
        setActiveNodeCount(list.length)
        const first = list[0] as MindMapNodeLike | undefined
        const uid = String(first?.getData?.('uid') ?? '')
        if (uid) lastActiveUidRef.current = uid
      })

      if (readonly) {
        bindReadonlyNodeInteractions(el, propsRef, openImageViewerRef, setVideoPreview)
        mind.on('node_tree_render_end', () => {
          bindReadonlyNodeInteractions(el, propsRef, openImageViewerRef, setVideoPreview)
        })
      } else {
        mind.on('node_contextmenu', (event: MouseEvent, node: MindMapNodeLike) => {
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
      }

      frame = window.requestAnimationFrame(() => {
        try {
          mind?.view.setScale(initial.scale)
        } catch {
          /* 缩放失败不影响渲染 */
        }
        setViewScale(initial.scale)
      })

      observer?.disconnect()
      observer = null
    }

    init()
    if (!mind) {
      observer = new ResizeObserver(() => init())
      observer.observe(el)
    }

    return () => {
      if (frame) window.cancelAnimationFrame(frame)
      observer?.disconnect()
      assetResolver.dispose()
      assetResolverRef.current = null
      el.removeEventListener('dblclick', handleBlankDblclick)
      el.removeEventListener('mousedown', handleRightMousedown, true)
      window.removeEventListener('keydown', handleDeclaredShortcut, true)
      window.removeEventListener('paste', handleAssetPaste, true)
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
    mind.setData(parsed)
    if (propsRef.current.readonly) {
      pendingSyncBaselineRef.current = null
      return
    }
    const hydrated = mind.getData?.()
    pendingSyncBaselineRef.current = (hydrated && typeof hydrated === 'object' ? hydrated : parsed) as MindmapNode
  }, [props.content])

  // 合并布局、主题、彩虹线条与缩放同步为单次检查，避免分散监听并保持副作用收敛。
  React.useEffect(() => {
    const mind = mindRef.current
    const prev = prevDisplayRef.current
    const nextRainbow = Boolean(props.rainbowLines)
    if (mind) {
      if (props.layout !== prev.layout) mind.setLayout(props.layout)
      if (props.theme !== prev.theme) {
        mind.setThemeConfig(mindmapThemeConfig(props.theme))
        if (propsRef.current.readonly) {
          if (typeof mind.reRender === 'function') mind.reRender()
          else mind.render?.()
        }
      }
      if (nextRainbow !== prev.rainbowLines) {
        mind.rainbowLines?.updateRainLinesConfig?.({ open: nextRainbow })
      }
      if (props.scale !== prev.scale) {
        try {
          mind.view.setScale(props.scale)
        } catch {
          /* 缩放失败不影响渲染 */
        }
      }
    }
    if (props.scale !== prev.scale) setViewScale(props.scale)
    prevDisplayRef.current = { layout: props.layout, theme: props.theme, rainbowLines: nextRainbow, scale: props.scale }
  }, [props.layout, props.theme, props.rainbowLines, props.scale])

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
    try {
      mindRef.current?.view.fit()
    } catch {
      /* 适配失败忽略 */
    }
  }, [])

  const handleCenterRoot = React.useCallback(() => {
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
        style={{ position: 'absolute', inset: 0, overflow: 'hidden', outline: 'none' }}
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
          rainbowLines={Boolean(props.rainbowLines)}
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
      ) : (
        <MindmapMediaDialogs
          imageOpen={imageViewer.modal === 'image'}
          imageController={imageViewer.controller}
          imageViewer={imageViewer.imageViewer}
          video={videoPreview}
          onCloseVideo={() => setVideoPreview(null)}
          onPlayingChange={props.onPlayingChange}
        />
      )}
    </div>
  )
}

function bindReadonlyNodeInteractions(
  el: HTMLElement,
  propsRef: React.MutableRefObject<MindmapCanvasProps>,
  openImageViewerRef: React.MutableRefObject<(rootEl: unknown, srcEl: unknown) => void>,
  setVideoPreview: React.Dispatch<React.SetStateAction<MindmapVideoPreview | null>>,
): void {
  if (el.dataset.mindmapRefClickBound === '1') return
  el.dataset.mindmapRefClickBound = '1'
  el.addEventListener(
    'mousedown',
    event => {
      const target = event.target as HTMLElement | null
      if (target?.closest?.('audio[data-mindmap-asset-audio]')) {
        event.stopPropagation()
      }
    },
    true,
  )
  el.addEventListener(
    'click',
    event => {
      const target = event.target as HTMLElement | null
      if (!target) return
      const anchor = target.closest?.('a[data-mindmap-ref-note]') as HTMLElement | null
      if (anchor) {
        event.preventDefault()
        event.stopPropagation()
        const noteId = anchor.getAttribute('data-mindmap-ref-note') || ''
        const faceId = anchor.getAttribute('data-mindmap-ref-face') || undefined
        if (noteId) propsRef.current.onOpenRef?.(noteId, faceId)
        return
      }
      const img = target.closest?.('img[data-mindmap-asset-image]') as HTMLImageElement | null
      if (img) {
        event.preventDefault()
        event.stopPropagation()
        openImageViewerRef.current(el, img)
        return
      }
      const videoTrigger = target.closest?.('[data-mindmap-asset-video]') as HTMLElement | null
      if (videoTrigger) {
        event.preventDefault()
        event.stopPropagation()
        const src = videoTrigger.getAttribute('data-mindmap-asset-video') || ''
        const title = videoTrigger.getAttribute('data-mindmap-asset-title') || '视频预览'
        if (src) setVideoPreview({ src, title })
      }
    },
    true,
  )
  el.addEventListener(
    'play',
    event => {
      if (event.target instanceof HTMLAudioElement) propsRef.current.onPlayingChange?.(true)
    },
    true,
  )
  el.addEventListener(
    'pause',
    event => {
      if (event.target instanceof HTMLAudioElement) propsRef.current.onPlayingChange?.(false)
    },
    true,
  )
  el.addEventListener(
    'ended',
    event => {
      if (event.target instanceof HTMLAudioElement) propsRef.current.onPlayingChange?.(false)
    },
    true,
  )
}
