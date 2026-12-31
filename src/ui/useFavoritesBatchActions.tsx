import * as React from 'react'
import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Typography } from '@mui/material'
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded'
import DeleteSweepRoundedIcon from '@mui/icons-material/DeleteSweepRounded'
import DriveFileMoveRoundedIcon from '@mui/icons-material/DriveFileMoveRounded'
import StarBorderRoundedIcon from '@mui/icons-material/StarBorderRounded'
import type { AssetLookup } from '../assetLookup'
import type { AssetEntry } from '../assetTypes'
import type { NoteMeta } from '../core'
import {
  collectRefsForTarget,
  removeRefsByIds,
  type FavoriteItemRef,
  type HyperCortexFavoritesDocV1,
} from '../favorites'
import { ContextMenu, type ContextMenuItem, type ContextMenuLeaf } from './ContextMenu'
import { FavoritesTreePickerDialog, type FavoritesSaveResult } from './FavoritesTreePickerDialog'
import {
  batchFavoriteRefs,
  batchMoveRefs,
  formatBatchDeleteEntitiesToast,
  formatBatchFavoriteToast,
  formatBatchMoveToast,
  resolveBatchEntityTargets,
  summarizeBatchEntities,
  summarizeBatchRefKinds,
} from './favoritesBatchActions'
import { useWorkspaceVisible } from './workspaceVisibility'

// 收藏夹多选批量操作编排：批量右键菜单、批量收藏到、批量移动、批量删除引用、批量删除引用与本体。
// 与单条实体操作同源，复用同一棵树选择器与统一右键菜单机制，零 useEffect、零原生定时器。

export type FavoritesBatchCapabilities = {
  doc: HyperCortexFavoritesDocV1
  docRef: React.MutableRefObject<HyperCortexFavoritesDocV1 | null>
  onDocChange: (doc: HyperCortexFavoritesDocV1) => void
  toast: (message: string) => void
  trashEnabled: boolean
  noteIndex: Record<string, NoteMeta>
  assetLookup: AssetLookup
  /** 异步删除收藏夹本体（含打包进回收站并移除其入边引用）。 */
  onDeleteFolderEntityAsync: (folderId: string) => Promise<boolean>
  /** 异步删除笔记本体（无二次弹窗，refs 为跨收藏夹全部引用）。 */
  onDeleteNoteEntity: (note: NoteMeta, refs?: FavoriteItemRef[]) => Promise<boolean>
  /** 异步删除附件本体（无二次弹窗，refs 为跨收藏夹全部引用）。 */
  onDeleteAssetEntity: (asset: AssetEntry, refs?: FavoriteItemRef[]) => Promise<boolean>
}

type BatchActionPayload = {
  refs: FavoriteItemRef[]
  onCommitted?: () => void
}

function assetTargetId(asset: AssetEntry): string {
  return asset.ext ? `${asset.assetId}.${asset.ext}` : asset.assetId
}

export function useFavoritesBatchActions(caps: FavoritesBatchCapabilities) {
  const workspaceVisible = useWorkspaceVisible()
  const capsRef = React.useRef(caps)
  capsRef.current = caps

  const [menu, setMenu] = React.useState<{ x: number; y: number; payload: BatchActionPayload } | null>(null)
  const [favoriteReq, setFavoriteReq] = React.useState<BatchActionPayload | null>(null)
  const [moveReq, setMoveReq] = React.useState<BatchActionPayload | null>(null)
  const [removeRefsReq, setRemoveRefsReq] = React.useState<BatchActionPayload | null>(null)
  const [deleteEntitiesReq, setDeleteEntitiesReq] = React.useState<BatchActionPayload | null>(null)
  const [deletingEntities, setDeletingEntities] = React.useState(false)

  const closeMenu = React.useCallback(() => setMenu(null), [])

  const openBatchFavorite = React.useCallback((refs: FavoriteItemRef[], onCommitted?: () => void) => {
    if (!refs.length) return
    setFavoriteReq({ refs, onCommitted })
  }, [])

  const openBatchMove = React.useCallback((refs: FavoriteItemRef[], onCommitted?: () => void) => {
    if (!refs.length) return
    setMoveReq({ refs, onCommitted })
  }, [])

  const openBatchRemoveRefs = React.useCallback((refs: FavoriteItemRef[], onCommitted?: () => void) => {
    if (!refs.length) return
    setRemoveRefsReq({ refs, onCommitted })
  }, [])

  const openBatchDeleteEntities = React.useCallback((refs: FavoriteItemRef[], onCommitted?: () => void) => {
    if (!refs.length) return
    setDeleteEntitiesReq({ refs, onCommitted })
  }, [])

  const openBatchMenu = React.useCallback((event: React.MouseEvent, refs: FavoriteItemRef[], onCommitted?: () => void) => {
    event.preventDefault()
    event.stopPropagation()
    if (!refs.length) return
    setMenu({ x: event.clientX, y: event.clientY, payload: { refs, onCommitted } })
  }, [])

  const menuItems = React.useMemo<ContextMenuItem[]>(() => {
    const payload = menu?.payload
    if (!payload || !payload.refs.length) return []
    const { refs, onCommitted } = payload
    const c = capsRef.current
    const resolved = resolveBatchEntityTargets(c.doc, refs, c.noteIndex, c.assetLookup)
    const kindSummary = summarizeBatchRefKinds(refs)

    const deleteChildren: ContextMenuLeaf[] = [
      {
        id: 'batch-remove-refs',
        label: '删除引用',
        icon: <DeleteOutlineRoundedIcon fontSize="small" />,
        onSelect: () => openBatchRemoveRefs(refs, onCommitted),
      },
    ]
    if (resolved.totalEntityCount > 0) {
      deleteChildren.push({
        id: 'batch-delete-entities',
        label: '删除引用与本体',
        danger: true,
        icon: <DeleteSweepRoundedIcon fontSize="small" />,
        onSelect: () => openBatchDeleteEntities(refs, onCommitted),
      })
    }

    return [
      {
        id: 'batch-header',
        render: () => (
          <Box sx={{ px: 1.75, py: 0.65, pointerEvents: 'none', userSelect: 'none' }}>
            <Typography sx={{ fontSize: 11.5, fontWeight: 800, color: 'var(--hc-text)' }}>
              已选 {refs.length} 项
            </Typography>
            {kindSummary ? (
              <Typography sx={{ fontSize: 11, color: 'var(--hc-text-subtle)', mt: 0.15 }}>
                {kindSummary}
              </Typography>
            ) : null}
          </Box>
        ),
      },
      {
        id: 'batch-favorite',
        label: '收藏到…',
        icon: <StarBorderRoundedIcon fontSize="small" />,
        onSelect: () => openBatchFavorite(refs, onCommitted),
      },
      {
        id: 'batch-move',
        label: '移动到…',
        icon: <DriveFileMoveRoundedIcon fontSize="small" />,
        onSelect: () => openBatchMove(refs, onCommitted),
      },
      {
        id: 'batch-delete-group',
        label: '删除',
        danger: true,
        icon: <DeleteOutlineRoundedIcon fontSize="small" />,
        children: deleteChildren,
      },
    ]
  }, [menu?.payload, openBatchDeleteEntities, openBatchFavorite, openBatchMove, openBatchRemoveRefs])

  const confirmBatchFavorite = React.useCallback(
    (result: FavoritesSaveResult) => {
      const req = favoriteReq
      if (!req) return
      setFavoriteReq(null)
      const c = capsRef.current
      const base = c.docRef.current || c.doc
      const res = batchFavoriteRefs(base, req.refs, result.selectedFolderIds)
      if (res.doc !== base) c.onDocChange(res.doc)
      c.toast(formatBatchFavoriteToast(res))
      if (res.addedCount > 0) req.onCommitted?.()
    },
    [favoriteReq],
  )

  const confirmBatchMove = React.useCallback(
    (result: FavoritesSaveResult) => {
      const req = moveReq
      if (!req) return
      setMoveReq(null)
      const c = capsRef.current
      const base = c.docRef.current || c.doc
      const res = batchMoveRefs(
        base,
        req.refs.map(ref => ref.id),
        result.selectedFolderIds,
      )
      if (res.doc !== base) c.onDocChange(res.doc)
      c.toast(formatBatchMoveToast(res))
      if (res.movedRefCount > 0) req.onCommitted?.()
    },
    [moveReq],
  )

  const confirmBatchRemoveRefs = React.useCallback(() => {
    const req = removeRefsReq
    if (!req) return
    setRemoveRefsReq(null)
    const c = capsRef.current
    const base = c.docRef.current || c.doc
    const refIds = req.refs.map(ref => ref.id)
    const next = removeRefsByIds(base, refIds)
    if (next !== base) c.onDocChange(next)
    c.toast(`已删除 ${refIds.length} 条引用`)
    req.onCommitted?.()
  }, [removeRefsReq])

  const confirmBatchDeleteEntities = React.useCallback(async () => {
    const req = deleteEntitiesReq
    if (!req || deletingEntities) return
    setDeletingEntities(true)
    const c = capsRef.current
    const initialDoc = c.docRef.current || c.doc
    const targets = resolveBatchEntityTargets(initialDoc, req.refs, c.noteIndex, c.assetLookup)

    let deletedCount = 0
    let failedCount = 0
    const refIdsToRemove: string[] = [...targets.staleRefIds]

    try {
      // 1) 顺序删除收藏夹本体：每个收藏夹独立将自身及入边快照打包，并基于最新文档原子提交。
      for (const folder of targets.folders) {
        try {
          const ok = await c.onDeleteFolderEntityAsync(folder.folderId)
          if (ok) deletedCount++
          else failedCount++
        } catch {
          failedCount++
        }
      }

      // 2) 顺序删除笔记本体：收集最新文档中该笔记在全部收藏夹的引用随本体打包，成功后汇总移除。
      for (const entry of targets.notes) {
        const latest = c.docRef.current || c.doc
        const refs = collectRefsForTarget(latest, 'note', entry.note.id)
        try {
          const ok = await c.onDeleteNoteEntity(entry.note, refs)
          if (ok) {
            deletedCount++
            refIdsToRemove.push(...refs.map(r => r.id))
          } else {
            failedCount++
          }
        } catch {
          failedCount++
        }
      }

      // 3) 顺序删除附件本体：同理收集跨收藏夹全部引用并汇总原子清理。
      for (const entry of targets.assets) {
        const latest = c.docRef.current || c.doc
        const refs = collectRefsForTarget(latest, 'asset', assetTargetId(entry.asset))
        try {
          const ok = await c.onDeleteAssetEntity(entry.asset, refs)
          if (ok) {
            deletedCount++
            refIdsToRemove.push(...refs.map(r => r.id))
          } else {
            failedCount++
          }
        } catch {
          failedCount++
        }
      }

      // 4) 一次原子移除所有已删笔记/附件及失效引用，避免逐条覆盖竞态。
      if (refIdsToRemove.length) {
        const latest = c.docRef.current || c.doc
        const next = removeRefsByIds(latest, refIdsToRemove)
        if (next !== latest) c.onDocChange(next)
      }

      c.toast(formatBatchDeleteEntitiesToast({ deletedCount, failedCount, trashEnabled: c.trashEnabled }))
      if (deletedCount > 0 || targets.staleRefIds.length > 0) req.onCommitted?.()
    } finally {
      setDeletingEntities(false)
      setDeleteEntitiesReq(null)
    }
  }, [deleteEntitiesReq, deletingEntities])

  const removeRefsSummary = removeRefsReq ? summarizeBatchRefKinds(removeRefsReq.refs) : ''
  const deleteTargets = React.useMemo(
    () =>
      deleteEntitiesReq
        ? resolveBatchEntityTargets(caps.doc, deleteEntitiesReq.refs, caps.noteIndex, caps.assetLookup)
        : null,
    [caps.assetLookup, caps.doc, caps.noteIndex, deleteEntitiesReq],
  )
  const deleteTargetsSummary = deleteTargets ? summarizeBatchEntities(deleteTargets) : ''

  const node = (
    <>
      <ContextMenu open={!!menu} x={menu?.x ?? 0} y={menu?.y ?? 0} items={menuItems} onClose={closeMenu} />

      {favoriteReq ? (
        <FavoritesTreePickerDialog
          open
          mode="batch-favorite"
          doc={caps.doc}
          items={favoriteReq.refs.map(ref => ({ kind: ref.kind, targetId: ref.targetId }))}
          onClose={() => setFavoriteReq(null)}
          onSave={confirmBatchFavorite}
        />
      ) : null}

      {moveReq ? (
        <FavoritesTreePickerDialog
          open
          mode="batch-move"
          doc={caps.doc}
          items={moveReq.refs.map(ref => ({ kind: ref.kind, targetId: ref.targetId }))}
          sourceFolderId={moveReq.refs[0]?.folderId || ''}
          onClose={() => setMoveReq(null)}
          onSave={confirmBatchMove}
        />
      ) : null}

      <Dialog open={workspaceVisible && !!removeRefsReq} onClose={() => setRemoveRefsReq(null)} maxWidth="xs" fullWidth>
        <DialogTitle>删除引用</DialogTitle>
        <DialogContent>
          <Typography sx={{ fontSize: 13, color: 'rgba(0,0,0,.72)', lineHeight: 1.7 }}>
            确定从当前收藏夹删除选中的 {removeRefsReq?.refs.length ?? 0} 条引用吗？只会移除当前收藏夹里的引用，本体不会删除。
          </Typography>
          {removeRefsSummary ? (
            <Typography sx={{ fontSize: 12, color: 'rgba(0,0,0,.45)', pt: 1 }}>
              包含：{removeRefsSummary}
            </Typography>
          ) : null}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRemoveRefsReq(null)}>取消</Button>
          <Button color="error" variant="contained" onClick={confirmBatchRemoveRefs}>
            删除 {removeRefsReq?.refs.length ?? 0} 条引用
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={workspaceVisible && !!deleteEntitiesReq}
        onClose={() => {
          if (!deletingEntities) setDeleteEntitiesReq(null)
        }}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle>删除引用与本体</DialogTitle>
        <DialogContent>
          <Typography sx={{ fontSize: 13, color: 'rgba(0,0,0,.72)', lineHeight: 1.7 }}>
            确定删除选中的 {deleteTargets?.totalEntityCount ?? 0} 个对象本体，并把它们在所有收藏夹里的引用一并删除吗？
            {caps.trashEnabled ? '开启回收站时可在回收站恢复。' : '当前未开启回收站，此操作不可撤销。'}
          </Typography>
          {deleteTargetsSummary ? (
            <Typography sx={{ fontSize: 12, color: 'rgba(0,0,0,.45)', pt: 1 }}>
              将删除：{deleteTargetsSummary}
            </Typography>
          ) : null}
        </DialogContent>
        <DialogActions>
          <Button disabled={deletingEntities} onClick={() => setDeleteEntitiesReq(null)}>
            取消
          </Button>
          <Button
            color="error"
            variant="contained"
            disabled={deletingEntities}
            onClick={() => void confirmBatchDeleteEntities()}
          >
            {deletingEntities ? '删除中...' : '删除引用与本体'}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  )

  return {
    openBatchMenu,
    openBatchFavorite,
    openBatchMove,
    openBatchRemoveRefs,
    openBatchDeleteEntities,
    node,
  }
}
