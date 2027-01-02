import { createTextContentStore } from '../content'
import { TextDiffView } from '../diff/TextDiffView'
import type { FaceViewPlugin } from '../protocol'
import { MarkdownFaceContentPreview } from './contentPreview'
import { MarkdownEditView } from './editView'
import { extractMarkdownFaceRefs } from './extractRefs'
import { MarkdownReadView } from './readView'

/** 文本面（markdown）的界面半包：阅读态视窗、编辑态视窗、静态快照预览、源码 Diff 与引用提取。 */
export const markdownFaceViewPlugin: FaceViewPlugin = {
  kind: 'markdown',
  defaultViewState: { mode: 'live' },
  ReadView: MarkdownReadView,
  EditView: MarkdownEditView,
  ContentPreview: MarkdownFaceContentPreview,
  DiffView: TextDiffView,
  createContentStore: ({ initialContent, savedContent }) => createTextContentStore(initialContent, savedContent ?? initialContent),
  extractRefs: extractMarkdownFaceRefs,
}
