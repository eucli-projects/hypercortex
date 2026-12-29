import * as React from 'react'

import { ContextMenu } from '../../ui/ContextMenu'
import { areMindmapDataEquivalent, parseMindmapForRender, serializeMindmap, type MindmapNode } from './mindmapContent'
import { buildMindmapNodeContextMenuItems, isShortRightClick, type Point2D } from './mindmapContextMenu'
import { MindMap } from './mindmapEngine'
import { buildMindmapNodeContent } from './mindmapNodeRefs'
import {
  resolveMindmapDeclaredShortcutCommand,
  shouldEnableMindmapLibraryShortcut,
  stripOverriddenMindmapShortcuts,
} from './mindmapShortcuts'
import { mindmapThemeConfig } from './mindmapTheme'
import { MindmapFloatingToolbar } from './toolbar'

export type MindmapCanvasProps = {
  content: string
  readonly: boolean
  layout: string
  theme: string
  scale: number
  visible?: boolean
  shortcuts?: Record<string, string>
  onContentChange?: (next: string) => void
  onOpenRef?: (noteId: string, faceId?: string) => void
  resolveRefTitle?: (noteId: string) => string
  onSelectLayout?: (layout: string) => void
  onSelectTheme?: (theme: string) => void
}

type MindMapNodeLike = { isRoot?: boolean; getData: (key: string) => unknown }

type MindmapNodeMenuState = {
  x: number
  y: number
  isRoot: boolean
  node: MindMapNodeLike
}

const MIN_SCALE = 0.2
const MAX_SCALE = 4
const CANVAS_MIN_HEIGHT = 520

/**
 * 思维导图面画布：内嵌导图库实例，并在画布内提供悬浮工具条与节点右键菜单。
 * 编辑态双向同步内容，支持键盘方向键导航与声明式面快捷键；阅读态只读渲染，并把节点文本里的引用渲染为可点击链接。
 * 导图库要求容器有非零尺寸才能初始化，因此先等容器就绪再实例化。
 */
export function MindmapCanvas(props: MindmapCanvasProps): React.ReactNode {
  const containerRef = React.useRef<HTMLDivElement>(null)
  const mindRef = React.useRef<MindMap | null>(null)
  const lastSentRef = React.useRef('')
  // 外部 setData 后的语义基线：用于识别导图引擎延迟 100ms 发出的水合回声，避免无改动标脏。
  const pendingSyncBaselineRef = React.useRef<MindmapNode | null>(null)
  const propsRef = React.useRef(props)
  propsRef.current = props
  const [viewScale, setViewScale] = React.useState(props.scale)
  // 当前选中节点数（导图库节点激活态）：决定悬浮工具条「添加子节点」是否可用。
  const [activeNodeCount, setActiveNodeCount] = React.useState(0)
  // 最近一次选中的节点标识：空白单击会先清空选中，双击空白新增时据此定位父节点。
  const lastActiveUidRef = React.useRef('')
  // 右键按下起点：用于区分原地短按右键（弹节点菜单）与右键拖拽（拖动画布）。
  const rightDownPosRef = React.useRef<Point2D | null>(null)
  const [nodeMenu, setNodeMenu] = React.useState<MindmapNodeMenuState | null>(null)
  const nodeMenuOpen = Boolean(nodeMenu) && !props.readonly && props.visible !== false
  const nodeMenuOpenRef = React.useRef(nodeMenuOpen)
  nodeMenuOpenRef.current = nodeMenuOpen

  const closeNodeMenu = React.useCallback(() => {
    setNodeMenu(null)
  }, [])

  React.useEffect(() => {
    const el = containerRef.current
    if (!el) return
    let mind: MindMap | null = null
    let frame = 0
    let observer: ResizeObserver | null = null

    // 双击空白处：在最近选中的节点（缺省根节点）下新增子节点；节点双击由导图库自行阻止冒泡。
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
        bindRefLinkClicks(el, propsRef)
        mind.on('node_tree_render_end', () => {
          bindRefLinkClicks(el, propsRef)
        })
      } else {
        mind.on('node_contextmenu', (event: MouseEvent, node: MindMapNodeLike) => {
          const downPos = rightDownPosRef.current
          rightDownPosRef.current = null
          if (propsRef.current.readonly || propsRef.current.visible === false || !node) return
          if (!isShortRightClick(downPos, { x: event.clientX, y: event.clientY })) return
          setNodeMenu({
            x: event.clientX,
            y: event.clientY,
            isRoot: Boolean(node.isRoot),
            node,
          })
        })
        mind.on('draw_click', () => setNodeMenu(null))
        mind.on('before_show_text_edit', () => setNodeMenu(null))
        el.addEventListener('dblclick', handleBlankDblclick)
        el.addEventListener('mousedown', handleRightMousedown, true)
        window.addEventListener('keydown', handleDeclaredShortcut, true)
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
      el.removeEventListener('dblclick', handleBlankDblclick)
      el.removeEventListener('mousedown', handleRightMousedown, true)
      window.removeEventListener('keydown', handleDeclaredShortcut, true)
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
    // 取 setData 后引擎/布局插件（如 MindMapLayoutPro 补齐 dir）水合完毕的树作为回声基线。
    const hydrated = mind.getData?.()
    pendingSyncBaselineRef.current = (hydrated && typeof hydrated === 'object' ? hydrated : parsed) as MindmapNode
  }, [props.content])

  React.useEffect(() => {
    mindRef.current?.setLayout(props.layout)
  }, [props.layout])

  React.useEffect(() => {
    mindRef.current?.setThemeConfig(mindmapThemeConfig(props.theme))
  }, [props.theme])

  React.useEffect(() => {
    try {
      mindRef.current?.view.setScale(props.scale)
    } catch {
      /* 缩放失败不影响渲染 */
    }
    setViewScale(props.scale)
  }, [props.scale])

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

  // 悬浮工具条「添加子节点」：作用于当前选中节点，未选中时按钮置灰不可用。
  const handleAddChild = React.useCallback(() => {
    mindRef.current?.execCommand('INSERT_CHILD_NODE')
  }, [])

  const nodeMenuItems = React.useMemo(() => {
    const target = nodeMenu?.node
    return buildMindmapNodeContextMenuItems({
      isRoot: Boolean(nodeMenu?.isRoot),
      onInsertChild: () => {
        if (!target || propsRef.current.readonly) return
        mindRef.current?.execCommand('INSERT_CHILD_NODE', true, [target])
      },
      onInsertSibling: () => {
        if (!target || target.isRoot || propsRef.current.readonly) return
        mindRef.current?.execCommand('INSERT_NODE', true, [target])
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
          onAddChild={props.readonly ? undefined : handleAddChild}
          addChildDisabled={activeNodeCount === 0}
          layout={props.layout}
          theme={props.theme}
          onSelectLayout={props.onSelectLayout}
          onSelectTheme={props.onSelectTheme}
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
    </div>
  )
}

function bindRefLinkClicks(el: HTMLElement, propsRef: React.MutableRefObject<MindmapCanvasProps>): void {
  if (el.dataset.mindmapRefClickBound === '1') return
  el.dataset.mindmapRefClickBound = '1'
  el.addEventListener(
    'click',
    event => {
      const target = event.target as HTMLElement | null
      const anchor = target?.closest?.('a[data-mindmap-ref-note]') as HTMLElement | null
      if (!anchor) return
      event.preventDefault()
      event.stopPropagation()
      const noteId = anchor.getAttribute('data-mindmap-ref-note') || ''
      const faceId = anchor.getAttribute('data-mindmap-ref-face') || undefined
      if (noteId) propsRef.current.onOpenRef?.(noteId, faceId)
    },
    true,
  )
}
