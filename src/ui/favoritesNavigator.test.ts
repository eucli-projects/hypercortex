import { describe, expect, it } from 'vitest'
import type { HyperCortexFavoritesNavV1 } from '../core'
import type { FavoriteFolder, FavoriteItemRef, HyperCortexFavoritesDocV1 } from '../favorites'
import {
  FAVORITES_NAV_ROOT,
  createFavoritesNav,
  currentFavoritesFolderId,
  favoritesNavTrail,
  goBackFavoritesNav,
  goForwardFavoritesNav,
  navigateFavoritesNav,
  normalizeFavoritesNav,
  reconcileFavoritesNav,
} from './favoritesNavigator'

function folder(id: string, title = id): FavoriteFolder {
  return { id, title, description: '', createdAtMs: 1, updatedAtMs: 1 }
}

function folderRef(id: string, folderId: string, targetId: string): FavoriteItemRef {
  return { id, folderId, kind: 'folder', targetId, layout: { x: 0, y: 0, w: 2, h: 2 }, createdAtMs: 1, updatedAtMs: 1 }
}

// 层级结构：
// root
// ├─ a
// │  ├─ b ─ d
// │  ├─ e
// │  └─ shared ─ sub
// ├─ c ─ f
// └─ x ─ shared ─ sub
// 另有孤立收藏夹 orphan ─ orphanChild
function docFixture(): HyperCortexFavoritesDocV1 {
  return {
    version: 1,
    rootFolderId: 'root',
    folders: {
      root: folder('root', ''),
      a: folder('a', 'A'),
      b: folder('b', 'B'),
      c: folder('c', 'C'),
      d: folder('d', 'D'),
      e: folder('e', 'E'),
      f: folder('f', 'F'),
      x: folder('x', 'X'),
      shared: folder('shared', '共享'),
      sub: folder('sub', '子层'),
      orphan: folder('orphan', '孤立'),
      orphanChild: folder('orphanChild', '孤立子层'),
    },
    refsByFolderId: {
      root: [folderRef('r-a', 'root', 'a'), folderRef('r-c', 'root', 'c'), folderRef('r-x', 'root', 'x')],
      a: [folderRef('r-b', 'a', 'b'), folderRef('r-e', 'a', 'e'), folderRef('r-a-s', 'a', 'shared')],
      b: [folderRef('r-d', 'b', 'd')],
      c: [folderRef('r-f', 'c', 'f')],
      d: [],
      e: [],
      f: [],
      x: [folderRef('r-x-s', 'x', 'shared')],
      shared: [folderRef('r-sub', 'shared', 'sub')],
      sub: [],
      orphan: [folderRef('r-oc', 'orphan', 'orphanChild')],
      orphanChild: [],
    },
  }
}

function nav(over: Partial<HyperCortexFavoritesNavV1> = {}): HyperCortexFavoritesNavV1 {
  return { currentPath: ['root'], back: [], forward: [], ...over }
}

describe('createFavoritesNav & currentFavoritesFolderId', () => {
  it('starts at root with empty back/forward history', () => {
    const state = createFavoritesNav()
    expect(state).toEqual({ currentPath: ['root'], back: [], forward: [] })
    expect(currentFavoritesFolderId(state)).toBe('root')
    expect(FAVORITES_NAV_ROOT).toBe('root')
  })

  it('derives the current folder id from the tail of currentPath', () => {
    expect(currentFavoritesFolderId(nav({ currentPath: ['root', 'a', 'b'] }))).toBe('b')
    expect(currentFavoritesFolderId(nav({ currentPath: [] }))).toBe('root')
  })
})

describe('normalizeFavoritesNav', () => {
  it.each([null, undefined, 42, 'x', []])('falls back to a fresh nav for non-object input %s', input => {
    expect(normalizeFavoritesNav(input)).toEqual({ currentPath: ['root'], back: [], forward: [] })
  })

  it('normalizes currentPath, anchors root, dedupes within a path, and drops invalid entries', () => {
    expect(normalizeFavoritesNav({ currentPath: ['  ', null] })).toEqual({
      currentPath: ['root'],
      back: [],
      forward: [],
    })
    expect(normalizeFavoritesNav({ currentPath: [' a ', 'b', 'a'] })).toEqual({
      currentPath: ['root', 'a', 'b'],
      back: [],
      forward: [],
    })
  })

  it('preserves non-adjacent revisits in history stacks while collapsing adjacent duplicates and stripping top===current', () => {
    const raw = {
      currentPath: ['root', 'c'],
      back: [
        ['root'],
        ['root', 'a'],
        ['root', 'a', 'b'],
        ['root'],
        ['root'], // 相邻重复，应折叠
        ['bad', null], // 含非法项：归一为 ['root', 'bad']
        ['root', 'c'], // 栈顶与当前相同，应移除
      ],
      forward: [null, ['root', 'x'], ['root', 'x'], ['root', 'c']],
    }
    const normalized = normalizeFavoritesNav(raw)
    expect(normalized).toEqual({
      currentPath: ['root', 'c'],
      back: [['root'], ['root', 'a'], ['root', 'a', 'b'], ['root'], ['root', 'bad']],
      forward: [['root', 'x']],
    })
    // 幂等
    expect(normalizeFavoritesNav(normalized)).toEqual(normalized)
  })

  it('caps each stack at 128 entries keeping the most recent history', () => {
    const back = Array.from({ length: 200 }, (_, i) => ['root', `f${i}`])
    const normalized = normalizeFavoritesNav({ currentPath: ['root', 'cur'], back })
    expect(normalized.back).toHaveLength(128)
    expect(normalized.back[0]).toEqual(['root', 'f72'])
    expect(normalized.back[127]).toEqual(['root', 'f199'])
  })

  it('reads legacy { currentFolderId, back: string[], forward: string[] } format and writes clean new format (读旧写新)', () => {
    const legacyRaw = {
      currentFolderId: ' d ',
      back: ['root', 'a', 'b', 'b', 'd'], // 含相邻重复及栈顶与当前重复
      forward: ['', null, 'f', 'd'],
    }
    const normalized = normalizeFavoritesNav(legacyRaw)
    expect(normalized).toEqual({
      currentPath: ['root', 'd'],
      back: [['root'], ['root', 'a'], ['root', 'b']],
      forward: [['root', 'f']],
    })
    // 输出不含旧字段 currentFolderId，且二次归一严格幂等
    expect('currentFolderId' in (normalized as Record<string, unknown>)).toBe(false)
    expect(normalizeFavoritesNav(normalized)).toEqual(normalized)

    // 装载收藏夹文档后经 reconcileFavoritesNav 自动还原完整真实祖先路径
    const doc = docFixture()
    const reconciled = reconcileFavoritesNav(normalized, doc)
    expect(reconciled).toEqual({
      currentPath: ['root', 'a', 'b', 'd'],
      back: [['root'], ['root', 'a'], ['root', 'a', 'b']],
      forward: [['root', 'c', 'f']],
    })
  })

  it('handles legacy root and deleted folders safely during read-old reconciliation', () => {
    const legacyRoot = normalizeFavoritesNav({ currentFolderId: 'root', back: [], forward: [] })
    expect(legacyRoot).toEqual({ currentPath: ['root'], back: [], forward: [] })

    const legacyDeleted = normalizeFavoritesNav({
      currentFolderId: 'deleted-folder',
      back: ['root', 'deleted-folder', 'a'],
      forward: ['deleted-folder', 'c'],
    })
    expect(reconcileFavoritesNav(legacyDeleted, docFixture())).toEqual({
      currentPath: ['root'],
      back: [['root'], ['root', 'a']],
      forward: [['root', 'c']],
    })
  })

  it('prefers new currentPath over stale legacy currentFolderId when both exist', () => {
    const mixed = normalizeFavoritesNav({
      currentPath: ['root', 'c', 'f'],
      currentFolderId: 'a',
      back: [['root', 'c']],
      forward: [],
    })
    expect(mixed).toEqual({
      currentPath: ['root', 'c', 'f'],
      back: [['root', 'c']],
      forward: [],
    })
  })
})

describe('层级面包屑与浏览历史彻底分离（核心缺陷复现与回归锁）', () => {
  it('进入 A -> B，经路径下拉回到根目录，再进入 C：路径下拉收敛为 [root, c] 无重复根目录与无关分支，且后退/前进按真实访问历史工作', () => {
    const doc = docFixture()
    let s = createFavoritesNav()
    expect(favoritesNavTrail(s, doc)).toEqual(['root'])

    s = navigateFavoritesNav(s, 'a', doc)
    expect(currentFavoritesFolderId(s)).toBe('a')
    expect(favoritesNavTrail(s, doc)).toEqual(['root', 'a'])

    s = navigateFavoritesNav(s, 'b', doc)
    expect(currentFavoritesFolderId(s)).toBe('b')
    expect(favoritesNavTrail(s, doc)).toEqual(['root', 'a', 'b'])

    // 点击顶部路径下拉中的「根目录」
    s = navigateFavoritesNav(s, 'root', doc)
    expect(currentFavoritesFolderId(s)).toBe('root')
    expect(favoritesNavTrail(s, doc)).toEqual(['root'])

    // 再进入另一分支 C
    s = navigateFavoritesNav(s, 'c', doc)
    expect(currentFavoritesFolderId(s)).toBe('c')
    // 核心断言：顶部路径下拉只有 [root, c]，不含重复 root、不含 A/B！
    expect(favoritesNavTrail(s, doc)).toEqual(['root', 'c'])

    // 后退历史完整按时间顺序保留：C -> root -> B -> A -> root
    s = goBackFavoritesNav(s, doc)
    expect(currentFavoritesFolderId(s)).toBe('root')
    expect(favoritesNavTrail(s, doc)).toEqual(['root'])

    s = goBackFavoritesNav(s, doc)
    expect(currentFavoritesFolderId(s)).toBe('b')
    expect(favoritesNavTrail(s, doc)).toEqual(['root', 'a', 'b'])

    s = goBackFavoritesNav(s, doc)
    expect(currentFavoritesFolderId(s)).toBe('a')
    expect(favoritesNavTrail(s, doc)).toEqual(['root', 'a'])

    s = goBackFavoritesNav(s, doc)
    expect(currentFavoritesFolderId(s)).toBe('root')
    expect(favoritesNavTrail(s, doc)).toEqual(['root'])
    expect(s.back).toEqual([])

    // 前进历史完整对称回放：root -> A -> B -> root -> C
    s = goForwardFavoritesNav(s, doc)
    expect(currentFavoritesFolderId(s)).toBe('a')
    expect(favoritesNavTrail(s, doc)).toEqual(['root', 'a'])

    s = goForwardFavoritesNav(s, doc)
    expect(currentFavoritesFolderId(s)).toBe('b')
    expect(favoritesNavTrail(s, doc)).toEqual(['root', 'a', 'b'])

    s = goForwardFavoritesNav(s, doc)
    expect(currentFavoritesFolderId(s)).toBe('root')
    expect(favoritesNavTrail(s, doc)).toEqual(['root'])

    s = goForwardFavoritesNav(s, doc)
    expect(currentFavoritesFolderId(s)).toBe('c')
    expect(favoritesNavTrail(s, doc)).toEqual(['root', 'c'])
    expect(s.forward).toEqual([])
  })

  it('进入 A -> B -> D，回跳中间祖先 A 再进入同级 E：路径干净收敛为 [root, a, e]，且后退能回到 A 与 D', () => {
    const doc = docFixture()
    let s = createFavoritesNav()
    s = navigateFavoritesNav(s, 'a', doc)
    s = navigateFavoritesNav(s, 'b', doc)
    s = navigateFavoritesNav(s, 'd', doc)
    expect(favoritesNavTrail(s, doc)).toEqual(['root', 'a', 'b', 'd'])

    s = navigateFavoritesNav(s, 'a', doc)
    expect(favoritesNavTrail(s, doc)).toEqual(['root', 'a'])

    s = navigateFavoritesNav(s, 'e', doc)
    expect(favoritesNavTrail(s, doc)).toEqual(['root', 'a', 'e'])

    // 后退回到 A，再后退回到 D（其面包屑仍是 [root, a, b, d]）
    s = goBackFavoritesNav(s, doc)
    expect(favoritesNavTrail(s, doc)).toEqual(['root', 'a'])
    s = goBackFavoritesNav(s, doc)
    expect(favoritesNavTrail(s, doc)).toEqual(['root', 'a', 'b', 'd'])
  })

  it('多次反复切分支与回根不会在路径下拉中叠加任何历史项', () => {
    const doc = docFixture()
    let s = createFavoritesNav()
    const sequence = ['a', 'b', 'd', 'root', 'c', 'f', 'root', 'a', 'e', 'root', 'c']
    for (const id of sequence) {
      s = navigateFavoritesNav(s, id, doc)
      const trail = favoritesNavTrail(s, doc)
      // 任何时刻路径无重复项、以 root 开头、以当前夹结尾
      expect(new Set(trail).size).toBe(trail.length)
      expect(trail[0]).toBe('root')
      expect(trail[trail.length - 1]).toBe(id)
    }
    expect(favoritesNavTrail(s, doc)).toEqual(['root', 'c'])
    // 经持久化归一再还原，历史不丢不串
    const persisted = normalizeFavoritesNav(JSON.parse(JSON.stringify(s)))
    expect(persisted).toEqual(s)
  })

  it('跨分支直跳（例如从笔记详情「收藏于」跳转到无关深层收藏夹）解析真实祖先链，不把当前无关分支拼进面包屑', () => {
    const doc = docFixture()
    let s = createFavoritesNav()
    s = navigateFavoritesNav(s, 'a', doc)
    s = navigateFavoritesNav(s, 'b', doc)
    // 当前在 root > a > b，直跳到无关分支深层的 f（实际位于 root > c > f）
    s = navigateFavoritesNav(s, 'f', doc)
    expect(favoritesNavTrail(s, doc)).toEqual(['root', 'c', 'f'])
    // 后退回到 b，面包屑恢复 root > a > b
    s = goBackFavoritesNav(s, doc)
    expect(favoritesNavTrail(s, doc)).toEqual(['root', 'a', 'b'])
  })

  it('多父级 DAG 收藏夹保留用户进入分支，且前进/后退忠实还原各自所在分支', () => {
    const doc = docFixture()
    let s = createFavoritesNav()
    // 从 X 分支进入 shared -> sub
    s = navigateFavoritesNav(s, 'x', doc)
    s = navigateFavoritesNav(s, 'shared', doc)
    s = navigateFavoritesNav(s, 'sub', doc)
    expect(favoritesNavTrail(s, doc)).toEqual(['root', 'x', 'shared', 'sub'])

    // 下拉点 shared：保持在 X 分支下，不跳偏到 A 分支
    s = navigateFavoritesNav(s, 'shared', doc)
    expect(favoritesNavTrail(s, doc)).toEqual(['root', 'x', 'shared'])

    // 回到 root，改从 A 分支进入 shared
    s = navigateFavoritesNav(s, 'root', doc)
    s = navigateFavoritesNav(s, 'a', doc)
    s = navigateFavoritesNav(s, 'shared', doc)
    expect(favoritesNavTrail(s, doc)).toEqual(['root', 'a', 'shared'])

    // 连续后退：A -> root -> shared（X 分支！）
    s = goBackFavoritesNav(s, doc)
    expect(favoritesNavTrail(s, doc)).toEqual(['root', 'a'])
    s = goBackFavoritesNav(s, doc)
    expect(favoritesNavTrail(s, doc)).toEqual(['root'])
    s = goBackFavoritesNav(s, doc)
    expect(favoritesNavTrail(s, doc)).toEqual(['root', 'x', 'shared'])

    // 连续前进回到 A 分支的 shared
    s = goForwardFavoritesNav(s, doc)
    s = goForwardFavoritesNav(s, doc)
    s = goForwardFavoritesNav(s, doc)
    expect(favoritesNavTrail(s, doc)).toEqual(['root', 'a', 'shared'])
  })
})

describe('navigateFavoritesNav guards & history cap', () => {
  it('returns the same state for blank, identical, or unknown folder id', () => {
    const doc = docFixture()
    const state = nav({ currentPath: ['root', 'a'], back: [['root']], forward: [['root', 'c']] })
    expect(navigateFavoritesNav(state, 'a', doc)).toBe(state)
    expect(navigateFavoritesNav(state, '  ', doc)).toBe(state)
    expect(navigateFavoritesNav(state, 'missing', doc)).toBe(state)
  })

  it('clears forward when navigating to a new folder and trims input id', () => {
    const doc = docFixture()
    const state = nav({ currentPath: ['root', 'a'], back: [['root']], forward: [['root', 'c']] })
    expect(navigateFavoritesNav(state, ' b ', doc)).toEqual({
      currentPath: ['root', 'a', 'b'],
      back: [['root'], ['root', 'a']],
      forward: [],
    })
  })

  it('caps the back stack at 128 entries keeping the newest entries', () => {
    const back = Array.from({ length: 128 }, (_, i) => ['root', `f${i}`])
    const state = nav({ currentPath: ['root', 'a'], back })
    const next = navigateFavoritesNav(state, 'b', docFixture())
    expect(next.back).toHaveLength(128)
    expect(next.back[0]).toEqual(['root', 'f1'])
    expect(next.back[127]).toEqual(['root', 'a'])
  })
})

describe('goBackFavoritesNav & goForwardFavoritesNav empty guards', () => {
  it('returns the same state when the respective stack is empty', () => {
    const state = createFavoritesNav()
    expect(goBackFavoritesNav(state, docFixture())).toBe(state)
    expect(goForwardFavoritesNav(state, docFixture())).toBe(state)
  })
})

describe('reconcileFavoritesNav', () => {
  it('returns the same state reference when all paths remain valid in doc', () => {
    const doc = docFixture()
    const state = nav({
      currentPath: ['root', 'a', 'b'],
      back: [['root'], ['root', 'a']],
      forward: [['root', 'c']],
    })
    expect(reconcileFavoritesNav(state, doc)).toBe(state)
  })

  it('resets current to root when deleted and removes now-redundant top back/forward root entries', () => {
    const doc = docFixture()
    delete doc.folders.a
    const state = nav({
      currentPath: ['root', 'a'],
      back: [['root']],
      forward: [['root', 'a', 'b']],
    })
    // a 删除后：当前回 root；栈顶 ['root'] 与当前相同被清理，避免无意义原地后退；
    // b 仍存在但成为孤立夹，其前进路径收敛为 ['root', 'b']。
    expect(reconcileFavoritesNav(state, doc)).toEqual({
      currentPath: ['root'],
      back: [],
      forward: [['root', 'b']],
    })
  })

  it('updates current and history paths when a folder is moved to another parent in doc', () => {
    const doc = docFixture()
    const state = nav({
      currentPath: ['root', 'a', 'b', 'd'],
      back: [['root'], ['root', 'a'], ['root', 'a', 'b']],
      forward: [],
    })
    // 把 b 从 a 移动到 c 下
    doc.refsByFolderId.a = doc.refsByFolderId.a.filter(r => r.targetId !== 'b')
    doc.refsByFolderId.c.push(folderRef('r-c-b', 'c', 'b'))

    expect(reconcileFavoritesNav(state, doc)).toEqual({
      currentPath: ['root', 'c', 'b', 'd'],
      back: [['root'], ['root', 'a'], ['root', 'c', 'b']],
      forward: [],
    })
  })

  it('drops deleted history items and collapses consecutive duplicate paths', () => {
    const doc = docFixture()
    delete doc.folders.e
    const state = nav({
      currentPath: ['root', 'c'],
      back: [['root'], ['root', 'a'], ['root', 'a', 'e'], ['root', 'a']],
      forward: [['root', 'a', 'e'], ['root', 'c']],
    })
    expect(reconcileFavoritesNav(state, doc)).toEqual({
      currentPath: ['root', 'c'],
      back: [['root'], ['root', 'a']],
      forward: [],
    })
  })
})
