import { extractRefsFromText, type NoteRef } from '../../noteRefs'
import { tryParseListDocument, walkListTexts } from './listDocument'

/** 列表面引用提取：遍历一级条目与二级子项正文，按 noteId+faceId 去重产出系统引用。 */
export function extractListFaceRefs(content: string): NoteRef[] {
  const doc = tryParseListDocument(content)
  if (!doc) return []
  const byKey = new Map<string, NoteRef>()
  walkListTexts(doc, text => {
    for (const ref of extractRefsFromText(text)) {
      byKey.set(`${ref.noteId}\u0000${ref.faceId || ''}`, ref)
    }
  })
  return Array.from(byKey.values())
}
