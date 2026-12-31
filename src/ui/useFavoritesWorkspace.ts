import * as React from 'react'
import { type HyperCortexFavoritesNavV1, type HyperCortexRepoStateV1, type NoteMeta } from '../core'
import type { HyperCortexGateway } from '../gateway'
import type { SidebarDisplayMode } from '../appSettingsModel'
import type { AssetEntry } from '../assetTypes'
import { addRef, collectRefsForTarget, createFolder, deleteFolder, findRefById, getFolderById, getRefsByFolderId, moveRef, removeRefsByIds, reorderRefsInFolder, type FavoriteItemRef, type HyperCortexFavoritesDocV1 } from '../favorites'
import { createFavoritesLedger, type FavoritesLedger } from '../favoritesLedger'
import { resolveAssetRef } from '../assetLookup'
import { startPickedLocalAssetUploadTask } from '../services/localAssetUpload'
import {
  currentFavoritesFolderId,
  goBackFavoritesNav,
  goForwardFavoritesNav,
  navigateFavoritesNav,
  reconcileFavoritesNav,
} from './favoritesNavigator'
import { buildFavoriteFolderView, type FavoriteFolderView } from './favoritesSidebarModel'
import { useAddExistingRefs } from './index-page/useAddExistingRefs'
import type { AddKind } from './index-page/types'
import { ASSET_UPLOAD_WAIT_INTERVAL_MS, assetKeyFromResource, sleep } from './useAssetPoolSessions'
import { useFavoritesBatchActions } from './useFavoritesBatchActions'
import { useFavoritesEntityActions, type FavoritesEntityTarget } from './useFavoritesEntityActions'
import { resolveSidebarLayout } from './sidebarLayout'
import type { FavoritesForeignDrop } from './useFavoritesSidebarDnd'
import type { WorkspaceTransferItem } from './workspaceDnd'
import type { SidebarPreviewTarget } from './sidebar-preview/previewTarget'

// 收藏夹现场：收藏夹文档状态与落盘接线、主界面收藏夹页当前层与导航、右侧栏浏览位置（前进后退与文档调和）、
// 当前页视图组装、右侧栏悬停与布局状态、收藏夹实体操作（右键菜单、编辑信息、删除、拖拽排序、上传附件入索引）
// 与右侧栏条目激活入口。
// 中心文件先接状态（供装载与草稿编排消费），待打开/删除/更新等能力齐备后再接动作。
// 两段之间只经显式入参与回调连接，不引入隐式全局。

/** 收藏夹文档未就绪时的占位空文档：实体操作与「添加已有」流程共用。 */
const EMPTY_FAVORITES_DOC: HyperCortexFavoritesDocV1 = { version: 1, rootFolderId: 'root', folders: {}, refsByFolderId: {} }

export function useFavoritesWorkspaceState(opts: {
  gateway: HyperCortexGateway
  assetIndex?: Record<string, any>
  detailSelectionSource: 'tabs' | 'favorites'
  detailSelectionSourceRef: React.MutableRefObject<'tabs' | 'favorites'>
  favoritesNavRef: React.MutableRefObject<HyperCortexFavoritesNavV1>
  favoritesSidebarMode: SidebarDisplayMode
  favoritesSidebarCollapsed: boolean
  favoritesSidebarWidth: number
  handleSidebarPreviewHover: (target: SidebarPreviewTarget | null) => void
}): {
  favoritesLedger: FavoritesLedger
  favoritesDoc: HyperCortexFavoritesDocV1 | null
  setFavoritesDoc: React.Dispatch<React.SetStateAction<HyperCortexFavoritesDocV1 | null>>
  favoritesDocRef: React.MutableRefObject<HyperCortexFavoritesDocV1 | null>
  handleFavoritesDocChange: (nextDoc: HyperCortexFavoritesDocV1) => void
  handleFavoritesDocAdopt: (doc: HyperCortexFavoritesDocV1) => void
  currentFolderId: string
  setCurrentFolderId: React.Dispatch<React.SetStateAction<string>>
  favoritesNav: HyperCortexFavoritesNavV1
  setFavoritesNav: React.Dispatch<React.SetStateAction<HyperCortexFavoritesNavV1>>
  favoritesFolderView: FavoriteFolderView
  favoritesFolderViewRef: React.MutableRefObject<FavoriteFolderView>
  resolvedSelectionSource: 'tabs' | 'favorites'
  resolvedSelectionSourceRef: React.MutableRefObject<'tabs' | 'favorites'>
  setFavoritesHoverOpen: React.Dispatch<React.SetStateAction<boolean>>
  favoritesHoverRef: React.MutableRefObject<boolean>
  favoritesSidebarShortcutHoldRef: React.MutableRefObject<boolean>
  rightSidebarLayout: ReturnType<typeof resolveSidebarLayout>
  onFavoritesSidebarMouseEnter: () => void
  onFavoritesSidebarMouseLeave: () => void
} {
  const {
    gateway,
    assetIndex,
    detailSelectionSource,
    detailSelectionSourceRef,
    favoritesNavRef,
    favoritesSidebarMode,
    favoritesSidebarCollapsed,
    favoritesSidebarWidth,
    handleSidebarPreviewHover,
  } = opts

  // 收藏夹账本管理员：收藏夹文档的唯一读写入口（装载 + 语义写操作收敛）。
  const favoritesLedger = React.useMemo(
    () => createFavoritesLedger(gateway, 'library', { onError: message => void gateway.host.toast(message) }),
    [gateway],
  )

  const [favoritesDoc, setFavoritesDocState] = React.useState<HyperCortexFavoritesDocV1 | null>(null)
  const favoritesDocRef = React.useRef(favoritesDoc)
  const setFavoritesDoc: React.Dispatch<React.SetStateAction<HyperCortexFavoritesDocV1 | null>> = React.useCallback(action => {
    const next = typeof action === 'function' ? action(favoritesDocRef.current) : action
    favoritesDocRef.current = next
    setFavoritesDocState(next)
  }, [])
  const [currentFolderId, setCurrentFolderId] = React.useState<string>('root')
  // 收藏夹导航栏（右侧栏）的独立浏览位置：与主界面收藏夹页互不干扰，随仓库持久化。
  const [favoritesNav, setFavoritesNavState] = React.useState<HyperCortexFavoritesNavV1>(() => favoritesNavRef.current)
  const setFavoritesNav: React.Dispatch<React.SetStateAction<HyperCortexFavoritesNavV1>> = React.useCallback(
    action => {
      const next = typeof action === 'function' ? action(favoritesNavRef.current) : action
      favoritesNavRef.current = next
      setFavoritesNavState(next)
    },
    [favoritesNavRef],
  )

  // 右侧收藏夹栏当前页的唯一视图：渲染与键盘切换共用同一份组装，避免配方重复。
  const currentFavoritesId = currentFavoritesFolderId(favoritesNav)
  const favoritesFolderView = React.useMemo(
    () => buildFavoriteFolderView({ doc: favoritesDoc, folderId: currentFavoritesId, assetIndex }),
    [favoritesDoc, currentFavoritesId, assetIndex],
  )
  const favoritesFolderViewRef = React.useRef(favoritesFolderView)
  React.useEffect(() => {
    favoritesFolderViewRef.current = favoritesFolderView
  }, [favoritesFolderView])

  // 全局选中归属的唯一事实源：直接沿用 detailSelectionSource，
  // 右侧收藏夹栏独立浏览其他目录时绝不擅自把选中态抢回左侧标签栏。
  const resolvedSelectionSource: 'tabs' | 'favorites' = detailSelectionSource
  const resolvedSelectionSourceRef = detailSelectionSourceRef

  // ---- 收藏夹导航栏（右侧栏）
  const [favoritesHoverOpen, setFavoritesHoverOpen] = React.useState(false)
  const favoritesHoverRef = React.useRef(false)
  const favoritesSidebarShortcutHoldRef = React.useRef(false)
  const isHoverFavoritesMode = favoritesSidebarMode === 'hover'
  const rightSidebarLayout = resolveSidebarLayout({
    mode: favoritesSidebarMode,
    collapsed: favoritesSidebarCollapsed,
    hoverOpen: favoritesHoverOpen,
    expandedWidth: favoritesSidebarWidth,
  })

  const onFavoritesSidebarMouseEnter = React.useCallback(() => {
    favoritesHoverRef.current = true
    if (isHoverFavoritesMode) setFavoritesHoverOpen(true)
  }, [isHoverFavoritesMode])

  const onFavoritesSidebarMouseLeave = React.useCallback(() => {
    favoritesHoverRef.current = false
    handleSidebarPreviewHover(null)
    if (!isHoverFavoritesMode) return
    if (favoritesSidebarShortcutHoldRef.current) return
    setFavoritesHoverOpen(false)
  }, [handleSidebarPreviewHover, isHoverFavoritesMode])

  const handleFavoritesDocChange = React.useCallback(
    (nextDoc: HyperCortexFavoritesDocV1) => {
      // 同步刷新「最新值」引用：账本基线与内存态保持一致，后续按局部意图收敛时不会误判差异。
      favoritesDocRef.current = nextDoc
      setFavoritesDoc(nextDoc)
      // 内存保留草稿引用；写入由账本管理员收敛为一组语义写操作报给后端。
      favoritesLedger.commit(nextDoc)
    },
    [favoritesLedger],
  )

  // 采纳后端权威文档（回收站恢复等）：只更新基线，不产生写操作，避免把后端已应用的变更重复登记。
  const handleFavoritesDocAdopt = React.useCallback(
    (doc: HyperCortexFavoritesDocV1) => {
      favoritesDocRef.current = doc
      setFavoritesDoc(doc)
      favoritesLedger.adopt(doc)
    },
    [favoritesLedger],
  )

  return {
    favoritesLedger,
    favoritesDoc,
    setFavoritesDoc,
    favoritesDocRef,
    handleFavoritesDocChange,
    handleFavoritesDocAdopt,
    currentFolderId,
    setCurrentFolderId,
    favoritesNav,
    setFavoritesNav,
    favoritesFolderView,
    favoritesFolderViewRef,
    resolvedSelectionSource,
    resolvedSelectionSourceRef,
    setFavoritesHoverOpen,
    favoritesHoverRef,
    favoritesSidebarShortcutHoldRef,
    rightSidebarLayout,
    onFavoritesSidebarMouseEnter,
    onFavoritesSidebarMouseLeave,
  }
}

export function useFavoritesWorkspaceActions(opts: {
  gateway: HyperCortexGateway
  repoId: string
  trashEnabled: boolean
  favoritesDoc: HyperCortexFavoritesDocV1 | null
  favoritesDocRef: React.MutableRefObject<HyperCortexFavoritesDocV1 | null>
  handleFavoritesDocChange: (nextDoc: HyperCortexFavoritesDocV1) => void
  currentFolderId: string
  setCurrentFolderId: React.Dispatch<React.SetStateAction<string>>
  favoritesNav: HyperCortexFavoritesNavV1
  setFavoritesNav: React.Dispatch<React.SetStateAction<HyperCortexFavoritesNavV1>>
  favoritesNavRef: React.MutableRefObject<HyperCortexFavoritesNavV1>
  persistRepoStatePatch: (patch: Partial<HyperCortexRepoStateV1>) => Promise<void>
  repoReadyRef: React.MutableRefObject<boolean>
  clearFavoritesScrollMemory: (key: string) => void
  setAssetPoolIndex: React.Dispatch<React.SetStateAction<Record<string, any> | null>>
  favoritesFolderView: FavoriteFolderView
  favoritesFolderViewRef: React.MutableRefObject<FavoriteFolderView>
  resolvedNoteIndex: Record<string, NoteMeta>
  noteIndexRef: React.MutableRefObject<{ notes?: Record<string, NoteMeta> }>
  activateFavoritesEntryKeyRef: React.MutableRefObject<(tabKey: string, opts?: { recordHistory?: boolean }) => boolean>
  handleOpenNote: (
    note: NoteMeta,
    faceId?: string,
    source?: 'tabs' | 'favorites',
    opts?: { recordHistory?: boolean; favoritesFolderId?: string },
  ) => void
  handleOpenAssetTab: (
    asset: AssetEntry,
    source?: 'tabs' | 'favorites',
    opts?: { recordHistory?: boolean; favoritesFolderId?: string },
  ) => void
  handleUpdateNoteInfo: (note: NoteMeta, patch: { title: string; description: string }) => Promise<void>
  handleUpdateAssetInfo: (asset: AssetEntry, patch: { displayName: string; remark: string }) => Promise<void>
  handleUpdateNoteIcon?: (note: NoteMeta, payload: { icon?: import('../entityIcon').EntityIcon; manifest?: import('../noteSchema').HyperCortexNoteManifestV1 }) => void
  handleUpdateAssetIcon?: (asset: AssetEntry, icon: import('../entityIcon').EntityIcon | undefined) => void
  handleDeleteNote: (payload: { note: NoteMeta; mode: 'trash' | 'permanent'; refs?: FavoriteItemRef[] }) => Promise<void>
  handleDeleteAssetEntity: (
    asset: AssetEntry,
    opts?: { refs?: FavoriteItemRef[]; mode?: 'trash' | 'permanent'; silent?: boolean },
  ) => Promise<boolean>
  requestDeleteAssetEntity: (asset: AssetEntry, opts?: { refs?: FavoriteItemRef[]; mode?: 'trash' | 'permanent' }) => Promise<boolean>
}): {
  handleNavigateFolder: (folderId: string) => void
  handleDeleteFolderEntity: (folderId: string) => void
  handleCreateFolderInFavorites: (info: { title: string; description: string }) => void
  handleUploadAssetsIntoIndex: (folderId: string) => Promise<void>
  handleFavoritesSidebarNavigate: (folderId: string) => void
  handleFavoritesSidebarBack: () => void
  handleFavoritesSidebarForward: () => void
  handleFavoritesSidebarContextMenu: (event: React.MouseEvent, ref: FavoriteItemRef) => void
  handleFavoritesSidebarBatchContextMenu: (event: React.MouseEvent, refs: FavoriteItemRef[], onCommitted?: () => void) => void
  handleFavoritesSidebarBatchFavorite: (refs: FavoriteItemRef[], onCommitted?: () => void) => void
  handleFavoritesSidebarBatchMove: (refs: FavoriteItemRef[], onCommitted?: () => void) => void
  handleFavoritesSidebarBatchRemoveRefs: (refs: FavoriteItemRef[], onCommitted?: () => void) => void
  handleFavoritesSidebarBatchDeleteEntities: (refs: FavoriteItemRef[], onCommitted?: () => void) => void
  handleFavoritesSidebarReorder: (folderId: string, orderedRefIds: string[]) => void
  handleFavoritesSidebarMoveRef: (refId: string, targetFolderId: string) => void
  /** 左侧工作区侧栏条目的同源实体菜单：笔记/附件条目右键，仅保留打开、收藏到…、编辑信息。 */
  handleWorkspaceNoteContextMenu: (event: React.MouseEvent, note: NoteMeta) => void
  handleWorkspaceAssetContextMenu: (event: React.MouseEvent, asset: AssetEntry) => void
  /** 跨栏拖拽落点写入：默认插到当前收藏夹的落点位置，Ctrl 放入悬停收藏夹；复用既有收藏能力，复制引用。 */
  handleCrossColumnDrop: (item: WorkspaceTransferItem, target: FavoritesForeignDrop) => void
  /** 右侧栏「添加已有」入口：把选中对象作为引用加入当前浏览的收藏夹。 */
  handleAddExisting: (kind: AddKind) => void
  favoritesAddExistingNode: React.ReactNode
  favoritesEntityNode: React.ReactNode
  favoritesBatchNode: React.ReactNode
  workspaceTabEntityNode: React.ReactNode
} {
  const {
    gateway,
    repoId,
    trashEnabled,
    favoritesDoc,
    favoritesDocRef,
    handleFavoritesDocChange,
    currentFolderId,
    setCurrentFolderId,
    favoritesNav,
    setFavoritesNav,
    favoritesNavRef,
    persistRepoStatePatch,
    repoReadyRef,
    clearFavoritesScrollMemory,
    setAssetPoolIndex,
    favoritesFolderView,
    favoritesFolderViewRef,
    resolvedNoteIndex,
    noteIndexRef,
    activateFavoritesEntryKeyRef,
    handleOpenNote,
    handleOpenAssetTab,
    handleUpdateNoteInfo,
    handleUpdateAssetInfo,
    handleUpdateNoteIcon,
    handleUpdateAssetIcon,
    handleDeleteNote,
    handleDeleteAssetEntity,
    requestDeleteAssetEntity,
  } = opts

  const persistFavoritesNav = React.useCallback(
    (next: HyperCortexFavoritesNavV1) => {
      favoritesNavRef.current = next
      setFavoritesNav(next)
      if (repoReadyRef.current) void persistRepoStatePatch({ favoritesNav: next }).catch(() => {})
    },
    [favoritesNavRef, persistRepoStatePatch, repoReadyRef, setFavoritesNav],
  )

  const handleFavoritesSidebarNavigate = React.useCallback(
    (folderId: string) => {
      const next = navigateFavoritesNav(favoritesNavRef.current, folderId, favoritesDocRef.current)
      if (next === favoritesNavRef.current) return
      persistFavoritesNav(next)
    },
    [favoritesDocRef, favoritesNavRef, persistFavoritesNav],
  )

  const handleFavoritesSidebarBack = React.useCallback(() => {
    const next = goBackFavoritesNav(favoritesNavRef.current, favoritesDocRef.current)
    if (next === favoritesNavRef.current) return
    persistFavoritesNav(next)
  }, [favoritesDocRef, favoritesNavRef, persistFavoritesNav])

  const handleFavoritesSidebarForward = React.useCallback(() => {
    const next = goForwardFavoritesNav(favoritesNavRef.current, favoritesDocRef.current)
    if (next === favoritesNavRef.current) return
    persistFavoritesNav(next)
  }, [favoritesDocRef, favoritesNavRef, persistFavoritesNav])

  // 收藏夹文档变化（含实体删除、移动或引用调整）后调和导航路径与历史：
  // 失效层回到根，移动过的收藏夹收敛到新真实路径，历史剔除失效条目并合并连续重复项。
  React.useEffect(() => {
    if (!favoritesDoc) return
    const current = favoritesNavRef.current
    const next = reconcileFavoritesNav(current, favoritesDoc)
    if (next === current) return
    persistFavoritesNav(next)
  }, [favoritesDoc, favoritesNavRef, persistFavoritesNav])

  const handleNavigateFolder = React.useCallback(
    (folderId: string) => {
      setCurrentFolderId(folderId)
      if (repoReadyRef.current) void persistRepoStatePatch({ currentFolderId: folderId }).catch(() => {})
    },
    [persistRepoStatePatch],
  )

  // 删除收藏夹实体（异步单源实现）：回收站启用时先把完整快照（收藏夹信息 + 页面条目清单 + 别处指向它的引用）
  // 移入回收站，再原子移除本体、页面条目与全部入边引用；供单条删除与批量删除共同复用。
  const deleteFolderEntityAsync = React.useCallback(
    async (folderId: string, deleteOpts?: { silent?: boolean }): Promise<boolean> => {
      const id = String(folderId || '').trim()
      if (!id || id === 'root') return false
      const base = favoritesDocRef.current
      const folder = base?.folders[id]
      if (!base || !folder) return false

      const refs = getRefsByFolderId(base, id)
      const inboundRefs = collectRefsForTarget(base, 'folder', id)

      const finish = (): boolean => {
        // 以提交时刻的最新文档为准：等待回收站写入期间的外部改动不被误当作本地删除而覆盖。
        const latest = favoritesDocRef.current || base
        const latestInbound = collectRefsForTarget(latest, 'folder', id)
        const withoutEntity = deleteFolder(removeRefsByIds(latest, latestInbound.map(ref => ref.id)), id)
        if (!withoutEntity) return false
        handleFavoritesDocChange(withoutEntity)
        clearFavoritesScrollMemory(id)
        if (currentFolderId === id) {
          setCurrentFolderId('root')
          if (repoReadyRef.current) void persistRepoStatePatch({ currentFolderId: 'root' }).catch(() => {})
        }
        return true
      }

      if (!trashEnabled) return finish()
      try {
        await gateway.trash.moveFolderToTrash('library', { folder, refs, inboundRefs })
        return finish()
      } catch (e: any) {
        if (!deleteOpts?.silent) {
          void gateway.host.toast(`删除收藏夹失败：${String(e?.message || e || '未知错误')}`)
        }
        return false
      }
    },
    [clearFavoritesScrollMemory, currentFolderId, favoritesDocRef, gateway, handleFavoritesDocChange, persistRepoStatePatch, repoReadyRef, setCurrentFolderId, trashEnabled],
  )

  const handleDeleteFolderEntity = React.useCallback(
    (folderId: string) => {
      void deleteFolderEntityAsync(folderId)
    },
    [deleteFolderEntityAsync],
  )

  // 右侧栏当前层级新建真实收藏夹：先建实体，再在当前浏览层挂上引用；确认即经统一文档入口落盘，不自动跳转。
  const handleCreateFolderInFavorites = React.useCallback(
    (info: { title: string; description: string }) => {
      const base = favoritesDoc
      if (!base) return
      const created = createFolder(base, info.title, info.description)
      const added = addRef(created.doc, currentFavoritesFolderId(favoritesNavRef.current), 'folder', created.folder.id)
      handleFavoritesDocChange(added?.doc || created.doc)
    },
    [favoritesDoc, favoritesNavRef, handleFavoritesDocChange],
  )

  // 右侧栏「添加已有」：复用索引页同一套挑选弹窗与判定，把选中对象作为引用加入当前浏览的收藏夹。
  const addExisting = useAddExistingRefs({
    gateway,
    activeRepoId: repoId,
    doc: favoritesDoc || EMPTY_FAVORITES_DOC,
    folderId: currentFavoritesFolderId(favoritesNav),
    noteIndex: resolvedNoteIndex,
    onDocChange: handleFavoritesDocChange,
  })

  // 右侧收藏夹导航栏条目的实体操作：解析条目引用为统一目标，复用与索引页相同的菜单与对话框。
  // 附件查找表复用当前页视图，避免各处重复组装。
  const favoritesAssetLookup = favoritesFolderView.lookup
  const favoritesEntity = useFavoritesEntityActions({
    doc: favoritesDoc || EMPTY_FAVORITES_DOC,
    onDocChange: handleFavoritesDocChange,
    toast: message => void gateway.host.toast(message),
    onOpenFolder: handleFavoritesSidebarNavigate,
    onOpenNote: note => void handleOpenNote(note, undefined, 'favorites'),
    onOpenAsset: asset => handleOpenAssetTab(asset, 'favorites'),
    canMoveRefs: true,
    canDeleteRefs: true,
    gateway,
    scope: 'library',
    onUpdateNoteInfo: handleUpdateNoteInfo,
    onUpdateAssetInfo: handleUpdateAssetInfo,
    onUpdateNoteIcon: handleUpdateNoteIcon,
    onUpdateAssetIcon: handleUpdateAssetIcon,
    onDeleteFolderEntity: handleDeleteFolderEntity,
    onDeleteNoteEntity: (note, refs) =>
      handleDeleteNote({ note, mode: trashEnabled ? 'trash' : 'permanent', refs })
        .then(() => true)
        .catch((e: any) => {
          void gateway.host.toast(String(e?.message || e || '删除失败'))
          return false
        }),
    onDeleteAssetEntity: (asset, refs) => requestDeleteAssetEntity(asset, { refs, mode: trashEnabled ? 'trash' : 'permanent' }),
  })

  // 右侧收藏夹栏多选批量操作：统一批量右键菜单、批量收藏到/移动、批量删除引用与批量删除本体。
  const favoritesBatch = useFavoritesBatchActions({
    doc: favoritesDoc || EMPTY_FAVORITES_DOC,
    docRef: favoritesDocRef,
    onDocChange: handleFavoritesDocChange,
    toast: message => void gateway.host.toast(message),
    trashEnabled,
    noteIndex: resolvedNoteIndex,
    assetLookup: favoritesAssetLookup,
    onDeleteFolderEntityAsync: folderId => deleteFolderEntityAsync(folderId, { silent: true }),
    onDeleteNoteEntity: (note, refs) =>
      handleDeleteNote({ note, mode: trashEnabled ? 'trash' : 'permanent', refs })
        .then(() => true)
        .catch(() => false),
    onDeleteAssetEntity: (asset, refs) =>
      handleDeleteAssetEntity(asset, { refs, mode: trashEnabled ? 'trash' : 'permanent', silent: true }),
  })

  // 左侧工作区侧栏条目复用同一套实体操作菜单：只保留打开、收藏到…、编辑信息，
  // 不含「移动到…」与「删除」（条目没有引用身份，删除/移动无意义）。
  const workspaceTabEntity = useFavoritesEntityActions({
    doc: favoritesDoc || EMPTY_FAVORITES_DOC,
    onDocChange: handleFavoritesDocChange,
    toast: message => void gateway.host.toast(message),
    onOpenNote: note => void handleOpenNote(note),
    onOpenAsset: asset => handleOpenAssetTab(asset),
    gateway,
    scope: 'library',
    onUpdateNoteInfo: handleUpdateNoteInfo,
    onUpdateAssetInfo: handleUpdateAssetInfo,
    onUpdateNoteIcon: handleUpdateNoteIcon,
    onUpdateAssetIcon: handleUpdateAssetIcon,
  })

  const handleWorkspaceNoteContextMenu = React.useCallback(
    (event: React.MouseEvent, note: NoteMeta) => {
      workspaceTabEntity.openMenu(event, { kind: 'note', refId: '', note })
    },
    [workspaceTabEntity.openMenu],
  )

  const handleWorkspaceAssetContextMenu = React.useCallback(
    (event: React.MouseEvent, asset: AssetEntry) => {
      workspaceTabEntity.openMenu(event, { kind: 'asset', refId: '', asset })
    },
    [workspaceTabEntity.openMenu],
  )

  // 跨栏拖拽松手：复用既有收藏写入能力复制引用，左侧标签不动；已收藏则提示不重复添加。
  // 默认模式把条目插到当前收藏夹的落点位置；放入模式（Ctrl）放进悬停的收藏夹。
  const handleCrossColumnDrop = React.useCallback(
    (item: WorkspaceTransferItem, target: FavoritesForeignDrop) => {
      const base = favoritesDocRef.current
      if (!base) return

      const alreadyIn = (folderId: string) =>
        getRefsByFolderId(base, folderId).some(ref => ref.kind === item.kind && ref.targetId === item.targetId)

      if (target.moveMode) {
        const overRef = findRefById(base, target.overRefId)
        if (!overRef || overRef.kind !== 'folder') return
        const folderId = overRef.targetId
        if (!base.folders[folderId]) return
        if (alreadyIn(folderId)) {
          void gateway.host.toast('该条目已收藏到该收藏夹')
          return
        }
        const added = addRef(base, folderId, item.kind, item.targetId)
        if (!added) {
          void gateway.host.toast('收藏失败')
          return
        }
        handleFavoritesDocChange(added.doc)
        void gateway.host.toast(`已收藏到 ${getFolderById(added.doc, folderId)?.title || '未命名收藏夹'}`)
        return
      }

      const folderId = currentFavoritesFolderId(favoritesNavRef.current)
      if (!base.folders[folderId]) return
      if (alreadyIn(folderId)) {
        void gateway.host.toast('该条目已收藏到该收藏夹')
        return
      }
      const refs = getRefsByFolderId(base, folderId)
      const insertIndex = Math.max(0, Math.min(target.insertIndex < 0 ? refs.length : target.insertIndex, refs.length))
      const added = addRef(base, folderId, item.kind, item.targetId)
      if (!added) {
        void gateway.host.toast('收藏失败')
        return
      }
      const orderedRefIds = refs.map(ref => ref.id)
      orderedRefIds.splice(insertIndex, 0, added.ref.id)
      const next = reorderRefsInFolder(added.doc, folderId, orderedRefIds)
      handleFavoritesDocChange(next)
      void gateway.host.toast(`已收藏到 ${getFolderById(next, folderId)?.title || '未命名收藏夹'}`)
    },
    [favoritesDocRef, favoritesNavRef, gateway, handleFavoritesDocChange],
  )

  const handleFavoritesSidebarContextMenu = React.useCallback(
    (event: React.MouseEvent, ref: FavoriteItemRef) => {
      let target: FavoritesEntityTarget
      if (ref.kind === 'folder') {
        target = { kind: 'folder', refId: ref.id, folderId: ref.targetId }
      } else if (ref.kind === 'note') {
        const note = resolvedNoteIndex[ref.targetId]
        target = note ? { kind: 'note', refId: ref.id, note } : { kind: 'stale', refId: ref.id }
      } else if (ref.kind === 'asset') {
        const asset = resolveAssetRef(favoritesAssetLookup, ref.targetId)
        target = asset ? { kind: 'asset', refId: ref.id, asset } : { kind: 'stale', refId: ref.id }
      } else {
        target = { kind: 'stale', refId: ref.id }
      }
      favoritesEntity.openMenu(event, target)
    },
    [favoritesAssetLookup, favoritesEntity, resolvedNoteIndex],
  )

  const handleFavoritesSidebarReorder = React.useCallback(
    (folderId: string, orderedRefIds: string[]) => {
      const base = favoritesDoc
      if (!base) return
      const next = reorderRefsInFolder(base, folderId, orderedRefIds)
      if (next !== base) handleFavoritesDocChange(next)
    },
    [favoritesDoc, handleFavoritesDocChange],
  )

  // 拖拽移动的落点提交：底层与右键「移动到…」共用 moveRef；自我拖放、循环引用等非法目标由底层统一拦截，
  // 这里按结果给出提示不静默，成功后提示「已移动到 目标名」。
  const handleFavoritesSidebarMoveRef = React.useCallback(
    (refId: string, targetFolderId: string) => {
      const base = favoritesDoc
      if (!base) return
      const result = moveRef(base, refId, [targetFolderId])
      if (result.outcome !== 'moved') {
        void gateway.host.toast('不能移动到该收藏夹')
        return
      }
      if (result.doc !== base) handleFavoritesDocChange(result.doc)
      const targetTitle = getFolderById(result.doc, targetFolderId)?.title || '未命名收藏夹'
      void gateway.host.toast(`已移动到 ${targetTitle}`)
    },
    [favoritesDoc, gateway, handleFavoritesDocChange],
  )

  const handleUploadAssetsIntoIndex = React.useCallback(
    async (folderId: string) => {
      const fid = String(folderId || '').trim() || 'root'
      if (!favoritesDocRef.current) return

      try {
        const task = await startPickedLocalAssetUploadTask(gateway, 'library')
        if (!task) return
        void gateway.host.toast('上传任务已开始，完成后会添加到当前索引')

        let completed = task
        while (completed.status === 'queued' || completed.status === 'running' || completed.status === 'paused') {
          await sleep(ASSET_UPLOAD_WAIT_INTERVAL_MS)
          const tasks = await gateway.assets.listUploadTasks()
          completed = tasks.find(item => item.id === task.id) || completed
        }

        if (completed.status === 'failed') throw new Error(completed.error || '上传任务失败')
        if (completed.status === 'canceled') {
          void gateway.host.toast('上传任务已取消')
          return
        }

        const imported = completed.result || []
        if (!imported.length) return
        // 以上传完成时刻的最新文档为基：等待期间的外部改动不被误当作本地删除而覆盖。
        const baseDoc = favoritesDocRef.current
        if (!baseDoc) return
        let nextDoc = baseDoc
        let addedCount = 0
        for (const resource of imported) {
          const key = assetKeyFromResource(resource)
          if (!key) continue
          const added = addRef(nextDoc, fid, 'asset', key)
          if (!added) continue
          nextDoc = added.doc
          addedCount += 1
        }

        if (nextDoc !== baseDoc) handleFavoritesDocChange(nextDoc)
        const nextAssetIndex = await gateway.assets.ensureAssetsIndex('library').catch(() => null)
        if (nextAssetIndex) setAssetPoolIndex(nextAssetIndex as any)
        void gateway.host.toast(addedCount > 0 ? `已上传并添加 ${addedCount} 个附件` : '附件已上传，但没有新增索引卡片')
      } catch (err: any) {
        void gateway.host.toast(`上传附件失败：${String(err?.message || err || '未知错误')}`)
      }
    },
    [favoritesDocRef, gateway, handleFavoritesDocChange, setAssetPoolIndex],
  )

  // 右侧条目激活：命中当前页条目时打开详情，并把选中来源归到右侧栏与当前收藏夹。
  const activateFavoritesEntryKey = React.useCallback(
    (tabKey: string, activateOpts?: { recordHistory?: boolean }) => {
      const key = String(tabKey || '').trim()
      if (!key) return false
      const view = favoritesFolderViewRef.current
      const entry = view.entries.find(item => item.tabKey === key)
      if (!entry) return false
      const folderId = currentFavoritesFolderId(favoritesNavRef.current)
      const openOpts = { recordHistory: activateOpts?.recordHistory, favoritesFolderId: folderId }
      if (entry.ref.kind === 'note') {
        const note = noteIndexRef.current?.notes?.[entry.ref.targetId]
        if (!note) return false
        handleOpenNote(note, undefined, 'favorites', openOpts)
        return true
      }
      if (entry.ref.kind === 'asset') {
        const asset = resolveAssetRef(view.lookup, entry.ref.targetId)
        if (!asset) return false
        handleOpenAssetTab(asset, 'favorites', openOpts)
        return true
      }
      return false
    },
    [favoritesNavRef, handleOpenAssetTab, handleOpenNote],
  )

  React.useEffect(() => {
    activateFavoritesEntryKeyRef.current = activateFavoritesEntryKey
  }, [activateFavoritesEntryKey])

  return {
    handleNavigateFolder,
    handleDeleteFolderEntity,
    handleCreateFolderInFavorites,
    handleUploadAssetsIntoIndex,
    handleFavoritesSidebarNavigate,
    handleFavoritesSidebarBack,
    handleFavoritesSidebarForward,
    handleFavoritesSidebarContextMenu,
    handleFavoritesSidebarBatchContextMenu: favoritesBatch.openBatchMenu,
    handleFavoritesSidebarBatchFavorite: favoritesBatch.openBatchFavorite,
    handleFavoritesSidebarBatchMove: favoritesBatch.openBatchMove,
    handleFavoritesSidebarBatchRemoveRefs: favoritesBatch.openBatchRemoveRefs,
    handleFavoritesSidebarBatchDeleteEntities: favoritesBatch.openBatchDeleteEntities,
    handleFavoritesSidebarReorder,
    handleFavoritesSidebarMoveRef,
    handleWorkspaceNoteContextMenu,
    handleWorkspaceAssetContextMenu,
    handleCrossColumnDrop,
    handleAddExisting: addExisting.openAddExisting,
    favoritesAddExistingNode: addExisting.node,
    favoritesEntityNode: favoritesEntity.node,
    favoritesBatchNode: favoritesBatch.node,
    workspaceTabEntityNode: workspaceTabEntity.node,
  }
}
