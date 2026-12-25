import { describe, expect, it } from 'vitest'
import type { FavoriteFolder, FavoriteItemRef, HyperCortexFavoritesDocV1 } from './favorites'
import {
  canReachFolder,
  findFolderPathFromRoot,
  hasDirectFolderRef,
  isValidFolderPath,
  resolveFolderAncestorPath,
  wouldCreateFolderReferenceCycle,
} from './favoritesGraph'

function folder(id: string, title = id): FavoriteFolder {
  return { id, title, description: '', createdAtMs: 1, updatedAtMs: 1 }
}

function folderRef(id: string, folderId: string, targetId: string): FavoriteItemRef {
  return { id, folderId, kind: 'folder', targetId, layout: { x: 0, y: 0, w: 2, h: 2 }, createdAtMs: 1, updatedAtMs: 1 }
}

function noteRef(id: string, folderId: string, targetId: string): FavoriteItemRef {
  return { id, folderId, kind: 'note', targetId, layout: { x: 0, y: 0, w: 2, h: 2 }, createdAtMs: 1, updatedAtMs: 1 }
}

// 夹结构（DAG）：
// root
// ├─ a ─ b ─ d
// │   └─ shared ─ sub
// ├─ c
// └─ x ─ shared ─ sub
// 另有未挂入 root 的孤立分支：orphan ─ orphanChild
function dagFixture(): HyperCortexFavoritesDocV1 {
  return {
    version: 1,
    rootFolderId: 'root',
    folders: {
      root: folder('root', ''),
      a: folder('a', 'A'),
      b: folder('b', 'B'),
      c: folder('c', 'C'),
      d: folder('d', 'D'),
      x: folder('x', 'X'),
      shared: folder('shared', '共享'),
      sub: folder('sub', '子层'),
      orphan: folder('orphan', '孤立'),
      orphanChild: folder('orphanChild', '孤立子层'),
    },
    refsByFolderId: {
      root: [
        folderRef('r-a', 'root', 'a'),
        folderRef('r-c', 'root', 'c'),
        folderRef('r-x', 'root', 'x'),
        noteRef('r-n1', 'root', 'note-1'),
      ],
      a: [folderRef('r-b', 'a', 'b'), folderRef('r-s1', 'a', 'shared')],
      b: [folderRef('r-d', 'b', 'd')],
      c: [],
      d: [],
      x: [folderRef('r-s2', 'x', 'shared')],
      shared: [folderRef('r-sub', 'shared', 'sub')],
      sub: [],
      orphan: [folderRef('r-oc', 'orphan', 'orphanChild')],
      orphanChild: [],
    },
  }
}

describe('hasDirectFolderRef', () => {
  it('detects direct folder references and ignores indirect, note, or missing ones', () => {
    const doc = dagFixture()
    expect(hasDirectFolderRef(doc, 'root', 'a')).toBe(true)
    expect(hasDirectFolderRef(doc, 'a', 'b')).toBe(true)
    expect(hasDirectFolderRef(doc, 'x', 'shared')).toBe(true)
    expect(hasDirectFolderRef(doc, 'root', 'b')).toBe(false)
    expect(hasDirectFolderRef(doc, 'root', 'note-1')).toBe(false)
    expect(hasDirectFolderRef(doc, 'root', 'missing')).toBe(false)
    expect(hasDirectFolderRef(doc, '', 'a')).toBe(false)
  })
})

describe('findFolderPathFromRoot', () => {
  it('finds the shortest simple ancestor path from root in a tree or DAG', () => {
    const doc = dagFixture()
    expect(findFolderPathFromRoot(doc, 'root')).toEqual(['root'])
    expect(findFolderPathFromRoot(doc, 'a')).toEqual(['root', 'a'])
    expect(findFolderPathFromRoot(doc, 'd')).toEqual(['root', 'a', 'b', 'd'])
    expect(findFolderPathFromRoot(doc, 'c')).toEqual(['root', 'c'])
    // 多父级按 BFS 最短路径与引用顺序确定性命中
    expect(findFolderPathFromRoot(doc, 'shared')).toEqual(['root', 'a', 'shared'])
    expect(findFolderPathFromRoot(doc, 'sub')).toEqual(['root', 'a', 'shared', 'sub'])
  })

  it('prefers a shorter path over a deeper path when a folder appears at multiple depths', () => {
    const doc = dagFixture()
    doc.refsByFolderId.root.push(folderRef('r-direct-d', 'root', 'd'))
    expect(findFolderPathFromRoot(doc, 'd')).toEqual(['root', 'd'])
  })

  it('returns null for unreachable orphan or missing folders and ignores stale folder refs', () => {
    const doc = dagFixture()
    // 指向已删除实体的陈旧引用不得被当作通路
    doc.refsByFolderId.root.push(folderRef('r-ghost', 'root', 'ghost'))
    doc.refsByFolderId.ghost = [folderRef('r-ghost-orphan', 'ghost', 'orphan')]
    expect(findFolderPathFromRoot(doc, 'orphan')).toBeNull()
    expect(findFolderPathFromRoot(doc, 'orphanChild')).toBeNull()
    expect(findFolderPathFromRoot(doc, 'ghost')).toBeNull()
    expect(findFolderPathFromRoot(doc, 'missing')).toBeNull()
  })

  it('terminates cleanly without duplicates even if a corrupted document contains a cycle', () => {
    const doc = dagFixture()
    doc.refsByFolderId.d.push(folderRef('r-cycle', 'd', 'a'))
    expect(findFolderPathFromRoot(doc, 'd')).toEqual(['root', 'a', 'b', 'd'])
    expect(findFolderPathFromRoot(doc, 'orphan')).toBeNull()
  })
})

describe('isValidFolderPath', () => {
  it('accepts real root-anchored simple paths and rejects broken, duplicated, or non-root paths', () => {
    const doc = dagFixture()
    expect(isValidFolderPath(doc, ['root'])).toBe(true)
    expect(isValidFolderPath(doc, ['root', 'a', 'b', 'd'])).toBe(true)
    expect(isValidFolderPath(doc, ['root', 'x', 'shared', 'sub'])).toBe(true)
    expect(isValidFolderPath(doc, [])).toBe(false)
    expect(isValidFolderPath(doc, ['a', 'b'])).toBe(false)
    expect(isValidFolderPath(doc, ['root', 'a', 'c'])).toBe(false)
    expect(isValidFolderPath(doc, ['root', 'a', 'root', 'c'])).toBe(false)
    expect(isValidFolderPath(doc, ['root', 'a', 'a'])).toBe(false)
    expect(isValidFolderPath(doc, ['root', 'orphan', 'orphanChild'])).toBe(false)
    expect(isValidFolderPath(doc, ['root', 'orphan', 'orphanChild'], { allowOrphanHead: true })).toBe(true)
  })
})

describe('resolveFolderAncestorPath', () => {
  it('preserves a valid preferred branch in a multi-parent DAG', () => {
    const doc = dagFixture()
    expect(resolveFolderAncestorPath(doc, 'shared', ['root', 'x', 'shared'])).toEqual(['root', 'x', 'shared'])
    expect(resolveFolderAncestorPath(doc, 'sub', ['root', 'x', 'shared', 'sub'])).toEqual(['root', 'x', 'shared', 'sub'])
    expect(resolveFolderAncestorPath(doc, 'shared', ['root', 'a', 'shared'])).toEqual(['root', 'a', 'shared'])
  })

  it('re-resolves against doc when preferredPath is broken, moved, or has duplicate ancestors', () => {
    const doc = dagFixture()
    // 历史污染：重复 root 与无关分支
    expect(resolveFolderAncestorPath(doc, 'c', ['root', 'a', 'b', 'root', 'c'])).toEqual(['root', 'c'])
    // 跨分支伪路径：b 并非 c 的父级
    expect(resolveFolderAncestorPath(doc, 'c', ['root', 'a', 'b', 'c'])).toEqual(['root', 'c'])
    // 收藏夹被移动后，旧 preferredPath 边失效，自动收敛到新真实路径
    doc.refsByFolderId.a = doc.refsByFolderId.a.filter(r => r.targetId !== 'b')
    doc.refsByFolderId.c.push(folderRef('r-c-b', 'c', 'b'))
    expect(resolveFolderAncestorPath(doc, 'd', ['root', 'a', 'b', 'd'])).toEqual(['root', 'c', 'b', 'd'])
  })

  it('handles orphan folders gracefully and upgrades them once re-attached under root', () => {
    const doc = dagFixture()
    expect(resolveFolderAncestorPath(doc, 'orphan')).toEqual(['root', 'orphan'])
    expect(resolveFolderAncestorPath(doc, 'orphanChild', ['root', 'orphan', 'orphanChild'])).toEqual([
      'root',
      'orphan',
      'orphanChild',
    ])
    // 断开的伪孤立前缀被清理
    expect(resolveFolderAncestorPath(doc, 'orphanChild', ['root', 'a', 'orphanChild'])).toEqual(['root', 'orphanChild'])
    // 重新挂回 root 下后自动收敛为完整真实路径
    doc.refsByFolderId.c.push(folderRef('r-c-orphan', 'c', 'orphan'))
    expect(resolveFolderAncestorPath(doc, 'orphanChild', ['root', 'orphan', 'orphanChild'])).toEqual([
      'root',
      'c',
      'orphan',
      'orphanChild',
    ])
  })

  it('returns root for root target or deleted target', () => {
    const doc = dagFixture()
    expect(resolveFolderAncestorPath(doc, 'root', ['root', 'a'])).toEqual(['root'])
    expect(resolveFolderAncestorPath(doc, 'missing', ['root', 'missing'])).toEqual(['root'])
  })
})

describe('canReachFolder & wouldCreateFolderReferenceCycle (baseline)', () => {
  it('detects reachability and prevents folder reference cycles', () => {
    const doc = dagFixture()
    expect(canReachFolder(doc, 'root', 'd')).toBe(true)
    expect(canReachFolder(doc, 'd', 'root')).toBe(false)
    expect(wouldCreateFolderReferenceCycle(doc, 'd', 'a')).toBe(true)
    expect(wouldCreateFolderReferenceCycle(doc, 'c', 'b')).toBe(false)
  })
})
