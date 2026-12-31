import { parseNotePlaceholderBody } from '../../../../notePlaceholder'
import { InlineNoteRefWidget, type InlineNoteRefState } from '../../HyperCodeMirrorWidgets'
import type { MarkdownLivePlugin } from '../types'

const NOTE_REF_PATTERN = /\[\[([^\]\n]+?)\]\]/g

/**
 * HyperCortex 双向笔记引用插件：
 * - 与阅读态共享同一占位符解析规则与三态判定（正常含面徽标 / 面已失效 / 笔记不存在）；
 * - 严格按单个引用区间的光标相交决定展开源码还是渲染为可跳转胶囊，同行其余引用互不干扰；
 * - 普通点击落光标即展开编辑源码，Ctrl/Cmd+点击直接跳转到目标笔记/指定面。
 */
export const noteRefPlugin: MarkdownLivePlugin = {
  id: 'note-ref',

  buildInlineDecorations(ctx) {
    const doc = ctx.doc
    const noteIndexMap = ctx.runtime.getNoteIndexMap()

    for (let ln = 1; ln <= doc.lines; ln++) {
      const line = doc.line(ln)
      if (!line.text.includes('[[')) continue
      if (ctx.isInsideClaimedBlock(line.from, line.to)) continue

      NOTE_REF_PATTERN.lastIndex = 0
      for (let m = NOTE_REF_PATTERN.exec(line.text); m; m = NOTE_REF_PATTERN.exec(line.text)) {
        const raw = m[0] || ''
        if (!raw) continue
        const from = line.from + m.index
        const to = from + raw.length
        if (ctx.isInsideCode(from, to) || ctx.isInsideClaimedBlock(from, to)) continue
        if (ctx.intersectsSelection(from, to)) continue

        const parsed = parseNotePlaceholderBody(String(m[1] || '').trim())
        if (!parsed?.noteId) continue

        const noteId = parsed.noteId
        const faceId = String(parsed.face || '').trim()
        const meta = noteIndexMap ? noteIndexMap[noteId] : undefined
        const hasIndex = Boolean(noteIndexMap)
        const label = String(parsed.title || '').trim() || String(meta?.title || '').trim() || '未知笔记'
        const remarks = String(parsed.remarks || '').trim()

        let state: InlineNoteRefState = 'ok'
        if (hasIndex && !meta) {
          state = 'broken'
        } else if (faceId && meta?.faceIds && meta.faceIds.length > 0 && !meta.faceIds.includes(faceId)) {
          state = 'face-gone'
        }

        ctx.addReplace(
          from,
          to,
          new InlineNoteRefWidget(noteId, faceId, label, state, remarks, ctx.runtime.getOnOpenNoteRef),
        )
      }
    }
  },
}
