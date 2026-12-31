import { ASSET_MARKER_PATTERN, parseAssetMarkerBody } from '../../../../assetMarker'
import { AssetPlaceholderWidget } from '../../HyperCodeMirrorWidgets'
import type { MarkdownLivePlugin } from '../types'

const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'bmp', 'svg'])

type AssetOccurrence = {
  from: number
  to: number
  lineFrom: number
  lineTo: number
  inline: boolean
  isBlockPreview: boolean
  source: string
}

function scanAssetMarkersInLine(lineText: string, lineFrom: number, lineTo: number): AssetOccurrence[] {
  if (!lineText.includes('{{asset:')) return []
  const out: AssetOccurrence[] = []
  ASSET_MARKER_PATTERN.lastIndex = 0

  for (let m = ASSET_MARKER_PATTERN.exec(lineText); m; m = ASSET_MARKER_PATTERN.exec(lineText)) {
    const raw = m[0] || ''
    const parsed = parseAssetMarkerBody(String(m[1] || ''))
    if (!raw || !parsed) continue
    const from = lineFrom + m.index
    const to = from + raw.length
    const marker = raw.trim()
    const inline = lineText.trim() !== marker
    const isBlockPreview = !inline || IMAGE_EXTS.has(parsed.ext)
    out.push({ from, to, lineFrom, lineTo, inline, isBlockPreview, source: marker })
  }
  return out
}

/**
 * HyperCortex 附件占位符实时预览插件（{{asset:...}}）：
 * - 独占行占位符与图片占位符走块级预览（StateField），行内非图片附件走胶囊贴纸（ViewPlugin）；
 * - 严格按单个占位符的光标边界展开源码，同行其它语法不受打扰；
 * - 依托 Lezer AST 自动跳过代码块与行内代码中的占位符示例文本。
 */
export const assetPlaceholderPlugin: MarkdownLivePlugin = {
  id: 'asset-placeholder',

  buildBlockDecorations(ctx) {
    const doc = ctx.doc
    for (let ln = 1; ln <= doc.lines; ln++) {
      const line = doc.line(ln)
      const items = scanAssetMarkersInLine(line.text, line.from, line.to)
      for (const item of items) {
        if (!item.isBlockPreview) continue
        if (ctx.isInsideCode(item.from, item.to) || ctx.isInsideClaimedBlock(item.from, item.to)) continue

        const replaceFrom = item.inline ? item.from : item.lineFrom
        const replaceTo = item.inline ? item.to : item.lineTo
        if (ctx.intersectsSelection(replaceFrom, replaceTo)) continue

        ctx.claimBlockRange(replaceFrom, replaceTo)
        ctx.addBlockReplace(
          replaceFrom,
          replaceTo,
          new AssetPlaceholderWidget(item.source, ctx.runtime.getOnBlockRendered, false, ctx.runtime.getEngine()),
        )
      }
    }
  },

  buildInlineDecorations(ctx) {
    const doc = ctx.doc
    for (let ln = 1; ln <= doc.lines; ln++) {
      const line = doc.line(ln)
      const items = scanAssetMarkersInLine(line.text, line.from, line.to)
      for (const item of items) {
        if (item.isBlockPreview) continue
        if (ctx.isInsideCode(item.from, item.to) || ctx.isInsideClaimedBlock(item.from, item.to)) continue
        if (ctx.intersectsSelection(item.from, item.to)) continue

        ctx.addReplace(
          item.from,
          item.to,
          new AssetPlaceholderWidget(item.source, ctx.runtime.getOnBlockRendered, true, ctx.runtime.getEngine()),
        )
      }
    }
  },
}
