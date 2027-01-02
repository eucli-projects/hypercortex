import * as React from 'react'
import { createPortal } from 'react-dom'
import { Box } from '@mui/material'

import { type HyperCortexNoteManifestV1, type HyperCortexNoteResourceRef } from '../noteSchema'
import type { EntityIcon } from '../entityIcon'
import { mergeNoteResources } from '../noteResources'
import { uploadPastedAssetFiles } from '../services/pastedAssetUpload'
import { resolveNoteFaceOrder } from '../facePreferences'
import type { HyperCortexNoteFaceManifestV2 } from '../noteFaces'
import { isDraftNoteId } from '../drafts'
import { collectFoldersForTarget } from '../favorites'
import {
  faceManifestFromDeclaration,
  filterCreatableFaceDeclarations,
  getFaceDeclaration,
  getFaceViewPlugin,
  resolveFaceCapabilities,
  useFaceContent,
  useFaceDeclarations,
  type FaceContentStore,
  type FaceNoteChrome,
  type FaceViewContext,
} from '../facePlugins'
import { resolveFaceSettingValues } from '../facePlugins/settings'
import { resolveFaceShortcutBindings } from '../facePlugins/shortcuts'

import {
  appendTag,
  areNoteBaseFieldsEqual,
  type NoteBaseFields,
  type NoteFaceId,
} from './note-detail/noteDetailTools'
import type {
  NoteConflictState,
  NoteDetailSessionHandle,
  NoteDetailSessionProps,
  NoteDetailSnapshotV1,
} from './note-detail/noteDetailTypes'
import { buildNotePackageStores, loadNotePackageRaw } from './note-detail/notePackageIO'
import {
  buildLoadedBaseFields,
  decideExternalSnapshotAction,
  reconcilePersistedMeta,
  type PersistedNoteMetaPatch,
} from './note-detail/noteExternalSync'
import { NoteDetailFaceBar } from './note-detail/NoteDetailFaceBar'
import { hasFaceSetDiff, isFacePersistedOnDisk } from './note-detail/noteFaceDirty'
import { NoteDetailFileMenus } from './note-detail/NoteDetailFileMenus'
import { NoteDetailStage } from './note-detail/NoteDetailStage'
import { NoteDetailInfoSidebar } from './note-detail/NoteDetailInfoSidebar'
import { NoteDetailDialogs } from './note-detail/NoteDetailDialogs'
import { NoteConflictDialog } from './note-detail/NoteConflictDialog'
import { NoteLocalRelationGraphDialog } from './NoteLocalRelationGraphDialog'
import { useNoteDetailFaceContent } from './useNoteDetailFaceContent'
import { useNoteDetailReferences } from './useNoteDetailReferences'
import { useNoteDetailToolbar } from './useNoteDetailToolbar'
import { folderTitle } from './index-page/helpers'

export type {
  NoteDetailSessionHandle,
  NoteDetailSessionProps,
  NoteDetailSnapshotV1,
  PersistedNoteMetaPatch,
}

export const NoteDetailSession = React.forwardRef<NoteDetailSessionHandle, NoteDetailSessionProps>(function NoteDetailSession(props, ref) {
  const {
    gateway,
    scope,
    note,
    visible,
    faceBarSlot,
    onDirtyChange,
    bodyScrollRef,
    noteIndexMap,
    allNotesById,
    refRelationsEpoch,
    externalChangeSignal = 0,
    faceSwitchRequest,
    faceSwitchLatestSeq,
    onFaceSwitchConsumed,
    consumeInitSnapshot,
    onOpenNote,
    onEnsureNoteCardInfoLoaded,
    onSaved,
    trashEnabled,
    onRequestDeleteNote,
    favoritesDoc,
    onFavoriteSaved,
    onRevealNoteInFavorites,
    onPlayingChange,
    facePluginGlobalSettings = {},
    facePluginShortcuts = {},
    globalFaceKindOrder = [],
    graphSettings,
  } = props

  const noteId = String(note.id || '').trim()
  const isDraft = isDraftNoteId(noteId) || !String(note.dir || '').trim()
  const packageAvailable = !isDraft && !!String(note.dir || '').trim()
  const faceDeclarations = useFaceDeclarations()
  const creatableFaceDeclarations = React.useMemo(
    () => filterCreatableFaceDeclarations(faceDeclarations),
    [faceDeclarations],
  )

  const initRef = React.useRef<NoteDetailSnapshotV1 | null | undefined>(undefined)
  if (initRef.current === undefined) initRef.current = consumeInitSnapshot(noteId)
  const init = initRef.current

  const [faceManifests, setFaceManifests] = React.useState<Record<string, HyperCortexNoteFaceManifestV2>>(init?.faceManifests ?? {})
  const [noteIcon, setNoteIcon] = React.useState<EntityIcon | undefined>(note.icon)
  const [loaded, setLoaded] = React.useState(() => !!init || isDraft)
  const [noteTimes, setNoteTimes] = React.useState(() => init?.noteTimes ?? {
    createdAtMs: Number(note.createdAtMs) > 0 ? Number(note.createdAtMs) : Date.now(),
    updatedAtMs: Number(note.updatedAtMs) > 0 ? Number(note.updatedAtMs) : Date.now(),
  })
  const [loading, setLoading] = React.useState(false)
  const [loadError, setLoadError] = React.useState<string | null>(null)
  const [saving, setSaving] = React.useState(false)

  const [editing, setEditing] = React.useState(init?.editing ?? (isDraft ? true : false))
  const [faceViewState, setFaceViewState] = React.useState<Record<string, unknown>>(init?.faceViewState ?? {})
  const [face, setFace] = React.useState<NoteFaceId>(init?.face ?? '')
  const [faces, setFaces] = React.useState<NoteFaceId[]>(init?.faces ?? [])
  const [facesReady, setFacesReady] = React.useState(() => !!init?.faces || isDraft)
  const [infoSidebarVisible, setInfoSidebarVisible] = React.useState(init?.infoSidebarVisible ?? false)
  const facesRef = React.useRef<NoteFaceId[]>(faces)
  React.useEffect(() => {
    facesRef.current = faces
  }, [faces])

  const [editTitle, setEditTitle] = React.useState(init?.editTitle ?? (note.title || '未命名'))
  const [editDescription, setEditDescription] = React.useState(init?.editDescription ?? (note.description || ''))
  const [editTags, setEditTags] = React.useState<string[]>(init?.editTags ?? [])
  const [tagInput, setTagInput] = React.useState(init?.tagInput ?? '')
  const [editResources, setEditResources] = React.useState<HyperCortexNoteResourceRef[]>(init?.editResources ?? [])

  const [deleting, setDeleting] = React.useState<'note' | 'face' | ''>('')

  const [localGraphOpen, setLocalGraphOpen] = React.useState(false)

  const [baseFields, setBaseFields] = React.useState<NoteBaseFields>(
    init?.baseFields ?? {
      title: note.title || '未命名',
      description: note.description || '',
      tags: [],
      resources: [],
    },
  )

  const uploadPastedFiles = React.useCallback(
    (files: File[]) => uploadPastedAssetFiles(gateway, scope, files),
    [gateway, scope],
  )
  const handleResourcesAdded = React.useCallback((resources: HyperCortexNoteResourceRef[]) => {
    setEditResources(prev => mergeNoteResources(prev, resources))
  }, [])
  // 播放上报稳定化：宿主每次渲染都换回调引用，经 ref 包装避免插件上下文被无谓全量重建。
  const onPlayingChangeRef = React.useRef(onPlayingChange)
  React.useEffect(() => {
    onPlayingChangeRef.current = onPlayingChange
  }, [onPlayingChange])
  const stableOnPlayingChange = React.useCallback((playing: boolean) => {
    onPlayingChangeRef.current?.(playing)
  }, [])

  // 面视窗只按类型从注册表挂载；宿主把整个笔记主舞台与笔记级契约交给面插件，不识别具体面的界面实现。
  const faceViewPlugin = getFaceViewPlugin(String(faceManifests[face]?.kind || ''))
  const FaceReadView = faceViewPlugin?.ReadView || null
  const FaceEditView = faceViewPlugin?.EditView || null

  const handleFaceViewStateChange = React.useCallback((patch: Record<string, unknown>) => {
    setFaceViewState(prev => ({ ...prev, ...patch }))
  }, [])
  const resetFaceViewState = React.useCallback(() => {
    const plugin = getFaceViewPlugin(String(faceManifests[face]?.kind || ''))
    setFaceViewState(prev => ({ ...prev, ...(plugin ? plugin.defaultViewState : {}) }))
  }, [face, faceManifests])

  const draftFields = React.useMemo<NoteBaseFields>(() => ({
    title: editTitle,
    description: editDescription,
    tags: editTags,
    resources: editResources,
  }), [editDescription, editResources, editTags, editTitle])

  const fieldsDirty = React.useMemo(() => !areNoteBaseFieldsEqual(draftFields, baseFields), [baseFields, draftFields])
  const baseFieldsRef = React.useRef(baseFields)
  baseFieldsRef.current = baseFields
  const draftFieldsRef = React.useRef(draftFields)
  draftFieldsRef.current = draftFields
  const noteTimesRef = React.useRef(noteTimes)
  noteTimesRef.current = noteTimes
  const noteTitleForPrompt = React.useMemo(() => {
    const s = String(editTitle || note.title || '').trim()
    return s || '未命名'
  }, [editTitle, note.title])
  const deletableFaceIds = React.useMemo(
    () => faces.filter(faceId => {
      const manifest = faceManifests[faceId]
      return !!resolveFaceCapabilities(manifest?.kind || '', manifest?.capabilities)?.deletable
    }),
    [faceManifests, faces],
  )
  const activeFaceKind = String(faceManifests[face]?.kind || '')
  const activeFaceDeclaration = React.useMemo(
    () => getFaceDeclaration(activeFaceKind),
    [activeFaceKind, faceDeclarations],
  )
  // 面视窗的实际编辑态判据：宿主处于编辑模式且当前面按声明具备可编辑能力。
  // 不可编辑的面（含未知类型）始终保持阅读态，不因模式切换落入占位或强行进入编辑；
  // 编辑模式仍服务于笔记级字段（标题/标签）的编辑。
  const faceEditing = editing && !!resolveFaceCapabilities(activeFaceKind, faceManifests[face]?.capabilities)?.editable
  const faceGlobalSettings = React.useMemo(
    () => facePluginGlobalSettings[activeFaceKind] || {},
    [activeFaceKind, facePluginGlobalSettings],
  )
  const faceNoteSettings = React.useMemo(
    () => (faceManifests[face]?.settings || {}) as Record<string, unknown>,
    [face, faceManifests],
  )
  // 面设置统一按「笔记级覆盖 > 全局值 > 声明默认」解析（Q33/Q34/Q35）。
  const faceEffectiveSettings = React.useMemo(
    () => resolveFaceSettingValues(activeFaceDeclaration?.settings, { noteSettings: faceNoteSettings, globalSettings: faceGlobalSettings }),
    [activeFaceDeclaration, faceGlobalSettings, faceNoteSettings],
  )
  // 笔记级设置写回后，把最新面清单同步到会话状态（面顺序与缩放覆盖共用同一入口）。
  const applyNoteManifest = React.useCallback((manifest: HyperCortexNoteManifestV1) => {
    setFaceManifests(manifest.faces)
    setNoteIcon(manifest.icon)
    // 设置/图标等元数据写回会刷新笔记版本：同步会话版本标记，后续保存的保险丝才不会误判冲突。
    const nextTimes = { createdAtMs: manifest.createdAtMs, updatedAtMs: manifest.updatedAtMs }
    noteTimesRef.current = nextTimes
    setNoteTimes(nextTimes)
    const nextFaces = resolveNoteFaceOrder({ faceOrder: manifest.faceOrder, faces: manifest.faces, globalKindOrder: globalFaceKindOrder })
    setFaces(nextFaces)
    setFace(prev => (nextFaces.includes(prev) ? prev : nextFaces[0] || ''))
  }, [globalFaceKindOrder])

  // 外部改动冲突：脏状态下收到外部改动，或保存被版本保险丝拦下时，暂存外部版本并唤出三栏窗。
  const [conflict, setConflict] = React.useState<NoteConflictState | null>(null)
  const [conflictOpen, setConflictOpen] = React.useState(false)
  const conflictRef = React.useRef<NoteConflictState | null>(null)
  React.useEffect(() => {
    conflictRef.current = conflict
  }, [conflict])
  // 版本冲突出口：保存管线定义早于冲突抓取实现，经 ref 连接。
  const onVersionConflictRef = React.useRef<() => void>(() => {})
  const handleVersionConflict = React.useCallback(() => {
    onVersionConflictRef.current()
  }, [])

  // 面内容状态管理：面存储、脏标记与保存/放弃编排。
  const {
    faceStoresRef,
    faceSavedContentsRef,
    savedFaceIds,
    savedFaceIdsRef,
    setSavedFaceIds,
    removeInMemoryFace,
    createFaceStore,
    replaceFaceStores,
    faceDirtyVersion,
    facesDirty,
    updateFaceSettings,
    saveSessionToDisk,
    handleSave,
    handleSaveAllFaces,
    saveCurrentForVersionPublish,
    handleDiscard,
  } = useNoteDetailFaceContent({
    gateway,
    scope,
    noteId,
    isDraft,
    noteDir: note.dir,
    init,
    editing,
    face,
    faces,
    faceManifests,
    baseFields,
    editTitle,
    editDescription,
    editTags,
    editResources,
    noteTimes,
    tagInput,
    faceViewState,
    infoSidebarVisible,
    globalFaceKindOrder,
    saving,
    deleting,
    onSaved,
    onVersionConflict: handleVersionConflict,
    applyNoteManifest,
    resetFaceViewState,
    setBaseFields,
    setNoteTimes,
    setEditTitle,
    setEditDescription,
    setEditTags,
    setEditResources,
    setFaceManifests,
    setFaces,
    setFace,
    setTagInput,
    setEditing,
    setSaving,
  })

  // 当前面的内容由插件存储持有；宿主只订阅内容用于渲染与保存。
  const activeContent = useFaceContent(faceStoresRef.current[face] || null)

  const dirty = fieldsDirty || facesDirty
  const lastDirtyRef = React.useRef<boolean | null>(null)
  const dirtyRef = React.useRef(dirty)
  dirtyRef.current = dirty
  const loadedRef = React.useRef(loaded)
  loadedRef.current = loaded

  /** 统一读取通道：按笔记包读取清单与各面内容，构建内容存储与已保存基线。 */
  const readNotePackage = React.useCallback(async (packageDir: string) => {
    const raw = await loadNotePackageRaw(gateway, scope, packageDir)
    return buildNotePackageStores(raw, createFaceStore)
  }, [createFaceStore, gateway, scope])

  /** 统一装载应用：把读取结果一次性落到会话状态（内容存储、面清单、笔记级字段与时间）。 */
  const applyLoadedNote = React.useCallback((
    manifest: HyperCortexNoteManifestV1,
    stores: Record<string, FaceContentStore>,
    savedContents: Record<string, string>,
  ) => {
    // 整体替换内容存储（含刷新脏标记版本）：采用外部版本后未保存状态随之清除。
    replaceFaceStores(stores, savedContents)
    setSavedFaceIds(new Set(Object.keys(manifest.faces)))
    applyNoteManifest(manifest)
    const nextBase = buildLoadedBaseFields(manifest)
    baseFieldsRef.current = nextBase
    draftFieldsRef.current = nextBase
    setBaseFields(nextBase)
    setEditTitle(nextBase.title)
    setEditDescription(nextBase.description)
    setEditTags(nextBase.tags.slice())
    setEditResources(nextBase.resources.slice())
    const nextTimes = { createdAtMs: manifest.createdAtMs, updatedAtMs: manifest.updatedAtMs }
    noteTimesRef.current = nextTimes
    setNoteTimes(nextTimes)
    setTagInput('')
  }, [applyNoteManifest, replaceFaceStores, setBaseFields, setEditDescription, setEditResources, setEditTags, setEditTitle, setNoteTimes, setSavedFaceIds, setTagInput])

  /** 应用外部版本快照：以外部内容建立会话内容存储与已保存基线，就地替换当前笔记内容。 */
  const applyExternalSnapshot = React.useCallback((snapshot: NoteConflictState) => {
    const { manifest, stores, savedContents } = buildNotePackageStores(snapshot, createFaceStore, true)
    applyLoadedNote(manifest, stores, savedContents)
  }, [applyLoadedNote, createFaceStore])

  /** 抓取外部版本（失败返回 null）；冲突对照与干净刷新共用同一读取通道。 */
  const fetchExternalSnapshot = React.useCallback(async (): Promise<NoteConflictState | null> => {
    if (isDraft || !String(note.dir || '').trim()) return null
    try {
      return await loadNotePackageRaw(gateway, scope, note.dir)
    } catch {
      return null
    }
  }, [gateway, isDraft, note.dir, scope])

  /** 抓取外部版本并进入冲突态（唤出三栏窗）：保存被版本保险丝拦下时调用。 */
  const captureExternalConflict = React.useCallback(async () => {
    const snapshot = await fetchExternalSnapshot()
    if (!snapshot) return
    conflictRef.current = snapshot
    setConflict(snapshot)
    setConflictOpen(true)
  }, [fetchExternalSnapshot])

  React.useEffect(() => {
    onVersionConflictRef.current = () => {
      void captureExternalConflict()
    }
  }, [captureExternalConflict])

  /** 采纳暂存外部快照并清空冲突态（用于无未保存改动时自动消解或用户接受外部版本）。 */
  const adoptExternalSnapshot = React.useCallback((snapshot: NoteConflictState, toastMessage: string) => {
    conflictRef.current = null
    setConflict(null)
    setConflictOpen(false)
    applyExternalSnapshot(snapshot)
    void gateway.host.toast(toastMessage)
  }, [applyExternalSnapshot, gateway.host])

  React.useEffect(() => {
    if (lastDirtyRef.current !== dirty) {
      lastDirtyRef.current = dirty
      onDirtyChange?.({ noteId, dirty })
    }
    // 本地未保存改动已全部回退干净且存在较新的暂存外部版本：不再存在冲突，直接就地采纳外部版本。
    if (!dirty && conflictRef.current) {
      const pending = conflictRef.current
      if (pending.manifest.updatedAtMs > noteTimesRef.current.updatedAtMs) {
        adoptExternalSnapshot(pending, '笔记已被外部更新，已就地刷新')
      } else {
        conflictRef.current = null
        setConflict(null)
        setConflictOpen(false)
      }
    }
  }, [adoptExternalSnapshot, dirty, noteId, onDirtyChange])

  // 外部改动：干净会话就地刷新，脏会话只提示冲突、不覆盖未保存改动。
  const lastExternalSignalRef = React.useRef(externalChangeSignal)
  const externalFetchSeqRef = React.useRef(0)

  React.useEffect(() => {
    if (externalChangeSignal === lastExternalSignalRef.current) return
    lastExternalSignalRef.current = externalChangeSignal
    if (!loadedRef.current || isDraft || !String(note.dir || '').trim()) return
    const seq = ++externalFetchSeqRef.current
    void (async () => {
      const snapshot = await fetchExternalSnapshot()
      if (!snapshot || seq !== externalFetchSeqRef.current) return
      const action = decideExternalSnapshotAction({
        dirty: dirtyRef.current,
        incomingUpdatedAtMs: snapshot.manifest.updatedAtMs,
        currentUpdatedAtMs: noteTimesRef.current.updatedAtMs,
      })
      if (action === 'ignore') return
      if (action === 'refresh') {
        adoptExternalSnapshot(snapshot, '笔记已被外部更新，已就地刷新')
        return
      }
      conflictRef.current = snapshot
      setConflict(snapshot)
    })()
  }, [externalChangeSignal, adoptExternalSnapshot, fetchExternalSnapshot, isDraft, note.dir])

  const loadNoteIfNeeded = React.useCallback(async (options?: { force?: boolean }) => {
    if (!noteId) return
    if (isDraft) return
    if (loaded && !options?.force) return
    if (!String(note.dir || '').trim()) return

    if (!options?.force) setLoading(true)
    setLoadError(null)
    try {
      const { manifest, stores, savedContents } = await readNotePackage(note.dir)
      applyLoadedNote(manifest, stores, savedContents)
      setFacesReady(true)
      setLoaded(true)
    } catch (e: any) {
      if (options?.force) {
        void gateway.host.toast(String(e?.message || e || '刷新笔记失败'))
      } else {
        setLoadError(String(e?.message || e || '加载笔记失败'))
      }
    } finally {
      if (!options?.force) setLoading(false)
    }
  }, [applyLoadedNote, gateway.host, isDraft, loaded, note.dir, noteId, readNotePackage])

  // 单一装载触发：仅当前标签可见时装载（守卫负责去重，避免同帧双装载）。
  React.useEffect(() => {
    if (!visible) return
    void loadNoteIfNeeded()
  }, [loadNoteIfNeeded, visible])

  // 引用与反向引用：出链提取、卡片预取与后端反向引用查询。
  const { outgoingIds, backlinkEdges, allBacklinks, faceBacklinkGroups } = useNoteDetailReferences({
    gateway,
    scope,
    noteId,
    visible,
    refRelationsEpoch,
    loaded,
    infoSidebarVisible,
    faceManifests,
    faceDirtyVersion,
    faceStoresRef,
    faces,
    allNotesById,
    onEnsureNoteCardInfoLoaded,
  })

  // 工具栏与设置接线：文件菜单、删除、收藏、版本历史与设置动作。
  const {
    moreMenuOpen,
    moreMenuAnchorEl,
    setMoreMenuAnchorEl,
    closeMoreMenu,
    deleteFaceMenuOpen,
    deleteFaceMenuAnchorEl,
    setDeleteFaceMenuAnchorEl,
    requestOpenNoteDir,
    requestOpenVersionHistory,
    favoritesTargets,
    openFavoritesPicker,
    requestDeleteNote,
    requestDeleteFace,
    deleteNoteConfirmOpen,
    setDeleteNoteConfirmOpen,
    deleteFaceTarget,
    setDeleteFaceTarget,
    confirmDeleteNote,
    confirmDeleteFace,
    versionHistoryOpen,
    setVersionHistoryOpen,
    noteSettingsOpen,
    setNoteSettingsOpen,
    handleRestoreVersion,
    handleCopyNoteRef,
    copyFaceRef,
  } = useNoteDetailToolbar({
    gateway,
    scope,
    note,
    noteId,
    isDraft,
    trashEnabled,
    saving,
    deleting,
    setDeleting,
    editTitle,
    favoritesDoc,
    onFavoriteSaved,
    onRequestDeleteNote,
    onSaved,
    applyNoteManifest,
    resetFaceViewState,
    setEditing,
    faces,
    faceManifests,
    faceStoresRef,
    faceSavedContentsRef,
    savedFaceIdsRef,
    setSavedFaceIds,
    removeInMemoryFace,
    readNotePackage,
    applyLoadedNote,
  })

  const handleAddTag = React.useCallback(() => {
    setEditTags(prev => appendTag(prev, tagInput))
    setTagInput('')
  }, [tagInput])

  const handleRemoveTag = React.useCallback((tag: string) => {
    setEditTags(prev => prev.filter(item => item !== tag))
  }, [])

  const handleToggleMode = React.useCallback(() => {
    if (!loaded) return
    setEditing(prev => !prev)
  }, [loaded])

  const faceEffectiveShortcuts = React.useMemo(
    () => resolveFaceShortcutBindings(getFaceViewPlugin(activeFaceKind)?.shortcuts, facePluginShortcuts[activeFaceKind]),
    [activeFaceKind, facePluginShortcuts],
  )
  const faceViewContext: FaceViewContext = React.useMemo(() => ({
    gateway,
    scope,
    noteIndexMap,
    getNoteMeta: noteId => allNotesById[noteId],
    onOpenNote,
    onPlayingChange: stableOnPlayingChange,
    uploadFiles: uploadPastedFiles,
    onResourcesAdded: handleResourcesAdded,
    settings: faceEffectiveSettings,
    noteSettings: faceNoteSettings,
    globalSettings: faceGlobalSettings,
    shortcuts: faceEffectiveShortcuts,
    updateSettings: updateFaceSettings,
  }), [allNotesById, faceEffectiveSettings, faceEffectiveShortcuts, faceGlobalSettings, faceNoteSettings, gateway, handleResourcesAdded, noteIndexMap, onOpenNote, scope, stableOnPlayingChange, updateFaceSettings, uploadPastedFiles])

  const handleCycleFace = React.useCallback(() => {
    setFace(prev => {
      const list = Array.isArray(facesRef.current) ? facesRef.current : []
      if (list.length <= 1) return prev
      const idx = list.indexOf(prev)
      const next = list[(idx >= 0 ? idx + 1 : 0) % list.length]
      return next
    })
  }, [])

  React.useEffect(() => {
    const req = faceSwitchRequest
    if (!req || req.noteId !== noteId) return
    if (req.seq !== faceSwitchLatestSeq) return
    const faceId = String(req.faceId || '').trim()
    if (!faceId) return
    if (!facesReady) return
    if (faces.includes(faceId)) setFace(faceId)
    onFaceSwitchConsumed?.(req.seq)
  }, [faceSwitchRequest, faceSwitchLatestSeq, faces, facesReady, noteId, onFaceSwitchConsumed])

  React.useEffect(() => {
    return () => {
      const req = faceSwitchRequest
      if (req && req.noteId === noteId) onFaceSwitchConsumed?.(req.seq)
    }
  }, [faceSwitchRequest, noteId, onFaceSwitchConsumed])

  const handleSaveRequest = React.useCallback(async () => {
    if (conflictRef.current) {
      if (!dirtyRef.current && !isDraft) {
        adoptExternalSnapshot(conflictRef.current, '笔记已被外部更新，已就地刷新')
        return
      }
      setConflictOpen(true)
      return
    }
    if (!dirtyRef.current && !isDraft) return
    await handleSave()
  }, [adoptExternalSnapshot, handleSave, isDraft])

  const handleSaveAllFacesRequest = React.useCallback(async () => {
    if (conflictRef.current) {
      if (!dirtyRef.current && !isDraft) {
        adoptExternalSnapshot(conflictRef.current, '笔记已被外部更新，已就地刷新')
        return
      }
      setConflictOpen(true)
      return
    }
    if (!dirtyRef.current && !isDraft) return
    await handleSaveAllFaces()
  }, [adoptExternalSnapshot, handleSaveAllFaces, isDraft])

  const handleDiscardRequest = React.useCallback(() => {
    const pending = conflictRef.current
    conflictRef.current = null
    setConflict(null)
    setConflictOpen(false)
    handleDiscard()
    // 若存在更新的外部版本，放弃本地改动后直接对齐盘上最新版本，避免会话版本滞后。
    if (pending && pending.manifest.updatedAtMs > noteTimesRef.current.updatedAtMs) {
      adoptExternalSnapshot(pending, '已放弃本地改动并同步外部更新')
    }
  }, [adoptExternalSnapshot, handleDiscard])

  const syncPersistedMeta = React.useCallback((patch: PersistedNoteMetaPatch) => {
    if (!loadedRef.current || isDraft) return
    if (patch.title !== undefined || patch.description !== undefined) {
      const next = reconcilePersistedMeta({
        base: baseFieldsRef.current,
        draft: draftFieldsRef.current,
        patch,
      })
      baseFieldsRef.current = next.base
      draftFieldsRef.current = next.draft
      setBaseFields(next.base)
      setEditTitle(next.draft.title)
      setEditDescription(next.draft.description)
    }
    if (patch.hasIcon) {
      setNoteIcon(patch.icon)
    }
    const nextUpdatedAtMs = Number(patch.updatedAtMs)
    if (Number.isFinite(nextUpdatedAtMs) && nextUpdatedAtMs > noteTimesRef.current.updatedAtMs) {
      const nextTimes = { createdAtMs: noteTimesRef.current.createdAtMs, updatedAtMs: nextUpdatedAtMs }
      noteTimesRef.current = nextTimes
      setNoteTimes(nextTimes)
    }
  }, [isDraft])

  // 冲突解决：顶部先选其一，点接受才落盘。
  // 采用外部：就地替换为外部版本；保留我的：以外部版本为期望版本强制覆盖，保住本地改动。
  const handleAcceptConflict = React.useCallback(
    async (choice: 'mine' | 'external') => {
      const current = conflictRef.current
      if (!current) {
        setConflictOpen(false)
        return
      }
      if (choice === 'external') {
        adoptExternalSnapshot(current, '已采用外部版本')
        return
      }
      const saved = await saveSessionToDisk('all', { expectedVersion: current.manifest.updatedAtMs })
      if (saved) {
        conflictRef.current = null
        setConflict(null)
        setConflictOpen(false)
      }
    },
    [adoptExternalSnapshot, saveSessionToDisk],
  )

  const conflictFaceLabel = React.useMemo(() => {
    const manifest = faceManifests[face]
    return String(manifest?.title || manifest?.kind || face || '当前面')
  }, [face, faceManifests])
  const conflictFaceKind = String(faceManifests[face]?.kind || '')
  const conflictMine = conflict ? faceStoresRef.current[face]?.getContent() ?? '' : ''
  const conflictBase = conflict ? faceSavedContentsRef.current[face] ?? '' : ''
  const conflictExternal = conflict ? conflict.contents[face] ?? '' : ''

  React.useImperativeHandle(ref, () => ({
    isDirty: () => dirty,
    isSaving: () => saving,
    enterEditMode: () => setEditing(true),
    toggleMode: () => handleToggleMode(),
    cycleFace: () => handleCycleFace(),
    save: async () => { await handleSaveRequest() },
    discardChanges: () => handleDiscardRequest(),
    reload: async () => { await loadNoteIfNeeded({ force: true }) },
    syncPersistedMeta: patch => syncPersistedMeta(patch),
  }), [dirty, handleCycleFace, handleDiscardRequest, handleSaveRequest, handleToggleMode, loadNoteIfNeeded, saving, syncPersistedMeta])

  const handleAddFace = React.useCallback(async (kind: string) => {
    const targetKind = String(kind || '').trim()
    const declaration = getFaceDeclaration(targetKind)
    if (!declaration || !resolveFaceCapabilities(targetKind)?.creatable) return
    if (!loaded) return
    if (Object.values(faceManifests).some(item => item.kind === declaration.kind)) return
    const nextFace = faceManifestFromDeclaration(declaration)
    // 新面从空白草稿开始；落盘时由后端按面协议生成空白内容。
    const store = createFaceStore(nextFace.id, declaration.kind, '')
    if (store) faceStoresRef.current[nextFace.id] = store
    faceSavedContentsRef.current[nextFace.id] = ''
    setFaceManifests(prev => ({ ...prev, [nextFace.id]: nextFace }))
    setFaces(prev => (prev.includes(nextFace.id) ? prev : [...prev, nextFace.id]))
    setFace(nextFace.id)
    setEditing(true)
  }, [createFaceStore, faceManifests, loaded])

  const handleToggleInfoSidebar = React.useCallback(() => {
    setInfoSidebarVisible(prev => !prev)
  }, [])

  const handleOpenLocalGraph = React.useCallback(() => {
    setLocalGraphOpen(true)
  }, [])

  const handleOpenConflict = React.useCallback(() => {
    setConflictOpen(true)
  }, [])

  // 「收藏于」：从收藏夹文档单向反查，同时驱动工具栏星标状态与信息侧栏列表。
  const favoriteFolders = React.useMemo(
    () =>
      favoritesDoc
        ? collectFoldersForTarget(favoritesDoc, 'note', noteId).map(folder => ({ id: folder.id, title: folderTitle(favoritesDoc, folder.id) }))
        : [],
    [favoritesDoc, noteId],
  )

  const faceNoteChrome = React.useMemo<FaceNoteChrome>(
    () => ({
      editing,
      saving,
      dirty,
      isDraft,
      packageAvailable,
      canFavorite: !isDraft && !!favoritesDoc,
      favorited: favoriteFolders.length > 0,
      conflict: !!conflict,
      infoSidebarVisible,
      bodyScrollRef,
      title: editTitle,
      fallbackTitle: note.title || '未命名',
      onTitleChange: setEditTitle,
      tags: editTags,
      tagInput,
      onTagInputChange: setTagInput,
      onAddTag: handleAddTag,
      onRemoveTag: handleRemoveTag,
      onToggleMode: handleToggleMode,
      onSave: () => void handleSaveRequest(),
      onSaveAllFaces: () => void handleSaveAllFacesRequest(),
      onDiscard: handleDiscardRequest,
      onOpenConflict: handleOpenConflict,
      onOpenVersionHistory: requestOpenVersionHistory,
      onOpenLocalGraph: handleOpenLocalGraph,
      onOpenFavorites: openFavoritesPicker,
      onOpenMoreMenu: setMoreMenuAnchorEl,
      onCopyNoteRef: handleCopyNoteRef,
      onToggleInfoSidebar: handleToggleInfoSidebar,
    }),
    [
      bodyScrollRef,
      conflict,
      dirty,
      editTags,
      editTitle,
      editing,
      favoriteFolders.length,
      favoritesDoc,
      handleAddTag,
      handleCopyNoteRef,
      handleDiscardRequest,
      handleOpenConflict,
      handleOpenLocalGraph,
      handleRemoveTag,
      handleSaveAllFacesRequest,
      handleSaveRequest,
      handleToggleInfoSidebar,
      handleToggleMode,
      infoSidebarVisible,
      isDraft,
      note.title,
      openFavoritesPicker,
      packageAvailable,
      requestOpenVersionHistory,
      saving,
      setMoreMenuAnchorEl,
      tagInput,
    ],
  )

  if (!noteId) return null

  const toolbarReady = !loading && !loadError && loaded
  const canOpenFaceSettings = packageAvailable && !hasFaceSetDiff(faces, savedFaceIds)
  const deleteFacePersisted = Boolean(
    deleteFaceTarget
    && isFacePersistedOnDisk({ isDraft, noteDir: note.dir, faceId: deleteFaceTarget, baselineFaceIds: savedFaceIds }),
  )

  return (
    <>
      {visible && toolbarReady && faceBarSlot
        ? createPortal(
            <NoteDetailFaceBar
              face={face}
              faces={faces}
              faceManifests={faceManifests}
              creatableFaceDeclarations={creatableFaceDeclarations}
              deletableFaceIds={deletableFaceIds}
              onSelectFace={setFace}
              onCopyFaceRef={copyFaceRef}
              onAddFace={kind => void handleAddFace(kind)}
              onRequestDeleteFace={requestDeleteFace}
              onOpenFaceSettings={() => setNoteSettingsOpen(true)}
              canOpenFaceSettings={canOpenFaceSettings}
            />,
            faceBarSlot,
          )
        : null}

      <Box
        sx={{
          width: '100%',
          height: '100%',
          minHeight: 0,
          display: visible ? 'flex' : 'none',
          flexDirection: 'column',
          boxSizing: 'border-box',
          position: 'relative',
        }}
      >
        <NoteDetailStage
          loading={loading}
          loadError={loadError}
          loaded={loaded}
          facesReady={facesReady}
          faces={faces}
          creatableFaceDeclarations={creatableFaceDeclarations}
          onAddFace={kind => void handleAddFace(kind)}
          FaceReadView={FaceReadView}
          FaceEditView={FaceEditView}
          faceEditing={faceEditing}
          activeContent={activeContent}
          visible={visible}
          faceViewState={faceViewState}
          onFaceViewStateChange={handleFaceViewStateChange}
          faceViewContext={faceViewContext}
          faceNoteChrome={faceNoteChrome}
          infoSidebar={
            <NoteDetailInfoSidebar
              infoSidebarVisible={infoSidebarVisible}
              noteId={noteId}
              editDescription={editDescription}
              editing={editing}
              noteTimes={noteTimes}
              outgoingIds={outgoingIds}
              allBacklinks={allBacklinks}
              faceBacklinkGroups={faceBacklinkGroups}
              setEditDescription={setEditDescription}
              allNotesById={allNotesById}
              onOpenNote={onOpenNote}
              backlinkEdges={backlinkEdges}
              faceManifests={faceManifests}
              favoriteFolders={favoriteFolders}
              onRevealFavoriteFolder={folderId => onRevealNoteInFavorites?.(folderId)}
            />
          }
        />

      <NoteDetailFileMenus
        packageAvailable={packageAvailable}
        saving={saving}
        deletableFaceIds={deletableFaceIds}
        faceManifests={faceManifests}
        moreMenuOpen={moreMenuOpen}
        moreMenuAnchorEl={moreMenuAnchorEl}
        onMoreMenuClose={closeMoreMenu}
        onOpenNoteDir={requestOpenNoteDir}
        onOpenVersionHistory={requestOpenVersionHistory}
        onOpenNoteSettings={() => setNoteSettingsOpen(true)}
        onRequestDeleteNote={requestDeleteNote}
        deleteFaceMenuOpen={deleteFaceMenuOpen}
        deleteFaceMenuAnchorEl={deleteFaceMenuAnchorEl}
        onDeleteFaceMenuOpen={setDeleteFaceMenuAnchorEl}
        onDeleteFaceMenuClose={() => setDeleteFaceMenuAnchorEl(null)}
        onRequestDeleteFace={requestDeleteFace}
      />

      <NoteDetailDialogs
        isDraft={isDraft}
        trashEnabled={trashEnabled}
        noteTitleForPrompt={noteTitleForPrompt}
        dirty={dirty}
        deleting={deleting}
        saving={saving}
        deleteNoteConfirmOpen={deleteNoteConfirmOpen}
        setDeleteNoteConfirmOpen={setDeleteNoteConfirmOpen}
        confirmDeleteNote={confirmDeleteNote}
        deleteFaceTarget={deleteFaceTarget}
        deleteFacePersisted={deleteFacePersisted}
        setDeleteFaceTarget={setDeleteFaceTarget}
        faceManifests={faceManifests}
        faceStoresRef={faceStoresRef}
        confirmDeleteFace={confirmDeleteFace}
        favoritesDoc={favoritesDoc}
        favoritesTargets={favoritesTargets}
        versionHistoryOpen={versionHistoryOpen}
        setVersionHistoryOpen={setVersionHistoryOpen}
        noteSettingsOpen={noteSettingsOpen}
        setNoteSettingsOpen={setNoteSettingsOpen}
        gateway={gateway}
        scope={scope}
        noteDir={note.dir}
        noteIcon={noteIcon}
        saveCurrentForVersionPublish={saveCurrentForVersionPublish}
        handleRestoreVersion={handleRestoreVersion}
        facePluginGlobalSettings={facePluginGlobalSettings}
        faces={faces}
        applyNoteManifest={applyNoteManifest}
      />

      {localGraphOpen ? (
        <NoteLocalRelationGraphDialog
          open
          gateway={gateway}
          scope={scope}
          noteId={noteId}
          allNotesById={allNotesById}
          settings={graphSettings}
          refRelationsEpoch={refRelationsEpoch}
          onClose={() => setLocalGraphOpen(false)}
          onOpenNote={onOpenNote}
        />
      ) : null}

      <NoteConflictDialog
        open={visible && conflictOpen && !!conflict}
        noteTitle={noteTitleForPrompt}
        faceLabel={conflictFaceLabel}
        faceKind={conflictFaceKind}
        mine={conflictMine}
        base={conflictBase}
        external={conflictExternal}
        busy={saving}
        onAccept={choice => void handleAcceptConflict(choice)}
        onClose={() => setConflictOpen(false)}
      />
      </Box>
    </>
  )
})
