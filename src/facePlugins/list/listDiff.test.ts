import { describe, expect, it } from 'vitest'

import { serializeListDocument, type ListDocumentV1 } from './listDocument'
import { computeListDiff } from './listDiff'

function doc(items: ListDocumentV1['items']): string {
  return serializeListDocument({ version: 1, items })
}

describe('computeListDiff 纯结构差异引擎', () => {
  it('内容完全一致时返回 hasChanges=false 且所有条目为 unchanged', () => {
    const content = doc([
      {
        id: 'li_1',
        text: '需求梳理',
        tone: 'sage',
        children: [{ id: 'lc_1', text: '明确边界条件', tone: 'none' }],
      },
    ])
    const result = computeListDiff(content, content)
    expect(result.valid).toBe(true)
    expect(result.hasChanges).toBe(false)
    expect(result.addedCount).toBe(0)
    expect(result.removedCount).toBe(0)
    expect(result.modifiedCount).toBe(0)
    expect(result.items).toHaveLength(1)
    expect(result.items[0].status).toBe('unchanged')
    expect(result.items[0].children[0].status).toBe('unchanged')
  })

  it('精准识别一级条目的新增、删除、内部文案修改以及二级子项增删改', () => {
    const before = doc([
      {
        id: 'li_1',
        text: '核心架构方案',
        tone: 'none',
        children: [
          { id: 'lc_1', text: '公共差分底座', tone: 'none' },
          { id: 'lc_2', text: '废弃的旧冲突三栏弹窗', tone: 'clay' },
          { id: 'lc_3', text: '列表面按行对比', tone: 'none' },
        ],
      },
      {
        id: 'li_2',
        text: '需要移除的临时条目',
        tone: 'none',
        children: [{ id: 'lc_4', text: '被连带删除的子项', tone: 'none' }],
      },
      {
        id: 'li_3',
        text: '视觉走查清单',
        tone: 'none',
        children: [],
      },
    ])

    const after = doc([
      {
        id: 'li_1',
        text: '核心架构方案（插件化升级）',
        tone: 'sage',
        children: [
          { id: 'lc_1', text: '公共差分底座', tone: 'none' },
          { id: 'lc_3', text: '列表面结构化对比与内嵌代码 Diff', tone: 'none' },
          { id: 'lc_5', text: '思维导图节点级色彩标注', tone: 'butter' },
        ],
      },
      {
        id: 'li_3',
        text: '视觉走查清单',
        tone: 'none',
        children: [],
      },
      {
        id: 'li_4',
        text: '新增验收用例',
        tone: 'clay',
        children: [{ id: 'lc_6', text: '端到端实机截图确认', tone: 'none' }],
      },
    ])

    const result = computeListDiff(before, after)
    expect(result.valid).toBe(true)
    expect(result.hasChanges).toBe(true)

    // 一级条目应按自然阅读序排列：li_1（改） -> li_2（删） -> li_3（未变） -> li_4（增）
    expect(result.items.map(item => [item.status, item.afterText || item.beforeText])).toEqual([
      ['modified', '核心架构方案（插件化升级）'],
      ['removed', '需要移除的临时条目'],
      ['unchanged', '视觉走查清单'],
      ['added', '新增验收用例'],
    ])

    const first = result.items[0]
    expect(first.textChanged).toBe(true)
    expect(first.beforeText).toBe('核心架构方案')
    expect(first.afterText).toBe('核心架构方案（插件化升级）')
    expect(first.toneChanged).toBe(true)
    expect(first.beforeTone).toBe('none')
    expect(first.afterTone).toBe('sage')
    expect(first.hasChildChanges).toBe(true)

    expect(first.children.map(child => [child.status, child.afterText || child.beforeText])).toEqual([
      ['unchanged', '公共差分底座'],
      ['removed', '废弃的旧冲突三栏弹窗'],
      ['modified', '列表面结构化对比与内嵌代码 Diff'],
      ['added', '思维导图节点级色彩标注'],
    ])
    expect(first.children[2].textChanged).toBe(true)
    expect(first.children[2].beforeText).toBe('列表面按行对比')

    // 被删除的一级条目下所有子项均为 removed
    expect(result.items[1].children.map(c => c.status)).toEqual(['removed'])
    // 新增的一级条目下所有子项均为 added
    expect(result.items[3].children.map(c => c.status)).toEqual(['added'])

    // 统计计数：新增 3（li_4 + lc_5 + lc_6）、删除 3（li_2 + lc_2 + lc_4）、修改 2（li_1 + lc_3）
    expect(result.addedCount).toBe(3)
    expect(result.removedCount).toBe(3)
    expect(result.modifiedCount).toBe(2)
  })

  it('父条目正文未变但子项变化时，父条目保持 unchanged 并标记 hasChildChanges=true', () => {
    const before = doc([
      {
        id: 'li_1',
        text: '测试矩阵',
        tone: 'none',
        children: [{ id: 'lc_1', text: '单测覆盖', tone: 'none' }],
      },
    ])
    const after = doc([
      {
        id: 'li_1',
        text: '测试矩阵',
        tone: 'none',
        children: [
          { id: 'lc_1', text: '单测覆盖', tone: 'none' },
          { id: 'lc_2', text: '集成测试覆盖', tone: 'none' },
        ],
      },
    ])
    const result = computeListDiff(before, after)
    expect(result.hasChanges).toBe(true)
    expect(result.items[0].status).toBe('unchanged')
    expect(result.items[0].hasChildChanges).toBe(true)
    expect(result.addedCount).toBe(1)
    expect(result.modifiedCount).toBe(0)
  })

  it('外部 AI 改写并重置条目 id 时仍能按文案与相似度精准对齐，不误把无关增删合并', () => {
    const before = doc([
      { id: 'old_1', text: '保持不变的首行', tone: 'none', children: [] },
      { id: 'old_2', text: '实现列表面结构对比引擎', tone: 'none', children: [] },
      { id: 'old_3', text: '去超市买牛奶和面包', tone: 'none', children: [] },
    ])
    const after = doc([
      { id: 'new_1', text: '保持不变的首行', tone: 'none', children: [] },
      { id: 'new_2', text: '实现列表面结构对比引擎并支持内嵌代码 Diff', tone: 'none', children: [] },
      { id: 'new_3', text: '整理季度发布节奏', tone: 'none', children: [] },
    ])
    const result = computeListDiff(before, after)
    expect(result.items.map(i => i.status)).toEqual(['unchanged', 'modified', 'removed', 'added'])
    expect(result.items[1].beforeText).toBe('实现列表面结构对比引擎')
    expect(result.items[1].afterText).toBe('实现列表面结构对比引擎并支持内嵌代码 Diff')
  })

  it('空基线（首个版本或新增面）时将全部条目识别为新增；非法 JSON 标记 valid=false', () => {
    const after = doc([
      { id: 'li_1', text: '第一项', tone: 'none', children: [{ id: 'lc_1', text: '子项一', tone: 'none' }] },
    ])
    const initial = computeListDiff('', after)
    expect(initial.valid).toBe(true)
    expect(initial.hasChanges).toBe(true)
    expect(initial.addedCount).toBe(2)
    expect(initial.removedCount).toBe(0)

    const invalid = computeListDiff('{not json', after)
    expect(invalid.valid).toBe(false)
  })
})
