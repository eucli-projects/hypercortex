import type * as React from 'react'

import type { HyperCortexNoteManifestV1, HyperCortexNoteResourceRef } from '../../noteSchema'
import type { NoteMeta, VaultScope } from '../../core'
import type { HyperCortexGateway } from '../../gateway'
import type { HyperCortexNoteFaceManifestV2 } from '../../noteFaces'
import type { HyperCortexGraphSettingsV1 } from '../../graphSettings'
import type { HyperCortexFavoritesDocV1 } from '../../favorites'

import type { NoteBaseFields, NoteFaceId } from './noteDetailTools'
import type { PersistedNoteMetaPatch } from './noteExternalSync'

export type NoteDetailSnapshotV1 = {
  baseFields: NoteBaseFields
  faceManifests: Record<string, HyperCortexNoteFaceManifestV2>
  /** 会话迁移时带走的面草稿内容（含未保存改动）。 */
  faceContents: Record<string, string>
  /** 会话迁移时带走的各面已保存内容（放弃改动时回退用）。 */
  savedFaceContents: Record<string, string>
  editing: boolean
  faceViewState: Record<string, unknown>
  face: NoteFaceId
  faces: NoteFaceId[]
  editTitle: string
  editDescription: string
  editTags: string[]
  editResources: HyperCortexNoteResourceRef[]
  /** 未回车的标签输入文本（会话迁移时保留）。 */
  tagInput: string
  noteTimes: { createdAtMs: number; updatedAtMs: number }
  infoSidebarVisible: boolean
}

export type NoteDetailSessionHandle = {
  isDirty: () => boolean
  isSaving: () => boolean
  enterEditMode: () => void
  toggleMode: () => void
  cycleFace: () => void
  save: () => Promise<void>
  discardChanges: () => void
  reload: () => Promise<void>
  /** 采纳应用内别处（索引页/侧边栏）已落盘的元信息或图标变更，同步基线与版本标记。 */
  syncPersistedMeta: (patch: PersistedNoteMetaPatch) => void
}

/** 外部改动冲突：本地未保存改动与外部传入的同一笔记改动并存时，暂存外部版本供三栏对照与选择。 */
export type NoteConflictState = {
  manifest: HyperCortexNoteManifestV1
  contents: Record<string, string>
}

export type NoteDetailSessionProps = {
  gateway: HyperCortexGateway
  scope: VaultScope
  note: NoteMeta
  visible: boolean
  /** 全局顶部栏中段槽位：活动笔记会话把跨面切换器经 portal 渲染至此。 */
  faceBarSlot?: HTMLElement | null
  bodyScrollRef?: React.Ref<HTMLDivElement>
  noteIndexMap: Record<string, { title: string; faceIds?: string[] }>
  allNotesById: Record<string, NoteMeta>
  refRelationsEpoch: number
  /** 外部改动信号：仓库笔记被外部改动时自增，会话据此就地刷新或提示冲突。 */
  externalChangeSignal?: number
  faceSwitchRequest?: { noteId: string; faceId: string; seq: number } | null
  faceSwitchLatestSeq?: number
  onFaceSwitchConsumed?: (seq: number) => void
  consumeInitSnapshot: (noteId: string) => NoteDetailSnapshotV1 | null
  onOpenNote: (note: NoteMeta, faceId?: string) => void
  onEnsureNoteCardInfoLoaded?: (meta: NoteMeta) => void | Promise<void>
  onDirtyChange?: (payload: { noteId: string; dirty: boolean }) => void
  onSaved: (payload: {
    originalId: string
    meta: NoteMeta
    snapshotForNewId?: NoteDetailSnapshotV1
  }) => void
  trashEnabled: boolean
  onRequestDeleteNote: (payload: { note: NoteMeta; mode: 'trash' | 'permanent' }) => Promise<void> | void
  favoritesDoc?: HyperCortexFavoritesDocV1 | null
  onFavoriteSaved?: (doc: HyperCortexFavoritesDocV1) => void
  /** 「收藏于」标签点击：把右侧收藏夹栏切到该收藏夹并指明该笔记条目。 */
  onRevealNoteInFavorites?: (folderId: string) => void
  onPlayingChange?: (playing: boolean) => void
  facePluginGlobalSettings?: Record<string, Record<string, unknown>>
  facePluginShortcuts?: Record<string, Record<string, string>>
  globalFaceKindOrder?: readonly string[]
  /** 全局关系图的持久化外观设置：局部关系图复用其外观，但不可在此修改。 */
  graphSettings: HyperCortexGraphSettingsV1
}
