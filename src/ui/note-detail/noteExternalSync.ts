import type { EntityIcon } from '../../entityIcon'
import type { HyperCortexNoteManifestV1 } from '../../noteSchema'
import type { NoteBaseFields } from './noteDetailTools'

/**
 * 笔记详情会话的持久化元信息与外部快照调和规则（纯函数，无副作用）。
 * 统一约束：采纳盘上已持久化的元信息时，基线与未改动草稿必须同步推进，绝不产生假脏状态。
 */

export type PersistedNoteMetaPatch = {
  title?: string
  description?: string
  icon?: EntityIcon
  /** 为 true 时显式采用 patch.icon（含 undefined 表示恢复默认图标）。 */
  hasIcon?: boolean
  updatedAtMs?: number
}

export type ExternalSnapshotAction = 'ignore' | 'refresh' | 'conflict'

/** 从权威 manifest 构造会话已保存基线：空简介按空串保留，不回退旧索引值。 */
export function buildLoadedBaseFields(manifest: HyperCortexNoteManifestV1): NoteBaseFields {
  return {
    title: String(manifest.title || '').trim() || '未命名',
    description: typeof manifest.description === 'string' ? manifest.description : '',
    tags: (manifest.tags || []).slice(),
    resources: (manifest.resources || []).slice(),
  }
}

/**
 * 调和应用内别处（如索引页/侧边栏信息编辑）已落盘的标题/简介：
 * - 基线始终推进到已落盘值；
 * - 对应草稿字段仅在尚未被用户改动时同步推进，已改动的字段以用户草稿优先。
 */
export function reconcilePersistedMeta(input: {
  base: NoteBaseFields
  draft: NoteBaseFields
  patch: Pick<PersistedNoteMetaPatch, 'title' | 'description'>
}): { base: NoteBaseFields; draft: NoteBaseFields } {
  const { base, draft, patch } = input
  const nextBase: NoteBaseFields = {
    title: base.title,
    description: base.description,
    tags: base.tags.slice(),
    resources: base.resources.slice(),
  }
  const nextDraft: NoteBaseFields = {
    title: draft.title,
    description: draft.description,
    tags: draft.tags.slice(),
    resources: draft.resources.slice(),
  }

  if (patch.title !== undefined) {
    const persistedTitle = String(patch.title || '').trim() || '未命名'
    const titleWasClean = draft.title === base.title
    nextBase.title = persistedTitle
    if (titleWasClean) nextDraft.title = persistedTitle
  }

  if (patch.description !== undefined) {
    const persistedDescription = typeof patch.description === 'string' ? patch.description : ''
    const descriptionWasClean = draft.description === base.description
    nextBase.description = persistedDescription
    if (descriptionWasClean) nextDraft.description = persistedDescription
  }

  return { base: nextBase, draft: nextDraft }
}

/** 判定外部快照的处置动作：旧/同版本忽略，新版本按会话是否真的存在未保存改动分流。 */
export function decideExternalSnapshotAction(input: {
  dirty: boolean
  incomingUpdatedAtMs: number
  currentUpdatedAtMs: number
}): ExternalSnapshotAction {
  if (input.incomingUpdatedAtMs <= input.currentUpdatedAtMs) return 'ignore'
  return input.dirty ? 'conflict' : 'refresh'
}
