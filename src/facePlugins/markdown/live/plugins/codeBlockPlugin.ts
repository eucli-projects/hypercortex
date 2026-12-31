import { CodeBlockFooterWidget, CodeBlockHeaderWidget } from '../../HyperCodeMirrorWidgets'
import { inspectFencedCodeNode, MERMAID_FENCE_LANGS } from '../markdownLanguage'
import type { MarkdownLivePlugin } from '../types'

/**
 * 代码块原地编辑与高亮插件：
 * - 彻底摒弃“离焦整块替成静态卡片、点入瞬间跳回纯文本”的割裂方案；
 * - 代码正文行始终保留为原生可编辑、带 Lezer 语义高亮的编辑器行，零跳变；
 * - 开/闭围栏行在光标未触碰时自然折叠为顶部语言复制栏与底部圆角收口，光标触碰围栏行时即刻显露源码。
 */
export const codeBlockPlugin: MarkdownLivePlugin = {
  id: 'code-block',

  buildBlockDecorations(ctx) {
    ctx.tree.iterate({
      enter(ref) {
        if (ref.name !== 'FencedCode') return
        if (ctx.isInsideClaimedBlock(ref.from, ref.to)) return false

        const meta = inspectFencedCodeNode(ctx.doc, ref.from, ref.to)
        if (meta.closed && MERMAID_FENCE_LANGS.has(meta.lang)) return false

        const startLine = ctx.doc.line(meta.startLine)
        const header = new CodeBlockHeaderWidget(
          meta.lang,
          meta.code,
          ctx.runtime.getWriteClipboardText,
          ctx.runtime.getShowToast,
        )

        const openTouched = ctx.lineIntersectsSelection(meta.startLine)
        if (!openTouched && meta.endLine > meta.startLine) {
          ctx.addBlockReplace(startLine.from, startLine.to, header)
        } else {
          ctx.addBlockWidget(startLine.from, header, -1)
        }

        if (meta.closed && meta.endLine > meta.startLine) {
          const endLine = ctx.doc.line(meta.endLine)
          const closeTouched = ctx.lineIntersectsSelection(meta.endLine)
          if (!closeTouched) {
            ctx.addBlockReplace(endLine.from, endLine.to, new CodeBlockFooterWidget())
          }
        }
        return false
      },
    })
  },

  buildInlineDecorations(ctx) {
    ctx.tree.iterate({
      enter(ref) {
        if (ref.name !== 'FencedCode') return
        if (ctx.isInsideClaimedBlock(ref.from, ref.to)) return false

        const meta = inspectFencedCodeNode(ctx.doc, ref.from, ref.to)
        if (meta.closed && MERMAID_FENCE_LANGS.has(meta.lang)) return false

        for (let ln = meta.startLine; ln <= meta.endLine; ln++) {
          const line = ctx.doc.line(ln)
          if (ln === meta.startLine) {
            ctx.addLine(line.from, 'cm-hc-code-line cm-hc-code-fence-line cm-hc-code-fence-open')
          } else if (meta.closed && ln === meta.endLine) {
            ctx.addLine(line.from, 'cm-hc-code-line cm-hc-code-fence-line cm-hc-code-fence-close')
          } else {
            const isLastUnclosed = !meta.closed && ln === meta.endLine
            ctx.addLine(line.from, isLastUnclosed ? 'cm-hc-code-line cm-hc-code-line-last' : 'cm-hc-code-line')
          }
        }
        return false
      },
    })
  },
}
