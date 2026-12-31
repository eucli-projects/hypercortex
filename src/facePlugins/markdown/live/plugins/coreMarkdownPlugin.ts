import { BulletWidget, HorizontalRuleWidget, TaskCheckboxWidget } from '../../HyperCodeMirrorWidgets'
import { spanContainedIn } from '../cursorRange'
import type { LiveInlineBuildContext, MarkdownLivePlugin, MarkdownSyntaxNode } from '../types'

const HEADING_LEVEL_BY_NODE: Record<string, number> = {
  ATXHeading1: 1,
  ATXHeading2: 2,
  ATXHeading3: 3,
  ATXHeading4: 4,
  ATXHeading5: 5,
  ATXHeading6: 6,
}

function directChildrenByName(node: MarkdownSyntaxNode, name: string): MarkdownSyntaxNode[] {
  const out: MarkdownSyntaxNode[] = []
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (child.name === name) out.push(child)
  }
  return out
}

function findDescendantByName(node: MarkdownSyntaxNode, name: string): MarkdownSyntaxNode | null {
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (child.name === name) return child
    const nested = findDescendantByName(child, name)
    if (nested) return nested
  }
  return null
}

function decorateDelimiterPair(
  ctx: LiveInlineBuildContext,
  node: MarkdownSyntaxNode,
  markName: string,
  contentClass: string,
) {
  const marks = directChildrenByName(node, markName)
  if (marks.length < 2) return
  const open = marks[0]
  const close = marks[marks.length - 1]
  const touched = ctx.intersectsSelection(node.from, node.to)

  if (touched) {
    ctx.addMark(open.from, open.to, 'cm-hc-syntax-mark')
    ctx.addMark(close.from, close.to, 'cm-hc-syntax-mark')
  } else {
    ctx.addReplace(open.from, open.to)
    ctx.addReplace(close.from, close.to)
  }
  if (open.to < close.from) {
    ctx.addMark(open.to, close.from, contentClass)
  }
}

function decorateHeading(ctx: LiveInlineBuildContext, node: MarkdownSyntaxNode, level: number) {
  const line = ctx.doc.lineAt(node.from)
  const levelClass = level <= 4 ? `cm-hc-h${level}-line` : 'cm-hc-h4-line'
  ctx.addLine(line.from, `cm-hc-heading-line ${levelClass}`)

  const marks = directChildrenByName(node, 'HeaderMark')
  if (!marks.length) return
  const openMark = marks[0]
  const afterOpen = openMark.to < ctx.doc.length && ctx.doc.sliceString(openMark.to, openMark.to + 1) === ' '
    ? openMark.to + 1
    : openMark.to
  const touched = ctx.intersectsSelection(node.from, node.to)

  if (touched) {
    ctx.addMark(openMark.from, afterOpen, 'cm-hc-syntax-mark')
  } else {
    ctx.addReplace(openMark.from, afterOpen)
  }

  // 闭合型 ATX 标题尾部 # 标记（如 "# Title #"）同样按光标态隐藏/显形。
  if (marks.length > 1) {
    const closeMark = marks[marks.length - 1]
    const beforeClose = closeMark.from > openMark.to && ctx.doc.sliceString(closeMark.from - 1, closeMark.from) === ' '
      ? closeMark.from - 1
      : closeMark.from
    if (touched) ctx.addMark(beforeClose, closeMark.to, 'cm-hc-syntax-mark')
    else ctx.addReplace(beforeClose, closeMark.to)
  }
}

function decorateLink(ctx: LiveInlineBuildContext, node: MarkdownSyntaxNode, isImage: boolean) {
  const marks = directChildrenByName(node, 'LinkMark')
  const urlNode = directChildrenByName(node, 'URL')[0]
  if (marks.length < 2) return
  const openBracket = marks[0]
  const closeBracket = marks[1]
  const touched = ctx.intersectsSelection(node.from, node.to)

  if (touched) {
    for (const m of marks) ctx.addMark(m.from, m.to, 'cm-hc-syntax-mark')
    if (urlNode) ctx.addMark(urlNode.from, urlNode.to, 'cm-hc-link-url')
    if (openBracket.to < closeBracket.from) {
      ctx.addMark(openBracket.to, closeBracket.from, isImage ? 'cm-hc-image-alt' : 'cm-hc-link-text')
    }
    return
  }

  ctx.addReplace(openBracket.from, openBracket.to)
  if (openBracket.to < closeBracket.from) {
    ctx.addMark(openBracket.to, closeBracket.from, isImage ? 'cm-hc-image-alt' : 'cm-hc-link-text')
  }
  if (closeBracket.from < node.to) {
    ctx.addReplace(closeBracket.from, node.to)
  }
}

function decorateBlockquote(ctx: LiveInlineBuildContext, node: MarkdownSyntaxNode) {
  const startLn = ctx.doc.lineAt(node.from).number
  const endLn = ctx.doc.lineAt(Math.max(node.from, node.to - 1)).number
  for (let ln = startLn; ln <= endLn; ln++) {
    const line = ctx.doc.line(ln)
    if (ctx.isInsideClaimedBlock(line.from, line.to)) continue
    const parts = ['cm-hc-blockquote-line']
    if (ln === startLn) parts.push('cm-hc-blockquote-first')
    if (ln === endLn) parts.push('cm-hc-blockquote-last')
    ctx.addLine(line.from, parts.join(' '))
  }
}

function decorateQuoteMark(ctx: LiveInlineBuildContext, node: MarkdownSyntaxNode) {
  const after = node.to < ctx.doc.length && ctx.doc.sliceString(node.to, node.to + 1) === ' ' ? node.to + 1 : node.to
  if (ctx.intersectsSelection(node.from, after)) {
    ctx.addMark(node.from, after, 'cm-hc-blockquote-marker')
  } else {
    ctx.addReplace(node.from, after)
  }
}

function decorateListItem(ctx: LiveInlineBuildContext, node: MarkdownSyntaxNode) {
  const listMark = directChildrenByName(node, 'ListMark')[0]
  if (!listMark) return
  const line = ctx.doc.lineAt(listMark.from)
  if (ctx.isInsideClaimedBlock(line.from, line.to)) return

  const taskNode = directChildrenByName(node, 'Task')[0]
  const taskMarker = taskNode ? findDescendantByName(taskNode, 'TaskMarker') : null

  if (taskMarker) {
    const prefixFrom = listMark.from
    const prefixTo =
      taskMarker.to < line.to && ctx.doc.sliceString(taskMarker.to, taskMarker.to + 1) === ' '
        ? taskMarker.to + 1
        : taskMarker.to
    const rawMarker = ctx.doc.sliceString(taskMarker.from, taskMarker.to)
    const checked = /\[[xX]\]/.test(rawMarker)

    if (ctx.intersectsSelection(prefixFrom, prefixTo)) {
      ctx.addMark(listMark.from, listMark.to, 'cm-hc-list-marker')
      ctx.addMark(taskMarker.from, taskMarker.to, 'cm-hc-list-marker')
    } else {
      ctx.addReplace(prefixFrom, prefixTo, new TaskCheckboxWidget(checked, taskMarker.from, taskMarker.to))
    }

    if (checked && prefixTo < line.to) {
      ctx.addMark(prefixTo, line.to, 'cm-hc-task-done')
    }
    return
  }

  const markText = ctx.doc.sliceString(listMark.from, listMark.to).trim()
  const isBullet = markText === '-' || markText === '*' || markText === '+'
  const afterMark =
    listMark.to < line.to && ctx.doc.sliceString(listMark.to, listMark.to + 1) === ' '
      ? listMark.to + 1
      : listMark.to

  if (!isBullet) {
    ctx.addMark(listMark.from, afterMark, 'cm-hc-list-marker')
    return
  }

  if (ctx.intersectsSelection(listMark.from, afterMark)) {
    ctx.addMark(listMark.from, afterMark, 'cm-hc-list-marker')
  } else {
    ctx.addReplace(listMark.from, afterMark, new BulletWidget(0))
  }
}

/**
 * 标准 Markdown（含 GFM）AST 光标级实时预览插件：
 * 全量基于 Lezer 语法树节点遍历，精确按光标/选区相交范围展开或隐藏语法符号。
 */
export const coreMarkdownPlugin: MarkdownLivePlugin = {
  id: 'core-markdown',
  buildInlineDecorations(ctx) {
    ctx.tree.iterate({
      enter(ref) {
        const name = ref.name
        if (name === 'FencedCode' || name === 'CodeBlock' || name === 'Table') {
          return false
        }
        // 容器节点（如跨行 Paragraph）可能仅与某一行块级附件/公式部分重叠：
        // 只有整棵子树完全被已认领块包裹时才中止下潜，避免漏渲染相邻行的行内语法。
        if (spanContainedIn(ctx.claimedBlocks, ref.from, ref.to)) {
          return false
        }

        const headingLevel = HEADING_LEVEL_BY_NODE[name]
        if (headingLevel) {
          if (!ctx.isInsideClaimedBlock(ref.from, ref.to)) decorateHeading(ctx, ref.node, headingLevel)
          return
        }

        if (name === 'StrongEmphasis') {
          if (!ctx.isInsideClaimedBlock(ref.from, ref.to)) decorateDelimiterPair(ctx, ref.node, 'EmphasisMark', 'cm-hc-bold')
          return
        }
        if (name === 'Emphasis') {
          if (!ctx.isInsideClaimedBlock(ref.from, ref.to)) decorateDelimiterPair(ctx, ref.node, 'EmphasisMark', 'cm-hc-italic')
          return
        }
        if (name === 'Strikethrough') {
          if (!ctx.isInsideClaimedBlock(ref.from, ref.to)) decorateDelimiterPair(ctx, ref.node, 'StrikethroughMark', 'cm-hc-strikethrough')
          return
        }
        if (name === 'InlineCode') {
          if (!ctx.isInsideClaimedBlock(ref.from, ref.to)) decorateDelimiterPair(ctx, ref.node, 'CodeMark', 'cm-hc-inline-code')
          return false
        }
        if (name === 'Escape') {
          if (!ctx.isInsideClaimedBlock(ref.from, ref.to) && ref.to - ref.from >= 2) {
            if (ctx.intersectsSelection(ref.from, ref.to)) {
              ctx.addMark(ref.from, ref.from + 1, 'cm-hc-syntax-mark')
            } else {
              ctx.addReplace(ref.from, ref.from + 1)
            }
          }
          return false
        }
        if (name === 'Link') {
          if (!ctx.isInsideClaimedBlock(ref.from, ref.to)) decorateLink(ctx, ref.node, false)
          return
        }
        if (name === 'Image') {
          if (!ctx.isInsideClaimedBlock(ref.from, ref.to)) decorateLink(ctx, ref.node, true)
          return false
        }
        if (name === 'Blockquote') {
          decorateBlockquote(ctx, ref.node)
          return
        }
        if (name === 'QuoteMark') {
          if (!ctx.isInsideClaimedBlock(ref.from, ref.to)) decorateQuoteMark(ctx, ref.node)
          return false
        }
        if (name === 'ListItem') {
          decorateListItem(ctx, ref.node)
          return
        }
        if (name === 'HorizontalRule') {
          if (!ctx.isInsideClaimedBlock(ref.from, ref.to)) {
            if (ctx.intersectsSelection(ref.from, ref.to)) {
              ctx.addMark(ref.from, ref.to, 'cm-hc-syntax-mark')
            } else {
              ctx.addReplace(ref.from, ref.to, new HorizontalRuleWidget())
            }
          }
          return false
        }
      },
    })
  },
}
