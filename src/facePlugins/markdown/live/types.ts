import type { syntaxTree } from '@codemirror/language'
import type { EditorSelection, EditorState, Text } from '@codemirror/state'
import type { WidgetType } from '@codemirror/view'
import type { MarkdownRenderEngine } from '../render/engine'
import type { TextSpan } from './cursorRange'

export type MarkdownSyntaxTree = ReturnType<typeof syntaxTree>
export type MarkdownSyntaxNode = ReturnType<MarkdownSyntaxTree['resolve']>

export type NoteIndexEntry = {
  title: string
  faceIds?: string[]
}

export type NoteIndexMap = Record<string, NoteIndexEntry>

export type BlockRenderedHook = (el: HTMLElement, requestUpdate: () => void) => void | (() => void)

export type LiveRuntimeDeps = {
  getEngine: () => MarkdownRenderEngine
  getNoteIndexMap: () => NoteIndexMap | null
  getOnBlockRendered?: () => BlockRenderedHook | undefined
  getOnOpenNoteRef?: () => ((noteId: string, faceId?: string) => void) | undefined
  getWriteClipboardText?: () => ((text: string) => Promise<void>) | undefined
  getShowToast?: () => ((message: string) => Promise<void> | void) | undefined
}

export type LiveBlockBuildContext = {
  readonly state: EditorState
  readonly doc: Text
  readonly tree: MarkdownSyntaxTree
  readonly selection: EditorSelection
  readonly runtime: LiveRuntimeDeps
  readonly codeSpans: readonly TextSpan[]
  intersectsSelection: (from: number, to: number) => boolean
  lineIntersectsSelection: (lineNumber: number) => boolean
  isInsideCode: (from: number, to: number) => boolean
  isInsideClaimedBlock: (from: number, to: number) => boolean
  /** 认领一个块级替换范围，防止后续插件重复装饰或重叠替换。 */
  claimBlockRange: (from: number, to: number) => void
  /** 注册块级替换装饰（仅允许在 StateField 块级阶段调用）。 */
  addBlockReplace: (from: number, to: number, widget: WidgetType) => void
  /** 注册块级插入装饰（如代码块顶部语言栏，不替换原文本）。 */
  addBlockWidget: (pos: number, widget: WidgetType, side?: number) => void
}

export type LiveInlineBuildContext = {
  readonly state: EditorState
  readonly doc: Text
  readonly tree: MarkdownSyntaxTree
  readonly selection: EditorSelection
  readonly runtime: LiveRuntimeDeps
  readonly codeSpans: readonly TextSpan[]
  readonly claimedBlocks: readonly TextSpan[]
  intersectsSelection: (from: number, to: number) => boolean
  lineIntersectsSelection: (lineNumber: number) => boolean
  isInsideCode: (from: number, to: number) => boolean
  isInsideClaimedBlock: (from: number, to: number) => boolean
  /** 隐藏一段语法标记或用行内组件替换指定区间（原生 Decoration.replace，禁止零字号黑魔法）。 */
  addReplace: (from: number, to: number, widget?: WidgetType) => void
  /** 对文本区间施加行内样式类（Decoration.mark）。 */
  addMark: (from: number, to: number, className: string) => void
  /** 对指定行起始位置施加整行样式类（Decoration.line）。 */
  addLine: (lineFrom: number, className: string) => void
}

/**
 * Markdown 实时预览插件契约：
 * - 标准 Markdown 语法与自定义语法（双向笔记引用、附件占位符、公式、流程图、表格、第三方扩展）均实现同一接口；
 * - 块级替换与行内/行级装饰分阶段收集，保证 CM6 StateField/ViewPlugin 边界清晰且互不踩踏。
 */
export type MarkdownLivePlugin = {
  readonly id: string
  buildBlockDecorations?: (ctx: LiveBlockBuildContext) => void
  buildInlineDecorations?: (ctx: LiveInlineBuildContext) => void
}
