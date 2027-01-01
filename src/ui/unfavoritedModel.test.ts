import { describe, expect, it } from 'vitest'

import type { NoteMeta } from '../core'
import type { HyperCortexFavoritesDocV1 } from '../favorites'
import { DEFAULT_PAGE_DISPLAY_MODES, isModalCapablePageId, normalizePageDisplayModes } from '../pageDisplay'
import {
  collectUnfavoritedItems,
  filterUnfavoritedAssets,
  filterUnfavoritedFolders,
  filterUnfavoritedNotes,
} from './unfavoritedModel'

function makeNote(id: string, title: string, updatedAtMs: number, description = ''): NoteMeta {
  return { id, title, description, dir: `Notes/${id}`, createdAtMs: updatedAtMs - 100, updatedAtMs }
}

function makeFixture() {
  const layout = { x: 0, y: 0, w: 2, h: 2 }
  const notes: NoteMeta[] = [
    makeNote('n-fav', '已收藏笔记', 5000, '在精选夹里'),
    makeNote('n-unfav-1', '未收藏笔记甲', 8000, '包含设计草案'),
    makeNote('n-unfav-2', '未收藏笔记乙', 6000, '日常待整理'),
    makeNote('draft_temp-1', '内存中未落盘草稿', 9999),
  ]

  const assetIndex: Record<string, any> = {
    'a-fav.png': {
      assetId: 'a-fav',
      ext: 'png',
      relPath: 'Assets/images/a-fav.png',
      kind: 'image',
      displayName: '已收藏配图',
      size: 1024,
      updatedAtMs: 5000,
    },
    'a-legacy.pdf': {
      assetId: 'a-legacy',
      ext: 'pdf',
      relPath: 'Assets/docs/a-legacy.pdf',
      kind: 'document',
      displayName: '旧版裸ID已收藏文档',
      size: 2048,
      updatedAtMs: 4000,
    },
    'a-unfav-1.mp4': {
      assetId: 'a-unfav-1',
      ext: 'mp4',
      relPath: 'Assets/videos/a-unfav-1.mp4',
      kind: 'video',
      displayName: '未收藏演示视频',
      remark: '录制片段',
      tags: ['演示'],
      size: 4096,
      updatedAtMs: 9000,
    },
    'a-unfav-2.png': {
      assetId: 'a-unfav-2',
      ext: 'png',
      relPath: 'Assets/images/a-unfav-2.png',
      kind: 'image',
      sourceName: 'screenshot.png',
      size: 512,
      updatedAtMs: 7000,
    },
  }

  const favoritesDoc: HyperCortexFavoritesDocV1 = {
    version: 1,
    rootFolderId: 'root',
    folders: {
      root: { id: 'root', title: '根目录', description: '', createdAtMs: 1000, updatedAtMs: 1000 },
      featured: { id: 'featured', title: '精选', description: '挂在根目录', createdAtMs: 2000, updatedAtMs: 5000 },
      orphan1: { id: 'orphan1', title: '游离夹甲', description: '待归档资料', createdAtMs: 3000, updatedAtMs: 8000 },
      orphanChild: { id: 'orphanChild', title: '游离夹内部子夹', description: '已被游离夹甲收藏', createdAtMs: 3500, updatedAtMs: 8500 },
      orphan2: { id: 'orphan2', title: '游离夹乙', description: '空夹', createdAtMs: 4000, updatedAtMs: 6000 },
    },
    refsByFolderId: {
      root: [
        { id: 'r1', folderId: 'root', kind: 'folder', targetId: 'featured', layout, createdAtMs: 2000, updatedAtMs: 2000 },
      ],
      featured: [
        { id: 'r2', folderId: 'featured', kind: 'note', targetId: 'n-fav', layout, createdAtMs: 2100, updatedAtMs: 2100 },
        { id: 'r3', folderId: 'featured', kind: 'asset', targetId: 'a-fav.png', layout, createdAtMs: 2200, updatedAtMs: 2200 },
        { id: 'r4', folderId: 'featured', kind: 'asset', targetId: 'a-legacy', layout, createdAtMs: 2300, updatedAtMs: 2300 },
      ],
      orphan1: [
        { id: 'r5', folderId: 'orphan1', kind: 'folder', targetId: 'orphanChild', layout, createdAtMs: 3500, updatedAtMs: 3500 },
      ],
      orphanChild: [],
      orphan2: [],
      // 悬空无效收藏夹桶里的旧引用不应把真实条目误判为已收藏
      'deleted-ghost-folder': [
        { id: 'r99', folderId: 'deleted-ghost-folder', kind: 'note', targetId: 'n-unfav-1', layout, createdAtMs: 1000, updatedAtMs: 1000 },
      ],
    },
  }

  return { notes, assetIndex, favoritesDoc }
}

describe('unfavoritedModel 未收藏实体派生态与页面显示模式契约', () => {
  it('未收藏页面接入页面显示模式体系，默认以模态窗打开，且兼容读取不含该键的旧设置', () => {
    expect(isModalCapablePageId('unfavorited')).toBe(true)
    expect(DEFAULT_PAGE_DISPLAY_MODES.unfavorited).toBe('modal')

    const fromLegacy = normalizePageDisplayModes({ index: 'page' })
    expect(fromLegacy.index).toBe('page')
    expect(fromLegacy.unfavorited).toBe('modal')

    const explicitPage = normalizePageDisplayModes({ unfavorited: 'page' })
    expect(explicitPage.unfavorited).toBe('page')
  })

  it('精准筛出未被任何有效收藏夹引用的笔记、附件与非根收藏夹，按更新时间倒序排列并排除草稿与根目录', () => {
    const { notes, assetIndex, favoritesDoc } = makeFixture()

    expect(collectUnfavoritedItems({ notes, assetIndex, favoritesDoc: null })).toEqual({
      notes: [],
      assets: [],
      folders: [],
    })

    const snap = collectUnfavoritedItems({ notes, assetIndex, favoritesDoc })

    // 笔记：排除已收藏 n-fav 与草稿 draft:temp-1；无视悬空已删收藏夹的脏引用
    expect(snap.notes.map(n => n.id)).toEqual(['n-unfav-1', 'n-unfav-2'])

    // 附件：排除按键匹配的 a-fav.png 与按旧裸 assetId 匹配的 a-legacy.pdf
    expect(snap.assets.map(a => `${a.assetId}.${a.ext}`)).toEqual(['a-unfav-1.mp4', 'a-unfav-2.png'])

    // 收藏夹：排除 root 根目录、被 root 收藏的 featured、以及被 orphan1 收藏的 orphanChild
    expect(snap.folders.map(f => f.folder.id)).toEqual(['orphan1', 'orphan2'])
    expect(snap.folders[0].itemCount).toBe(1)
    expect(snap.folders[1].itemCount).toBe(0)
  })

  it('三类条目均支持空格分词实时搜索过滤', () => {
    const { notes, assetIndex, favoritesDoc } = makeFixture()
    const snap = collectUnfavoritedItems({ notes, assetIndex, favoritesDoc })

    expect(filterUnfavoritedNotes(snap.notes, {}, '未收藏 草案').map(n => n.id)).toEqual(['n-unfav-1'])
    expect(filterUnfavoritedAssets(snap.assets, '视频 演示').map(a => a.assetId)).toEqual(['a-unfav-1'])
    expect(filterUnfavoritedFolders(snap.folders, '游离 资料').map(f => f.folder.id)).toEqual(['orphan1'])
  })
})
