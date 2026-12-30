import { describe, expect, it, vi } from 'vitest'

import {
  attachMindmapGridNavigation,
  resolveMindmapGridTarget,
  type MindmapGridNavHost,
  type MindmapNavNodeLike,
} from './mindmapGridNavigation'

function makeNode(
  uid: string,
  rect: { left: number; top: number; width?: number; height?: number },
  children: MindmapNavNodeLike[] = [],
  extra?: { isRoot?: boolean; dir?: string; expand?: boolean },
): MindmapNavNodeLike {
  const expand = extra?.expand ?? true
  return {
    uid,
    isRoot: extra?.isRoot,
    dir: extra?.dir,
    left: rect.left,
    top: rect.top,
    width: rect.width ?? 120,
    height: rect.height ?? 36,
    children,
    getData: (key: string) => {
      if (key === 'uid') return uid
      if (key === 'expand') return expand
      return undefined
    },
  }
}

/**
 * 构造典型的逻辑结构图测试树（与展示导图结构一致，含稀疏第 4 层与无子节点的第 2 层叶子）：
 *
 * Root (y=300)
 * ├── B1 (y=120)
 * │   ├── C1_1 (y=60)
 * │   │   ├── L1_1_1 (y=20)
 * │   │   └── L1_1_2 (y=100)
 * │   │       ├── D1_a (y=80)
 * │   │       └── D1_b (y=120)
 * │   └── C1_2 (y=180)              <- 第 2 层叶子（第 3 层留空）
 * └── B2 (y=420)
 *     ├── C2_1 (y=360)
 *     │   └── L2_1_1 (y=360)
 *     │       └── D2_a (y=360)      <- 另一分支的第 4 层（与 D1_b 之间隔着空行）
 *     └── C2_2 (y=480)
 *         └── L2_2_1 (y=480)
 */
function buildLogicalTree() {
  const d1a = makeNode('d1a', { left: 760, top: 80 })
  const d1b = makeNode('d1b', { left: 760, top: 120 })
  const l111 = makeNode('l111', { left: 560, top: 20 })
  const l112 = makeNode('l112', { left: 560, top: 100 }, [d1a, d1b])
  const c11 = makeNode('c11', { left: 360, top: 60 }, [l111, l112])
  const c12 = makeNode('c12', { left: 360, top: 180 })
  const b1 = makeNode('b1', { left: 180, top: 120 }, [c11, c12])

  const d2a = makeNode('d2a', { left: 760, top: 360 })
  const l211 = makeNode('l211', { left: 560, top: 360 }, [d2a])
  const c21 = makeNode('c21', { left: 360, top: 360 }, [l211])
  const l221 = makeNode('l221', { left: 560, top: 480 })
  const c22 = makeNode('c22', { left: 360, top: 480 }, [l221])
  const b2 = makeNode('b2', { left: 180, top: 420 }, [c21, c22])

  const root = makeNode('root', { left: 0, top: 300 }, [b1, b2], { isRoot: true })
  return { root, b1, b2, c11, c12, l111, l112, d1a, d1b, c21, l211, d2a, c22, l221 }
}

describe('resolveMindmapGridTarget 严格方格表导航（logicalStructure）', () => {
  it('根节点上/下/左均到头静止，右移进入垂直最接近的一级分支', () => {
    const t = buildLogicalTree()
    expect(resolveMindmapGridTarget(t.root, t.root, 'Up', { layout: 'logicalStructure' })).toBeNull()
    expect(resolveMindmapGridTarget(t.root, t.root, 'Down', { layout: 'logicalStructure' })).toBeNull()
    expect(resolveMindmapGridTarget(t.root, t.root, 'Left', { layout: 'logicalStructure' })).toBeNull()
    // root 在 y=300，b2 在 y=420（距离 120）比 b1 在 y=120（距离 180）更近
    expect(resolveMindmapGridTarget(t.root, t.root, 'Right', { layout: 'logicalStructure' })).toBe(t.b2)
  })

  it('叶子节点继续向右绝对不动，绝不斜跳到其他分支的更深层节点', () => {
    const t = buildLogicalTree()
    expect(resolveMindmapGridTarget(t.root, t.l111, 'Right', { layout: 'logicalStructure' })).toBeNull()
    expect(resolveMindmapGridTarget(t.root, t.c12, 'Right', { layout: 'logicalStructure' })).toBeNull()
    expect(resolveMindmapGridTarget(t.root, t.d1a, 'Right', { layout: 'logicalStructure' })).toBeNull()
  })

  it('首尾边界上移/下移绝对不动，绝不横跳到自己的子节点或父节点', () => {
    const t = buildLogicalTree()
    expect(resolveMindmapGridTarget(t.root, t.b1, 'Up', { layout: 'logicalStructure' })).toBeNull()
    expect(resolveMindmapGridTarget(t.root, t.b2, 'Down', { layout: 'logicalStructure' })).toBeNull()
    expect(resolveMindmapGridTarget(t.root, t.c11, 'Up', { layout: 'logicalStructure' })).toBeNull()
    expect(resolveMindmapGridTarget(t.root, t.l111, 'Up', { layout: 'logicalStructure' })).toBeNull()
    expect(resolveMindmapGridTarget(t.root, t.l221, 'Down', { layout: 'logicalStructure' })).toBeNull()
  })

  it('同列紧邻单元格上下可直通且严格对称，遇到空单元格立刻停止绝不跨空乱跳', () => {
    const t = buildLogicalTree()

    // 第 2 列全部连续无空位：c11 <-> c12 <-> c21 <-> c22
    expect(resolveMindmapGridTarget(t.root, t.c11, 'Down', { layout: 'logicalStructure' })).toBe(t.c12)
    expect(resolveMindmapGridTarget(t.root, t.c12, 'Down', { layout: 'logicalStructure' })).toBe(t.c21)
    expect(resolveMindmapGridTarget(t.root, t.c21, 'Down', { layout: 'logicalStructure' })).toBe(t.c22)
    expect(resolveMindmapGridTarget(t.root, t.c22, 'Up', { layout: 'logicalStructure' })).toBe(t.c21)
    expect(resolveMindmapGridTarget(t.root, t.c21, 'Up', { layout: 'logicalStructure' })).toBe(t.c12)
    expect(resolveMindmapGridTarget(t.root, t.c12, 'Up', { layout: 'logicalStructure' })).toBe(t.c11)

    // 第 3 列：c12 无子节点，在行 3 处留空 -> l112 向下必须停住，l211 向上必须停住！
    expect(resolveMindmapGridTarget(t.root, t.l111, 'Down', { layout: 'logicalStructure' })).toBe(t.l112)
    expect(resolveMindmapGridTarget(t.root, t.l112, 'Down', { layout: 'logicalStructure' })).toBeNull()
    expect(resolveMindmapGridTarget(t.root, t.l211, 'Up', { layout: 'logicalStructure' })).toBeNull()
    // l211 下方紧邻 l221（同为第 3 列、无空行）-> 可直下且对称回上
    expect(resolveMindmapGridTarget(t.root, t.l211, 'Down', { layout: 'logicalStructure' })).toBe(t.l221)
    expect(resolveMindmapGridTarget(t.root, t.l221, 'Up', { layout: 'logicalStructure' })).toBe(t.l211)

    // 第 4 列：d1a 上方为空（l111 无第 4 层）、d1b 下方为空 -> 绝不跨行跳到 d2a！
    expect(resolveMindmapGridTarget(t.root, t.d1a, 'Up', { layout: 'logicalStructure' })).toBeNull()
    expect(resolveMindmapGridTarget(t.root, t.d1a, 'Down', { layout: 'logicalStructure' })).toBe(t.d1b)
    expect(resolveMindmapGridTarget(t.root, t.d1b, 'Down', { layout: 'logicalStructure' })).toBeNull()
    expect(resolveMindmapGridTarget(t.root, t.d2a, 'Up', { layout: 'logicalStructure' })).toBeNull()
    expect(resolveMindmapGridTarget(t.root, t.d2a, 'Down', { layout: 'logicalStructure' })).toBeNull()
  })

  it('已收起的父节点视为末端，向右不进入隐藏子节点', () => {
    const hiddenChild = makeNode('hidden', { left: 360, top: 120 })
    const collapsed = makeNode('collapsed', { left: 180, top: 120 }, [hiddenChild], { expand: false })
    const root = makeNode('root', { left: 0, top: 120 }, [collapsed], { isRoot: true })
    expect(resolveMindmapGridTarget(root, collapsed, 'Right', { layout: 'logicalStructure' })).toBeNull()
  })

  it('左移回父节点并记忆来源子节点，再右移精确回到原单元格', () => {
    const t = buildLogicalTree()
    const memory = new Map<string, string>()

    const parent = resolveMindmapGridTarget(t.root, t.d1b, 'Left', {
      layout: 'logicalStructure',
      lastChildByKey: memory,
    })
    expect(parent).toBe(t.l112)

    const backToChild = resolveMindmapGridTarget(t.root, t.l112, 'Right', {
      layout: 'logicalStructure',
      lastChildByKey: memory,
    })
    expect(backToChild).toBe(t.d1b)
  })

  it('即使 activeNodeList 持有不同对象引用但同 uid，仍按严格方格定位，根节点右移绝不跨级跳到二级节点', () => {
    const t = buildLogicalTree()
    const clonedRoot = makeNode('root', { left: 0, top: 300 }, [], { isRoot: true })
    const clonedLeaf = makeNode('l111', { left: 560, top: 20 })

    expect(resolveMindmapGridTarget(t.root, clonedRoot, 'Right', { layout: 'logicalStructure' })).toBe(t.b2)
    expect(resolveMindmapGridTarget(t.root, clonedLeaf, 'Right', { layout: 'logicalStructure' })).toBeNull()
    expect(resolveMindmapGridTarget(t.root, clonedLeaf, 'Down', { layout: 'logicalStructure' })).toBe(t.l112)
  })
})

describe('resolveMindmapGridTarget 双向思维导图（mindMap 左右两翼）', () => {
  it('左右两翼各自独立成方格表：左翼向左深入、向右回父，上下严格不跨翼乱跳', () => {
    const rLeaf = makeNode('rLeaf', { left: 560, top: 100 }, [], { dir: 'right' })
    const r1 = makeNode('r1', { left: 360, top: 100 }, [rLeaf], { dir: 'right' })
    const r2 = makeNode('r2', { left: 360, top: 220 }, [], { dir: 'right' })

    const lLeaf = makeNode('lLeaf', { left: -240, top: 100 }, [], { dir: 'left' })
    const l1 = makeNode('l1', { left: -60, top: 100 }, [lLeaf], { dir: 'left' })
    const l2 = makeNode('l2', { left: -60, top: 220 }, [], { dir: 'left' })

    const root = makeNode('root', { left: 150, top: 160 }, [r1, l1, r2, l2], { isRoot: true })

    // 根节点上下停住，左入左翼，右入右翼
    expect(resolveMindmapGridTarget(root, root, 'Up', { layout: 'mindMap' })).toBeNull()
    expect(resolveMindmapGridTarget(root, root, 'Down', { layout: 'mindMap' })).toBeNull()
    expect(resolveMindmapGridTarget(root, root, 'Right', { layout: 'mindMap' })).toBe(r1)
    expect(resolveMindmapGridTarget(root, root, 'Left', { layout: 'mindMap' })).toBe(l1)

    // 左翼：向左进子节点，叶子向左停住，向右回父节点/根节点
    expect(resolveMindmapGridTarget(root, l1, 'Left', { layout: 'mindMap' })).toBe(lLeaf)
    expect(resolveMindmapGridTarget(root, lLeaf, 'Left', { layout: 'mindMap' })).toBeNull()
    expect(resolveMindmapGridTarget(root, lLeaf, 'Right', { layout: 'mindMap' })).toBe(l1)
    expect(resolveMindmapGridTarget(root, l1, 'Right', { layout: 'mindMap' })).toBe(root)

    // 左翼内部上下不跨右翼，遇空停住
    expect(resolveMindmapGridTarget(root, l1, 'Down', { layout: 'mindMap' })).toBe(l2)
    expect(resolveMindmapGridTarget(root, l2, 'Down', { layout: 'mindMap' })).toBeNull()
    expect(resolveMindmapGridTarget(root, lLeaf, 'Down', { layout: 'mindMap' })).toBeNull()
  })
})

describe('resolveMindmapGridTarget 组织结构图与时间轴布局', () => {
  it('organizationStructure 按竖向层级、横向同列严格方格移动', () => {
    const gc1 = makeNode('gc1', { left: 100, top: 240 })
    const c1 = makeNode('c1', { left: 100, top: 120 }, [gc1])
    const c2 = makeNode('c2', { left: 280, top: 120 })
    const gc3 = makeNode('gc3', { left: 460, top: 240 })
    const c3 = makeNode('c3', { left: 460, top: 120 }, [gc3])
    const root = makeNode('root', { left: 280, top: 0 }, [c1, c2, c3], { isRoot: true })

    expect(resolveMindmapGridTarget(root, root, 'Up', { layout: 'organizationStructure' })).toBeNull()
    expect(resolveMindmapGridTarget(root, root, 'Left', { layout: 'organizationStructure' })).toBeNull()
    expect(resolveMindmapGridTarget(root, root, 'Right', { layout: 'organizationStructure' })).toBeNull()
    expect(resolveMindmapGridTarget(root, root, 'Down', { layout: 'organizationStructure' })).toBe(c2)

    expect(resolveMindmapGridTarget(root, c2, 'Left', { layout: 'organizationStructure' })).toBe(c1)
    expect(resolveMindmapGridTarget(root, c1, 'Left', { layout: 'organizationStructure' })).toBeNull()
    expect(resolveMindmapGridTarget(root, c1, 'Down', { layout: 'organizationStructure' })).toBe(gc1)
    expect(resolveMindmapGridTarget(root, gc1, 'Down', { layout: 'organizationStructure' })).toBeNull()
    // c2 无子节点在列 1 留空 -> gc1 向右必须停住，绝不跨空跳到 gc3！
    expect(resolveMindmapGridTarget(root, gc1, 'Right', { layout: 'organizationStructure' })).toBeNull()
    expect(resolveMindmapGridTarget(root, gc3, 'Left', { layout: 'organizationStructure' })).toBeNull()
    expect(resolveMindmapGridTarget(root, gc1, 'Up', { layout: 'organizationStructure' })).toBe(c1)
  })

  it('timeline 主轴横向严格步进，分支竖向严格步进且到头停住', () => {
    const s1a = makeNode('s1a', { left: 260, top: 200 })
    const s1b = makeNode('s1b', { left: 260, top: 260 })
    const m1 = makeNode('m1', { left: 200, top: 100 }, [s1a, s1b])
    const m2 = makeNode('m2', { left: 420, top: 100 })
    const root = makeNode('root', { left: 0, top: 100 }, [m1, m2], { isRoot: true })

    expect(resolveMindmapGridTarget(root, root, 'Left', { layout: 'timeline' })).toBeNull()
    expect(resolveMindmapGridTarget(root, root, 'Up', { layout: 'timeline' })).toBeNull()
    expect(resolveMindmapGridTarget(root, root, 'Down', { layout: 'timeline' })).toBeNull()
    expect(resolveMindmapGridTarget(root, root, 'Right', { layout: 'timeline' })).toBe(m1)
    expect(resolveMindmapGridTarget(root, m1, 'Right', { layout: 'timeline' })).toBe(m2)
    expect(resolveMindmapGridTarget(root, m2, 'Right', { layout: 'timeline' })).toBeNull()
    expect(resolveMindmapGridTarget(root, m2, 'Down', { layout: 'timeline' })).toBeNull()
    expect(resolveMindmapGridTarget(root, m1, 'Down', { layout: 'timeline' })).toBe(s1a)
    expect(resolveMindmapGridTarget(root, s1a, 'Down', { layout: 'timeline' })).toBe(s1b)
    expect(resolveMindmapGridTarget(root, s1b, 'Down', { layout: 'timeline' })).toBeNull()
    expect(resolveMindmapGridTarget(root, s1a, 'Up', { layout: 'timeline' })).toBe(m1)
  })
})

describe('attachMindmapGridNavigation 挂载与解绑', () => {
  it('命中有效目标时派发 GO_TARGET_NODE，到头无目标时静止不派发，detach 还原原方法', () => {
    const t = buildLogicalTree()
    const origFocus = vi.fn()
    const execCommand = vi.fn()
    const host: MindmapGridNavHost = {
      getLayout: () => 'logicalStructure',
      renderer: {
        root: t.root,
        activeNodeList: [t.l111],
      },
      keyboardNavigation: {
        focus: origFocus,
      },
      execCommand,
    }

    const nav = attachMindmapGridNavigation(host)
    expect(host.keyboardNavigation!.focus).not.toBe(origFocus)

    // 叶子向右 -> 无目标，不派发 GO_TARGET_NODE
    host.keyboardNavigation!.focus!('Right')
    expect(execCommand).not.toHaveBeenCalled()

    // 叶子向下 -> l112，派发 GO_TARGET_NODE
    host.keyboardNavigation!.focus!('Down')
    expect(execCommand).toHaveBeenCalledWith('GO_TARGET_NODE', t.l112)

    nav.detach()
    expect(host.keyboardNavigation!.focus).toBe(origFocus)
  })
})
