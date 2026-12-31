import React from 'react'
import { minimalSetup } from 'codemirror'
import { bracketMatching, indentOnInput } from '@codemirror/language'
import { EditorState } from '@codemirror/state'
import { dropCursor, EditorView, placeholder as cmPlaceholder } from '@codemirror/view'
import { ensureHyperCodeMirrorEditorStyles } from '../../editor/styles'
import { formatAssetMarkerInsertion } from '../../assetMarker'
import type { MarkdownRenderEngine } from './render/engine'
import { createLivePreviewExtension, refreshLivePreviewEffect } from './live/livePreviewEngine'
import { createMarkdownLanguageExtension } from './live/markdownLanguage'
import { createDefaultMarkdownLivePlugins } from './live/plugins/defaultPlugins'
import type { BlockRenderedHook, MarkdownLivePlugin, NoteIndexMap } from './live/types'

export interface UnifiedEditorProps {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  minHeight?: number
  /** 是否处于可见/活跃态：用于 tab 切换后触发一次测量，避免隐藏期间布局漂移。 */
  active?: boolean
  /** 外部触发一次“重建装饰/预览”的信号（例如 noteIndex 更新后要刷新标题渲染）。 */
  refreshToken?: unknown
  /** widget 渲染完成后的后处理钩子（如资源解析）。第二个参数 requestUpdate 用于异步内容就绪后请求重新布局。 */
  onBlockRendered?: BlockRenderedHook
  /** 在实时预览态按住 Ctrl/Cmd 点击笔记引用时的跳转回调。 */
  onOpenNoteRef?: (noteId: string, faceId?: string) => void
  writeClipboardText?: (text: string) => Promise<void>
  showToast?: (message: string) => Promise<void> | void
  onPasteFiles?: (files: File[], insertText: (text: string) => void) => Promise<void> | void
  /** 面渲染引擎（面插件私有）：块级预览与资源占位符由它渲染。 */
  engine: MarkdownRenderEngine
  /** 引用索引：用于引用标题、面徽标与失效状态渲染。 */
  noteIndexMap?: NoteIndexMap
  /** 可选扩展插件：支持无侵入挂载自定义 Markdown 实时预览语法插件。 */
  extraPlugins?: MarkdownLivePlugin[]
}

function insertTextAtSelection(view: EditorView, text: string) {
  const insert = String(text || '')
  if (!insert) return
  const selection = view.state.selection.main
  const line = view.state.doc.lineAt(selection.from)
  const before = view.state.doc.sliceString(line.from, selection.from)
  const after = view.state.doc.sliceString(selection.to, line.to)
  const finalText = formatAssetMarkerInsertion(insert, before, after)
  const head = selection.from + finalText.length
  view.dispatch({
    changes: { from: selection.from, to: selection.to, insert: finalText },
    selection: { anchor: head },
    scrollIntoView: true,
  })
  view.focus()
}

/**
 * HyperCodeMirrorEditor（Obsidian 级光标粒度 Markdown 实时预览编辑器）
 *
 * - 底层采用 CodeMirror 6 + Lezer 官方增量 Markdown/GFM 语法树与多语言代码高亮；
 * - 通过可插拔管道统一驱动标准语法、原地高亮代码块、公式、流程图、表格、双向笔记引用与附件占位符；
 * - 全程原生替换与分层光标/选区绘制，杜绝零字号隐藏与光标隐身问题。
 */
export const HyperCodeMirrorEditor = React.memo(function HyperCodeMirrorEditor({
  value,
  onChange,
  placeholder,
  minHeight = 200,
  active,
  refreshToken,
  onBlockRendered,
  onOpenNoteRef,
  writeClipboardText,
  showToast,
  onPasteFiles,
  engine,
  noteIndexMap,
  extraPlugins,
}: UnifiedEditorProps) {
  const hostRef = React.useRef<HTMLDivElement | null>(null)
  const viewRef = React.useRef<EditorView | null>(null)
  const isApplyingExternalRef = React.useRef(false)
  const onChangeRef = React.useRef(onChange)
  const onBlockRenderedRef = React.useRef(onBlockRendered)
  const onOpenNoteRefRef = React.useRef(onOpenNoteRef)
  const writeClipboardTextRef = React.useRef(writeClipboardText)
  const showToastRef = React.useRef(showToast)
  const onPasteFilesRef = React.useRef(onPasteFiles)
  const engineRef = React.useRef(engine)
  const noteIndexMapRef = React.useRef(noteIndexMap)

  onChangeRef.current = onChange
  onBlockRenderedRef.current = onBlockRendered
  onOpenNoteRefRef.current = onOpenNoteRef
  writeClipboardTextRef.current = writeClipboardText
  showToastRef.current = showToast
  onPasteFilesRef.current = onPasteFiles
  engineRef.current = engine
  noteIndexMapRef.current = noteIndexMap

  const livePreviewExt = React.useMemo(
    () =>
      createLivePreviewExtension({
        plugins: [...createDefaultMarkdownLivePlugins(), ...(extraPlugins ?? [])],
        getEngine: () => engineRef.current,
        getNoteIndexMap: () => noteIndexMapRef.current ?? null,
        getOnBlockRendered: () => onBlockRenderedRef.current,
        getOnOpenNoteRef: () => onOpenNoteRefRef.current,
        getWriteClipboardText: () => writeClipboardTextRef.current,
        getShowToast: () => showToastRef.current,
      }),
    [extraPlugins],
  )

  React.useLayoutEffect(() => {
    ensureHyperCodeMirrorEditorStyles()

    const parent = hostRef.current
    if (!parent) return

    const updateListener = EditorView.updateListener.of(u => {
      if (!u.docChanged) return
      if (isApplyingExternalRef.current) return
      onChangeRef.current(u.state.doc.toString())
    })

    const pasteFilesHandler = EditorView.domEventHandlers({
      paste(event, view) {
        const files = Array.from(event.clipboardData?.files || []).filter(file => file.size > 0)
        const handler = onPasteFilesRef.current
        if (!files.length || !handler) return false
        event.preventDefault()
        const insertText = (text: string) => insertTextAtSelection(view, text)
        void Promise.resolve(handler(files, insertText)).catch(err => {
          void showToastRef.current?.(String((err as any)?.message || err || '粘贴附件失败'))
        })
        return true
      },
    })

    const state = EditorState.create({
      doc: value ?? '',
      extensions: [
        minimalSetup,
        dropCursor(),
        EditorState.allowMultipleSelections.of(true),
        indentOnInput(),
        bracketMatching(),
        EditorView.lineWrapping,
        EditorView.contentAttributes.of({ spellcheck: 'false', 'aria-multiline': 'true' }),
        placeholder ? cmPlaceholder(placeholder) : [],
        createMarkdownLanguageExtension(),
        updateListener,
        pasteFilesHandler,
        livePreviewExt,
      ],
    })

    const view = new EditorView({ state, parent })
    viewRef.current = view

    return () => {
      viewRef.current = null
      view.destroy()
    }
  }, [livePreviewExt])

  React.useEffect(() => {
    const view = viewRef.current
    if (!view) return
    const cur = view.state.doc.toString()
    const next = String(value ?? '')
    if (cur === next) return

    isApplyingExternalRef.current = true
    try {
      const head = view.state.selection.main.head
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: next },
        selection: { anchor: Math.min(head, next.length) },
      })
    } finally {
      requestAnimationFrame(() => {
        isApplyingExternalRef.current = false
      })
    }
  }, [value])

  React.useEffect(() => {
    const view = viewRef.current
    if (!view || active !== true) return
    try {
      view.requestMeasure({ read: () => null, write: () => {} })
    } catch {
      // ignore
    }
  }, [active])

  React.useEffect(() => {
    const view = viewRef.current
    if (!view) return
    try {
      view.dispatch({ effects: refreshLivePreviewEffect.of(Date.now()) })
    } catch {
      // ignore
    }
  }, [refreshToken])

  return (
    <div className="hc-cm6-editor-container hc-cm6-markdown" style={{ minHeight }}>
      <div ref={hostRef} />
    </div>
  )
})
