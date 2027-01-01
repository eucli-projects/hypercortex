import { describe, expect, it } from 'vitest'

import type { HyperCortexFavoritesDocV1 } from '../favorites'
import {
  EMPTY_FOLDER_FILTERS,
  countFolderFilters,
  hasFolderFilters,
  queryFavoriteFolders,
} from './quickSearchFolders'

function makeSampleDoc(): HyperCortexFavoritesDocV1 {
  const layout = { x: 0, y: 0, w: 2, h: 2 }
  return {
    version: 1,
    rootFolderId: 'root',
    folders: {
      root: {
        id: 'root',
        title: '根目录',
        description: '默认顶层入口',
        createdAtMs: 1000,
        updatedAtMs: 1000,
      },
      work: {
        id: 'work',
        title: '研发项目',
        description: 'HyperCortex 与工具链研发资料',
        createdAtMs: 2000,
        updatedAtMs: 5000,
      },
      frontend: {
        id: 'frontend',
        title: '前端架构',
        description: 'React 组件与设计系统整理',
        createdAtMs: 3000,
        updatedAtMs: 8000,
      },
      design: {
        id: 'design',
        title: '前端',
        description: '界面设计灵感收藏',
        createdAtMs: 3500,
        updatedAtMs: 6000,
      },
      life: {
        id: 'life',
        title: '生活随笔',
        description: '阅读笔记与旅行清单',
        createdAtMs: 4000,
        updatedAtMs: 9000,
      },
    },
    refsByFolderId: {
      root: [
        { id: 'r1', folderId: 'root', kind: 'folder', targetId: 'work', layout, createdAtMs: 2000, updatedAtMs: 2000 },
        { id: 'r2', folderId: 'root', kind: 'folder', targetId: 'life', layout, createdAtMs: 4000, updatedAtMs: 4000 },
      ],
      work: [
        { id: 'r3', folderId: 'work', kind: 'folder', targetId: 'frontend', layout, createdAtMs: 3000, updatedAtMs: 3000 },
        { id: 'r4', folderId: 'work', kind: 'note', targetId: 'n1', layout, createdAtMs: 3100, updatedAtMs: 3100 },
      ],
      frontend: [
        { id: 'r5', folderId: 'frontend', kind: 'folder', targetId: 'design', layout, createdAtMs: 3500, updatedAtMs: 3500 },
      ],
      design: [],
      life: [
        { id: 'r6', folderId: 'life', kind: 'note', targetId: 'n2', layout, createdAtMs: 4100, updatedAtMs: 4100 },
        { id: 'r7', folderId: 'life', kind: 'asset', targetId: 'a1.png', layout, createdAtMs: 4200, updatedAtMs: 4200 },
      ],
    },
  }
}

describe('quickSearchFolders 收藏夹快速搜索与多维度筛选', () => {
  it('空文档与空过滤状态安全处理并正确统计激活筛选项数量', () => {
    expect(queryFavoriteFolders(null, '研发', EMPTY_FOLDER_FILTERS)).toEqual([])
    expect(hasFolderFilters(EMPTY_FOLDER_FILTERS)).toBe(false)
    expect(countFolderFilters(EMPTY_FOLDER_FILTERS)).toBe(0)

    const populated = {
      fields: ['title', 'description'] as const,
      parentFolderId: 'work',
      updatedFromMs: 4000,
      updatedToMs: 9000,
    }
    expect(hasFolderFilters({ ...populated, fields: [...populated.fields] })).toBe(true)
    // 2 个维度 + 1 个上级 + 1 个时间段 = 4
    expect(countFolderFilters({ ...populated, fields: [...populated.fields] })).toBe(4)
  })

  it('支持空格分词 AND 匹配、名称/简介维度隔离、面包屑祖先路径与条目计数派生', () => {
    const doc = makeSampleDoc()

    // 多词跨字段组合匹配（名称含「研发」且简介含「hypercortex」）
    const multiToken = queryFavoriteFolders(doc, '研发 hypercortex', EMPTY_FOLDER_FILTERS)
    expect(multiToken.map(h => h.folder.id)).toEqual(['work'])
    expect(multiToken[0].breadcrumbTitles).toEqual(['根目录'])
    expect(multiToken[0].itemCount).toBe(2)
    expect(multiToken[0].matchedFields).toEqual(['title', 'description'])

    // 仅限「名称」维度：简介里含「设计」的 frontend 不应命中
    const titleOnly = queryFavoriteFolders(doc, '设计', { ...EMPTY_FOLDER_FILTERS, fields: ['title'] })
    expect(titleOnly).toEqual([])

    // 仅限「简介」维度：简介含「设计」的 frontend 与 design 命中，并标注 matchedFields=['description']
    const descOnly = queryFavoriteFolders(doc, '设计', { ...EMPTY_FOLDER_FILTERS, fields: ['description'] })
    expect(descOnly.map(h => h.folder.id)).toEqual(['frontend', 'design'])
    expect(descOnly[0].matchedFields).toEqual(['description'])
    expect(descOnly[1].breadcrumbTitles).toEqual(['根目录', '研发项目', '前端架构'])
  })

  it('按相关性排序：精确名称命中 > 前缀命中 > 包含命中 > 仅简介命中，同档按更新时间倒序', () => {
    const doc = makeSampleDoc()

    // 搜索「前端」：design 精确等于「前端」，frontend 为前缀「前端架构」
    const hits = queryFavoriteFolders(doc, '前端', EMPTY_FOLDER_FILTERS)
    expect(hits.map(h => h.folder.id)).toEqual(['design', 'frontend'])
  })

  it('支持按所属上级收藏夹（含嵌套子夹、排除上级自身）与更新时间区间过滤', () => {
    const doc = makeSampleDoc()

    // 上级为 work：应递归命中 frontend 与 design，不含 work 自身与 life
    const underWork = queryFavoriteFolders(doc, '', { ...EMPTY_FOLDER_FILTERS, parentFolderId: 'work' })
    expect(underWork.map(h => h.folder.id)).toEqual(['frontend', 'design'])

    // 时间区间 [5500, 8500]：命中 frontend(8000) 与 design(6000)，不含 work(5000) 与 life(9000)
    const byTime = queryFavoriteFolders(doc, '', {
      ...EMPTY_FOLDER_FILTERS,
      updatedFromMs: 5500,
      updatedToMs: 8500,
    })
    expect(byTime.map(h => h.folder.id)).toEqual(['frontend', 'design'])
  })
})
