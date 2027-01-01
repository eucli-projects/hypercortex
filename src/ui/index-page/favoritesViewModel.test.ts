import { describe, expect, it } from 'vitest'

import { normalizeIndexPageLayout, sanitizeAppSettingsForSave } from '../../appSettingsModel'
import { buildAssetLookup } from '../../assetLookup'
import type { NoteMeta } from '../../core'
import type { FavoriteItemRef, HyperCortexFavoritesDocV1 } from '../../favorites'
import { reorderVisibleFavoriteRefIds, resolveVisibleFavoriteItems } from './favoritesViewModel'

function makeRef(id: string, kind: FavoriteItemRef['kind'], targetId: string): FavoriteItemRef {
  return {
    id,
    folderId: 'root',
    kind,
    targetId,
    layout: { x: 0, y: 0, w: 2, h: 2 },
    createdAtMs: 1000,
    updatedAtMs: 1000,
  }
}

describe('favoritesViewModel 纯领域视图与排序模型', () => {
  it('收藏页视角归一化默认落回 grid 且幂等，落盘设置自动收敛', () => {
    expect(normalizeIndexPageLayout(undefined)).toBe('grid')
    expect(normalizeIndexPageLayout('bogus')).toBe('grid')
    expect(normalizeIndexPageLayout('list')).toBe('list')
    expect(normalizeIndexPageLayout('icon')).toBe('icon')
    expect(normalizeIndexPageLayout('grid')).toBe('grid')

    const sanitized = sanitizeAppSettingsForSave({ version: 1 })
    expect(sanitized.indexPageLayout).toBe('grid')
  })

  it('过滤缺失实体并输出完整的文件夹/笔记/附件展示模型', () => {
    const refs: FavoriteItemRef[] = [
      makeRef('r_folder', 'folder', 'f1'),
      makeRef('r_note', 'note', 'n1'),
      makeRef('r_stale', 'note', 'missing_note'),
      makeRef('r_asset', 'asset', 'a1.png'),
    ]
    const doc: HyperCortexFavoritesDocV1 = {
      version: 1,
      rootFolderId: 'root',
      folders: {
        root: { id: 'root', title: '根目录', description: '', createdAtMs: 1, updatedAtMs: 1 },
        f1: { id: 'f1', title: '精选专题', description: '日常整理', createdAtMs: 1, updatedAtMs: 1 },
      },
      refsByFolderId: {
        root: refs,
        f1: [makeRef('child1', 'note', 'n1')],
      },
    }
    const noteIndex: Record<string, NoteMeta> = {
      n1: { id: 'n1', title: '架构演进记录', description: '核心笔记', dir: 'Notes/n1', createdAtMs: 1, updatedAtMs: Date.now() },
    }
    const assetLookup = buildAssetLookup({
      'a1.png': {
        assetId: 'a1',
        relPath: 'Assets/a1.png',
        fileName: 'a1.png',
        displayName: '封面图',
        ext: 'png',
        kind: 'image',
        size: 2048,
        modifiedMs: Date.now(),
      },
    })

    const items = resolveVisibleFavoriteItems({ doc, refs, noteIndex, assetLookup })
    expect(items.map(item => item.ref.id)).toEqual(['r_folder', 'r_note', 'r_asset'])
    expect(items[0]).toMatchObject({ kind: 'folder', title: '精选专题', subtitle: '日常整理', typeLabel: '收藏夹' })
    expect(items[0].badgePrimary).toContain('1')
    expect(items[1]).toMatchObject({ kind: 'note', title: '架构演进记录', subtitle: '核心笔记', typeLabel: '笔记' })
    expect(items[2]).toMatchObject({ kind: 'asset', title: '封面图', typeLabel: '附件' })
    expect(items[2].badgePrimary).toBe('2.0 KB')
  })

  it('reorderVisibleFavoriteRefIds 精确重排可见项并在包含隐藏失效引用时保持槽位完整', () => {
    const allRefs: FavoriteItemRef[] = [
      makeRef('r1', 'folder', 'f1'),
      makeRef('r_hidden', 'note', 'gone'),
      makeRef('r2', 'note', 'n1'),
      makeRef('r3', 'asset', 'a1'),
    ]
    const visibleRefs = [allRefs[0], allRefs[2], allRefs[3]]

    // 把 r3 拖到最前面（r1 位置）：可见顺序变为 [r3, r1, r2]，隐藏槽位 r_hidden 原地保留
    expect(reorderVisibleFavoriteRefIds(allRefs, visibleRefs, 'r3', 'r1')).toEqual(['r3', 'r_hidden', 'r1', 'r2'])
    // 把 r1 拖到 r2 后
    expect(reorderVisibleFavoriteRefIds(allRefs, visibleRefs, 'r1', 'r2')).toEqual(['r2', 'r_hidden', 'r1', 'r3'])
    // 同位或非法标识返回 null
    expect(reorderVisibleFavoriteRefIds(allRefs, visibleRefs, 'r1', 'r1')).toBeNull()
    expect(reorderVisibleFavoriteRefIds(allRefs, visibleRefs, 'missing', 'r1')).toBeNull()
  })
})
