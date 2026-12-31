import { describe, expect, it } from 'vitest'
import type { AssetEntry } from '../assetTypes'
import { buildAssetLookup } from '../assetLookup'
import type { NoteMeta } from '../core'
import { getRefsByFolderId, type FavoriteFolder, type FavoriteItemRef, type HyperCortexFavoritesDocV1 } from '../favorites'
import {
  batchFavoriteRefs,
  batchMoveRefs,
  clearMultiSelectSelection,
  createMultiSelectState,
  enterMultiSelect,
  exitMultiSelect,
  formatBatchDeleteEntitiesToast,
  formatBatchFavoriteToast,
  formatBatchMoveToast,
  isFolderBlockedForAllBatchItems,
  resolveBatchEntityTargets,
  resolveMultiSelectContextMenu,
  resolveSelectedRefs,
  summarizeBatchEntities,
  summarizeBatchRefKinds,
  toggleMultiSelectRef,
  toggleSelectAllRefs,
} from './favoritesBatchActions'

function folder(id: string, title: string): FavoriteFolder {
  return { id, title, description: '', createdAtMs: 1, updatedAtMs: 1 }
}

function makeRef(id: string, folderId: string, kind: FavoriteItemRef['kind'], targetId: string): FavoriteItemRef {
  return { id, folderId, kind, targetId, layout: { x: 0, y: 0, w: 2, h: 2 }, createdAtMs: 1, updatedAtMs: 1 }
}

function makeNote(id: string, title: string): NoteMeta {
  return {
    id,
    dir: `notes/${id}`,
    title,
    description: '',
    createdAtMs: 1,
    updatedAtMs: 1,
  }
}

function makeAsset(assetId: string, ext: string, displayName: string): AssetEntry {
  return {
    assetId,
    ext,
    kind: 'image',
    mime: 'image/png',
    size: 100,
    fileName: `${displayName}.${ext}`,
    displayName,
    relPath: `assets/${assetId}.${ext}`,
    createdAtMs: 1,
    updatedAtMs: 1,
    modifiedMs: 1,
  }
}

// root
// ├─ fA (文件夹A) -> fA1 (子夹A1)
// ├─ fB (文件夹B) -> note-1 (已收藏)
// ├─ fC (文件夹C)
// ├─ note-1 (笔记1)
// ├─ note-2 (笔记2)
// └─ asset-1.png (图片1)
function fixtureDoc(): HyperCortexFavoritesDocV1 {
  return {
    version: 1,
    rootFolderId: 'root',
    folders: {
      root: folder('root', ''),
      fA: folder('fA', '文件夹A'),
      fA1: folder('fA1', '子夹A1'),
      fB: folder('fB', '文件夹B'),
      fC: folder('fC', '文件夹C'),
    },
    refsByFolderId: {
      root: [
        makeRef('r-fA', 'root', 'folder', 'fA'),
        makeRef('r-fB', 'root', 'folder', 'fB'),
        makeRef('r-fC', 'root', 'folder', 'fC'),
        makeRef('r-n1', 'root', 'note', 'note-1'),
        makeRef('r-n2', 'root', 'note', 'note-2'),
        makeRef('r-a1', 'root', 'asset', 'asset-1.png'),
      ],
      fA: [makeRef('r-fA1', 'fA', 'folder', 'fA1')],
      fA1: [],
      fB: [makeRef('r-b-n1', 'fB', 'note', 'note-1')],
      fC: [],
    },
  }
}

describe('favoritesBatchActions 多选状态与派生调和', () => {
  it('默认关闭多选；进入与退出多选正确重置状态', () => {
    const initial = createMultiSelectState()
    expect(initial.active).toBe(false)
    expect(initial.selectedRefIds).toEqual([])

    const entered = enterMultiSelect('root')
    expect(entered).toEqual({ active: true, folderId: 'root', selectedRefIds: [], anchorRefId: null })

    const exited = exitMultiSelect()
    expect(exited.active).toBe(false)
    expect(exited.selectedRefIds).toEqual([])
  })

  it('resolveSelectedRefs 自动剔除已失效引用，且切目录后自动归零避免误删不可见条目', () => {
    const doc = fixtureDoc()
    const rootRefs = getRefsByFolderId(doc, 'root')
    const state = {
      active: true,
      folderId: 'root',
      selectedRefIds: ['r-fA', 'r-deleted', 'r-n1'],
      anchorRefId: 'r-n1',
    }

    expect(resolveSelectedRefs(state, 'root', rootRefs).map(r => r.id)).toEqual(['r-fA', 'r-n1'])
    expect(resolveSelectedRefs(state, 'fA', getRefsByFolderId(doc, 'fA'))).toEqual([])
    expect(resolveSelectedRefs({ ...state, active: false }, 'root', rootRefs)).toEqual([])
  })

  it('支持单选切换、Shift 连续区间勾选与全选/取消全选', () => {
    const doc = fixtureDoc()
    const rootRefs = getRefsByFolderId(doc, 'root')

    let state = enterMultiSelect('root')
    state = toggleMultiSelectRef(state, 'root', rootRefs, 'r-fB')
    expect(state.selectedRefIds).toEqual(['r-fB'])
    expect(state.anchorRefId).toBe('r-fB')

    // Shift+点击向后连选 [r-fB .. r-n2]
    state = toggleMultiSelectRef(state, 'root', rootRefs, 'r-n2', { shiftKey: true })
    expect(state.selectedRefIds).toEqual(['r-fB', 'r-fC', 'r-n1', 'r-n2'])

    // 取消勾选其中一项
    state = toggleMultiSelectRef(state, 'root', rootRefs, 'r-fC')
    expect(state.selectedRefIds).toEqual(['r-fB', 'r-n1', 'r-n2'])

    // 反向 Shift+点击：以最近一次锚点 r-fC 到 r-fA 连选
    state = toggleMultiSelectRef(state, 'root', rootRefs, 'r-fA', { shiftKey: true })
    expect(state.selectedRefIds).toEqual(['r-fA', 'r-fB', 'r-fC', 'r-n1', 'r-n2'])

    // 全选 -> 取消全选
    state = toggleSelectAllRefs(state, 'root', rootRefs)
    expect(state.selectedRefIds).toEqual(rootRefs.map(r => r.id))
    state = toggleSelectAllRefs(state, 'root', rootRefs)
    expect(state.selectedRefIds).toEqual([])

    // clearMultiSelectSelection 保持多选模式开启，仅清空选中
    state = toggleMultiSelectRef(state, 'root', rootRefs, 'r-n1')
    state = clearMultiSelectSelection(state, 'root')
    expect(state.active).toBe(true)
    expect(state.selectedRefIds).toEqual([])
  })

  it('右键多选条目：右键已勾选条目保留整组批量操作；右键未勾选条目改为选中该项保证所见即所得', () => {
    const doc = fixtureDoc()
    const rootRefs = getRefsByFolderId(doc, 'root')

    let state = enterMultiSelect('root')
    state = toggleMultiSelectRef(state, 'root', rootRefs, 'r-fA')
    state = toggleMultiSelectRef(state, 'root', rootRefs, 'r-n1')
    state = toggleMultiSelectRef(state, 'root', rootRefs, 'r-a1')

    // 右键已勾选中的 r-n1：保留全部 3 项
    const onChecked = resolveMultiSelectContextMenu(state, 'root', rootRefs, 'r-n1')
    expect(onChecked.nextState).toBe(state)
    expect(onChecked.targetRefs.map(r => r.id)).toEqual(['r-fA', 'r-n1', 'r-a1'])

    // 右键未勾选的 r-n2：选中收敛为仅 [r-n2]，菜单目标同步为 [r-n2]
    const onUnchecked = resolveMultiSelectContextMenu(state, 'root', rootRefs, 'r-n2')
    expect(onUnchecked.nextState.selectedRefIds).toEqual(['r-n2'])
    expect(onUnchecked.targetRefs.map(r => r.id)).toEqual(['r-n2'])
  })
})

describe('favoritesBatchActions 批量收藏与批量移动', () => {
  it('batchFavoriteRefs 批量复制混合条目到多个目标，正确统计已存在与循环跳过', () => {
    const doc = fixtureDoc()
    const selected = [
      makeRef('r-fA', 'root', 'folder', 'fA'),
      makeRef('r-n1', 'root', 'note', 'note-1'),
      makeRef('r-a1', 'root', 'asset', 'asset-1.png'),
    ]

    // 目标包含 fA1（对 fA 形成循环，但对 note-1、asset-1.png 合法）与 fB（note-1 已存在）
    const result = batchFavoriteRefs(doc, selected, ['fA1', 'fB', 'fB'])
    expect(result.addedCount).toBe(4) // fA1: note-1, asset-1.png；fB: fA, asset-1.png
    expect(result.skippedExistingCount).toBe(1) // fB: note-1
    expect(result.skippedCycleCount).toBe(1) // fA1: fA

    expect(getRefsByFolderId(result.doc, 'fA1').map(r => `${r.kind}:${r.targetId}`)).toEqual([
      'note:note-1',
      'asset:asset-1.png',
    ])
    expect(getRefsByFolderId(result.doc, 'fB').map(r => `${r.kind}:${r.targetId}`)).toEqual([
      'note:note-1',
      'folder:fA',
      'asset:asset-1.png',
    ])
    // 源目录（root）引用保持不动
    expect(getRefsByFolderId(result.doc, 'root')).toHaveLength(6)
    expect(formatBatchFavoriteToast(result)).toContain('已收藏 4 条引用')
  })

  it('batchFavoriteRefs 全部被循环拦截时返回原文档引用且提示清晰', () => {
    const doc = fixtureDoc()
    const result = batchFavoriteRefs(doc, [makeRef('r-fA', 'root', 'folder', 'fA')], ['fA', 'fA1'])
    expect(result.doc).toBe(doc)
    expect(result.addedCount).toBe(0)
    expect(result.skippedCycleCount).toBe(2)
    expect(formatBatchFavoriteToast(result)).toContain('循环引用')
  })

  it('batchMoveRefs 批量移动多个条目并在部分自环/循环失败时安全保留失败项', () => {
    const doc = fixtureDoc()
    // 同时移动 fA、fB、note-2 到 fB：fA 与 note-2 应成功移入 fB 并从 root 移除，fB 无法移入自身应安全留在 root
    const result = batchMoveRefs(doc, ['r-fA', 'r-fB', 'r-n2'], ['fB'])
    expect(result.movedRefCount).toBe(2)
    expect(result.skippedRefCount).toBe(1)

    expect(getRefsByFolderId(result.doc, 'root').map(r => r.id)).toEqual(['r-fB', 'r-fC', 'r-n1', 'r-a1'])
    expect(getRefsByFolderId(result.doc, 'fB').map(r => `${r.kind}:${r.targetId}`)).toEqual([
      'note:note-1',
      'folder:fA',
      'note:note-2',
    ])
    expect(formatBatchMoveToast(result)).toContain('已移动 2 项')
    expect(formatBatchMoveToast(result)).toContain('1 项')
  })

  it('batchMoveRefs 移动已在目标存在的条目时仍正确从源目录移除且不重复写入', () => {
    const doc = fixtureDoc()
    const result = batchMoveRefs(doc, ['r-n1', 'r-a1'], ['fB'])
    expect(result.movedRefCount).toBe(2)
    expect(result.skippedRefCount).toBe(0)
    expect(getRefsByFolderId(result.doc, 'root').some(r => r.id === 'r-n1' || r.id === 'r-a1')).toBe(false)
    expect(getRefsByFolderId(result.doc, 'fB').filter(r => r.targetId === 'note-1')).toHaveLength(1)
    expect(getRefsByFolderId(result.doc, 'fB').some(r => r.targetId === 'asset-1.png')).toBe(true)
    expect(formatBatchMoveToast(result)).toBe('已移动 2 项')
  })

  it('isFolderBlockedForAllBatchItems 仅当所有待操作项都会形成循环时才禁用目标收藏夹', () => {
    const doc = fixtureDoc()
    // 只有 fA 时，fA 与子夹 fA1 全部循环拦截
    expect(isFolderBlockedForAllBatchItems(doc, 'fA', [{ kind: 'folder', targetId: 'fA' }])).toBe(true)
    expect(isFolderBlockedForAllBatchItems(doc, 'fA1', [{ kind: 'folder', targetId: 'fA' }])).toBe(true)
    expect(isFolderBlockedForAllBatchItems(doc, 'fB', [{ kind: 'folder', targetId: 'fA' }])).toBe(false)

    // 混合 fA 与 note-1 时，note-1 仍可合法进入 fA1，故不整体禁用
    expect(
      isFolderBlockedForAllBatchItems(doc, 'fA1', [
        { kind: 'folder', targetId: 'fA' },
        { kind: 'note', targetId: 'note-1' },
      ]),
    ).toBe(false)
  })
})

describe('favoritesBatchActions 批量实体解析与文案汇总', () => {
  it('resolveBatchEntityTargets 准确归类三类实体、去重并隔离已丢失引用与根目录', () => {
    const doc = fixtureDoc()
    const noteIndex = {
      'note-1': makeNote('note-1', '笔记1'),
    }
    const asset1 = makeAsset('asset-1', 'png', '图片1')
    const assetLookup = buildAssetLookup({ 'asset-1.png': asset1 })

    const targets = resolveBatchEntityTargets(
      doc,
      [
        makeRef('r-root', 'root', 'folder', 'root'),
        makeRef('r-fA', 'root', 'folder', 'fA'),
        makeRef('r-fA-dup', 'fB', 'folder', 'fA'),
        makeRef('r-n1', 'root', 'note', 'note-1'),
        makeRef('r-n-missing', 'root', 'note', 'note-missing'),
        makeRef('r-a1', 'root', 'asset', 'asset-1.png'),
      ],
      noteIndex,
      assetLookup,
    )

    expect(targets.folders.map(f => f.folderId)).toEqual(['fA'])
    expect(targets.notes.map(n => n.note.id)).toEqual(['note-1'])
    expect(targets.assets.map(a => a.asset.assetId)).toEqual(['asset-1'])
    expect(targets.staleRefIds).toEqual(['r-n-missing'])
    expect(targets.totalEntityCount).toBe(3)
    expect(summarizeBatchEntities(targets)).toBe('1 个收藏夹、1 条笔记、1 个附件')
    expect(summarizeBatchRefKinds(getRefsByFolderId(doc, 'root'))).toBe('3 个收藏夹、2 条笔记、1 个附件')
    expect(formatBatchDeleteEntitiesToast({ deletedCount: 3, failedCount: 0, trashEnabled: true })).toBe(
      '已将 3 个对象移入回收站并清除其收藏引用',
    )
    expect(formatBatchDeleteEntitiesToast({ deletedCount: 2, failedCount: 1, trashEnabled: false })).toBe(
      '已永久删除 2 个对象，1 个失败',
    )
  })
})
