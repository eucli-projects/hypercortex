import * as React from 'react'
import type { HyperCortexGateway } from '../gateway'
import { isModalCapablePageId, visiblePageId, type PageDisplayMode, type PageDisplayModesV1 } from '../pageDisplay'
import {
  createGlobalNavHistory,
  isDetailPageId,
  navigateGlobalNav,
  reconcileGlobalNavHistory,
  rewriteGlobalNavNoteId,
  stepGlobalNavHistory,
  type DetailNavLocation,
  type GlobalNavAvailability,
  type GlobalNavHistoryState,
  type GlobalNavLocation,
} from './globalNavigation'
import type { PageId } from './workspacePages'

// 页面切页与全局前进/后退历史：以 GlobalNavHistoryState 作为唯一事实源，
// 统一管理当前页/详情位置、来路与未来历史栈、模态浮层开合与前进后退步进。
// 历史可达性判定与目标恢复动作通过显式 navRuntimeRef 端口接入，避免与详情/收藏夹模块循环耦合。

export type GlobalNavApplyResult =
  | { ok: false }
  | { ok: true; appliedLocation?: GlobalNavLocation }

export type GlobalNavRuntime = {
  getAvailability: () => GlobalNavAvailability
  applyLocation: (target: GlobalNavLocation) => GlobalNavApplyResult
}

export function usePageNavigation(opts: {
  gateway: HyperCortexGateway
  pageDisplayModesRef: React.MutableRefObject<PageDisplayModesV1>
}): {
  page: PageId
  pageRef: React.MutableRefObject<PageId>
  visiblePage: PageId
  openModalPage: PageId | null
  openModalPageRef: React.MutableRefObject<PageId | null>
  setOpenModalPage: React.Dispatch<React.SetStateAction<PageId | null>>
  navHistoryState: GlobalNavHistoryState
  navRuntimeRef: React.MutableRefObject<GlobalNavRuntime | null>
  navigatePage: (next: PageId, opts?: { recordHistory?: boolean }) => void
  commitDetailLocation: (loc: DetailNavLocation, opts?: { recordHistory?: boolean }) => void
  rewriteNavNoteId: (oldNoteId: string, newNoteId: string) => void
  goBackPage: () => Promise<void>
  goForwardPage: () => Promise<void>
  handleShortcutOpenPage: (targetId: PageId) => void
  closeModalOverlay: () => void
  handleOpenTrashPage: () => void
  handleOpenRepoTrashPage: () => void
} {
  const { gateway, pageDisplayModesRef } = opts

  const [navHistoryState, setNavHistoryState] = React.useState<GlobalNavHistoryState>(() => createGlobalNavHistory())
  const navHistoryStateRef = React.useRef<GlobalNavHistoryState>(navHistoryState)
  const page: PageId = navHistoryState.current.page
  const pageRef = React.useRef<PageId>(page)

  const setNavHistorySynced = React.useCallback((next: GlobalNavHistoryState) => {
    navHistoryStateRef.current = next
    pageRef.current = next.current.page
    setNavHistoryState(next)
  }, [])

  const [openModalPage, setOpenModalPageState] = React.useState<PageId | null>(null)
  const openModalPageRef = React.useRef<PageId | null>(null)
  const setOpenModalPage: React.Dispatch<React.SetStateAction<PageId | null>> = React.useCallback(action => {
    const next = typeof action === 'function' ? action(openModalPageRef.current) : action
    openModalPageRef.current = next
    setOpenModalPageState(next)
  }, [])

  const visiblePage = visiblePageId(page, openModalPage)
  const navRuntimeRef = React.useRef<GlobalNavRuntime | null>(null)

  const resolvePageDisplayMode = React.useCallback(
    (id: PageId): PageDisplayMode => {
      if (!isModalCapablePageId(id)) return 'page'
      return pageDisplayModesRef.current[id] ?? 'page'
    },
    [pageDisplayModesRef],
  )

  // 所有新导航（切普通页/切详情/更新归属）的唯一写入入口：先按最新实况调和再状态转移。
  const commitLocation = React.useCallback(
    (loc: GlobalNavLocation, navOpts?: { recordHistory?: boolean }) => {
      const runtime = navRuntimeRef.current
      const base = runtime
        ? reconcileGlobalNavHistory(navHistoryStateRef.current, runtime.getAvailability())
        : navHistoryStateRef.current
      const next = navigateGlobalNav(base, loc, navOpts)
      if (next !== navHistoryStateRef.current) setNavHistorySynced(next)
    },
    [setNavHistorySynced],
  )

  const navigatePage = React.useCallback(
    (next: PageId, navOpts?: { recordHistory?: boolean }) => {
      // 模态窗页面的“到达”是浮层：不进页面家族，前进/后退与亮灯天然与它无关。
      if (resolvePageDisplayMode(next) === 'modal') {
        setOpenModalPage(next)
        return
      }
      if (isDetailPageId(next)) return
      commitLocation({ page: next }, navOpts)
    },
    [commitLocation, resolvePageDisplayMode, setOpenModalPage],
  )

  const commitDetailLocation = React.useCallback(
    (loc: DetailNavLocation, navOpts?: { recordHistory?: boolean }) => {
      commitLocation(loc, navOpts)
    },
    [commitLocation],
  )

  const rewriteNavNoteId = React.useCallback(
    (oldNoteId: string, newNoteId: string) => {
      const next = rewriteGlobalNavNoteId(navHistoryStateRef.current, oldNoteId, newNoteId)
      if (next !== navHistoryStateRef.current) setNavHistorySynced(next)
    },
    [setNavHistorySynced],
  )

  // 快捷键打开页面的统一动作：模态窗=同名关层/异名替换，独立页=切页（先收浮层）。
  const handleShortcutOpenPage = React.useCallback(
    (targetId: PageId) => {
      if (resolvePageDisplayMode(targetId) === 'modal') {
        setOpenModalPage(prevOpen => (prevOpen === targetId ? null : targetId))
        return
      }
      setOpenModalPage(null)
      navigatePage(targetId)
    },
    [navigatePage, resolvePageDisplayMode, setOpenModalPage],
  )

  const stepDirection = React.useCallback(
    async (direction: 'back' | 'forward') => {
      const runtime = navRuntimeRef.current
      if (!runtime) return
      const availability = runtime.getAvailability()
      let cursor = navHistoryStateRef.current

      while (true) {
        const stepped = stepGlobalNavHistory(cursor, direction, availability)
        cursor = stepped.state
        if (!stepped.target) {
          setNavHistorySynced(cursor)
          await gateway.host.toast(direction === 'back' ? '没有上一页了' : '没有下一页了')
          return
        }
        const applied = runtime.applyLocation(stepped.target)
        if (!applied.ok) continue
        const finalState = applied.appliedLocation
          ? navigateGlobalNav(cursor, applied.appliedLocation, { recordHistory: false })
          : cursor
        setNavHistorySynced(finalState)
        return
      }
    },
    [gateway, setNavHistorySynced],
  )

  const goBackPage = React.useCallback(() => stepDirection('back'), [stepDirection])
  const goForwardPage = React.useCallback(() => stepDirection('forward'), [stepDirection])

  const closeModalOverlay = React.useCallback(() => setOpenModalPage(null), [setOpenModalPage])
  const handleOpenTrashPage = React.useCallback(() => navigatePage('trash'), [navigatePage])
  const handleOpenRepoTrashPage = React.useCallback(() => navigatePage('repo-trash'), [navigatePage])

  return {
    page,
    pageRef,
    visiblePage,
    openModalPage,
    openModalPageRef,
    setOpenModalPage,
    navHistoryState,
    navRuntimeRef,
    navigatePage,
    commitDetailLocation,
    rewriteNavNoteId,
    goBackPage,
    goForwardPage,
    handleShortcutOpenPage,
    closeModalOverlay,
    handleOpenTrashPage,
    handleOpenRepoTrashPage,
  }
}
