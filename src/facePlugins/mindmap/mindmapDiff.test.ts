import { describe, expect, it } from 'vitest'

import { serializeMindmap, type MindmapNode } from './mindmapContent'
import { computeMindmapDiff } from './mindmapDiff'

function map(root: MindmapNode): string {
  return serializeMindmap(root)
}

describe('computeMindmapDiff 思维导图结构差分引擎', () => {
  it('内容一致时标记 hasChanges=false 且所有节点为 unchanged', () => {
    const content = map({
      data: { text: '架构总览', uid: 'root' },
      children: [{ data: { text: '插件协议', uid: 'c1' }, children: [] }],
    })
    const result = computeMindmapDiff(content, content)
    expect(result.valid).toBe(true)
    expect(result.hasChanges).toBe(false)
    expect(result.addedCount).toBe(0)
    expect(result.removedCount).toBe(0)
    expect(result.modifiedCount).toBe(0)
    expect(result.mergedRoot?.data?.text).toBe('架构总览')
    expect(result.mergedRoot?.children?.[0]?.data?.text).toBe('插件协议')
  })

  it('按 uid 精准识别新增（绿）、删除（红+删除线）与修改（方案 A 暖黄单节点 旧文 → 新文）', () => {
    const before = map({
      data: { text: '产品路线图', uid: 'root' },
      children: [
        {
          data: { text: '第一阶段', uid: 'u1', expand: false },
          children: [
            { data: { text: '旧三栏冲突窗', uid: 'u1_1' }, children: [] },
            { data: { text: '文本差异视图', uid: 'u1_2' }, children: [] },
          ],
        },
        {
          data: { text: '待淘汰方案', uid: 'u2' },
          children: [{ data: { text: '淘汰子分支', uid: 'u2_1' }, children: [] }],
        },
      ],
    })

    const after = map({
      data: { text: '产品路线图', uid: 'root' },
      children: [
        {
          data: { text: '第一阶段', uid: 'u1', expand: false },
          children: [
            { data: { text: '文本与源码差异底座', uid: 'u1_2' }, children: [] },
            {
              data: { text: '导图视觉差分', uid: 'u1_3' },
              children: [{ data: { text: '节点三色高亮', uid: 'u1_3_1' }, children: [] }],
            },
          ],
        },
      ],
    })

    const result = computeMindmapDiff(before, after)
    expect(result.valid).toBe(true)
    expect(result.hasChanges).toBe(true)
    // 新增: u1_3 + u1_3_1 = 2；删除: u1_1 + u2 + u2_1 = 3；修改: u1_2 = 1
    expect(result.addedCount).toBe(2)
    expect(result.removedCount).toBe(3)
    expect(result.modifiedCount).toBe(1)

    const merged = result.mergedRoot!
    expect(merged.data?.expand).toBe(true)

    const phase1 = merged.children![0]
    // 即使原本折叠，含变更的祖先分支也会自动展开
    expect(phase1.data?.expand).toBe(true)
    expect(phase1.data?.text).toBe('第一阶段')

    // 子节点应保留删除的 u1_1、修改的 u1_2、新增的 u1_3
    const phase1Children = phase1.children!
    expect(phase1Children).toHaveLength(3)

    // 被删节点：红色 + 删除线 + 「- 」前缀
    const removedChild = phase1Children[0]
    expect(removedChild.data?.text).toBe('- 旧三栏冲突窗')
    expect(removedChild.data?.textDecoration).toBe('line-through')
    expect(removedChild.data?.fillColor).toBe('#fce8e6')
    expect(removedChild.data?.borderColor).toBe('#dc2626')

    // 修改节点（方案 A）：暖黄单节点展示「旧文 → 新文」
    const modifiedChild = phase1Children[1]
    expect(modifiedChild.data?.text).toBe('文本差异视图 → 文本与源码差异底座')
    expect(modifiedChild.data?.fillColor).toBe('#fef3c7')
    expect(modifiedChild.data?.borderColor).toBe('#d97706')

    // 新增节点及其子树：绿色 + 「+ 」前缀
    const addedChild = phase1Children[2]
    expect(addedChild.data?.text).toBe('+ 导图视觉差分')
    expect(addedChild.data?.fillColor).toBe('#e6f4ea')
    expect(addedChild.data?.borderColor).toBe('#16a34a')
    expect(addedChild.children?.[0]?.data?.text).toBe('+ 节点三色高亮')
    expect(addedChild.children?.[0]?.data?.fillColor).toBe('#e6f4ea')

    // 被删除的一级节点及其子树完整挂载在原位置
    const removedBranch = merged.children![1]
    expect(removedBranch.data?.text).toBe('- 待淘汰方案')
    expect(removedBranch.data?.textDecoration).toBe('line-through')
    expect(removedBranch.children?.[0]?.data?.text).toBe('- 淘汰子分支')
    expect(removedBranch.children?.[0]?.data?.textDecoration).toBe('line-through')
  })

  it('同位置不同 uid 的删旧建新不会被误合并为修改；无 uid 的外部 AI 编辑能识别单节点修改', () => {
    // 两侧均有不同 uid：应识别为删除 + 新增
    const withUidBefore = map({
      data: { text: '根', uid: 'r' },
      children: [{ data: { text: '买牛奶', uid: 'a' }, children: [] }],
    })
    const withUidAfter = map({
      data: { text: '根', uid: 'r' },
      children: [{ data: { text: '写周报', uid: 'b' }, children: [] }],
    })
    const uidDiff = computeMindmapDiff(withUidBefore, withUidAfter)
    expect(uidDiff.removedCount).toBe(1)
    expect(uidDiff.addedCount).toBe(1)
    expect(uidDiff.modifiedCount).toBe(0)
    expect(uidDiff.mergedRoot?.children?.map(c => c.data?.text)).toEqual(['- 买牛奶', '+ 写周报'])

    // 无 uid 的外部 JSON 修改（固定锚点之间 1 对 1 槽位文案变化）：识别为方案 A 修改
    const noUidBefore = map({
      data: { text: '旧中心主题' },
      children: [
        { data: { text: '旧文案' }, children: [] },
        { data: { text: '稳定锚点' }, children: [] },
      ],
    })
    const noUidAfter = map({
      data: { text: '新中心主题' },
      children: [
        { data: { text: '新文案' }, children: [] },
        { data: { text: '稳定锚点' }, children: [] },
      ],
    })
    const aiDiff = computeMindmapDiff(noUidBefore, noUidAfter)
    expect(aiDiff.modifiedCount).toBe(2)
    expect(aiDiff.addedCount).toBe(0)
    expect(aiDiff.removedCount).toBe(0)
    expect(aiDiff.mergedRoot?.data?.text).toBe('旧中心主题 → 新中心主题')
    expect(aiDiff.mergedRoot?.children?.[0]?.data?.text).toBe('旧文案 → 新文案')
  })

  it('空基线时全部标记为新增；非法 JSON 标记 valid=false', () => {
    const after = map({
      data: { text: '首版主题' },
      children: [{ data: { text: '分支一' }, children: [] }],
    })
    const initial = computeMindmapDiff('', after)
    expect(initial.valid).toBe(true)
    expect(initial.addedCount).toBe(2)
    expect(initial.mergedRoot?.data?.text).toBe('+ 首版主题')
    expect(initial.mergedRoot?.children?.[0]?.data?.text).toBe('+ 分支一')

    const broken = computeMindmapDiff('not-json', after)
    expect(broken.valid).toBe(false)
  })
})
