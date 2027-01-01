import { describe, expect, it } from 'vitest'
import type { HyperCortexFavoritesDocV1 } from '../../favorites'
import { entityDeleteHelperText, folderDeleteHelperText, folderTitle } from './helpers'

function doc(overrides: Partial<HyperCortexFavoritesDocV1> = {}): HyperCortexFavoritesDocV1 {
  return {
    version: 1,
    rootFolderId: 'root',
    folders: { root: { id: 'root', title: '', description: '', createdAtMs: 1, updatedAtMs: 1 } },
    refsByFolderId: { root: [] },
    ...overrides,
  }
}

describe('folderTitle', () => {
  it('returns 根目录 for root and for blank ids', () => {
    expect(folderTitle(doc(), 'root')).toBe('根目录')
    expect(folderTitle(doc(), '')).toBe('根目录')
    expect(folderTitle(doc(), '   ')).toBe('根目录')
  })

  it('returns 未命名文件夹 for a missing folder', () => {
    expect(folderTitle(doc(), 'nope')).toBe('未命名文件夹')
  })
})

describe('folderDeleteHelperText', () => {
  it('warns about the root folder', () => {
    expect(folderDeleteHelperText('root')).toBe('根目录是系统入口，不能删除。')
  })

  it('explains entity deletion otherwise', () => {
    expect(folderDeleteHelperText('g1')).toBe('会删除这个收藏夹本体，并把别处指向它的所有引用一并删除；开启回收站时可在回收站恢复。')
  })
})

describe('entityDeleteHelperText', () => {
  it.each([
    ['folder', '会删除这个收藏夹本体，并把别处指向它的所有引用一并删除；开启回收站时可在回收站恢复。'],
    ['note', '会删除这条笔记，并把它在收藏夹里的所有引用一并删除；开启回收站时可在回收站恢复。'],
    ['asset', '会删除这个附件，并把它在收藏夹里的所有引用一并删除；开启回收站时可恢复。'],
  ] as const)('returns the copy for kind %s', (kind, expected) => {
    expect(entityDeleteHelperText(kind)).toBe(expected)
  })
})
