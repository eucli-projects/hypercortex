import * as React from 'react'
import { Box, Typography } from '@mui/material'

import type { IndexPageLayout } from '../appSettingsModel'
import { buildAssetLookup } from '../assetLookup'
import type { AssetEntry } from '../assetTypes'
import type { NoteMeta } from '../core'
import type { EntityIcon } from '../entityIcon'
import {
  reorderRefsInFolder,
  type FavoriteItemRef,
  type HyperCortexFavoritesDocV1,
} from '../favorites'
import type { HyperCortexGateway } from '../gateway'
import type { HyperCortexNoteManifestV1 } from '../noteSchema'
import { ContextMenu } from './ContextMenu'
import { FavoritesSortableBoard } from './index-page/FavoritesSortableBoard'
import {
  reorderVisibleFavoriteRefIds,
  resolveVisibleFavoriteItems,
  type ResolvedFavoriteItem,
} from './index-page/favoritesViewModel'
import { IndexPageAddMenus } from './index-page/IndexPageAddMenus'
import { IndexPageDialogs } from './index-page/IndexPageDialogs'
import { IndexPageToolbar } from './index-page/IndexPageToolbar'
import { useAddExistingRefs } from './index-page/useAddExistingRefs'
import { useIndexPageActions } from './index-page/useIndexPageActions'

type Props = {
  gateway: HyperCortexGateway
  activeRepoId: string
  doc: HyperCortexFavoritesDocV1
  currentFolderId: string
  layout?: IndexPageLayout
  onLayoutChange?: (next: IndexPageLayout) => void
  noteIndex?: Record<string, NoteMeta>
  assetIndex?: Record<string, any>
  onNavigateFolder: (folderId: string) => void
  onOpenNote: (note: NoteMeta) => void
  onOpenAsset: (asset: AssetEntry) => void
  onDocChange: (doc: HyperCortexFavoritesDocV1) => void
  onCreateNoteInIndex?: (folderId: string) => Promise<void> | void
  onUploadAssetsInIndex?: (folderId: string) => Promise<void> | void
  onDeleteFolderEntity?: (folderId: string) => void
  onDeleteNoteEntity?: (note: NoteMeta, refs?: FavoriteItemRef[]) => Promise<boolean> | boolean
  onDeleteAssetEntity?: (asset: AssetEntry, refs?: FavoriteItemRef[]) => Promise<boolean> | boolean
  onUpdateNoteInfo?: (note: NoteMeta, patch: { title: string; description: string }) => Promise<void> | void
  onUpdateAssetInfo?: (asset: AssetEntry, patch: { displayName: string; remark: string }) => Promise<void> | void
  onUpdateNoteIcon?: (note: NoteMeta, payload: { icon?: EntityIcon; manifest?: HyperCortexNoteManifestV1 }) => void
  onUpdateAssetIcon?: (asset: AssetEntry, icon: EntityIcon | undefined) => void
}

/** 收藏夹独立页：卡片 / 列表 / 紧凑三视角自由切换与统一线性拖拽排序，顺序与右侧收藏夹栏严格同源。 */
export function IndexPage(props: Props): React.ReactNode {
  const {
    gateway,
    activeRepoId,
    doc,
    currentFolderId,
    layout = 'grid',
    onLayoutChange,
    noteIndex,
    assetIndex,
    onNavigateFolder,
    onOpenNote,
    onOpenAsset,
    onDocChange,
    onCreateNoteInIndex,
    onUploadAssetsInIndex,
    onDeleteFolderEntity,
    onDeleteNoteEntity,
    onDeleteAssetEntity,
    onUpdateNoteInfo,
    onUpdateAssetInfo,
    onUpdateNoteIcon,
    onUpdateAssetIcon,
  } = props

  const [fallbackLayout, setFallbackLayout] = React.useState<IndexPageLayout>(layout)
  const effectiveLayout = onLayoutChange ? layout : fallbackLayout
  const handleLayoutChange = React.useCallback(
    (next: IndexPageLayout) => {
      if (onLayoutChange) {
        onLayoutChange(next)
        return
      }
      setFallbackLayout(next)
    },
    [onLayoutChange],
  )

  const addExisting = useAddExistingRefs({
    gateway,
    activeRepoId,
    doc,
    folderId: currentFolderId,
    noteIndex,
    onDocChange,
  })

  const {
    refs,
    currentTitle,
    canGoBack,
    breadcrumbItems,
    contextMenu,
    openContextMenu,
    closeContextMenu,
    buildVoidMenuEntries,
    addExistingAnchorEl,
    createNewAnchorEl,
    closeAddMenus,
    openAddExistingMenu,
    openCreateNewMenu,
    addMode,
    addKind,
    deleteFolderConfirmId,
    openAddDialog,
    openExistingPicker,
    closeAddDialog,
    createNewNote,
    uploadNewAssets,
    confirmAddFolder,
    handleGoBack,
    openDeleteCurrentFolderConfirm,
    confirmDeleteCurrentFolder,
    setDeleteFolderConfirmId,
    favoritesEntity,
  } = useIndexPageActions({
    gateway,
    doc,
    currentFolderId,
    onNavigateFolder,
    onDocChange,
    onAddExisting: addExisting.openAddExisting,
    onCreateNoteInIndex,
    onUploadAssetsInIndex,
    onDeleteFolderEntity,
    onDeleteNoteEntity,
    onDeleteAssetEntity,
    onUpdateNoteInfo,
    onUpdateAssetInfo,
    onUpdateNoteIcon,
    onUpdateAssetIcon,
  })

  const assetLookup = React.useMemo(() => buildAssetLookup(assetIndex), [assetIndex])

  const visibleItems = React.useMemo(
    () => resolveVisibleFavoriteItems({ doc, refs, noteIndex, assetLookup }),
    [assetLookup, doc, noteIndex, refs],
  )

  const visibleRefs = React.useMemo(() => visibleItems.map(item => item.ref), [visibleItems])

  const handleOpenItem = React.useCallback(
    (item: ResolvedFavoriteItem) => {
      if (item.kind === 'folder') {
        onNavigateFolder(item.folderId)
        return
      }
      if (item.kind === 'note') {
        onOpenNote(item.note)
        return
      }
      onOpenAsset(item.asset)
    },
    [onNavigateFolder, onOpenAsset, onOpenNote],
  )

  const handleContextMenuItem = React.useCallback(
    (event: React.MouseEvent, item: ResolvedFavoriteItem) => {
      if (item.kind === 'folder') {
        favoritesEntity.openMenu(event, { kind: 'folder', refId: item.ref.id, folderId: item.folderId })
        return
      }
      if (item.kind === 'note') {
        favoritesEntity.openMenu(event, { kind: 'note', refId: item.ref.id, note: item.note })
        return
      }
      favoritesEntity.openMenu(event, { kind: 'asset', refId: item.ref.id, asset: item.asset })
    },
    [favoritesEntity],
  )

  const handleReorderIds = React.useCallback(
    (activeId: string, overId: string) => {
      const nextOrder = reorderVisibleFavoriteRefIds(refs, visibleRefs, activeId, overId)
      if (!nextOrder) return
      const nextDoc = reorderRefsInFolder(doc, currentFolderId, nextOrder)
      if (nextDoc !== doc) onDocChange(nextDoc)
    },
    [currentFolderId, doc, onDocChange, refs, visibleRefs],
  )

  return (
    <Box sx={{ px: 1.5, py: 1.5 }}>
      <IndexPageToolbar
        breadcrumb={breadcrumbItems}
        canGoBack={canGoBack}
        currentTitle={currentTitle}
        refsCount={visibleItems.length}
        currentFolderId={currentFolderId}
        layout={effectiveLayout}
        onLayoutChange={handleLayoutChange}
        onGoBack={handleGoBack}
        onNavigateFolder={onNavigateFolder}
        onOpenAddExistingMenu={openAddExistingMenu}
        onOpenCreateNewMenu={openCreateNewMenu}
        onDeleteCurrentFolder={openDeleteCurrentFolderConfirm}
      />

      <Box onContextMenu={e => openContextMenu(e, buildVoidMenuEntries())} sx={{ minHeight: 240 }}>
        {visibleItems.length === 0 ? (
          <Box sx={{ px: 2, py: 6, borderRadius: '20px', bgcolor: 'var(--hc-surface-soft)', textAlign: 'center' }}>
            <Typography sx={{ fontSize: 14.5, fontWeight: 800, color: 'var(--hc-text)' }}>这个收藏夹还是空的</Typography>
            <Typography sx={{ fontSize: 12.5, color: 'var(--hc-text-muted)', pt: 0.75 }}>
              点击右上角「添加已有」或「创建新的」加入收藏项，支持拖拽自由调整顺序
            </Typography>
          </Box>
        ) : (
          <FavoritesSortableBoard
            items={visibleItems}
            layout={effectiveLayout}
            onOpenItem={handleOpenItem}
            onContextMenuItem={handleContextMenuItem}
            onReorderIds={handleReorderIds}
          />
        )}
      </Box>

      <ContextMenu
        open={!!contextMenu}
        x={contextMenu?.x ?? 0}
        y={contextMenu?.y ?? 0}
        items={contextMenu?.entries ?? []}
        onClose={closeContextMenu}
      />

      <IndexPageAddMenus
        addExistingAnchorEl={addExistingAnchorEl}
        createNewAnchorEl={createNewAnchorEl}
        onClose={closeAddMenus}
        onAddExistingFolder={() => openExistingPicker('folder')}
        onAddExistingNote={() => openExistingPicker('note')}
        onAddExistingAsset={() => openExistingPicker('asset')}
        onCreateFolder={() => openAddDialog('create', 'folder')}
        onCreateNote={createNewNote}
        onUploadAsset={uploadNewAssets}
      />

      {favoritesEntity.node}

      {addExisting.node}

      <IndexPageDialogs
        doc={doc}
        currentFolderId={currentFolderId}
        addMode={addMode}
        addKind={addKind}
        deleteFolderConfirmId={deleteFolderConfirmId}
        onCloseAddDialog={closeAddDialog}
        onConfirmAddFolder={confirmAddFolder}
        onCloseDeleteFolder={() => setDeleteFolderConfirmId('')}
        onConfirmDeleteFolder={confirmDeleteCurrentFolder}
      />
    </Box>
  )
}
