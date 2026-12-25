import * as React from 'react'
import {
  type HyperCortexFavoritesNavV1,
  type HyperCortexIndexV1,
  type HyperCortexRepoStateV1,
  type HyperCortexWorkspaceV1,
  type NoteMeta,
} from '../core'
import type { HyperCortexGateway } from '../gateway'
import { isDraftNoteId } from '../drafts'
import { addRef, type FavoriteItemRef, type HyperCortexFavoritesDocV1 } from '../favorites'
import { orderKindsByGlobalOrder } from '../facePreferences'
import { resolveAssetRef } from '../assetLookup'
import { assetRefKeyFromTabKey, noteIdFromTabKey, noteTabKey, tabKind, type TabKey } from '../tabKey'
import { assetTabId, type AssetEntry } from '../assetTypes'
import type { DraftIdentity } from './draftIdentity'
import type { DetailNavLocation } from './globalNavigation'
import type { NoteDetailSnapshotV1 } from './NoteDetailSession'
import { closeTabsInSidebar, deriveSidebarFields, insertTabAsUngrouped, type SidebarItem } from './sidebarModel'
import { currentFavoritesFolderId } from './favoritesNavigator'
import { nextFavoriteEntryAfterClose, type FavoriteFolderView } from './favoritesSidebarModel'
import { buildNoteInitSnapshot, filterOpenNoteIdsForClose } from './useDraftOrchestration'
import { useNoteCardMenus } from './useNoteCardMenus'
import { useNoteSessionHandles } from './useNoteSessionHandles'
import type { PageId } from './workspacePages'

// 笔记会话现场：会话句柄注册与脏/保存状态、引用关系版本、全部笔记映射与卡片信息缓存（加载刷新预取）、
// 面切换请求、打开笔记与在索引页新建笔记、激活已开标签、关闭标签与未保存确认、会话保存与笔记删除、
// 回收站恢复、笔记卡片菜单与对应对话框。
// 页面导航、工作区/侧边栏接线、草稿身份、滚动记忆与附件会话等能力由中心文件经显式入参/回调 ref 连接。

type Params = {
  visible: boolean
  visiblePage: PageId
  gateway: HyperCortexGateway
  activeNoteId: string
  faceKindOrder: readonly string[]
  defaultFaceKinds: readonly string[]
  trashEnabled: boolean
  allNotes: NoteMeta[]
  openNoteTabs: NoteMeta[]
  favoritesDocRef: React.MutableRefObject<HyperCortexFavoritesDocV1 | null>
  handleFavoritesDocChange: (nextDoc: HyperCortexFavoritesDocV1) => void
  draftIdentity: DraftIdentity
  /** 外部改动信号：仓库笔记被外部改动时自增，用于清空卡片摘要缓存以就地重载。 */
  externalNotesSignal: number
  openTabKeysRef: React.MutableRefObject<TabKey[]>
  activeTabKeyRef: React.MutableRefObject<TabKey>
  pageRef: React.MutableRefObject<PageId>
  openNoteIdsRef: React.MutableRefObject<string[]>
  noteScrollTopByIdRef: React.MutableRefObject<Record<string, number>>
  repoReadyRef: React.MutableRefObject<boolean>
  /** 右侧收藏夹栏当前页视图：关闭从收藏栏打开的内容时据此续接下一条/上一条（只认笔记与附件）。 */
  favoritesFolderViewRef: React.MutableRefObject<FavoriteFolderView>
  /** 右侧收藏夹导航状态引用：从右侧打开详情时记录当时的收藏夹位置。 */
  favoritesNavRef: React.MutableRefObject<HyperCortexFavoritesNavV1>
  /** 当前选中是否归属右侧收藏夹栏：决定关闭后是否走收藏夹页续接。 */
  resolvedSelectionSourceRef: React.MutableRefObject<'tabs' | 'favorites'>
  /** 激活右侧收藏夹栏条目的入口：续接打开时选中留在右侧栏。实现定义晚于本模块，经 ref 连接。 */
  activateFavoritesEntryKeyRef: React.MutableRefObject<(tabKey: string, opts?: { recordHistory?: boolean }) => boolean>
  /** 关闭标签直接执行的入口：实现定义晚于附件会话等消费方，经 ref 连接。 */
  closeTabKeysDirectRef: React.MutableRefObject<(tabKeys: string[]) => void>
  /** 激活已开标签的入口：实现定义晚于装载流程，经 ref 连接。 */
  activateExistingTabKeyRef: React.MutableRefObject<(tabKey: string, opts?: { recordHistory?: boolean }) => boolean>
  setDetailSelectionSource: React.Dispatch<React.SetStateAction<'tabs' | 'favorites'>>
  setOpenModalPage: React.Dispatch<React.SetStateAction<PageId | null>>
  setOpenNoteIds: React.Dispatch<React.SetStateAction<string[]>>
  setActiveNoteId: React.Dispatch<React.SetStateAction<string>>
  setActiveTabKey: React.Dispatch<React.SetStateAction<TabKey>>
  setOpenAssetTabs: React.Dispatch<React.SetStateAction<AssetEntry[]>>
  setNoteIndex: React.Dispatch<React.SetStateAction<HyperCortexIndexV1 | null>>
  updateSidebarItems: (
    updater: (prev: SidebarItem[]) => SidebarItem[],
    patch?: Partial<Pick<HyperCortexWorkspaceV1, 'activeTabKey' | 'title'>>,
  ) => void
  commitActiveWorkspacePatch: (patch: { activeTabKey: string }) => void
  commitDetailLocation: (loc: DetailNavLocation, opts?: { recordHistory?: boolean }) => void
  rewriteNavNoteId: (oldNoteId: string, newNoteId: string) => void
  navigatePage: (next: PageId, opts?: { recordHistory?: boolean }) => void
  persistRepoStatePatch: (patch: Partial<HyperCortexRepoStateV1>) => Promise<void>
}

export function useNoteSessions(params: Params) {
  const {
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
  } = params

  const {
    noteSessionHandlesRef,
    handleNoteDirtyChange,
    getNoteSessionRefCallback,
    isNoteDirtyById,
    isNoteSavingById,
    noteCardInfoById,
    refreshNoteCardInfo,
    ensureNoteCardInfoLoaded,
    noteIndexMap,
  } = useNoteSessionHandles({ visible, visiblePage, gateway, faceKindOrder, allNotes, externalNotesSignal })

  // ---- 引用关系版本号：任何笔记保存/删除/恢复后自增，打开的会话据此重取反向引用。
  const [refRelationsEpoch, setRefRelationsEpoch] = React.useState(0)
  const bumpRefRelationsEpoch = React.useCallback(() => {
    setRefRelationsEpoch(prev => prev + 1)
  }, [])
  const allNotesById = React.useMemo(() => {
    const map: Record<string, NoteMeta> = {}
    for (const n of allNotes) map[n.id] = n
    return map
  }, [allNotes])

  // ---- 面切换请求（点击引用跳转指定面：复用同一标签页）
  const faceSwitchSeqRef = React.useRef(0)
  const [faceSwitchLatestSeq, setFaceSwitchLatestSeq] = React.useState(0)
  const [faceSwitchRequest, setFaceSwitchRequest] = React.useState<{ noteId: string; faceId: string; seq: number } | null>(null)

  const handleFaceSwitchConsumed = React.useCallback((seq: number) => {
    setFaceSwitchRequest(prev => (prev && prev.seq === seq ? null : prev))
  }, [])

  const handleDeleteNote = React.useCallback(
    async (payload: { note: NoteMeta; mode: 'trash' | 'permanent'; refs?: FavoriteItemRef[] }) => {
      const note = payload.note
      const nid = String(note?.id || '').trim()
      if (!nid) return

      if (isDraftNoteId(nid) || !String(note?.dir || '').trim()) {
        closeTabKeysDirectRef.current([noteTabKey(nid)])
        setNoteIndex(prev => {
          const current = prev || { version: 1, notes: {} }
          const nextNotes = { ...(current.notes || {}) }
          delete nextNotes[nid]
          return { ...current, notes: nextNotes }
        })
        bumpRefRelationsEpoch()
        return
      }

      // 失败向上抛出：由调用方保留确认界面并提示，避免「删除失败但对话框已关」。
      if (payload.mode === 'trash') await gateway.trash.moveNoteToTrash('library', note, payload.refs)
      else await gateway.trash.permanentlyDeleteNoteDir('library', nid, note.dir)

      closeTabKeysDirectRef.current([noteTabKey(nid)])
      setNoteIndex(prev => {
        const current = prev || { version: 1, notes: {} }
        const nextNotes = { ...(current.notes || {}) }
        delete nextNotes[nid]
        return { ...current, notes: nextNotes }
      })
      bumpRefRelationsEpoch()
    },
    [bumpRefRelationsEpoch, gateway],
  )

  const handleTrashRestored = React.useCallback(
    (meta: NoteMeta, kind: 'note' | 'asset' | 'face' = 'note') => {
      if (!meta?.id) return
      setNoteIndex(prev => {
        const current = prev || { version: 1, notes: {} }
        const nextNotes = { ...(current.notes || {}) }
        nextNotes[meta.id] = meta
        return { ...current, notes: nextNotes }
      })
      void refreshNoteCardInfo(meta).catch(() => {})
      // 恢复会带回该笔记（或其面）发出的引用，反向引用需重取。
      bumpRefRelationsEpoch()
      if (kind === 'face') {
        const handle = noteSessionHandlesRef.current[meta.id]
        if (handle && !handle.isDirty() && !handle.isSaving()) {
          void handle.reload().catch(() => {})
        }
      }
      void gateway.host.toast(kind === 'face' ? '已恢复笔记面' : '已恢复笔记')
    },
    [bumpRefRelationsEpoch, gateway, refreshNoteCardInfo],
  )

  const handleOpenNote = React.useCallback(
    (
      note: NoteMeta,
      faceId?: string,
      source: 'tabs' | 'favorites' = 'tabs',
      opts?: { recordHistory?: boolean; favoritesFolderId?: string },
    ) => {
      const nid = draftIdentity.resolveId(String(note?.id || '').trim())
      if (!nid) return
      setDetailSelectionSource(source)
      // 打开笔记统一收浮层：无论从模态页、侧栏、引用还是创建流程进入。
      setOpenModalPage(null)
      const nextKey = noteTabKey(nid)
      setOpenNoteIds(prev => (prev.includes(nid) ? prev : [...prev, nid]))
      setActiveNoteId(nid)
      setActiveTabKey(nextKey)
      // 来源为右侧收藏夹时不改动左侧列表：右侧选中只是切换详情目标，
      // 不应把条目塞进左侧「已打开笔记」；仅持久化当前目标键（草稿键落盘时被过滤）。
      if (source === 'tabs') {
        updateSidebarItems(
          prev => (deriveSidebarFields(prev).openTabKeys.includes(nextKey) ? prev : insertTabAsUngrouped(prev, nextKey, prev.length)),
          { activeTabKey: nextKey },
        )
      } else {
        commitActiveWorkspacePatch({ activeTabKey: nextKey })
      }
      const favoritesFolderId =
        source === 'favorites'
          ? String(opts?.favoritesFolderId || '').trim() || currentFavoritesFolderId(favoritesNavRef.current)
          : undefined
      commitDetailLocation(
        source === 'favorites'
          ? { page: 'note-detail', tabKey: nextKey, selectionSource: 'favorites', favoritesFolderId }
          : { page: 'note-detail', tabKey: nextKey, selectionSource: 'tabs' },
        { recordHistory: opts?.recordHistory },
      )
      const targetFace = String(faceId || '').trim()
      if (targetFace) {
        faceSwitchSeqRef.current += 1
        const seq = faceSwitchSeqRef.current
        setFaceSwitchLatestSeq(seq)
        setFaceSwitchRequest({ noteId: nid, faceId: targetFace, seq })
      }
    },
    [
      commitActiveWorkspacePatch,
      commitDetailLocation,
      draftIdentity,
      favoritesNavRef,
      setActiveNoteId,
      setActiveTabKey,
      setDetailSelectionSource,
      setOpenModalPage,
      setOpenNoteIds,
      updateSidebarItems,
    ],
  )

  const handleCreateNoteInIndex = React.useCallback(
    async (folderId: string) => {
      const fid = String(folderId || '').trim() || 'root'

      try {
        const result = await gateway.notes.createEmptyNote('library', {
          title: '未命名',
          description: '',
          tags: [],
          faceKinds: orderKindsByGlobalOrder(defaultFaceKinds, faceKindOrder),
        })
        const meta = result.meta
        // 以创建完成时刻的最新文档为基：等待期间的外部改动不被误当作本地删除而覆盖。
        const baseDoc = favoritesDocRef.current
        if (!baseDoc) {
          void gateway.host.toast('笔记已创建，但收藏夹尚未就绪')
          return
        }
        const added = addRef(baseDoc, fid, 'note', meta.id)
        if (!added) {
          void gateway.host.toast('笔记已创建，但无法添加到当前索引页')
          return
        }

        handleFavoritesDocChange(added.doc)
        setNoteIndex(prev => {
          const current = prev || { version: 1, notes: {} }
          return { ...current, notes: { ...(current.notes || {}), [meta.id]: meta } }
        })
        // 读取后端已生成的各面初始内容（如 HTML/思维导图默认模板），保证内存基线与磁盘一致。
        const faceIds = Object.keys(result.manifest.faces || {})
        const faceDocs = await Promise.all(
          faceIds.map(id => gateway.notes.loadNoteFace('library', meta.dir, id).catch(() => null)),
        )
        const faceContents: Record<string, string> = {}
        for (let i = 0; i < faceIds.length; i++) {
          faceContents[faceIds[i]] = faceDocs[i]?.content ?? ''
        }
        // 会话初始状态与普通新建共用同一构造入口；面清单与初始面内容均取自后端真实落盘。
        draftIdentity.putInitSnapshot(meta.id, buildNoteInitSnapshot({
          faceManifests: result.manifest.faces,
          faceOrder: result.manifest.faceOrder,
          globalKindOrder: faceKindOrder,
          title: meta.title || '未命名',
          description: meta.description || '',
          tags: [],
          resources: [],
          faceContents,
          savedFaceContents: faceContents,
          noteTimes: {
            createdAtMs: Number(meta.createdAtMs) > 0 ? Number(meta.createdAtMs) : Date.now(),
            updatedAtMs: Number(meta.updatedAtMs) > 0 ? Number(meta.updatedAtMs) : Date.now(),
          },
        }))
        handleOpenNote(meta)
        void gateway.host.toast('已创建空白笔记并添加到索引页')
      } catch (e: any) {
        void gateway.host.toast(String(e?.message || e || '创建笔记失败'))
      }
    },
    [defaultFaceKinds, draftIdentity, faceKindOrder, favoritesDocRef, gateway, handleFavoritesDocChange, handleOpenNote],
  )

  const activateExistingTabKey = React.useCallback(
    (tabKey: string, opts?: { recordHistory?: boolean }) => {
      const key = String(tabKey || '').trim()
      if (!key) return false
      if (!openTabKeysRef.current.includes(key)) return false

      const kind = tabKind(key)
      if (kind === 'note') {
        const rawNid = noteIdFromTabKey(key)
        const nid = draftIdentity.resolveId(rawNid)
        if (!nid) return false
        const resolvedKey = noteTabKey(nid)
        setDetailSelectionSource('tabs')
        setOpenModalPage(null)
        setOpenNoteIds(prev => (prev.includes(nid) ? prev : [...prev, nid]))
        setActiveTabKey(resolvedKey)
        setActiveNoteId(nid)
        commitActiveWorkspacePatch({ activeTabKey: resolvedKey })
        commitDetailLocation({ page: 'note-detail', tabKey: resolvedKey, selectionSource: 'tabs' }, opts)
        return true
      }

      if (kind === 'asset') {
        const refKey = assetRefKeyFromTabKey(key)
        const asset = refKey ? resolveAssetRef(favoritesFolderViewRef.current.lookup, refKey) : undefined
        if (asset) {
          const sanitized: AssetEntry = { ...asset, thumbnailUrl: undefined }
          setOpenAssetTabs(prev => (prev.some(item => assetTabId(item) === key) ? prev : [...prev, sanitized]))
        }
        setDetailSelectionSource('tabs')
        setOpenModalPage(null)
        setActiveTabKey(key)
        setActiveNoteId('')
        commitActiveWorkspacePatch({ activeTabKey: key })
        commitDetailLocation({ page: 'asset-detail', tabKey: key, selectionSource: 'tabs' }, opts)
        return true
      }

      return false
    },
    [
      commitActiveWorkspacePatch,
      commitDetailLocation,
      draftIdentity,
      favoritesFolderViewRef,
      openTabKeysRef,
      setActiveNoteId,
      setActiveTabKey,
      setDetailSelectionSource,
      setOpenAssetTabs,
      setOpenModalPage,
      setOpenNoteIds,
    ],
  )

  React.useEffect(() => {
    activateExistingTabKeyRef.current = activateExistingTabKey
  }, [activateExistingTabKey])

  const closeTabKeysDirect = React.useCallback(
    (tabKeys: string[]) => {
      const closing = new Set(tabKeys.map(s => String(s || '').trim()).filter(Boolean))
      if (!closing.size) return

      const prevKeys = openTabKeysRef.current || []
      const nextKeys = prevKeys.filter(k => !closing.has(k))
      const currentActive = String(activeTabKeyRef.current || '').trim()

      // 先按档案解析再过滤打开列表：转正草稿的原始标识经解析落到真实标识，随真实标签一并关闭。
      // 必须同步求值（函数式更新会被推迟到 discard 之后执行，届时解析已失效）。
      const nextOpenNoteIds = filterOpenNoteIdsForClose(draftIdentity, openNoteIdsRef.current, closing)

      for (const key of closing) {
        if (tabKind(key) !== 'note') continue
        const nid = noteIdFromTabKey(key)
        if (!nid) continue
        // 草稿被放弃：只在档案注销一次，收藏夹引用等消费方订阅后自动清理。
        draftIdentity.discard(nid)
        delete noteSessionHandlesRef.current[nid]
        delete noteScrollTopByIdRef.current[nid]
      }

      let nextActive = currentActive
      const didCloseActive = currentActive && closing.has(currentActive)
      if (didCloseActive) {
        const prevIdx = prevKeys.indexOf(currentActive)
        nextActive = nextKeys[prevIdx] || nextKeys[prevIdx - 1] || ''
      }

      updateSidebarItems(prev => closeTabsInSidebar(prev, Array.from(closing)), { activeTabKey: nextActive })

      setOpenNoteIds(nextOpenNoteIds)
      setOpenAssetTabs(prev => prev.filter(a => !closing.has(assetTabId(a))))

      setActiveTabKey(nextActive as any)

      if (!didCloseActive) return

      // 关闭的是从右侧收藏夹栏打开的内容：在当前收藏夹页按原位置续接下一条/上一条
      // （只认笔记与附件；跳过同批被关闭的），接着打开，选中留在右侧栏。
      if (resolvedSelectionSourceRef.current === 'favorites') {
        const nextKey = nextFavoriteEntryAfterClose(favoritesFolderViewRef.current.entries, currentActive, closing)
        if (nextKey && activateFavoritesEntryKeyRef.current(nextKey, { recordHistory: false })) return
      }

      // 选中态回到左侧标签栏（右侧栏没有可切换的条目）。
      setDetailSelectionSource('tabs')

      if (!nextActive) {
        setActiveNoteId('')
        if (pageRef.current === 'note-detail') navigatePage('home', { recordHistory: false })
        if (pageRef.current === 'asset-detail') navigatePage('attachments', { recordHistory: false })
        if (repoReadyRef.current) void persistRepoStatePatch({ activeTabKey: '' }).catch(() => {})
        return
      }

      activateExistingTabKey(nextActive, { recordHistory: false })
    },
    [activateExistingTabKey, draftIdentity, navigatePage, persistRepoStatePatch, updateSidebarItems],
  )

  React.useEffect(() => {
    closeTabKeysDirectRef.current = closeTabKeysDirect
  }, [closeTabKeysDirect])

  const handleCloseAssetTab = React.useCallback(
    (tabKey: string) => {
      const closingKey = String(tabKey || '').trim()
      if (!closingKey) return
      closeTabKeysDirect([closingKey])
    },
    [closeTabKeysDirect],
  )

  const handleCloseTabs = React.useCallback(
    (noteIds: string[]) => {
      const keys = (Array.isArray(noteIds) ? noteIds : []).map(id => noteTabKey(String(id || '').trim())).filter(Boolean)
      closeTabKeysDirect(keys)
    },
    [closeTabKeysDirect],
  )

  const {
    openNoteCardMenu,
    noteCardMenuNode,
    noteCardDeleteDialog,
    requestCloseTabRef,
    handleCloseTab,
    closeTabPromptDialog,
    setCloseTabPrompt,
  } = useNoteCardMenus({
    visible,
    gateway,
    trashEnabled,
    allNotes,
    openNoteTabs,
    noteSessionHandlesRef,
    isNoteDirtyById,
    isNoteSavingById,
    handleDeleteNote,
    handleCloseTabs,
    openTabKeysRef,
    favoritesNavRef,
    setDetailSelectionSource,
    setActiveNoteId,
    setActiveTabKey,
    commitActiveWorkspacePatch,
    commitDetailLocation,
  })

  const handleNoteSessionSaved = React.useCallback((payload: {
    originalId: string
    meta: NoteMeta
    snapshotForNewId?: NoteDetailSnapshotV1
  }) => {
    const originalId = String(payload.originalId || '').trim()
    const meta = payload.meta
    if (!originalId || !meta?.id) return

    const didMigrateId = meta.id !== originalId
    if (didMigrateId) {
      // 草稿转正：只在档案内把标识改指向真实笔记（带上新会话快照），并同步改写全局导航历史中的草稿键。
      draftIdentity.promote(originalId, meta.id, payload.snapshotForNewId)
      rewriteNavNoteId(originalId, meta.id)
      delete noteSessionHandlesRef.current[originalId]
      if (noteScrollTopByIdRef.current[originalId] != null) {
        noteScrollTopByIdRef.current[meta.id] = noteScrollTopByIdRef.current[originalId]
        delete noteScrollTopByIdRef.current[originalId]
      }
      setCloseTabPrompt(p => (p?.noteId === originalId ? { noteId: meta.id } : p))
      if (activeTabKeyRef.current === noteTabKey(originalId)) {
        setActiveTabKey(noteTabKey(meta.id))
      }
    }

    setNoteIndex(prev => {
      const current = prev || { version: 1, notes: {} }
      const nextNotes = { ...(current.notes || {}) }
      if (didMigrateId) delete nextNotes[originalId]
      nextNotes[meta.id] = meta
      return { ...current, notes: nextNotes }
    })

    void refreshNoteCardInfo(meta).catch(() => {})

    // 保存（含面删除、版本恢复）会改变该笔记发出的引用，打开的会话重取反向引用。
    bumpRefRelationsEpoch()

    if (activeNoteId === originalId) setActiveNoteId(meta.id)
  }, [activeNoteId, activeTabKeyRef, bumpRefRelationsEpoch, draftIdentity, refreshNoteCardInfo, rewriteNavNoteId, setActiveNoteId, setActiveTabKey, setCloseTabPrompt])

  return {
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
  }
}
