import * as React from 'react'
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, Typography } from '@mui/material'
import type { HyperCortexFavoritesNavV1, HyperCortexWorkspaceV1 } from '../core'
import type { HyperCortexGateway } from '../gateway'
import type { AssetEntry } from '../assetTypes'
import { assetRefKey, assetTabId } from '../assetTypes'
import type { FavoriteItemRef } from '../favorites'
import type { TabKey } from '../tabKey'
import { currentFavoritesFolderId } from './favoritesNavigator'
import type { DetailNavLocation } from './globalNavigation'
import { deriveSidebarFields, insertTabAsUngrouped, type SidebarItem } from './sidebarModel'
import type { PageId } from './workspacePages'

// 附件索引、附件会话与附件实体操作：资产池索引状态、打开的附件标签会话、播放状态与清理、
// 附件元数据更新、附件标签打开与更新、附件实体删除确认与执行、附件恢复。
// 页面导航与工作区接线由中心文件经显式入参/回调 ref 连接。

export function assetKeyFromResource(resource: { assetId?: string; ext?: string }): string {
  const assetId = String(resource?.assetId || '').trim()
  const ext = String(resource?.ext || '').trim().toLowerCase().replace(/^\./, '')
  return assetId ? (ext ? `${assetId}.${ext}` : assetId) : ''
}

export const ASSET_UPLOAD_WAIT_INTERVAL_MS = 500

export function sleep(ms: number): Promise<void> {
  return new Promise(resolve => window.setTimeout(resolve, ms))
}

type Params = {
  visible: boolean
  gateway: HyperCortexGateway
  openTabKeys: TabKey[]
  favoritesNavRef: React.MutableRefObject<HyperCortexFavoritesNavV1>
  setDetailSelectionSource: React.Dispatch<React.SetStateAction<'tabs' | 'favorites'>>
  setOpenModalPage: React.Dispatch<React.SetStateAction<PageId | null>>
  setActiveTabKey: React.Dispatch<React.SetStateAction<TabKey>>
  setActiveNoteId: React.Dispatch<React.SetStateAction<string>>
  commitDetailLocation: (loc: DetailNavLocation, opts?: { recordHistory?: boolean }) => void
  commitActiveWorkspacePatchRef: React.MutableRefObject<(patch: { activeTabKey: string }) => void>
  updateSidebarItemsRef: React.MutableRefObject<
    (
      updater: (prev: SidebarItem[]) => SidebarItem[],
      patch?: Partial<Pick<HyperCortexWorkspaceV1, 'activeTabKey' | 'title'>>,
    ) => void
  >
  closeTabKeysDirectRef: React.MutableRefObject<(tabKeys: string[]) => void>
}

export function useAssetPoolSessions(params: Params) {
  const {
    visible,
    gateway,
    openTabKeys,
    favoritesNavRef,
    setDetailSelectionSource,
    setOpenModalPage,
    setActiveTabKey,
    setActiveNoteId,
    commitDetailLocation,
    commitActiveWorkspacePatchRef,
    updateSidebarItemsRef,
    closeTabKeysDirectRef,
  } = params

  const [assetPoolIndex, setAssetPoolIndexState] = React.useState<Record<string, any> | null>(null)
  const assetPoolIndexRef = React.useRef<Record<string, any> | null>(null)
  const setAssetPoolIndex: React.Dispatch<React.SetStateAction<Record<string, any> | null>> = React.useCallback(action => {
    const next = typeof action === 'function' ? action(assetPoolIndexRef.current) : action
    assetPoolIndexRef.current = next
    setAssetPoolIndexState(next)
  }, [])
  const [openAssetTabs, setOpenAssetTabs] = React.useState<AssetEntry[]>([])
  const [playingTabKeys, setPlayingTabKeys] = React.useState<ReadonlySet<string>>(() => new Set())
  const [assetEntityDeleteTarget, setAssetEntityDeleteTarget] = React.useState<AssetEntry | null>(null)
  const [assetEntityDeleting, setAssetEntityDeleting] = React.useState(false)
  // 删除确认的结果回执：删除请求返回的 Promise 由确认/取消时结算（true=已删除，false=取消或失败）。
  const assetEntityDeleteResolveRef = React.useRef<((deleted: boolean) => void) | null>(null)
  // 删除请求携带的收藏引用清单：确认后随附件本体一并打包进回收站。
  const assetEntityDeleteRefsRef = React.useRef<FavoriteItemRef[]>([])
  // 删除请求的落点：回收站启用时移入回收站，未启用时永久删除（引用一并清除）。
  const assetEntityDeleteModeRef = React.useRef<'trash' | 'permanent'>('trash')

  const setTabPlaying = React.useCallback((tabKey: string, playing: boolean) => {
    const key = String(tabKey || '').trim()
    if (!key) return
    setPlayingTabKeys(prev => {
      if (prev.has(key) === playing) return prev
      const next = new Set(prev)
      if (playing) next.add(key)
      else next.delete(key)
      return next
    })
  }, [])

  React.useEffect(() => {
    const openKeys = new Set(openTabKeys)
    setPlayingTabKeys(prev => {
      let changed = false
      const next = new Set<string>()
      for (const key of prev) {
        if (!openKeys.has(key)) {
          changed = true
          continue
        }
        next.add(key)
      }
      return changed ? next : prev
    })
  }, [openTabKeys])

  const handleUpdateAssetInfo = React.useCallback(
    async (asset: AssetEntry, patch: { displayName: string; remark: string }) => {
      try {
        await gateway.assets.updateAssetMetadata('library', asset.assetId, asset.ext, {
          displayName: patch.displayName,
          remark: patch.remark,
          tags: asset.tags || [],
        })
        setAssetPoolIndex(prev => {
          if (!prev || typeof prev !== 'object') return prev
          const key = asset.ext ? `${asset.assetId}.${asset.ext}` : asset.assetId
          return {
            ...(prev as any),
            assets: {
              ...((prev as any).assets || {}),
              [key]: { ...((prev as any).assets?.[key] || {}), displayName: patch.displayName, remark: patch.remark },
            },
          }
        })
        void gateway.host.toast('附件信息已更新')
      } catch (err: any) {
        void gateway.host.toast(`更新附件信息失败：${String(err?.message || err || '未知错误')}`)
      }
    },
    [gateway],
  )

  // 附件图标更新后的界面同步：图标已由编辑器落盘，这里只把最新图标写回附件索引。
  const handleUpdateAssetIcon = React.useCallback(
    (asset: AssetEntry, icon: import('../entityIcon').EntityIcon | undefined) => {
      setAssetPoolIndex(prev => {
        if (!prev || typeof prev !== 'object') return prev
        const key = asset.ext ? `${asset.assetId}.${asset.ext}` : asset.assetId
        return {
          ...(prev as any),
          assets: {
            ...((prev as any).assets || {}),
            [key]: { ...((prev as any).assets?.[key] || {}), icon },
          },
        }
      })
    },
    [],
  )

  const handleOpenAssetTab = React.useCallback(
    (
      asset: AssetEntry,
      source: 'tabs' | 'favorites' = 'tabs',
      opts?: { recordHistory?: boolean; favoritesFolderId?: string },
    ) => {
      setDetailSelectionSource(source)
      // 打开附件详情统一收浮层：与打开笔记保持一致。
      setOpenModalPage(null)
      const sanitized: AssetEntry = { ...asset, thumbnailUrl: undefined }
      const tabKey = assetTabId(sanitized) as TabKey
      setOpenAssetTabs(prev => {
        const idx = prev.findIndex(a => assetTabId(a) === tabKey)
        if (idx >= 0) {
          const next = prev.slice()
          next[idx] = sanitized
          return next
        }
        return [...prev, sanitized]
      })
      setActiveTabKey(tabKey)
      setActiveNoteId('')
      // 来源为右侧收藏夹时不改动左侧列表：仅切换详情目标并持久化目标键。
      if (source === 'tabs') {
        updateSidebarItemsRef.current(
          prev => (deriveSidebarFields(prev).openTabKeys.includes(tabKey) ? prev : insertTabAsUngrouped(prev, tabKey, prev.length)),
          { activeTabKey: tabKey },
        )
      } else {
        commitActiveWorkspacePatchRef.current({ activeTabKey: tabKey })
      }
      const favoritesFolderId =
        source === 'favorites'
          ? String(opts?.favoritesFolderId || '').trim() || currentFavoritesFolderId(favoritesNavRef.current)
          : undefined
      commitDetailLocation(
        source === 'favorites'
          ? { page: 'asset-detail', tabKey, selectionSource: 'favorites', favoritesFolderId }
          : { page: 'asset-detail', tabKey, selectionSource: 'tabs' },
        { recordHistory: opts?.recordHistory },
      )
    },
    [
      commitActiveWorkspacePatchRef,
      commitDetailLocation,
      favoritesNavRef,
      setActiveNoteId,
      setActiveTabKey,
      setDetailSelectionSource,
      setOpenModalPage,
      updateSidebarItemsRef,
    ],
  )

  const handleAssetTabUpdated = React.useCallback((asset: AssetEntry) => {
    const tabKey = assetTabId(asset)
    setOpenAssetTabs(prev => prev.map(item => (assetTabId(item) === tabKey ? { ...asset, thumbnailUrl: item.thumbnailUrl } : item)))
    setAssetPoolIndex(prev => {
      if (!prev || typeof prev !== 'object') return prev
      const key = asset.ext ? `${asset.assetId}.${asset.ext}` : asset.assetId
      return { ...(prev as any), assets: { ...((prev as any).assets || {}), [key]: { ...asset, path: asset.relPath } } }
    })
  }, [])

  const handleDeleteAssetEntity = React.useCallback(
    async (asset: AssetEntry, opts?: { refs?: FavoriteItemRef[]; mode?: 'trash' | 'permanent'; silent?: boolean }): Promise<boolean> => {
      const assetId = String(asset?.assetId || '').trim()
      if (!assetId) return false
      const mode: 'trash' | 'permanent' = opts?.mode === 'permanent' ? 'permanent' : 'trash'
      try {
        if (mode === 'trash') await gateway.trash.moveAssetToTrash('library', assetId, asset.ext, opts?.refs)
        else await gateway.assets.deleteAsset('library', assetId, asset.ext)
        const tabKey = assetTabId(asset)
        closeTabKeysDirectRef.current([tabKey])
        setAssetPoolIndex(prev => {
          if (!prev || typeof prev !== 'object') return prev
          const assets = { ...((prev as any).assets || {}) }
          delete assets[asset.ext ? `${assetId}.${asset.ext}` : assetId]
          return { ...(prev as any), assets }
        })
        if (!opts?.silent) void gateway.host.toast(mode === 'trash' ? '附件已移入回收站' : '附件已永久删除')
        return true
      } catch (e: any) {
        if (!opts?.silent) void gateway.host.toast(String(e?.message || e || '删除附件失败'))
        return false
      }
    },
    [gateway],
  )

  // 删除请求：弹出确认框并返回结果 Promise，调用方据此在删除完成后（而非之前）做后续处理。
  // refs 为该附件在收藏夹里的全部引用，随本体一并打包进回收站；mode 决定移入回收站或永久删除。
  const requestDeleteAssetEntity = React.useCallback(
    (asset: AssetEntry, opts?: { refs?: FavoriteItemRef[]; mode?: 'trash' | 'permanent' }): Promise<boolean> => {
      return new Promise<boolean>(resolve => {
        assetEntityDeleteResolveRef.current = resolve
        assetEntityDeleteRefsRef.current = opts?.refs || []
        assetEntityDeleteModeRef.current = opts?.mode === 'permanent' ? 'permanent' : 'trash'
        setAssetEntityDeleteTarget(asset)
      })
    },
    [],
  )

  const closeAssetEntityDeleteDialog = React.useCallback(() => {
    if (assetEntityDeleting) return
    assetEntityDeleteResolveRef.current?.(false)
    assetEntityDeleteResolveRef.current = null
    assetEntityDeleteRefsRef.current = []
    assetEntityDeleteModeRef.current = 'trash'
    setAssetEntityDeleteTarget(null)
  }, [assetEntityDeleting])

  const confirmDeleteAssetEntity = React.useCallback(async () => {
    const target = assetEntityDeleteTarget
    if (!target || assetEntityDeleting) return
    setAssetEntityDeleting(true)
    try {
      const deleted = await handleDeleteAssetEntity(target, { refs: assetEntityDeleteRefsRef.current, mode: assetEntityDeleteModeRef.current })
      assetEntityDeleteResolveRef.current?.(deleted)
    } finally {
      assetEntityDeleteResolveRef.current = null
      assetEntityDeleteRefsRef.current = []
      assetEntityDeleteModeRef.current = 'trash'
      setAssetEntityDeleting(false)
      setAssetEntityDeleteTarget(null)
    }
  }, [assetEntityDeleteTarget, assetEntityDeleting, handleDeleteAssetEntity])

  const handleTrashAssetRestored = React.useCallback(
    async (asset: AssetEntry) => {
      const nextAssetIndex = await gateway.assets.ensureAssetsIndex('library').catch(() => null)
      if (nextAssetIndex) setAssetPoolIndex(nextAssetIndex as any)
      void gateway.host.toast(`已恢复附件：${assetRefKey(asset)}`)
    },
    [gateway],
  )

  const assetEntityDeleteDialog = (
    <Dialog open={visible && !!assetEntityDeleteTarget} onClose={closeAssetEntityDeleteDialog} maxWidth="xs" fullWidth>
      <DialogTitle>{assetEntityDeleteModeRef.current === 'permanent' ? '永久删除' : '删除引用与本体'}</DialogTitle>
      <DialogContent>
        <Typography sx={{ fontSize: 13, lineHeight: 1.6, color: 'rgba(0,0,0,.72)' }}>
          确定删除附件「{assetEntityDeleteTarget ? assetRefKey(assetEntityDeleteTarget) : '未命名附件'}」吗？它在收藏夹里的所有引用会一并删除
          {assetEntityDeleteModeRef.current === 'permanent' ? '，此操作不可撤销。' : '，可在回收站恢复。'}
        </Typography>
      </DialogContent>
      <DialogActions>
        <Button onClick={closeAssetEntityDeleteDialog} disabled={assetEntityDeleting}>取消</Button>
        <Button variant="contained" color="error" onClick={() => void confirmDeleteAssetEntity()} disabled={assetEntityDeleting}>
          {assetEntityDeleting ? '处理中...' : assetEntityDeleteModeRef.current === 'permanent' ? '永久删除' : '删除引用与本体'}
        </Button>
      </DialogActions>
    </Dialog>
  )

  return {
    assetPoolIndex,
    assetPoolIndexRef,
    setAssetPoolIndex,
    openAssetTabs,
    setOpenAssetTabs,
    playingTabKeys,
    setTabPlaying,
    handleUpdateAssetInfo,
    handleUpdateAssetIcon,
    handleOpenAssetTab,
    handleAssetTabUpdated,
    handleDeleteAssetEntity,
    requestDeleteAssetEntity,
    handleTrashAssetRestored,
    assetEntityDeleteDialog,
  }
}
