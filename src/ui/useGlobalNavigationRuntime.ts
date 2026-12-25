import * as React from 'react'
import { type HyperCortexFavoritesNavV1, type HyperCortexIndexV1, type NoteMeta } from '../core'
import { buildAssetLookup, resolveAssetRef } from '../assetLookup'
import { assetTabId, type AssetEntry } from '../assetTypes'
import type { HyperCortexFavoritesDocV1 } from '../favorites'
import { isModalCapablePageId, type PageDisplayModesV1 } from '../pageDisplay'
import { assetRefKeyFromTabKey, noteIdFromTabKey, noteTabKey, type TabKey } from '../tabKey'
import type { DraftIdentity } from './draftIdentity'
import { currentFavoritesFolderId } from './favoritesNavigator'
import { favoriteFolderContainsTabKey, type FavoriteFolderView } from './favoritesSidebarModel'
import {
  isDetailNavLocation,
  reconcileGlobalNavHistory,
  resolveDetailSelectionRestore,
  type DetailNavLocation,
  type DetailSelectionRestorePlan,
  type GlobalNavAvailability,
  type GlobalNavHistoryState,
  type GlobalNavLocation,
} from './globalNavigation'
import type { GlobalNavApplyResult, GlobalNavRuntime } from './usePageNavigation'
import type { PageId } from './workspacePages'

// 全局导航运行时装配：
// 1. 渲染期按当前仓库实况调和全局导航历史，派生顶部栏「后退 / 前进」按钮的精确可用数；
// 2. 事件执行期提供同步可达性查询与目标回放函数，精准还原页面、详情会话、唯一选中归属及右侧收藏夹位置；
// 3. 零副作用、零 useEffect，完全由既有权威状态与显式入参端口驱动。

type Params = {
  navHistoryState: GlobalNavHistoryState
  navRuntimeRef: React.MutableRefObject<GlobalNavRuntime | null>
  pageDisplayModes: PageDisplayModesV1
  pageDisplayModesRef: React.MutableRefObject<PageDisplayModesV1>
  draftIdentity: DraftIdentity
  noteIndex: HyperCortexIndexV1 | null
  rawNoteIndexRef: React.MutableRefObject<HyperCortexIndexV1 | null>
  resolvedNoteIndex: Record<string, NoteMeta>
  assetPoolIndex: Record<string, any> | null
  assetPoolIndexRef: React.MutableRefObject<Record<string, any> | null>
  openTabKeys: TabKey[]
  openTabKeysRef: React.MutableRefObject<TabKey[]>
  favoritesDoc: HyperCortexFavoritesDocV1 | null
  favoritesDocRef: React.MutableRefObject<HyperCortexFavoritesDocV1 | null>
  favoritesFolderView: FavoriteFolderView
  favoritesFolderViewRef: React.MutableRefObject<FavoriteFolderView>
  favoritesNavRef: React.MutableRefObject<HyperCortexFavoritesNavV1>
  handleFavoritesSidebarNavigate: (folderId: string) => void
  commitActiveWorkspacePatch: (patch: { activeTabKey: string }) => void
  setOpenModalPage: React.Dispatch<React.SetStateAction<PageId | null>>
  setDetailSelectionSource: React.Dispatch<React.SetStateAction<'tabs' | 'favorites'>>
  setOpenNoteIds: React.Dispatch<React.SetStateAction<string[]>>
  setOpenAssetTabs: React.Dispatch<React.SetStateAction<AssetEntry[]>>
  setActiveNoteId: React.Dispatch<React.SetStateAction<string>>
  setActiveTabKey: React.Dispatch<React.SetStateAction<TabKey>>
  setActiveTabScrollSignal: React.Dispatch<React.SetStateAction<number>>
  setFavoritesActiveScrollSignal: React.Dispatch<React.SetStateAction<number>>
}

function buildAppliedDetailLocation(
  page: DetailNavLocation['page'],
  tabKey: TabKey,
  plan: DetailSelectionRestorePlan,
): DetailNavLocation {
  if (plan.selectionSource === 'tabs') {
    return { page, tabKey, selectionSource: 'tabs' }
  }
  return plan.targetFavoritesFolderId
    ? { page, tabKey, selectionSource: 'favorites', favoritesFolderId: plan.targetFavoritesFolderId }
    : { page, tabKey, selectionSource: 'favorites' }
}

export function useGlobalNavigationRuntime(params: Params): {
  navStackSizes: { back: number; forward: number }
} {
  const {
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
  } = params

  const openTabKeySet = React.useMemo(() => new Set(openTabKeys), [openTabKeys])

  const navAvailability = React.useMemo<GlobalNavAvailability>(() => {
    const assetLookup = favoritesFolderView.lookup
    return {
      isPageModal: targetPage => isModalCapablePageId(targetPage) && pageDisplayModes[targetPage] === 'modal',
      resolveNoteId: id => draftIdentity.resolveId(id),
      notesReady: noteIndex !== null,
      hasNote: id => Boolean(resolvedNoteIndex[id]),
      assetsReady: assetPoolIndex !== null,
      hasAsset: refKey => Boolean(resolveAssetRef(assetLookup, refKey)),
      openTabKeys: openTabKeySet,
      favoritesReady: favoritesDoc !== null,
      hasFavoritesFolder: folderId => folderId === 'root' || Boolean(favoritesDoc?.folders?.[folderId]),
    }
  }, [
    assetPoolIndex,
    draftIdentity,
    favoritesDoc,
    favoritesFolderView.lookup,
    noteIndex,
    openTabKeySet,
    pageDisplayModes,
    resolvedNoteIndex,
  ])

  const effectiveNavHistory = React.useMemo(
    () => reconcileGlobalNavHistory(navHistoryState, navAvailability),
    [navAvailability, navHistoryState],
  )

  const navStackSizes = React.useMemo(
    () => ({ back: effectiveNavHistory.back.length, forward: effectiveNavHistory.forward.length }),
    [effectiveNavHistory.back.length, effectiveNavHistory.forward.length],
  )

  // 事件回调期按最新同步 ref 即时构建可达性视图，避免同帧连续操作读到旧渲染快照。
  const getLiveNavAvailability = React.useCallback((): GlobalNavAvailability => {
    const latestNoteIndex = rawNoteIndexRef.current
    const latestAssets = assetPoolIndexRef.current
    const latestAssetLookup = latestAssets ? buildAssetLookup(latestAssets.assets) : favoritesFolderViewRef.current.lookup
    const latestDoc = favoritesDocRef.current
    const latestModes = pageDisplayModesRef.current
    const latestOpenTabKeys = new Set(openTabKeysRef.current || [])
    return {
      isPageModal: targetPage => isModalCapablePageId(targetPage) && latestModes[targetPage] === 'modal',
      resolveNoteId: id => draftIdentity.resolveId(id),
      notesReady: latestNoteIndex !== null,
      hasNote: id => Boolean(latestNoteIndex?.notes?.[id] || draftIdentity.getSide(id) !== null),
      assetsReady: latestAssets !== null,
      hasAsset: refKey => Boolean(resolveAssetRef(latestAssetLookup, refKey)),
      openTabKeys: latestOpenTabKeys,
      favoritesReady: latestDoc !== null,
      hasFavoritesFolder: folderId => folderId === 'root' || Boolean(latestDoc?.folders?.[folderId]),
    }
  }, [assetPoolIndexRef, draftIdentity, favoritesDocRef, favoritesFolderViewRef, openTabKeysRef, pageDisplayModesRef, rawNoteIndexRef])

  // 应用详情回放时的公共选中归属与侧栏联动逻辑（笔记详情与附件详情共用）。
  const applyDetailRestore = React.useCallback(
    (
      entry: DetailNavLocation,
      latestDoc: HyperCortexFavoritesDocV1 | null,
      latestAssetLookup: ReturnType<typeof buildAssetLookup>,
      latestOpenTabKeys: ReadonlySet<string>,
    ): DetailSelectionRestorePlan => {
      const currentFolderId = currentFavoritesFolderId(favoritesNavRef.current)
      const plan = resolveDetailSelectionRestore(entry, {
        currentFavoritesFolderId: currentFolderId,
        openTabKeys: latestOpenTabKeys,
        hasFavoritesFolder: folderId => folderId === 'root' || Boolean(latestDoc?.folders?.[folderId]),
        hasFavoritesEntry: (folderId, key) => favoriteFolderContainsTabKey(latestDoc, folderId, key, latestAssetLookup),
      })

      if (plan.selectionSource === 'favorites' && plan.targetFavoritesFolderId) {
        if (currentFolderId !== plan.targetFavoritesFolderId) {
          handleFavoritesSidebarNavigate(plan.targetFavoritesFolderId)
        }
      }

      setOpenModalPage(null)
      setDetailSelectionSource(plan.selectionSource)
      setActiveTabKey(entry.tabKey)
      commitActiveWorkspacePatch({ activeTabKey: entry.tabKey })
      if (plan.selectionSource === 'favorites') setFavoritesActiveScrollSignal(signal => signal + 1)
      else setActiveTabScrollSignal(signal => signal + 1)

      return plan
    },
    [
      commitActiveWorkspacePatch,
      favoritesNavRef,
      handleFavoritesSidebarNavigate,
      setActiveTabKey,
      setActiveTabScrollSignal,
      setDetailSelectionSource,
      setFavoritesActiveScrollSignal,
      setOpenModalPage,
    ],
  )

  // 回放一条全局导航历史目标：精准还原页面、详情会话、唯一选中归属及右侧收藏夹位置；
  // 从右侧打开的条目只要本体仍存在即可正常恢复且绝不污染左侧标签栏。
  const applyNavLocation = React.useCallback(
    (target: GlobalNavLocation): GlobalNavApplyResult => {
      if (!isDetailNavLocation(target)) {
        setOpenModalPage(null)
        return { ok: true }
      }

      const latestDoc = favoritesDocRef.current
      const latestAssets = assetPoolIndexRef.current
      const latestAssetLookup = latestAssets ? buildAssetLookup(latestAssets.assets) : favoritesFolderViewRef.current.lookup
      const latestOpenTabKeys = new Set(openTabKeysRef.current || [])

      if (target.page === 'note-detail') {
        const rawNid = noteIdFromTabKey(target.tabKey)
        const nid = draftIdentity.resolveId(rawNid)
        if (!nid) return { ok: false }
        const note =
          rawNoteIndexRef.current?.notes?.[nid] ||
          draftIdentity.listLiveDrafts().find(draft => draft.id === nid)?.meta
        if (!note) return { ok: false }
        const resolvedKey = noteTabKey(nid)
        if (target.selectionSource === 'tabs' && !latestOpenTabKeys.has(resolvedKey)) return { ok: false }

        const normalizedEntry: DetailNavLocation =
          target.selectionSource === 'favorites'
            ? { ...target, tabKey: resolvedKey }
            : { page: 'note-detail', tabKey: resolvedKey, selectionSource: 'tabs' }

        setOpenNoteIds(prev => (prev.includes(nid) ? prev : [...prev, nid]))
        setActiveNoteId(nid)
        const plan = applyDetailRestore(normalizedEntry, latestDoc, latestAssetLookup, latestOpenTabKeys)
        return { ok: true, appliedLocation: buildAppliedDetailLocation('note-detail', resolvedKey, plan) }
      }

      const refKey = assetRefKeyFromTabKey(target.tabKey)
      if (!refKey) return { ok: false }
      const asset = resolveAssetRef(latestAssetLookup, refKey)
      if (!asset) return { ok: false }
      const tabKey = assetTabId(asset)
      if (target.selectionSource === 'tabs' && !latestOpenTabKeys.has(tabKey)) return { ok: false }

      const normalizedEntry: DetailNavLocation =
        target.selectionSource === 'favorites'
          ? { ...target, tabKey }
          : { page: 'asset-detail', tabKey, selectionSource: 'tabs' }

      const sanitized: AssetEntry = { ...asset, thumbnailUrl: undefined }
      setOpenAssetTabs(prev => {
        const idx = prev.findIndex(item => assetTabId(item) === tabKey)
        if (idx >= 0) {
          const next = prev.slice()
          next[idx] = sanitized
          return next
        }
        return [...prev, sanitized]
      })
      setActiveNoteId('')
      const plan = applyDetailRestore(normalizedEntry, latestDoc, latestAssetLookup, latestOpenTabKeys)
      return { ok: true, appliedLocation: buildAppliedDetailLocation('asset-detail', tabKey, plan) }
    },
    [
      applyDetailRestore,
      assetPoolIndexRef,
      draftIdentity,
      favoritesDocRef,
      favoritesFolderViewRef,
      openTabKeysRef,
      rawNoteIndexRef,
      setActiveNoteId,
      setOpenAssetTabs,
      setOpenModalPage,
      setOpenNoteIds,
    ],
  )

  navRuntimeRef.current = {
    getAvailability: getLiveNavAvailability,
    applyLocation: applyNavLocation,
  }

  return { navStackSizes }
}
