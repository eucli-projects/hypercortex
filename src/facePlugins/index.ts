import { htmlFaceViewPlugin } from './html'
import { listFaceViewPlugin } from './list'
import { markdownFaceViewPlugin } from './markdown'
import { mindmapFaceViewPlugin } from './mindmap'
import { registerFaceViewPlugin } from './protocol'

/**
 * 官方面视窗插件装配清单：宿主只登记插件模块，不包含任何具体面的界面实现。
 * 声明与视窗实现的一致性校验在声明写入仓库时执行（setFaceDeclarations）。
 */
export function assembleFaceViewPlugins(): void {
  registerFaceViewPlugin(markdownFaceViewPlugin)
  registerFaceViewPlugin(htmlFaceViewPlugin)
  registerFaceViewPlugin(mindmapFaceViewPlugin)
  registerFaceViewPlugin(listFaceViewPlugin)
}

assembleFaceViewPlugins()

export { getFaceViewPlugin, listFaceViewPlugins, validateFaceViewPluginsAgainstDeclarations } from './protocol'
export { TextDiffView } from './diff/TextDiffView'
export { useFaceContent } from './content'
export {
  faceManifestFromDeclaration,
  filterCreatableFaceDeclarations,
  getCreatableFaceDeclarations,
  getFaceDeclaration,
  getFaceDeclarations,
  getFaceKindOrder,
  requireFaceDeclaration,
  resolveFaceCapabilities,
  resolveFaceKindLabel,
  resolveFaceLabel,
  setFaceDeclarations,
  useFaceDeclarations,
} from './declarations'
export {
  isFaceShortcutCustomized,
  listDeclaredFaceShortcutGroups,
  normalizeFacePluginShortcutsContainer,
  resolveFaceShortcutBindings,
  updateFacePluginShortcutOverride,
} from './shortcuts'
export type {
  FaceContentPreviewProps,
  FaceContentStore,
  FaceDiffViewProps,
  FaceEditViewProps,
  FaceNoteChrome,
  FaceReadViewProps,
  FaceSettingField,
  FaceSettingOption,
  FaceShortcutDeclaration,
  FaceViewContext,
  FaceViewPlugin,
} from './protocol'
export type { FacePluginShortcutsMap, FaceShortcutGroup, ResolvedFaceShortcutItem } from './shortcuts'
export type { FaceManifestOverrides } from './declarations'
export type { FaceDeclaration } from '../shared/faceDeclarations'
