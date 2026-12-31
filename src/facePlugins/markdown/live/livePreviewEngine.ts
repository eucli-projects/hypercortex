import { syntaxTree } from '@codemirror/language'
import { StateEffect, StateField, type EditorState, type Extension, type Range } from '@codemirror/state'
import { Decoration, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate, type WidgetType } from '@codemirror/view'
import { lineIntersectsSelection, rangeIntersectsSelection, spansOverlap, type TextSpan } from './cursorRange'
import type { LiveBlockBuildContext, LiveInlineBuildContext, LiveRuntimeDeps, MarkdownLivePlugin, MarkdownSyntaxTree } from './types'

export const refreshLivePreviewEffect = StateEffect.define<number>()

type BlockPassState = {
  decorations: DecorationSet
  claimedBlocks: TextSpan[]
  codeSpans: TextSpan[]
}

type CollectedBlockDeco =
  | { kind: 'replace'; from: number; to: number; widget: WidgetType }
  | { kind: 'widget'; pos: number; widget: WidgetType; side: number }

type CollectedInlineDeco =
  | { kind: 'replace'; from: number; to: number; widget?: WidgetType }
  | { kind: 'mark'; from: number; to: number; className: string }
  | { kind: 'line'; lineFrom: number; className: string }

function collectCodeSpans(tree: MarkdownSyntaxTree): TextSpan[] {
  const spans: TextSpan[] = []
  tree.iterate({
    enter(ref) {
      if (ref.name === 'FencedCode' || ref.name === 'CodeBlock' || ref.name === 'InlineCode') {
        spans.push({ from: ref.from, to: ref.to })
        return false
      }
    },
  })
  return spans
}

function runBlockPass(
  state: EditorState,
  plugins: readonly MarkdownLivePlugin[],
  runtime: LiveRuntimeDeps,
): BlockPassState {
  const tree = syntaxTree(state)
  const codeSpans = collectCodeSpans(tree)
  const claimedBlocks: TextSpan[] = []
  const collected: CollectedBlockDeco[] = []

  const ctx: LiveBlockBuildContext = {
    state,
    doc: state.doc,
    tree,
    selection: state.selection,
    runtime,
    codeSpans,
    intersectsSelection: (from, to) => rangeIntersectsSelection(state.selection, from, to),
    lineIntersectsSelection: lineNumber => lineIntersectsSelection(state.doc, state.selection, lineNumber),
    isInsideCode: (from, to) => spansOverlap(codeSpans, from, to),
    isInsideClaimedBlock: (from, to) => spansOverlap(claimedBlocks, from, to),
    claimBlockRange: (from, to) => {
      if (from <= to) claimedBlocks.push({ from, to })
    },
    addBlockReplace: (from, to, widget) => {
      if (from < to) collected.push({ kind: 'replace', from, to, widget })
    },
    addBlockWidget: (pos, widget, side = -1) => {
      if (pos >= 0 && pos <= state.doc.length) collected.push({ kind: 'widget', pos, widget, side })
    },
  }

  for (const plugin of plugins) {
    plugin.buildBlockDecorations?.(ctx)
  }

  collected.sort((a, b) => {
    const aPos = a.kind === 'replace' ? a.from : a.pos
    const bPos = b.kind === 'replace' ? b.from : b.pos
    if (aPos !== bPos) return aPos - bPos
    if (a.kind !== b.kind) return a.kind === 'widget' ? -1 : 1
    return 0
  })

  const ranges: Range<Decoration>[] = []
  let lastReplaceEnd = -1

  for (const item of collected) {
    if (item.kind === 'widget') {
      ranges.push(Decoration.widget({ widget: item.widget, block: true, side: item.side }).range(item.pos))
      continue
    }
    if (item.from < lastReplaceEnd) continue
    lastReplaceEnd = item.to
    ranges.push(Decoration.replace({ widget: item.widget, block: true }).range(item.from, item.to))
  }

  return {
    decorations: Decoration.set(ranges, true),
    claimedBlocks,
    codeSpans,
  }
}

function runInlinePass(
  state: EditorState,
  blockPass: BlockPassState,
  plugins: readonly MarkdownLivePlugin[],
  runtime: LiveRuntimeDeps,
): DecorationSet {
  const tree = syntaxTree(state)
  const collected: CollectedInlineDeco[] = []

  const ctx: LiveInlineBuildContext = {
    state,
    doc: state.doc,
    tree,
    selection: state.selection,
    runtime,
    codeSpans: blockPass.codeSpans,
    claimedBlocks: blockPass.claimedBlocks,
    intersectsSelection: (from, to) => rangeIntersectsSelection(state.selection, from, to),
    lineIntersectsSelection: lineNumber => lineIntersectsSelection(state.doc, state.selection, lineNumber),
    isInsideCode: (from, to) => spansOverlap(blockPass.codeSpans, from, to),
    isInsideClaimedBlock: (from, to) => spansOverlap(blockPass.claimedBlocks, from, to),
    addReplace: (from, to, widget) => {
      if (from < to) collected.push({ kind: 'replace', from, to, widget })
    },
    addMark: (from, to, className) => {
      if (from < to && className) collected.push({ kind: 'mark', from, to, className })
    },
    addLine: (lineFrom, className) => {
      if (lineFrom >= 0 && lineFrom <= state.doc.length && className) {
        collected.push({ kind: 'line', lineFrom, className })
      }
    },
  }

  for (const plugin of plugins) {
    plugin.buildInlineDecorations?.(ctx)
  }

  // 防重叠替换保护：对 replace 区间按起点排序去重，杜绝多插件叠加引发 CM6 RangeError。
  const replaces = collected
    .filter((d): d is Extract<CollectedInlineDeco, { kind: 'replace' }> => d.kind === 'replace')
    .sort((a, b) => a.from - b.from || b.to - a.to)

  const ranges: Range<Decoration>[] = []
  let lastReplaceEnd = -1
  for (const item of replaces) {
    if (item.from < lastReplaceEnd) continue
    lastReplaceEnd = item.to
    ranges.push(
      item.widget
        ? Decoration.replace({ widget: item.widget }).range(item.from, item.to)
        : Decoration.replace({}).range(item.from, item.to),
    )
  }

  for (const item of collected) {
    if (item.kind === 'mark') {
      ranges.push(Decoration.mark({ class: item.className }).range(item.from, item.to))
    } else if (item.kind === 'line') {
      ranges.push(Decoration.line({ class: item.className }).range(item.lineFrom))
    }
  }

  return Decoration.set(ranges, true)
}

export type CreateLivePreviewExtensionOptions = LiveRuntimeDeps & {
  plugins: readonly MarkdownLivePlugin[]
}

/**
 * 组合可插拔实时预览扩展：
 * - StateField 负责块级替换与块级插入装饰（满足 CM6 块装饰必须源于 StateField 的契约）；
 * - ViewPlugin 负责行内标记替换、文本样式与整行类，共享同一轮语法树与块认领表。
 */
export function createLivePreviewExtension(opts: CreateLivePreviewExtensionOptions): Extension {
  const { plugins, ...runtime } = opts

  const blockField = StateField.define<BlockPassState>({
    create(state) {
      return runBlockPass(state, plugins, runtime)
    },
    update(value, tr) {
      const hasRefresh = tr.effects.some(e => e.is(refreshLivePreviewEffect))
      const treeChanged = syntaxTree(tr.startState) !== syntaxTree(tr.state)
      if (tr.docChanged || tr.selection || hasRefresh || treeChanged) {
        return runBlockPass(tr.state, plugins, runtime)
      }
      return value
    },
    provide: f => EditorView.decorations.from(f, v => v.decorations),
  })

  const inlinePlugin = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet

      constructor(view: EditorView) {
        const blockPass = view.state.field(blockField)
        this.decorations = runInlinePass(view.state, blockPass, plugins, runtime)
      }

      update(update: ViewUpdate) {
        const hasRefresh = update.transactions.some(tr => tr.effects.some(e => e.is(refreshLivePreviewEffect)))
        const treeChanged = syntaxTree(update.startState) !== syntaxTree(update.state)
        if (update.docChanged || update.selectionSet || hasRefresh || treeChanged) {
          const blockPass = update.state.field(blockField)
          this.decorations = runInlinePass(update.state, blockPass, plugins, runtime)
        }
      }
    },
    { decorations: v => v.decorations },
  )

  return [blockField, inlinePlugin]
}
