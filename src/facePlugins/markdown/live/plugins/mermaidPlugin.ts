import { HyperBlockWidget } from '../../HyperCodeMirrorWidgets'
import { inspectFencedCodeNode, MERMAID_FENCE_LANGS } from '../markdownLanguage'
import type { MarkdownLivePlugin } from '../types'

/** Mermaid 流程图块级实时预览插件：光标离开即渲染 SVG，步入即露出围栏源码。 */
export const mermaidPlugin: MarkdownLivePlugin = {
  id: 'mermaid',
  buildBlockDecorations(ctx) {
    ctx.tree.iterate({
      enter(ref) {
        if (ref.name !== 'FencedCode') return
        const meta = inspectFencedCodeNode(ctx.doc, ref.from, ref.to)
        if (!meta.closed || !MERMAID_FENCE_LANGS.has(meta.lang)) return false

        const startLine = ctx.doc.line(meta.startLine)
        const endLine = ctx.doc.line(meta.endLine)
        if (ctx.intersectsSelection(startLine.from, endLine.to)) return false

        const source = ctx.doc.sliceString(startLine.from, endLine.to)
        ctx.claimBlockRange(startLine.from, endLine.to)
        ctx.addBlockReplace(
          startLine.from,
          endLine.to,
          new HyperBlockWidget('mermaid', source, ctx.runtime.getOnBlockRendered, ctx.runtime.getEngine()),
        )
        return false
      },
    })
  },
}
