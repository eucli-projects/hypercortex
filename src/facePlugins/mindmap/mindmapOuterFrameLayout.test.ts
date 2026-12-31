import { describe, expect, it, vi } from 'vitest'

import {
  WORLD_OUTER_FRAME_PADDING_X,
  WORLD_OUTER_FRAME_PADDING_Y,
  applyOuterFrameLayoutSpacing,
  attachOuterFrameLayoutHook,
  estimateOuterFrameTitleHeight,
  type OuterFrameLayoutNodeLike,
} from './mindmapOuterFrameLayout'

type TestNode = OuterFrameLayoutNodeLike & {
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
  opts: { outerFrame?: Record<string, unknown> | null; dir?: 'left' | 'right'; expand?: boolean } = {},
): TestNode {
  const data: Record<string, unknown> = {
    uid,
    expand: opts.expand ?? true,
  }
  if (opts.outerFrame) data.outerFrame = opts.outerFrame
  const node: TestNode = {
    uid,
    left: rect.left,
    top: rect.top,
    width: rect.width ?? 120,
    height: rect.height ?? 28,
    dir: opts.dir,
    data,
    children: [],
    parent: null,
    getData(key: string) {
      return data[key]
    },
    hasCustomPosition: () => false,
  }
  return node
}

function attachChildren(parent: TestNode, children: TestNode[]): TestNode {
  parent.children = children
  for (const child of children) child.parent = parent
  return parent
}

describe('mindmapOuterFrameLayout 外框防重叠排版计算', () => {
  it('不含外框的整棵导图树保持 0px 零偏移，不改变原始布局', () => {
    const root = makeNode('root', { left: 0, top: 100 })
    const a = makeNode('a', { left: 180, top: 80 })
    const b = makeNode('b', { left: 180, top: 112 })
    attachChildren(root, [a, b])

    const changed = applyOuterFrameLayoutSpacing(root, { layout: 'logicalStructure' })
    expect(changed).toBe(false)
    expect(a.top).toBe(80)
    expect(b.top).toBe(112)
  })

  it('带外框与标题的末位子节点自动推开上方同级与下方相邻分支（堂兄弟节点），彻底消除截图中的上下重叠', () => {
    // 复现用户截图结构：
    // branch -> parentA -> [c0, c1, c2(外框+标题)]
    //        -> parentB -> [d0, d1]
    const root = makeNode('root', { left: 0, top: 100 })
    const branch = makeNode('branch', { left: 180, top: 100 })
    const parentA = makeNode('parentA', { left: 360, top: 64 })
    const c0 = makeNode('c0', { left: 540, top: 30 })
    const c1 = makeNode('c1', { left: 540, top: 62 }) // 与 c2 仅距 4px
    const c2 = makeNode('c2', { left: 540, top: 94 }, { outerFrame: { groupId: 'g1', text: '123123123123' } })
    attachChildren(parentA, [c0, c1, c2])

    const parentB = makeNode('parentB', { left: 360, top: 142 })
    const d0 = makeNode('d0', { left: 540, top: 126 }) // 紧贴 c2 下方仅 4px
    const d1 = makeNode('d1', { left: 540, top: 158 })
    attachChildren(parentB, [d0, d1])

    // 第三个连续无外框分支 parentC：当 parentB 被外框顺推下移时，parentC 必须同步下移避免与 parentB 相撞
    const parentC = makeNode('parentC', { left: 360, top: 206 })
    const e0 = makeNode('e0', { left: 540, top: 190 })
    const e1 = makeNode('e1', { left: 540, top: 222 })
    attachChildren(parentC, [e0, e1])

    attachChildren(branch, [parentA, parentB, parentC])
    attachChildren(root, [branch])

    const changed = applyOuterFrameLayoutSpacing(root, { layout: 'logicalStructure' })
    expect(changed).toBe(true)

    const titleH = estimateOuterFrameTitleHeight({ text: '123123123123' })
    const frameTop = c2.top - WORLD_OUTER_FRAME_PADDING_Y - 2
    const titleTop = frameTop - titleH
    const frameBottom = c2.top + c2.height + WORLD_OUTER_FRAME_PADDING_Y + 2

    // 1. 外框标题顶部严格低于上方同级 c1 底部（有清晰呼吸间距，绝不压字）
    expect(titleTop).toBeGreaterThanOrEqual(c1.top + c1.height + 6)
    // 2. 外框底边框严格高于下方堂兄弟 d0 顶部（绝不穿透下一分支的节点与选框）
    expect(d0.top).toBeGreaterThanOrEqual(frameBottom + 6)
    // 3. parentB 跟随子树整体下移，相对 d0/d1 保持原有垂直居中关系
    expect(d1.top - d0.top).toBe(32)
    // 4. 后续无外框分支 parentC（e0/e1）同样同步下移，与 d1 保持原间距绝不碰撞
    expect(e0.top).toBeGreaterThanOrEqual(d1.top + d1.height + 4)
    expect(e1.top - e0.top).toBe(32)
  })

  it('多节点共享同一外框时，组内同级紧凑保持，组外上下邻居均留足外框与标题安全距离', () => {
    const root = makeNode('root', { left: 0, top: 100 })
    const before = makeNode('before', { left: 180, top: 20 })
    const f1 = makeNode('f1', { left: 180, top: 52 }, { outerFrame: { groupId: 'g-multi', text: '分组标题' } })
    const f2 = makeNode('f2', { left: 180, top: 84 }, { outerFrame: { groupId: 'g-multi', text: '分组标题' } })
    const after = makeNode('after', { left: 180, top: 116 })
    attachChildren(root, [before, f1, f2, after])

    applyOuterFrameLayoutSpacing(root, { layout: 'logicalStructure' })

    // 组内 f1 与 f2 维持原 32px 间距不被拆散
    expect(f2.top - f1.top).toBe(32)
    const titleH = estimateOuterFrameTitleHeight({ text: '分组标题' })
    const groupTop = f1.top - WORLD_OUTER_FRAME_PADDING_Y - 2 - titleH
    const groupBottom = f2.top + f2.height + WORLD_OUTER_FRAME_PADDING_Y + 2
    expect(groupTop).toBeGreaterThanOrEqual(before.top + before.height + 6)
    expect(after.top).toBeGreaterThanOrEqual(groupBottom + 6)
  })

  it('多行外框标题按实际行数动态扩展顶部留白', () => {
    const oneLineH = estimateOuterFrameTitleHeight({ text: '单行标题' })
    const twoLineH = estimateOuterFrameTitleHeight({ text: '第一行\n第二行' })
    expect(twoLineH).toBeGreaterThan(oneLineH + 10)

    const root = makeNode('root', { left: 0, top: 100 })
    const upper = makeNode('upper', { left: 180, top: 40 })
    const framed = makeNode('framed', { left: 180, top: 72 }, { outerFrame: { groupId: 'g-ml', text: '第一行\n第二行' } })
    attachChildren(root, [upper, framed])

    applyOuterFrameLayoutSpacing(root, { layout: 'logicalStructure' })
    const titleTop = framed.top - WORLD_OUTER_FRAME_PADDING_Y - 2 - twoLineH
    expect(titleTop).toBeGreaterThanOrEqual(upper.top + upper.height + 6)
  })

  it('思维导图左右平衡布局（mindMap）左右两侧分支独立排布，左侧外框不扰动右侧分支', () => {
    const root = makeNode('root', { left: 400, top: 200 })
    const r0 = makeNode('r0', { left: 600, top: 160 }, { dir: 'right' })
    const r1 = makeNode('r1', { left: 600, top: 220 }, { dir: 'right' })
    const l0 = makeNode('l0', { left: 180, top: 180 }, { dir: 'left' })
    const l1 = makeNode('l1', { left: 180, top: 212 }, { dir: 'left', outerFrame: { groupId: 'g-left', text: '左侧组' } })
    attachChildren(root, [r0, r1, l0, l1])

    applyOuterFrameLayoutSpacing(root, { layout: 'mindMap' })
    // 右侧保持原样
    expect(r0.top).toBe(160)
    expect(r1.top).toBe(220)
    // 左侧避开外框与标题
    const titleH = estimateOuterFrameTitleHeight({ text: '左侧组' })
    expect(l1.top - WORLD_OUTER_FRAME_PADDING_Y - 2 - titleH).toBeGreaterThanOrEqual(l0.top + l0.height + 6)
  })

  it('组织结构图（organizationStructure）横向排布同级节点时为外框左右与顶部标题留足间距', () => {
    const root = makeNode('root', { left: 200, top: 40, width: 120, height: 32 })
    const c0 = makeNode('c0', { left: 60, top: 110, width: 100, height: 28 })
    const c1 = makeNode('c1', { left: 170, top: 110, width: 100, height: 28 }, { outerFrame: { groupId: 'g-org', text: '组织组' } })
    const c2 = makeNode('c2', { left: 280, top: 110, width: 100, height: 28 })
    attachChildren(root, [c0, c1, c2])

    applyOuterFrameLayoutSpacing(root, { layout: 'organizationStructure' })

    const frameLeft = c1.left - WORLD_OUTER_FRAME_PADDING_X - 2
    const frameRight = c1.left + c1.width + WORLD_OUTER_FRAME_PADDING_X + 2
    expect(frameLeft).toBeGreaterThanOrEqual(c0.left + c0.width + 6)
    expect(c2.left).toBeGreaterThanOrEqual(frameRight + 6)
    const titleH = estimateOuterFrameTitleHeight({ text: '组织组' })
    expect(c1.top - WORLD_OUTER_FRAME_PADDING_Y - 2 - titleH).toBeGreaterThanOrEqual(root.top + root.height + 6)
  })

  it('attachOuterFrameLayoutHook 在 doLayout 回调前自动执行外框防重叠，切换布局后自动续挂并在卸载后完整还原', () => {
    const root = makeNode('root', { left: 0, top: 100 })
    const upper = makeNode('upper', { left: 180, top: 40 })
    const framed = makeNode('framed', { left: 180, top: 72 }, { outerFrame: { groupId: 'g1', text: '组' } })
    attachChildren(root, [upper, framed])

    const makeLayout = () => ({
      doLayout: vi.fn((cb: (r: OuterFrameLayoutNodeLike) => void) => {
        cb(root)
      }),
    })
    let currentLayout = makeLayout()
    const renderer: any = {
      layout: currentLayout,
      setLayout: vi.fn(() => {
        currentLayout = makeLayout()
        renderer.layout = currentLayout
      }),
    }
    const mind = {
      opt: { layout: 'logicalStructure' },
      renderer,
    }

    const origSetLayout = renderer.setLayout
    const origDoLayout1 = currentLayout.doLayout
    const detach = attachOuterFrameLayoutHook(mind)

    const cb = vi.fn()
    renderer.layout.doLayout(cb)
    expect(cb).toHaveBeenCalledWith(root)
    const titleH = estimateOuterFrameTitleHeight({ text: '组' })
    expect(framed.top - WORLD_OUTER_FRAME_PADDING_Y - 2 - titleH).toBeGreaterThanOrEqual(upper.top + upper.height + 6)

    // 切换布局后新 layout 实例依然受外框防重叠钩子保护
    upper.top = 40
    framed.top = 72
    renderer.setLayout()
    const origDoLayout2 = currentLayout.doLayout
    expect(origDoLayout2).not.toBe(origDoLayout1)
    renderer.layout.doLayout(cb)
    expect(framed.top - WORLD_OUTER_FRAME_PADDING_Y - 2 - titleH).toBeGreaterThanOrEqual(upper.top + upper.height + 6)

    // 卸载还原
    detach()
    expect(renderer.setLayout).toBe(origSetLayout)
  })

  it('同级套框与部分交叠外框（[a,b] + [b,c]）自动在各自顶部与底部留出标题与边线空间', () => {
    const root = makeNode('root', { left: 0, top: 100 })
    const a = makeNode('a', { left: 180, top: 40 }, { outerFrame: { groupId: 'f1', text: '框一' } })
    const b = makeNode('b', { left: 180, top: 72 })
    b.data.outerFrame = { groupId: 'f1', text: '框一' }
    b.data.outerFrames = [
      { groupId: 'f1', text: '框一' },
      { groupId: 'f2', text: '框二' },
    ]
    const c = makeNode('c', { left: 180, top: 104 }, { outerFrame: { groupId: 'f2', text: '框二' } })
    attachChildren(root, [a, b, c])

    const changed = applyOuterFrameLayoutSpacing(root, { layout: 'logicalStructure' })
    expect(changed).toBe(true)

    const titleH = estimateOuterFrameTitleHeight({ text: '框二' })
    // 框二的顶部边框 + 标题（在 b 上方）不压到 a
    expect(b.top - WORLD_OUTER_FRAME_PADDING_Y - 2 - titleH).toBeGreaterThanOrEqual(a.top + a.height + 4)
    // 框一的底边框（在 b 下方）不压到 c
    expect(c.top).toBeGreaterThanOrEqual(b.top + b.height + WORLD_OUTER_FRAME_PADDING_Y + 2 + 4)
  })
})
