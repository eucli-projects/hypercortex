import { createTextContentStore } from '../content'
import type { FaceViewPlugin } from '../protocol'
import { ListContentPreview } from './contentPreview'
import { ListDiffView } from './ListDiffView'
import { ListEditView } from './editView'
import { extractListFaceRefs } from './extractRefs'
import { areListContentsEquivalent } from './listDocument'
import { ListReadView } from './readView'

/** 列表面（list）的界面半包：阅读态视窗、编辑态视窗、内容预览、结构化 Diff 与引用提取。 */
export const listFaceViewPlugin: FaceViewPlugin = {
  kind: 'list',
  defaultViewState: {},
  ReadView: ListReadView,
  EditView: ListEditView,
  createContentStore: ({ initialContent, savedContent }) =>
    createTextContentStore(initialContent, savedContent ?? initialContent, areListContentsEquivalent),
  ContentPreview: ListContentPreview,
  DiffView: ListDiffView,
  extractRefs: extractListFaceRefs,
}
