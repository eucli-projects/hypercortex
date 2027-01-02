import { createTextContentStore } from '../content'
import type { FaceViewPlugin } from '../protocol'
import { MindmapContentPreview } from './contentPreview'
import { MindmapDiffView } from './MindmapDiffView'
import { MindmapEditView } from './editView'
import { extractMindmapFaceRefs } from './extractRefs'
import { areMindmapContentsEquivalent } from './mindmapContent'
import { MINDMAP_FACE_SHORTCUTS } from './mindmapShortcuts'
import { MindmapReadView } from './readView'

/** 思维导图面（mindmap）的界面半包：自主接管主舞台并呈现内部顶栏、全幅画布、导图 Diff 与悬浮工具条。 */
export const mindmapFaceViewPlugin: FaceViewPlugin = {
  kind: 'mindmap',
  defaultViewState: {},
  ReadView: MindmapReadView,
  EditView: MindmapEditView,
  createContentStore: ({ initialContent, savedContent }) =>
    createTextContentStore(initialContent, savedContent ?? initialContent, areMindmapContentsEquivalent),
  ContentPreview: MindmapContentPreview,
  DiffView: MindmapDiffView,
  diffLayout: 'canvas',
  extractRefs: extractMindmapFaceRefs,
  shortcuts: MINDMAP_FACE_SHORTCUTS,
}
