import { describe, expect, it } from 'vitest'
import {
  createGlobalNavHistory,
  GLOBAL_NAV_MAX_HISTORY,
  isDetailNavLocation,
  isSameNavLocation,
  isSameNavTarget,
  navigateGlobalNav,
  normalizeGlobalNavLocation,
  reconcileGlobalNavHistory,
  resolveDetailSelectionRestore,
  rewriteGlobalNavNoteId,
  stepGlobalNavHistory,
  type DetailNavLocation,
  type GlobalNavAvailability,
} from './globalNavigation'
import type { PageId } from './workspacePages'

function makeAvailability(overrides?: Partial<GlobalNavAvailability>): GlobalNavAvailability {
  return {
    isPageModal: () => false,
    resolveNoteId: id => id,
    notesReady: true,
    hasNote: () => true,
    assetsReady: true,
    hasAsset: () => true,
    openTabKeys: new Set<string>(),
    favoritesReady: true,
    hasFavoritesFolder: () => true,
    ...overrides,
  }
}

function noteLoc(
  noteId: string,
  selectionSource: 'tabs' | 'favorites' = 'tabs',
  favoritesFolderId?: string,
): DetailNavLocation {
  return selectionSource === 'favorites'
    ? { page: 'note-detail', tabKey: `note:${noteId}`, selectionSource: 'favorites', favoritesFolderId }
    : { page: 'note-detail', tabKey: `note:${noteId}`, selectionSource: 'tabs' }
}

function assetLoc(
  assetRefKey: string,
  selectionSource: 'tabs' | 'favorites' = 'tabs',
  favoritesFolderId?: string,
): DetailNavLocation {
  return selectionSource === 'favorites'
    ? { page: 'asset-detail', tabKey: `asset:${assetRefKey}`, selectionSource: 'favorites', favoritesFolderId }
    : { page: 'asset-detail', tabKey: `asset:${assetRefKey}`, selectionSource: 'tabs' }
}

describe('globalNavigation 位置规范化与相等判定', () => {
  it('规范化合法页面与详情位置，拒绝不匹配的详情键', () => {
    expect(normalizeGlobalNavLocation({ page: 'home' })).toEqual({ page: 'home' })
    expect(normalizeGlobalNavLocation({ page: 'note-detail', tabKey: ' note:n1 ', selectionSource: 'tabs', favoritesFolderId: 'f1' })).toEqual({
      page: 'note-detail',
      tabKey: 'note:n1',
      selectionSource: 'tabs',
    })
    expect(
      normalizeGlobalNavLocation({ page: 'asset-detail', tabKey: ' asset:img.png ', selectionSource: 'favorites', favoritesFolderId: ' folderA ' }),
    ).toEqual({
      page: 'asset-detail',
      tabKey: 'asset:img.png',
      selectionSource: 'favorites',
      favoritesFolderId: 'folderA',
    })
    expect(normalizeGlobalNavLocation({ page: 'note-detail', tabKey: 'asset:img.png', selectionSource: 'tabs' })).toBeNull()
    expect(normalizeGlobalNavLocation({ page: 'asset-detail', tabKey: 'note:n1', selectionSource: 'favorites' })).toBeNull()
    expect(normalizeGlobalNavLocation({ page: 'note-detail', tabKey: 'note:   ', selectionSource: 'tabs' })).toBeNull()
    expect(normalizeGlobalNavLocation({ page: 'asset-detail', tabKey: 'asset:', selectionSource: 'tabs' })).toBeNull()
  })

  it('区分目标内容等价与完整位置等价', () => {
    const leftN1 = noteLoc('n1', 'tabs')
    const rightN1F1 = noteLoc('n1', 'favorites', 'f1')
    const rightN1F2 = noteLoc('n1', 'favorites', 'f2')

    expect(isDetailNavLocation(leftN1)).toBe(true)
    expect(isDetailNavLocation({ page: 'home' })).toBe(false)
    expect(isSameNavTarget(leftN1, rightN1F1)).toBe(true)
    expect(isSameNavTarget(rightN1F1, rightN1F2)).toBe(true)
    expect(isSameNavLocation(leftN1, rightN1F1)).toBe(false)
    expect(isSameNavLocation(rightN1F1, rightN1F2)).toBe(false)
    expect(isSameNavLocation(rightN1F1, noteLoc('n1', 'favorites', 'f1'))).toBe(true)
  })
})

describe('globalNavigation 导航记录与前进后退', () => {
  it('普通页面与左右来源详情混合往返时精准保留归属与右侧收藏夹位置', () => {
    const availability = makeAvailability({
      openTabKeys: new Set(['note:nLeft']),
      hasNote: id => ['nLeft', 'nRight'].includes(id),
      hasAsset: key => key === 'doc.pdf',
      hasFavoritesFolder: id => ['root', 'folderA', 'folderB'].includes(id),
    })

    let state = createGlobalNavHistory({ page: 'home' })
    state = navigateGlobalNav(state, noteLoc('nRight', 'favorites', 'folderA'))
    state = navigateGlobalNav(state, assetLoc('doc.pdf', 'favorites', 'folderB'))
    state = navigateGlobalNav(state, noteLoc('nLeft', 'tabs'))
    state = navigateGlobalNav(state, { page: 'graph' })

    expect(state.back).toEqual([
      { page: 'home' },
      noteLoc('nRight', 'favorites', 'folderA'),
      assetLoc('doc.pdf', 'favorites', 'folderB'),
      noteLoc('nLeft', 'tabs'),
    ])
    expect(state.forward).toEqual([])

    // 连续后退：每一步都命中且完整还原来源与文件夹位置（包括未加入左侧标签栏的右侧条目）。
    const b1 = stepGlobalNavHistory(state, 'back', availability)
    expect(b1.target).toEqual(noteLoc('nLeft', 'tabs'))
    const b2 = stepGlobalNavHistory(b1.state, 'back', availability)
    expect(b2.target).toEqual(assetLoc('doc.pdf', 'favorites', 'folderB'))
    const b3 = stepGlobalNavHistory(b2.state, 'back', availability)
    expect(b3.target).toEqual(noteLoc('nRight', 'favorites', 'folderA'))
    const b4 = stepGlobalNavHistory(b3.state, 'back', availability)
    expect(b4.target).toEqual({ page: 'home' })
    expect(b4.state.back).toEqual([])

    // 连续前进：完整原路返回。
    const f1 = stepGlobalNavHistory(b4.state, 'forward', availability)
    expect(f1.target).toEqual(noteLoc('nRight', 'favorites', 'folderA'))
    const f2 = stepGlobalNavHistory(f1.state, 'forward', availability)
    expect(f2.target).toEqual(assetLoc('doc.pdf', 'favorites', 'folderB'))
    const f3 = stepGlobalNavHistory(f2.state, 'forward', availability)
    expect(f3.target).toEqual(noteLoc('nLeft', 'tabs'))
    const f4 = stepGlobalNavHistory(f3.state, 'forward', availability)
    expect(f4.target).toEqual({ page: 'graph' })
    expect(f4.state.forward).toEqual([])
  })

  it('同一详情内容跨页再以另一归属打开时，往返分别还原各自归属', () => {
    const availability = makeAvailability({ openTabKeys: new Set(['note:n1']) })

    let state = createGlobalNavHistory(noteLoc('n1', 'tabs'))
    state = navigateGlobalNav(state, { page: 'home' })
    state = navigateGlobalNav(state, noteLoc('n1', 'favorites', 'folderA'))

    const b1 = stepGlobalNavHistory(state, 'back', availability)
    expect(b1.target).toEqual({ page: 'home' })
    const b2 = stepGlobalNavHistory(b1.state, 'back', availability)
    expect(b2.target).toEqual(noteLoc('n1', 'tabs'))
    const f1 = stepGlobalNavHistory(b2.state, 'forward', availability)
    expect(f1.target).toEqual({ page: 'home' })
    const f2 = stepGlobalNavHistory(f1.state, 'forward', availability)
    expect(f2.target).toEqual(noteLoc('n1', 'favorites', 'folderA'))
  })

  it('同一详情内容原地变更选中归属时只更新 current，不产生同内容假步也不清空 forward', () => {
    const availability = makeAvailability({ openTabKeys: new Set(['note:n1', 'note:n2']) })

    let state = createGlobalNavHistory(noteLoc('n1', 'tabs'))
    state = navigateGlobalNav(state, noteLoc('n2', 'tabs'))
    state = stepGlobalNavHistory(state, 'back', availability).state
    expect(state.current).toEqual(noteLoc('n1', 'tabs'))
    expect(state.forward).toEqual([noteLoc('n2', 'tabs')])

    // 仍在看 n1，仅把选中归属切到右侧 folderA（例如点击「收藏于」标签或右侧同名条目）。
    state = navigateGlobalNav(state, noteLoc('n1', 'favorites', 'folderA'))
    expect(state.current).toEqual(noteLoc('n1', 'favorites', 'folderA'))
    expect(state.back).toEqual([])
    expect(state.forward).toEqual([noteLoc('n2', 'tabs')])

    // 之后切去主页再后退，精准还原右侧 folderA 选中。
    state = navigateGlobalNav(state, { page: 'home' })
    const back = stepGlobalNavHistory(state, 'back', availability)
    expect(back.target).toEqual(noteLoc('n1', 'favorites', 'folderA'))
  })

  it('不记录历史的跳转（关闭标签补位等）自动折叠与新 current 相同的栈顶，不留伪可回退项', () => {
    let state = createGlobalNavHistory({ page: 'home' })
    state = navigateGlobalNav(state, noteLoc('n1', 'tabs'))
    expect(state.back).toEqual([{ page: 'home' }])

    // 关闭唯一标签自动回到 home（不记录历史）：栈顶 home 与 current 重复，必须自动消掉。
    state = navigateGlobalNav(state, { page: 'home' }, { recordHistory: false })
    expect(state.current).toEqual({ page: 'home' })
    expect(state.back).toEqual([])
  })

  it('历史栈受最大深度限制裁剪最早条目', () => {
    let state = createGlobalNavHistory({ page: 'home' })
    for (let i = 0; i < GLOBAL_NAV_MAX_HISTORY + 20; i += 1) {
      state = navigateGlobalNav(state, noteLoc(`n${i}`, 'favorites', 'root'))
    }
    expect(state.back.length).toBe(GLOBAL_NAV_MAX_HISTORY)
    expect(state.back[0]).toEqual(noteLoc('n19', 'favorites', 'root'))
  })
})

describe('globalNavigation 失效清理、草稿转正与选中还原', () => {
  it('笔记或附件本体被删除后，无论左右来源均自动从历史栈清理并折叠相邻重复', () => {
    let state = createGlobalNavHistory({ page: 'home' })
    state = navigateGlobalNav(state, noteLoc('nDeleted', 'favorites', 'folderA'))
    state = navigateGlobalNav(state, { page: 'home' })
    state = navigateGlobalNav(state, assetLoc('gone.png', 'favorites', 'folderA'))
    state = navigateGlobalNav(state, { page: 'graph' })

    const reconciled = reconcileGlobalNavHistory(
      state,
      makeAvailability({
        hasNote: id => id !== 'nDeleted',
        hasAsset: key => key !== 'gone.png',
      }),
    )

    // 删除失效详情后，原本被隔开的两次 home 合并为一次。
    expect(reconciled.back).toEqual([{ page: 'home' }])
    expect(reconciled.current).toEqual({ page: 'graph' })
  })

  it('关闭左侧标签仅清理该标签的 tabs 历史，保留本体仍在的 favorites 历史', () => {
    let state = createGlobalNavHistory({ page: 'home' })
    state = navigateGlobalNav(state, noteLoc('n1', 'tabs'))
    state = navigateGlobalNav(state, noteLoc('n2', 'favorites', 'folderA'))
    state = navigateGlobalNav(state, noteLoc('n1', 'favorites', 'folderA'))
    state = navigateGlobalNav(state, { page: 'graph' })

    const reconciled = reconcileGlobalNavHistory(
      state,
      makeAvailability({
        openTabKeys: new Set<string>(),
        hasNote: () => true,
      }),
    )

    expect(reconciled.back).toEqual([
      { page: 'home' },
      noteLoc('n2', 'favorites', 'folderA'),
      noteLoc('n1', 'favorites', 'folderA'),
    ])
  })

  it('页面切换为模态窗后自动从历史栈剔除并折叠重复', () => {
    let state = createGlobalNavHistory({ page: 'home' })
    state = navigateGlobalNav(state, { page: 'all-notes' })
    state = navigateGlobalNav(state, { page: 'home' })
    state = navigateGlobalNav(state, { page: 'graph' })

    const reconciled = reconcileGlobalNavHistory(
      state,
      makeAvailability({
        isPageModal: (p: PageId) => p === 'all-notes',
      }),
    )

    expect(reconciled.back).toEqual([{ page: 'home' }])
  })

  it('草稿保存转正时无损重写 current、back、forward 中的草稿键，且合并可能产生的相邻重复', () => {
    let state = createGlobalNavHistory(noteLoc('draft_1', 'favorites', 'folderA'))
    state = navigateGlobalNav(state, { page: 'home' })
    state = navigateGlobalNav(state, noteLoc('draft_1', 'favorites', 'folderA'))

    const rewritten = rewriteGlobalNavNoteId(state, 'draft_1', '20261226010101001')
    expect(rewritten.current).toEqual(noteLoc('20261226010101001', 'favorites', 'folderA'))
    expect(rewritten.back).toEqual([
      noteLoc('20261226010101001', 'favorites', 'folderA'),
      { page: 'home' },
    ])
  })

  it('索引尚未就绪时不误清历史（防初始化期过敏性坍塌）', () => {
    let state = createGlobalNavHistory({ page: 'home' })
    state = navigateGlobalNav(state, noteLoc('n1', 'favorites', 'folderA'))
    state = navigateGlobalNav(state, assetLoc('a1.pdf', 'favorites', 'folderA'))

    const reconciled = reconcileGlobalNavHistory(
      state,
      makeAvailability({
        notesReady: false,
        hasNote: () => false,
        assetsReady: false,
        hasAsset: () => false,
        favoritesReady: false,
        hasFavoritesFolder: () => false,
      }),
    )

    expect(reconciled).toBe(state)
  })

  it('右侧收藏夹被删后清理失效的 favoritesFolderId，但笔记本体仍在故条目保持可达', () => {
    let state = createGlobalNavHistory({ page: 'home' })
    state = navigateGlobalNav(state, noteLoc('n1', 'favorites', 'deletedFolder'))
    state = navigateGlobalNav(state, { page: 'graph' })

    const availability = makeAvailability({
      hasNote: () => true,
      hasFavoritesFolder: id => id === 'root',
    })
    const reconciled = reconcileGlobalNavHistory(state, availability)
    expect(reconciled.back).toEqual([
      { page: 'home' },
      { page: 'note-detail', tabKey: 'note:n1', selectionSource: 'favorites' },
    ])

    const back = stepGlobalNavHistory(reconciled, 'back', availability)
    expect(back.target).toEqual({ page: 'note-detail', tabKey: 'note:n1', selectionSource: 'favorites' })
  })

  it('当前位置本身已失效时执行后退，不把失效的 current 塞进 forward 栈', () => {
    let state = createGlobalNavHistory({ page: 'home' })
    state = navigateGlobalNav(state, noteLoc('nGone', 'tabs'))

    const availability = makeAvailability({
      openTabKeys: new Set<string>(),
      hasNote: () => false,
    })

    const step = stepGlobalNavHistory(state, 'back', availability)
    expect(step.target).toEqual({ page: 'home' })
    expect(step.state.current).toEqual({ page: 'home' })
    expect(step.state.forward).toEqual([])
  })

  it('按四级优先级精准裁定详情选中归属与目标收藏夹还原', () => {
    const entry = noteLoc('n1', 'favorites', 'folderA')

    // 1. 原收藏夹存在且仍含该条目 -> 切回原收藏夹，归属 favorites
    expect(
      resolveDetailSelectionRestore(entry, {
        currentFavoritesFolderId: 'folderB',
        openTabKeys: new Set(['note:n1']),
        hasFavoritesFolder: id => id === 'folderA' || id === 'folderB',
        hasFavoritesEntry: (folderId, tabKey) => folderId === 'folderA' && tabKey === 'note:n1',
      }),
    ).toEqual({ selectionSource: 'favorites', targetFavoritesFolderId: 'folderA' })

    // 2. 原收藏夹已不含该条目，但右侧当前收藏夹包含 -> 保持右侧当前收藏夹，归属 favorites
    expect(
      resolveDetailSelectionRestore(entry, {
        currentFavoritesFolderId: 'folderB',
        openTabKeys: new Set(['note:n1']),
        hasFavoritesFolder: id => id === 'folderB',
        hasFavoritesEntry: (folderId, tabKey) => folderId === 'folderB' && tabKey === 'note:n1',
      }),
    ).toEqual({ selectionSource: 'favorites', targetFavoritesFolderId: 'folderB' })

    // 3. 原收藏夹与当前目录均不含，但左侧标签栏开着该条目 -> 回落 tabs
    expect(
      resolveDetailSelectionRestore(entry, {
        currentFavoritesFolderId: 'folderB',
        openTabKeys: new Set(['note:n1']),
        hasFavoritesFolder: id => id === 'folderB',
        hasFavoritesEntry: () => false,
      }),
    ).toEqual({ selectionSource: 'tabs' })

    // 4. 既不在收藏夹也不在左侧标签栏（仅本体存在）-> 保持 favorites 且不切换收藏夹、不污染左侧栏
    expect(
      resolveDetailSelectionRestore(entry, {
        currentFavoritesFolderId: 'folderB',
        openTabKeys: new Set(),
        hasFavoritesFolder: id => id === 'folderB',
        hasFavoritesEntry: () => false,
      }),
    ).toEqual({ selectionSource: 'favorites' })

    // 5. tabs 来源始终还原到 tabs，不动右侧栏
    expect(
      resolveDetailSelectionRestore(noteLoc('n1', 'tabs'), {
        currentFavoritesFolderId: 'folderB',
        openTabKeys: new Set(['note:n1']),
        hasFavoritesFolder: () => true,
        hasFavoritesEntry: () => true,
      }),
    ).toEqual({ selectionSource: 'tabs' })
  })

  it('无任何变化时 reconcileGlobalNavHistory 返回同一对象引用', () => {
    let state = createGlobalNavHistory({ page: 'home' })
    state = navigateGlobalNav(state, noteLoc('n1', 'favorites', 'folderA'))
    const availability = makeAvailability()
    const next = reconcileGlobalNavHistory(state, availability)
    expect(next).toBe(state)
  })
})
