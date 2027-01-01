import * as React from 'react'
import { type NoteMeta } from '../core'
import { useTabWorkspaceSidebarActions } from './useTabWorkspaceSidebar'
import { useAppSettingsWritebacks } from './useAppSettings'
import { useDraftOrchestration } from './useDraftOrchestration'
import { useNoteSessions } from './useNoteSessions'
import { useAppCommandDispatch } from './useAppCommandDispatch'
import { useGlobalShortcuts } from './useGlobalShortcuts'
import { useFavoritesWorkspaceActions } from './useFavoritesWorkspace'
import { useGlobalNavigationRuntime } from './useGlobalNavigationRuntime'
import { useNoteIconUpdate, useNoteInfoUpdate } from './useNoteInfoUpdate'
import { useRepoRestore } from './useRepoRestore'
import { useDeleteGroupAndCloseTabs } from './useDeleteGroupAndCloseTabs'
import type { RepoWorkspaceState } from './useRepoWorkspaceState'

// 动作组合段：工作区与侧边栏动作、应用设置写回、草稿身份编排、笔记会话现场、
// 应用命令分发与全局快捷键、收藏夹动作现场，以及笔记信息更新、仓库恢复、删除分组并关标签
// 三项领域动作（各自成独立子钩子，按依赖顺序在此接线）。
// 状态经 useRepoWorkspaceState 显式入参连接，不引入隐式全局。

export function useRepoWorkspaceActions(state: RepoWorkspaceState) {
  const {
    visible,
    repoId,
    gateway,
    shell,
    settings,
    noteIndex,
    rawNoteIndexRef,
    openNoteIds,
    activeNoteId,
    allNotes,
    openTabKeys,
    assetPoolIndex,
    assetPoolIndexRef,
    favoritesDoc,
    workspaces,
    activeWorkspaceId,
    repoReady,
    visiblePage,
    tabsInitReady,
    trashEnabled,
    defaultFaceKinds,
    faceKindOrder,
    pageDisplayModes,
    pageDisplayModesRef,
    shortcutBindingsRef,
    shortcutRecordingRef,
    shortcutHintsOpen,
    tabsMode,
    favoritesSidebarMode,
    currentFolderId,
    favoritesFolderView,
    favoritesNav,
    favoritesNavRef,
    openTabKeysRef,
    activeTabKeyRef,
    favoritesDocRef,
    openNoteIdsRef,
    noteScrollTopByIdRef,
    pageRef,
    sidebarItemsRef,
    tabGroupingRef,
    activeWorkspaceIdRef,
    repoReadyRef,
    closeTabKeysDirectRef,
    activateExistingTabKeyRef,
    updateSidebarItemsRef,
    applyWorkspaceSidebarStateRef,
    activateFavoritesEntryKeyRef,
    commitActiveWorkspacePatchRef,
    resolvedSelectionSourceRef,
    favoritesFolderViewRef,
    openModalPageRef,
    activeNoteIdRef,
    sidebarHoverRef,
    sidebarShortcutHoldRef,
    favoritesHoverRef,
    favoritesSidebarShortcutHoldRef,
    previewHoldRef,
    cancelPreviewClear,
    applyPreviewTarget,
    stopPreview,
    navHistoryState,
    navRuntimeRef,
    navigatePage,
    commitDetailLocation,
    rewriteNavNoteId,
    goBackPage,
    handleShortcutOpenPage,
    persistRepoStatePatch,
    flushSidebarScrollTop,
    clearSidebarScrollMemory,
    clearFavoritesScrollMemory,
    setDetailSelectionSource,
    setActiveTabKey,
    setActiveNoteId,
    setOpenNoteIds,
    setOpenAssetTabs,
    setNoteIndex,
    setOpenModalPage,
    setShortcutHintsOpen,
    setQuickSearchOpen,
    setTabsHoverOpen,
    setFavoritesHoverOpen,
    setFavoritesActiveScrollSignal,
    setFavoritesActiveFlashSignal,
    setActiveTabScrollSignal,
    setAssetPoolIndex,
    setCurrentFolderId,
    setFavoritesNav,
    setWorkspaces,
    setActiveWorkspaceId,
    setOpenTabKeys,
    setSidebarItems,
    setTabGrouping,
    handleFavoritesDocChange,
    handleUpdateAssetInfo,
    handleUpdateAssetIcon,
    handleOpenAssetTab,
    handleDeleteAssetEntity,
    requestDeleteAssetEntity,
    externalNotesSignal,
  } = state

  const patchAppSettings = shell.patchAppSettings
  const refreshRepos = shell.refreshRepos
  const refreshDataDirStatus = shell.refreshDataDirStatus
  const appCommandQueue = shell.appCommands.queue
  const enqueueAppCommand = shell.appCommands.enqueue
  const consumeAppCommand = shell.appCommands.consume

  // ---- 工作区与侧边栏动作段：装载与持久化能力齐备后接线；工作区切换与新建改名删除、
  // 分组新建折叠改名改色删除、侧边栏条目提交与拖拽移动、工作区现场应用。
  const {
    commitActiveWorkspacePatch,
    updateSidebarItems,
    handleMoveTabToUngroupedIndex,
    handleMoveTabToGroupIndex,
    handleMoveGroupToIndex,
    handleCommitSidebarItems,
    handleSwitchWorkspace,
    handleCreateWorkspace,
    handleRenameWorkspace,
    handleDeleteWorkspace,
    handleCreateTabGroup,
    handleCollapseAllGroups,
    handleAssignTabToGroup,
    handleUnassignTabFromGroup,
    handleToggleGroupCollapsed,
    handleRenameGroup,
    handleSetGroupColor,
    handleDeleteGroupOnly,
  } = useTabWorkspaceSidebarActions({
    gateway,
    workspaces,
    setWorkspaces,
    setActiveWorkspaceId,
    setOpenTabKeys,
    setSidebarItems,
    setTabGrouping,
    setActiveTabKey,
    sidebarItemsRef,
    tabGroupingRef,
    activeWorkspaceIdRef,
    repoReadyRef,
    persistRepoStatePatch,
    flushSidebarScrollTop,
    clearSidebarScrollMemory,
    navigatePage,
    commitDetailLocation,
    pageRef,
    setDetailSelectionSource,
    setActiveNoteId,
    setOpenNoteIds,
    setOpenAssetTabs,
    commitActiveWorkspacePatchRef,
    updateSidebarItemsRef,
    applyWorkspaceSidebarStateRef,
  })

  const {
    handleShortcutBindingsChange,
    handleShortcutHintsEnabledChange,
    handlePageDisplayModeChange,
    handleGraphSettingsChange,
    handleColorPresetChange,
    handleRepoCacheLimitChange,
    handleSidebarSortModeChange,
    handleTrashEnabledChange,
    handleTrashAutoDeleteDaysChange,
    handleFacePluginSettingChange,
    handleFacePluginShortcutChange,
    handleFaceKindOrderChange,
    handleDefaultFaceKindsChange,
    handleVideoSpeedPresetsChange,
    toggleAllNotesLayout,
    handleIndexPageLayoutChange,
    toggleTabsCollapsed,
    toggleTabsMode,
    handleTabsSidebarResizeEnd,
    handleFavoritesSidebarResizeEnd,
    toggleFavoritesSidebarCollapsed,
    expandFavoritesSidebar,
    toggleFavoritesSidebarMode,
  } = useAppSettingsWritebacks({
    settings,
    patchAppSettings,
    setShortcutHintsOpen,
    setTabsHoverOpen,
    setFavoritesHoverOpen,
    navigatePage,
    pageRef,
    setOpenModalPage,
  })

  // ---- 草稿身份编排：档案与解析派生、草稿登记与打开、左右两侧新建入口、档案变化的左右调和。
  const {
    draftIdentity,
    resolvedNoteIndex,
    openNoteTabs,
    consumeInitSnapshot,
    handleCreateDraftNote,
    handleCreateDraftNoteInFolder,
  } = useDraftOrchestration({
    noteIndex,
    openNoteIds,
    sidebarItemsRef,
    activeTabKeyRef,
    favoritesDocRef,
    favoritesNavRef,
    tabsInitReady,
    activeWorkspaceIdRef,
    enqueueAppCommand,
    defaultFaceKinds,
    faceKindOrder,
    updateSidebarItems,
    handleFavoritesDocChange,
    commitDetailLocation,
    setOpenModalPage,
    setOpenNoteIds,
    setActiveNoteId,
    setActiveTabKey,
    setDetailSelectionSource,
  })

  // 常驻键盘回调读取合并后的索引（含草稿），与渲染消费同一份解析结果。
  const noteIndexRef = React.useRef<{ notes?: Record<string, NoteMeta> }>({ notes: resolvedNoteIndex })
  React.useEffect(() => {
    noteIndexRef.current = { notes: resolvedNoteIndex }
  }, [resolvedNoteIndex])

  // ---- 笔记会话现场：会话句柄、打开/关闭与未保存确认、保存/删除/恢复、卡片信息与卡片菜单，收敛到独立模块。
  const {
    noteSessionHandlesRef,
    requestCloseTabRef,
    getNoteSessionRefCallback,
    handleNoteDirtyChange,
    isNoteDirtyById,
    refRelationsEpoch,
    bumpRefRelationsEpoch,
    allNotesById,
    faceSwitchRequest,
    faceSwitchLatestSeq,
    handleFaceSwitchConsumed,
    noteCardInfoById,
    refreshNoteCardInfo,
    ensureNoteCardInfoLoaded,
    noteIndexMap,
    handleOpenNote,
    handleCreateNoteInIndex,
    handleDeleteNote,
    handleTrashRestored,
    closeTabKeysDirect,
    handleCloseAssetTab,
    handleCloseTab,
    handleNoteSessionSaved,
    openNoteCardMenu,
    noteCardMenuNode,
    noteCardDeleteDialog,
    closeTabPromptDialog,
  } = useNoteSessions({
    visible,
    visiblePage,
    gateway,
    activeNoteId,
    faceKindOrder,
    defaultFaceKinds,
    trashEnabled,
    allNotes,
    openNoteTabs,
    favoritesDocRef,
    handleFavoritesDocChange,
    draftIdentity,
    externalNotesSignal,
    openTabKeysRef,
    activeTabKeyRef,
    pageRef,
    openNoteIdsRef,
    noteScrollTopByIdRef,
    repoReadyRef,
    favoritesFolderViewRef,
    favoritesNavRef,
    resolvedSelectionSourceRef,
    activateFavoritesEntryKeyRef,
    closeTabKeysDirectRef,
    activateExistingTabKeyRef,
    setDetailSelectionSource,
    setOpenModalPage,
    setOpenNoteIds,
    setActiveNoteId,
    setActiveTabKey,
    setOpenAssetTabs,
    setNoteIndex,
    updateSidebarItems,
    commitActiveWorkspacePatch,
    commitDetailLocation,
    rewriteNavNoteId,
    navigatePage,
    persistRepoStatePatch,
  })

  const handleUpdateNoteInfo = useNoteInfoUpdate({ gateway, setNoteIndex, refreshNoteCardInfo, noteSessionHandlesRef })
  const handleUpdateNoteIcon = useNoteIconUpdate({ setNoteIndex, refreshNoteCardInfo, noteSessionHandlesRef })

  const handleRepoRestored = useRepoRestore({ gateway, refreshRepos })

  useAppCommandDispatch({
    visible,
    tabsInitReady,
    activeWorkspaceId,
    repoReady,
    visiblePage,
    appCommandQueue,
    consumeAppCommand,
    refreshDataDirStatus,
    gateway,
    handleCreateDraftNote,
    navigatePage,
    setShortcutHintsOpen,
    setQuickSearchOpen,
  })

  useGlobalShortcuts({
    visible,
    shortcutBindingsRef,
    shortcutRecordingRef,
    shortcutHintsOpen,
    setShortcutHintsOpen,
    pageRef,
    openModalPageRef,
    activeNoteIdRef,
    activeTabKeyRef,
    openTabKeysRef,
    sidebarItemsRef,
    favoritesFolderViewRef,
    resolvedSelectionSourceRef,
    activateFavoritesEntryKeyRef,
    activateExistingTabKeyRef,
    setFavoritesActiveScrollSignal,
    setActiveTabScrollSignal,
    previewHoldRef,
    cancelPreviewClear,
    applyPreviewTarget,
    stopPreview,
    tabsMode,
    setTabsHoverOpen,
    sidebarShortcutHoldRef,
    sidebarHoverRef,
    toggleTabsCollapsed,
    favoritesSidebarMode,
    setFavoritesHoverOpen,
    favoritesSidebarShortcutHoldRef,
    favoritesHoverRef,
    toggleFavoritesSidebarCollapsed,
    goBackPage,
    handleShortcutOpenPage,
    handleCreateDraftNote,
    setQuickSearchOpen,
    requestCloseTabRef,
    closeTabKeysDirectRef,
    noteSessionHandlesRef,
  })

  // ---- 收藏夹动作现场：浏览位置前进后退与文档调和、当前层导航、实体操作与条目激活，收敛到独立模块。
  const {
    handleNavigateFolder,
    handleDeleteFolderEntity,
    handleCreateFolderInFavorites,
    handleUploadAssetsIntoIndex,
    handleFavoritesSidebarNavigate,
    handleFavoritesSidebarBack,
    handleFavoritesSidebarForward,
    handleFavoritesSidebarContextMenu,
    handleFavoritesSidebarBatchContextMenu,
    handleFavoritesSidebarBatchFavorite,
    handleFavoritesSidebarBatchMove,
    handleFavoritesSidebarBatchRemoveRefs,
    handleFavoritesSidebarBatchDeleteEntities,
    handleFavoritesSidebarReorder,
    handleFavoritesSidebarMoveRef,
    handleWorkspaceNoteContextMenu,
    handleWorkspaceAssetContextMenu,
    handleCrossColumnDrop,
    handleAddExisting,
    favoritesAddExistingNode,
    favoritesEntityNode,
    favoritesBatchNode,
    workspaceTabEntityNode,
  } = useFavoritesWorkspaceActions({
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
  })

  // 快速搜索命中收藏夹：默认在右侧收藏夹栏定位，若右侧栏处于收起/悬停态则自动展开呈现。
  const handleOpenFolderInFavoritesSidebar = React.useCallback(
    (folderId: string) => {
      const fid = String(folderId || '').trim()
      if (!fid) return
      handleFavoritesSidebarNavigate(fid)
      if (favoritesSidebarMode === 'hover') {
        setFavoritesHoverOpen(true)
      } else {
        expandFavoritesSidebar()
      }
    },
    [expandFavoritesSidebar, favoritesSidebarMode, handleFavoritesSidebarNavigate, setFavoritesHoverOpen],
  )

  // 快速搜索行尾快捷按钮：在收藏夹页面（按页面显示模式走独立页或浮层）定位到目标收藏夹。
  const handleOpenFolderInFavoritesPage = React.useCallback(
    (folderId: string) => {
      const fid = String(folderId || '').trim()
      if (!fid) return
      handleNavigateFolder(fid)
      navigatePage('index')
    },
    [handleNavigateFolder, navigatePage],
  )

  // 笔记详情「收藏于」标签：把右侧收藏夹栏切到该收藏夹，并把该笔记条目滚入视野并闪烁数次。
  // 导航复用右侧栏统一入口；同时原地同步全局导航的当前归属为该右侧收藏夹，离开后后退可精准还原。
  const handleRevealNoteInFavorites = React.useCallback(
    (folderId: string) => {
      const fid = String(folderId || '').trim()
      if (!fid) return
      handleFavoritesSidebarNavigate(fid)
      setDetailSelectionSource('favorites')
      const currentKey = String(activeTabKeyRef.current || '').trim()
      if (pageRef.current === 'note-detail' && currentKey) {
        commitDetailLocation(
          { page: 'note-detail', tabKey: currentKey, selectionSource: 'favorites', favoritesFolderId: fid },
          { recordHistory: false },
        )
      }
      setFavoritesActiveScrollSignal(signal => signal + 1)
      setFavoritesActiveFlashSignal(signal => signal + 1)
    },
    [
      activeTabKeyRef,
      commitDetailLocation,
      handleFavoritesSidebarNavigate,
      pageRef,
      setDetailSelectionSource,
      setFavoritesActiveFlashSignal,
      setFavoritesActiveScrollSignal,
    ],
  )

  // ---- 全局导航历史调和与回放运行时：收敛为独立模块，保障按钮可用态与实际可回溯性严格一致。
  const { navStackSizes } = useGlobalNavigationRuntime({
    navHistoryState,
    navRuntimeRef,
    pageDisplayModes,
    pageDisplayModesRef,
    draftIdentity,
    noteIndex,
    rawNoteIndexRef,
    resolvedNoteIndex,
    assetPoolIndex,
    assetPoolIndexRef,
    openTabKeys,
    openTabKeysRef,
    favoritesDoc,
    favoritesDocRef,
    favoritesFolderView,
    favoritesFolderViewRef,
    favoritesNavRef,
    handleFavoritesSidebarNavigate,
    commitActiveWorkspacePatch,
    setOpenModalPage,
    setDetailSelectionSource,
    setOpenNoteIds,
    setOpenAssetTabs,
    setActiveNoteId,
    setActiveTabKey,
    setActiveTabScrollSignal,
    setFavoritesActiveScrollSignal,
  })

  const handleDeleteGroupAndCloseTabs = useDeleteGroupAndCloseTabs({
    sidebarItemsRef,
    handleDeleteGroupOnly,
    closeTabKeysDirect,
  })

  return {
    commitActiveWorkspacePatch,
    updateSidebarItems,
    handleMoveTabToUngroupedIndex,
    handleMoveTabToGroupIndex,
    handleMoveGroupToIndex,
    handleCommitSidebarItems,
    handleSwitchWorkspace,
    handleCreateWorkspace,
    handleRenameWorkspace,
    handleDeleteWorkspace,
    handleCreateTabGroup,
    handleCollapseAllGroups,
    handleAssignTabToGroup,
    handleUnassignTabFromGroup,
    handleToggleGroupCollapsed,
    handleRenameGroup,
    handleSetGroupColor,
    handleDeleteGroupOnly,

    handleShortcutBindingsChange,
    handleShortcutHintsEnabledChange,
    handlePageDisplayModeChange,
    handleGraphSettingsChange,
    handleColorPresetChange,
    handleRepoCacheLimitChange,
    handleSidebarSortModeChange,
    handleTrashEnabledChange,
    handleTrashAutoDeleteDaysChange,
    handleFacePluginSettingChange,
    handleFacePluginShortcutChange,
    handleFaceKindOrderChange,
    handleDefaultFaceKindsChange,
    handleVideoSpeedPresetsChange,
    toggleAllNotesLayout,
    handleIndexPageLayoutChange,
    toggleTabsCollapsed,
    toggleTabsMode,
    handleTabsSidebarResizeEnd,
    handleFavoritesSidebarResizeEnd,
    toggleFavoritesSidebarCollapsed,
    expandFavoritesSidebar,
    toggleFavoritesSidebarMode,

    draftIdentity,
    resolvedNoteIndex,
    openNoteTabs,
    consumeInitSnapshot,
    handleCreateDraftNote,
    handleCreateDraftNoteInFolder,

    noteIndexRef,

    noteSessionHandlesRef,
    requestCloseTabRef,
    getNoteSessionRefCallback,
    handleNoteDirtyChange,
    isNoteDirtyById,
    refRelationsEpoch,
    bumpRefRelationsEpoch,
    allNotesById,
    faceSwitchRequest,
    faceSwitchLatestSeq,
    handleFaceSwitchConsumed,
    noteCardInfoById,
    refreshNoteCardInfo,
    ensureNoteCardInfoLoaded,
    noteIndexMap,
    handleOpenNote,
    handleCreateNoteInIndex,
    handleDeleteNote,
    handleTrashRestored,
    closeTabKeysDirect,
    handleCloseAssetTab,
    handleCloseTab,
    handleNoteSessionSaved,
    openNoteCardMenu,
    noteCardMenuNode,
    noteCardDeleteDialog,
    closeTabPromptDialog,

    handleUpdateNoteInfo,
    handleUpdateNoteIcon,
    handleUpdateAssetIcon,
    handleRepoRestored,

    handleNavigateFolder,
    handleDeleteFolderEntity,
    handleCreateFolderInFavorites,
    handleUploadAssetsIntoIndex,
    handleFavoritesSidebarNavigate,
    handleFavoritesSidebarBack,
    handleFavoritesSidebarForward,
    handleFavoritesSidebarContextMenu,
    handleFavoritesSidebarBatchContextMenu,
    handleFavoritesSidebarBatchFavorite,
    handleFavoritesSidebarBatchMove,
    handleFavoritesSidebarBatchRemoveRefs,
    handleFavoritesSidebarBatchDeleteEntities,
    handleFavoritesSidebarReorder,
    handleFavoritesSidebarMoveRef,
    handleWorkspaceNoteContextMenu,
    handleWorkspaceAssetContextMenu,
    handleCrossColumnDrop,
    handleAddExisting,
    handleOpenFolderInFavoritesSidebar,
    handleOpenFolderInFavoritesPage,
    handleRevealNoteInFavorites,
    navStackSizes,
    favoritesAddExistingNode,
    favoritesEntityNode,
    favoritesBatchNode,
    workspaceTabEntityNode,

    handleDeleteGroupAndCloseTabs,
  }
}

export type RepoWorkspaceActions = ReturnType<typeof useRepoWorkspaceActions>
