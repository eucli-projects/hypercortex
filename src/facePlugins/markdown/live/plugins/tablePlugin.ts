import { HyperBlockWidget } from '../../HyperCodeMirrorWidgets'
import type { MarkdownLivePlugin } from '../types'

/** GFM 表格块级实时预览插件：依托 Lezer Table 节点精准识别，离焦渲染表格、入焦编辑源码。 */
export const tablePlugin: MarkdownLivePlugin = {
  id: 'table',
  buildBlockDecorations(ctx) {
    ctx.tree.iterate({
      enter(ref) {
        if (ref.name !== 'Table') return
        if (ctx.isInsideClaimedBlock(ref.from, ref.to)) return false

        const startLine = ctx.doc.lineAt(ref.from)
        const endLine = ctx.doc.lineAt(Math.max(ref.from, ref.to - 1))
        if (ctx.intersectsSelection(startLine.from, endLine.to)) return false

        const source = ctx.doc.sliceString(startLine.from, endLine.to).trim()
        ctx.claimBlockRange(startLine.from, endLine.to)
        ctx.addBlockReplace(
          startLine.from,
          endLine.to,
          new HyperBlockWidget('table', source, ctx.runtime.getOnBlockRendered, ctx.runtime.getEngine()),
        )
        return false
      },
    })
  },
}
