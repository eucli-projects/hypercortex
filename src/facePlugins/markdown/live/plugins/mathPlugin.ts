import { HyperBlockWidget, InlineMathWidget } from '../../HyperCodeMirrorWidgets'
import type { MarkdownLivePlugin } from '../types'

function isLatexFenceLine(text: string): boolean {
  return String(text || '').trim() === '$$'
}

function isSingleLineDisplayLatex(text: string): boolean {
  const trimmed = String(text || '').trim()
  return trimmed.length > 4 && trimmed.startsWith('$$') && trimmed.endsWith('$$')
}

function findInlineMathInLine(lineText: string): Array<{ from: number; to: number; tex: string }> {
  const out: Array<{ from: number; to: number; tex: string }> = []
  const isEscaped = (i: number) => i > 0 && lineText[i - 1] === '\\'

  for (let i = 0; i < lineText.length; i++) {
    if (lineText[i] !== '$' || isEscaped(i)) continue
    if (lineText[i + 1] === '$') {
      i++
      continue
    }
    if (i + 1 >= lineText.length || /\s/.test(lineText[i + 1])) continue

    let j = i + 1
    for (; j < lineText.length; j++) {
      if (lineText[j] !== '$' || isEscaped(j)) continue
      if (lineText[j - 1] === '$') continue
      break
    }
    if (j >= lineText.length) break
    if (/\s/.test(lineText[j - 1])) continue
    // 闭合 $ 紧跟数字（如 "$5 to $10"）多为货币文本，避免误判。
    if (j + 1 < lineText.length && /\d/.test(lineText[j + 1])) continue

    const tex = lineText.slice(i + 1, j).trim()
    if (!tex || !/[A-Za-z\\]|[_^]/.test(tex)) {
      i = j
      continue
    }
    out.push({ from: i, to: j + 1, tex })
    i = j
  }
  return out
}

/**
 * KaTeX 数学公式实时预览插件：
 * - 块级公式（$$ ... $$ 与单行 $$...$$）：离焦渲染成居中展示公式，光标进入立刻展开源码；
 * - 行内公式（$...$）：严格按单个公式的光标边界展开/收回，同行其余公式与语法互不打扰；
 * - 严格跳过代码块与行内代码内的 $ 字符，并防货币金额误判。
 */
export const mathPlugin: MarkdownLivePlugin = {
  id: 'math',

  buildBlockDecorations(ctx) {
    const doc = ctx.doc
    for (let ln = 1; ln <= doc.lines; ln++) {
      const line = doc.line(ln)
      if (ctx.isInsideCode(line.from, line.to) || ctx.isInsideClaimedBlock(line.from, line.to)) continue

      if (isLatexFenceLine(line.text)) {
        let endLn = -1
        for (let j = ln + 1; j <= doc.lines; j++) {
          const candidate = doc.line(j)
          if (ctx.isInsideCode(candidate.from, candidate.to)) break
          if (isLatexFenceLine(candidate.text)) {
            endLn = j
            break
          }
        }
        if (endLn > ln) {
          const endLine = doc.line(endLn)
          if (!ctx.intersectsSelection(line.from, endLine.to)) {
            const source = doc.sliceString(line.from, endLine.to)
            ctx.claimBlockRange(line.from, endLine.to)
            ctx.addBlockReplace(
              line.from,
              endLine.to,
              new HyperBlockWidget('latex', source, ctx.runtime.getOnBlockRendered, ctx.runtime.getEngine()),
            )
          }
          ln = endLn
          continue
        }
      }

      if (isSingleLineDisplayLatex(line.text)) {
        if (!ctx.intersectsSelection(line.from, line.to)) {
          const source = doc.sliceString(line.from, line.to)
          ctx.claimBlockRange(line.from, line.to)
          ctx.addBlockReplace(
            line.from,
            line.to,
            new HyperBlockWidget('latex', source, ctx.runtime.getOnBlockRendered, ctx.runtime.getEngine()),
          )
        }
      }
    }
  },

  buildInlineDecorations(ctx) {
    const doc = ctx.doc
    for (let ln = 1; ln <= doc.lines; ln++) {
      const line = doc.line(ln)
      if (!line.text.includes('$')) continue
      if (ctx.isInsideClaimedBlock(line.from, line.to)) continue
      if (isLatexFenceLine(line.text) || isSingleLineDisplayLatex(line.text)) continue

      const ranges = findInlineMathInLine(line.text)
      for (const r of ranges) {
        const from = line.from + r.from
        const to = line.from + r.to
        if (ctx.isInsideCode(from, to) || ctx.isInsideClaimedBlock(from, to)) continue
        if (ctx.intersectsSelection(from, to)) continue
        ctx.addReplace(
          from,
          to,
          new InlineMathWidget(r.tex, ctx.runtime.getWriteClipboardText, ctx.runtime.getShowToast),
        )
      }
    }
  },
}
