import { describe, expect, it } from 'vitest'

import { partitionFaceBarItems } from './faceBarOverflow'

describe('faceBarOverflow 跨面顶部栏平铺与自动溢出拆分', () => {
  it('空面清单返回空结果', () => {
    expect(
      partitionFaceBarItems({
        faces: [],
        activeFace: '',
        itemWidths: {},
        availableWidth: 400,
        overflowButtonWidth: 68,
        addButtonWidth: 32,
        hasAddButton: true,
        gap: 4,
      }),
    ).toEqual({ visibleFaces: [], overflowFaces: [] })
  })

  it('可用宽度充足时全部平铺展示，不生成溢出列表', () => {
    const result = partitionFaceBarItems({
      faces: ['text', 'html', 'mindmap'],
      activeFace: 'mindmap',
      itemWidths: { text: 72, html: 78, mindmap: 96 },
      availableWidth: 360,
      overflowButtonWidth: 68,
      addButtonWidth: 32,
      hasAddButton: true,
      gap: 4,
    })

    expect(result).toEqual({
      visibleFaces: ['text', 'html', 'mindmap'],
      overflowFaces: [],
    })
  })

  it('面较多且当前激活面在前段时，按可用宽度截断其余面进入溢出列表', () => {
    const faces = ['f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7', 'f8']
    const itemWidths = Object.fromEntries(faces.map(id => [id, 80]))
    // 预算：360 - 68(overflow) - 4 - 32(add) - 4 = 252 -> 可放 3 个（80*3 + 4*2 = 248 <= 252）
    const result = partitionFaceBarItems({
      faces,
      activeFace: 'f2',
      itemWidths,
      availableWidth: 360,
      overflowButtonWidth: 68,
      addButtonWidth: 32,
      hasAddButton: true,
      gap: 4,
    })

    expect(result.visibleFaces).toEqual(['f1', 'f2', 'f3'])
    expect(result.overflowFaces).toEqual(['f4', 'f5', 'f6', 'f7', 'f8'])
  })

  it('当前激活面位于末尾时，保证激活面始终留在可见平铺区且不超宽', () => {
    const faces = ['f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7', 'f8']
    const itemWidths = Object.fromEntries(faces.map(id => [id, 80]))
    // 预算 252：前 3 个能放 3 个，替换尾项以保住激活面 f8
    const result = partitionFaceBarItems({
      faces,
      activeFace: 'f8',
      itemWidths,
      availableWidth: 360,
      overflowButtonWidth: 68,
      addButtonWidth: 32,
      hasAddButton: true,
      gap: 4,
    })

    expect(result.visibleFaces).toContain('f8')
    expect(result.visibleFaces).toEqual(['f1', 'f2', 'f8'])
    expect(result.overflowFaces).toEqual(['f3', 'f4', 'f5', 'f6', 'f7'])
  })

  it('极窄窗口下至少保留当前激活面可见，其余全部收进溢出下拉', () => {
    const result = partitionFaceBarItems({
      faces: ['f1', 'f2', 'f3'],
      activeFace: 'f3',
      itemWidths: { f1: 90, f2: 90, f3: 110 },
      availableWidth: 120,
      overflowButtonWidth: 68,
      addButtonWidth: 32,
      hasAddButton: true,
      gap: 4,
    })

    expect(result.visibleFaces).toEqual(['f3'])
    expect(result.overflowFaces).toEqual(['f1', 'f2'])
  })

  it('没有可新增面时不白白预留新增按钮宽度', () => {
    // 3 个面总宽 80*3 + 4*2 = 248；若无新增按钮，252 宽度可全部平铺
    const result = partitionFaceBarItems({
      faces: ['f1', 'f2', 'f3'],
      activeFace: 'f1',
      itemWidths: { f1: 80, f2: 80, f3: 80 },
      availableWidth: 252,
      overflowButtonWidth: 68,
      addButtonWidth: 32,
      hasAddButton: false,
      gap: 4,
    })

    expect(result).toEqual({
      visibleFaces: ['f1', 'f2', 'f3'],
      overflowFaces: [],
    })
  })
})
