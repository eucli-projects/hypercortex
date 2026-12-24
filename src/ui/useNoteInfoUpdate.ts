import * as React from 'react'
import { type HyperCortexIndexV1, type NoteMeta } from '../core'
import { isDraftNoteId } from '../drafts'
import type { EntityIcon } from '../entityIcon'
import type { HyperCortexGateway } from '../gateway'
import type { HyperCortexNoteManifestV1 } from '../noteSchema'
import type { NoteDetailSessionHandle } from './NoteDetailSession'

// 笔记信息更新：草稿暂无所在目录时拒绝；真实笔记读 manifest 后经统一通道提交笔记级元数据，内容不动。
// 由中心编排的动作组合段在笔记会话之后、收藏夹动作之前接线。
export function useNoteInfoUpdate(opts: {
  gateway: HyperCortexGateway
  setNoteIndex: React.Dispatch<React.SetStateAction<HyperCortexIndexV1 | null>>
  refreshNoteCardInfo: (meta: NoteMeta) => Promise<void>
  noteSessionHandlesRef?: React.MutableRefObject<Record<string, NoteDetailSessionHandle | null>>
}) {
  const { gateway, setNoteIndex, refreshNoteCardInfo, noteSessionHandlesRef } = opts

  return React.useCallback(
    async (note: NoteMeta, patch: { title: string; description: string }) => {
      const dir = String(note.dir || '').trim()
      if (isDraftNoteId(note.id) || !dir) {
        void gateway.host.toast('草稿暂无所在目录（请先保存后再编辑信息）')
        return
      }
      try {
        // 笔记信息更新走统一通道：读 manifest + 提交笔记级元数据，内容不动。
        const loaded = await gateway.notes.loadNoteManifest('library', dir)
        const result = await gateway.notes.saveNoteFaces('library', {
          id: note.id,
          packageDir: dir,
          title: patch.title,
          description: patch.description,
          tags: loaded.tags,
          createdAtMs: loaded.createdAtMs,
          resources: loaded.resources,
          faceKinds: [],
          faces: [],
        })
        setNoteIndex(prev => {
          const current = prev || { version: 1, notes: {} }
          return { ...current, notes: { ...(current.notes || {}), [note.id]: result.meta } }
        })
        noteSessionHandlesRef?.current[note.id]?.syncPersistedMeta({
          title: result.manifest.title,
          description: result.manifest.description,
          updatedAtMs: result.manifest.updatedAtMs,
        })
        void refreshNoteCardInfo(result.meta).catch(() => {})
        void gateway.host.toast('笔记信息已更新')
      } catch (err: any) {
        void gateway.host.toast(`更新笔记信息失败：${String(err?.message || err || '未知错误')}`)
      }
    },
    [gateway, noteSessionHandlesRef, refreshNoteCardInfo, setNoteIndex],
  )
}

// 笔记图标更新后的界面同步：图标已由编辑器落盘，这里只把最新图标写回笔记索引并刷新卡片信息。
export function useNoteIconUpdate(opts: {
  setNoteIndex: React.Dispatch<React.SetStateAction<HyperCortexIndexV1 | null>>
  refreshNoteCardInfo: (meta: NoteMeta) => Promise<void>
  noteSessionHandlesRef?: React.MutableRefObject<Record<string, NoteDetailSessionHandle | null>>
}) {
  const { setNoteIndex, refreshNoteCardInfo, noteSessionHandlesRef } = opts

  return React.useCallback(
    (note: NoteMeta, payload: { icon?: EntityIcon; manifest?: HyperCortexNoteManifestV1 }) => {
      const icon = payload.icon ?? (payload.manifest?.icon as EntityIcon | undefined)
      const updatedAtMs = Number(payload.manifest?.updatedAtMs) > 0 ? Number(payload.manifest?.updatedAtMs) : note.updatedAtMs
      setNoteIndex(prev => {
        const current = prev || { version: 1, notes: {} }
        const existing = current.notes?.[note.id] || note
        return { ...current, notes: { ...(current.notes || {}), [note.id]: { ...existing, icon, updatedAtMs } } }
      })
      noteSessionHandlesRef?.current[note.id]?.syncPersistedMeta({
        icon,
        hasIcon: true,
        updatedAtMs,
      })
      void refreshNoteCardInfo({ ...note, icon, updatedAtMs }).catch(() => {})
    },
    [noteSessionHandlesRef, refreshNoteCardInfo, setNoteIndex],
  )
}
