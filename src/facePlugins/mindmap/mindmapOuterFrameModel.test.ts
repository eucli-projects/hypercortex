import { describe, expect, it } from 'vitest'

import {
  MINDMAP_OUTER_FRAME_PRESETS,
  WORLD_OUTER_FRAME_PADDING_Y,
  collectOuterFrameGroupNodes,
  collectTreeOuterFrames,
  computeOuterFrameWorldRects,
  encodeNodeOuterFramesPatch,
  nodeHasOuterFrame,
  pickNextOuterFramePreset,
  readNodeOuterFrames,
  resolveNewOuterFrameTargets,
  type MindmapOuterFrameNodeLike,
} from './mindmapOuterFrameModel'

type TestNode = MindmapOuterFrameNodeLike & {
  uid: string
  left: number
  top: number
  width: number
  height: number
  data: Record<string, unknown>
  children: TestNode[]
  parent: TestNode | null
}

function makeNode(
  uid: string,
  rect: { left: number; top: number; width?: number; height?: number },
  opts: { isRoot?: boolean; outerFrame?: Record<string, unknown> | null; outerFrames?: Array<Record<string, unknown>> | null; expand?: boolean } = {},
): TestNode {
  const data: Record<string, unknown> = {
    uid,
    text: uid,
    expand: opts.expand ?? true,
  }
  if (opts.outerFrame !== undefined && opts.outerFrame !== null) data.outerFrame = opts.outerFrame
  if (opts.outerFrames !== undefined && opts.outerFrames !== null) data.outerFrames = opts.outerFrames
  return {
    uid,
    isRoot: opts.isRoot,
    left: rect.left,
    top: rect.top,
    width: rect.width ?? 120,
    height: rect.height ?? 28,
    data,
    children: [],
    parent: null,
    getData(key: string) {
      return data[key]
    },
  }
}

function attach(parent: TestNode, children: TestNode[]): TestNode {
  parent.children = children
  for (const c of children) c.parent = parent
  return parent
}

describe('mindmapOuterFrameModel 自由外框数据模型与兼容编解码', () => {
  it('无缝兼容旧版单对象 outerFrame，并支持单节点挂载多个 outerFrames', () => {
    const legacy = makeNode('a', { left: 0, top: 0 }, { outerFrame: { groupId: 'g1', text: '旧框' } })
    expect(nodeHasOuterFrame(legacy)).toBe(true)
    expect(readNodeOuterFrames(legacy)).toEqual([{ groupId: 'g1', text: '旧框' }])

    const multi = makeNode(
      'b',
      { left: 0, top: 0 },
      {
        outerFrame: { groupId: 'g1', text: '框1' },
        outerFrames: [
          { groupId: 'g1', text: '框1' },
          { groupId: 'g2', text: '框2' },
        ],
      },
    )
    expect(readNodeOuterFrames(multi).map(f => f.groupId)).toEqual(['g1', 'g2'])

    // 编解码：0 框清空、1 框维持轻量兼容单字段、2+ 框写入数组并保留首项兼容字段
    expect(encodeNodeOuterFramesPatch([])).toEqual({ outerFrame: null, outerFrames: null })
    expect(encodeNodeOuterFramesPatch([{ groupId: 'g1', text: '单框' }])).toEqual({
      outerFrame: { groupId: 'g1', text: '单框' },
      outerFrames: null,
    })
    expect(encodeNodeOuterFramesPatch([{ groupId: 'g1' }, { groupId: 'g2' }])).toEqual({
      outerFrame: { groupId: 'g1' },
      outerFrames: [{ groupId: 'g1' }, { groupId: 'g2' }],
    })
  })

  it('resolveNewOuterFrameTargets 保留全部已框/未框目标及跨分支节点，仅剔除根节点与被已选祖先包含的后代', () => {
    const root = makeNode('root', { left: 0, top: 100 }, { isRoot: true })
    const b1 = makeNode('b1', { left: 160, top: 40 })
    const a1 = makeNode('a1', { left: 320, top: 20 }, { outerFrame: { groupId: 'g1' } })
    const a2 = makeNode('a2', { left: 320, top: 60 }, { outerFrame: { groupId: 'g1' } })
    const b2 = makeNode('b2', { left: 160, top: 140 })
    const c1 = makeNode('c1', { left: 320, top: 120 })
    attach(b1, [a1, a2])
    attach(b2, [c1])
    attach(root, [b1, b2])

    // 跨分支选择「框内节点 a2 + 框外节点 c1」：两者都完整保留，绝不丢弃 a2 或拆分
    expect(resolveNewOuterFrameTargets([a2, c1])).toEqual([a2, c1])
    // 选了根节点 + 子节点：仅过滤根节点
    expect(resolveNewOuterFrameTargets([root, a1, c1])).toEqual([a1, c1])
    // subtree 模式下同时选父节点与子节点会归约为顶层祖先；exact 多选模式下必须精确保留用户选中的每个节点，绝不吞掉未选兄弟
    expect(resolveNewOuterFrameTargets([b1, a1, c1], { exact: false })).toEqual([b1, c1])
    expect(resolveNewOuterFrameTargets([b1, a1, c1], { exact: true })).toEqual([b1, a1, c1])
  })

  it('collectTreeOuterFrames 跨全树按 groupId 聚合外框，支持交叠、同级嵌套与跨分支外框', () => {
    const root = makeNode('root', { left: 0, top: 100 }, { isRoot: true })
    const b1 = makeNode('b1', { left: 160, top: 40 })
    const a1 = makeNode('a1', { left: 320, top: 20 }, { outerFrame: { groupId: 'g1', text: '内框' } })
    const a2 = makeNode(
      'a2',
      { left: 320, top: 60 },
      {
        outerFrame: { groupId: 'g1', text: '内框' },
        outerFrames: [
          { groupId: 'g1', text: '内框' },
          { groupId: 'g-cross', text: '跨分支框' },
        ],
      },
    )
    const b2 = makeNode('b2', { left: 160, top: 140 })
    const c1 = makeNode('c1', { left: 320, top: 120 }, { outerFrame: { groupId: 'g-cross', text: '跨分支框' } })
    attach(b1, [a1, a2])
    attach(b2, [c1])
    attach(root, [b1, b2])

    const groups = collectTreeOuterFrames(root)
    expect(groups.map(g => g.groupId)).toEqual(['g1', 'g-cross'])
    expect(groups[0].nodes).toEqual([a1, a2])
    expect(groups[1].nodes).toEqual([a2, c1])

    // collectOuterFrameGroupNodes 在跨分支与多框场景下也能查出全部关联节点
    expect(collectOuterFrameGroupNodes(a2, root, 'g-cross')).toEqual([a2, c1])
    expect(collectOuterFrameGroupNodes(a2, root, 'g1')).toEqual([a1, a2])
  })

  it('computeOuterFrameWorldRects 为同级套框自动外扩外层避免边线和标题重合，并为部分交叠框微错位且按大框在下/小框在上排序', () => {
    const root = makeNode('root', { left: 0, top: 100 }, { isRoot: true })
    const a = makeNode(
      'a',
      { left: 180, top: 60 },
      {
        outerFrames: [
          { groupId: 'inner', text: '内框' },
          { groupId: 'outer', text: '外框' },
        ],
      },
    )
    const b = makeNode(
      'b',
      { left: 180, top: 100 },
      {
        outerFrames: [
          { groupId: 'inner', text: '内框' },
          { groupId: 'outer', text: '外框' },
        ],
      },
    )
    const c = makeNode('c', { left: 180, top: 160 }, { outerFrame: { groupId: 'outer', text: '外框' } })
    attach(root, [a, b, c])

    const groups = collectTreeOuterFrames(root)
    const rects = computeOuterFrameWorldRects(groups)
    expect(rects).toHaveLength(2)

    // 渲染顺序：大框（outer）先绘制在底层，小框（inner）后绘制在顶层，点击小框不被大框遮挡
    expect(rects[0].group.groupId).toBe('outer')
    expect(rects[1].group.groupId).toBe('inner')

    const outerRect = rects[0]
    const innerRect = rects[1]
    // 外层框严格向外包住内层框（包含内层框顶部标题与左右边距），边线绝不重合
    expect(outerRect.x).toBeLessThan(innerRect.x - 4)
    expect(outerRect.x + outerRect.width).toBeGreaterThan(innerRect.x + innerRect.width + 4)
    expect(outerRect.y).toBeLessThan(innerRect.y - 25)
    expect(outerRect.y + outerRect.height).toBeGreaterThan(c.top + c.height + WORLD_OUTER_FRAME_PADDING_Y - 1)
  })

  it('部分交叠外框（如 [a,b] 与 [b,c]）左右边线自动微错位，避免两条边线贴死成一条无法分别点击', () => {
    const root = makeNode('root', { left: 0, top: 100 }, { isRoot: true })
    const a = makeNode('a', { left: 180, top: 40 }, { outerFrame: { groupId: 'f1' } })
    const b = makeNode(
      'b',
      { left: 180, top: 120 },
      { outerFrames: [{ groupId: 'f1' }, { groupId: 'f2' }] },
    )
    const c = makeNode('c', { left: 180, top: 200 }, { outerFrame: { groupId: 'f2' } })
    attach(root, [a, b, c])

    const rects = computeOuterFrameWorldRects(collectTreeOuterFrames(root))
    const r1 = rects.find(r => r.group.groupId === 'f1')!
    const r2 = rects.find(r => r.group.groupId === 'f2')!
    // 两者横坐标边界不同，肉眼与鼠标都能清晰区分两道框线
    expect(r1.x).not.toBe(r2.x)
    expect(r1.x + r1.width).not.toBe(r2.x + r2.width)
    expect(r1.y).toBeLessThan(a.top - WORLD_OUTER_FRAME_PADDING_Y + 1)
    expect(r2.y + r2.height).toBeGreaterThan(c.top + c.height + WORLD_OUTER_FRAME_PADDING_Y - 1)
  })

  it('pickNextOuterFramePreset 在存在已重叠外框时自动挑选不同配色预设，便于一眼区分多层外框', () => {
    const first = MINDMAP_OUTER_FRAME_PRESETS[0]
    const next = pickNextOuterFramePreset([first.strokeColor])
    expect(next.strokeColor).not.toBe(first.strokeColor)
    expect(pickNextOuterFramePreset([])).toEqual(first)
  })

  it('exact 多选外框仅包裹用户实际选中的节点，即使选到了某父节点或小框中的一部分，也绝不顺带吞掉未选中的子节点或整个小框', () => {
    const root = makeNode('root', { left: 0, top: 100 }, { isRoot: true })
    // 父节点 p 位于左侧，其 3 个子节点 [a1, a2, a3] 都在小框 small 内
    const p = makeNode(
      'p',
      { left: 180, top: 60, width: 120, height: 28 },
      { outerFrame: { groupId: 'exact-g', scope: 'exact' } },
    )
    const a1 = makeNode(
      'a1',
      { left: 360, top: 20, width: 120, height: 28 },
      {
        outerFrames: [
          { groupId: 'small', text: '小框' },
          { groupId: 'exact-g', scope: 'exact' },
        ],
      },
    )
    const a2 = makeNode('a2', { left: 360, top: 100, width: 120, height: 28 }, { outerFrame: { groupId: 'small', text: '小框' } })
    const a3 = makeNode('a3', { left: 360, top: 160, width: 120, height: 28 }, { outerFrame: { groupId: 'small', text: '小框' } })
    attach(p, [a1, a2, a3])
    attach(root, [p])

    const rects = computeOuterFrameWorldRects(collectTreeOuterFrames(root))
    const exactRect = rects.find(r => r.group.groupId === 'exact-g')!
    const smallRect = rects.find(r => r.group.groupId === 'small')!

    // exact-g 仅选了 [p(top=60..88), a1(top=20..48)]，底边必须停在 p.bottom 附近，绝不能拉下去吞掉 a2(100) 与 a3(160)
    expect(exactRect.y + exactRect.height).toBeLessThan(a2.top)
    expect(exactRect.y + exactRect.height).toBeLessThan(a3.top)
    // 小框 small 依然完整覆盖 [a1, a2, a3]
    expect(smallRect.y + smallRect.height).toBeGreaterThan(a3.top + a3.height)
  })
})
