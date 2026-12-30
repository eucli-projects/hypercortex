import { describe, expect, it, vi } from 'vitest'

import {
  attachMindmapSmoothPan,
  computeMindmapCenterPanTarget,
  computeMindmapComfortPanTarget,
  stepCriticallyDampedSpring,
  type MindmapSmoothPanHost,
  type MindmapSmoothPanNodeLike,
} from './mindmapSmoothPan'

function createFrameClock() {
  let nowMs = 1000
  let nextId = 1
  const queue = new Map<number, FrameRequestCallback>()
  return {
    now: () => nowMs,
    scheduleFrame: (cb: FrameRequestCallback) => {
      const id = nextId++
      queue.set(id, cb)
      return id
    },
    cancelFrame: (id: number) => {
      queue.delete(id)
    },
    pendingCount: () => queue.size,
    step(dtMs: number) {
      nowMs += dtMs
      const batch = Array.from(queue.entries())
      queue.clear()
      for (const [, cb] of batch) cb(nowMs)
    },
  }
}

function makeFakeNode(
  uid: string,
  bounds: { left: number; top: number; width: number; height: number },
  options?: { isRoot?: boolean },
) {
  const data: Record<string, unknown> = { uid, isActive: false }
  const node: MindmapSmoothPanNodeLike & {
    activeCalls: number
    data: Record<string, unknown>
  } = {
    uid,
    isRoot: options?.isRoot,
    left: bounds.left,
    top: bounds.top,
    width: bounds.width,
    height: bounds.height,
    activeCalls: 0,
    data,
    getData: (key: string) => data[key],
    active: vi.fn(() => {
      node.activeCalls += 1
      data.isActive = true
    }),
  }
  return node
}

function makeFakePanHost(config?: {
  width?: number
  height?: number
  scale?: number
  x?: number
  y?: number
  readonly?: boolean
  nodes?: Array<ReturnType<typeof makeFakeNode>>
}) {
  const handlers = new Map<string, Array<(...args: any[]) => void>>()
  const commands = new Map<string, Array<(...args: any[]) => void>>()
  const root =
    config?.nodes?.[0] ?? makeFakeNode('root', { left: 340, top: 280, width: 120, height: 40 }, { isRoot: true })
  const allNodes = config?.nodes ?? [root]
  const nodeByUid = new Map(allNodes.map(n => [n.uid, n]))

  const view = {
    scale: config?.scale ?? 1,
    x: config?.x ?? 0,
    y: config?.y ?? 0,
    sx: config?.x ?? 0,
    sy: config?.y ?? 0,
    transform: vi.fn(),
    emitEvent: vi.fn(),
    setScale: vi.fn((next: number) => {
      view.scale = next
    }),
    getTransformData: vi.fn(() => ({
      transform: { scaleX: view.scale, scaleY: view.scale, translateX: view.x, translateY: view.y },
      state: { scale: view.scale, x: view.x, y: view.y, sx: view.sx, sy: view.sy },
    })),
  }

  const renderer: NonNullable<MindmapSmoothPanHost['renderer']> & {
    activeNodeList: MindmapSmoothPanNodeLike[]
  } = {
    root,
    activeNodeList: [],
    findNodeByUid: vi.fn((uid: string) => nodeByUid.get(uid) ?? null),
    expandToNodeUid: vi.fn((_uid: string, cb?: () => void) => {
      cb?.()
    }),
    clearActiveNodeList: vi.fn(() => {
      for (const item of renderer.activeNodeList) {
        const fake = nodeByUid.get(String(item.getData?.('uid') ?? item.uid ?? ''))
        if (fake) fake.data.isActive = false
      }
      renderer.activeNodeList = []
    }),
    addNodeToActiveList: vi.fn((node: MindmapSmoothPanNodeLike) => {
      const fake = nodeByUid.get(String(node.getData?.('uid') ?? node.uid ?? ''))
      if (fake) fake.data.isActive = true
      if (!renderer.activeNodeList.includes(node)) renderer.activeNodeList.push(node)
    }),
    emitNodeActiveEvent: vi.fn(),
    goTargetNode: vi.fn(),
    moveNodeToCenter: vi.fn(),
    setRootNodeCenter: vi.fn(function (this: any) {
      this.moveNodeToCenter?.(this.root)
    }),
  }

  const originalGoTargetNode = renderer.goTargetNode!
  const originalMoveNodeToCenter = renderer.moveNodeToCenter!
  const originalSetRootNodeCenter = renderer.setRootNodeCenter!

  commands.set('GO_TARGET_NODE', [originalGoTargetNode])

  const mind: MindmapSmoothPanHost = {
    width: config?.width ?? 1000,
    height: config?.height ?? 600,
    opt: { readonly: config?.readonly ?? false, resetScaleOnMoveNodeToCenter: false },
    view,
    renderer,
    command: {
      add: vi.fn((name: string, fn: (...args: any[]) => void) => {
        const list = commands.get(name) ?? []
        list.push(fn)
        commands.set(name, list)
      }),
      remove: vi.fn((name: string, fn?: (...args: any[]) => void) => {
        if (!fn) {
          commands.delete(name)
          return
        }
        const list = commands.get(name) ?? []
        commands.set(
          name,
          list.filter(item => item !== fn),
        )
      }),
    },
    execCommand: vi.fn((name: string, ...args: any[]) => {
      for (const fn of commands.get(name) ?? []) fn(...args)
    }),
    on: vi.fn((event: string, handler: (...args: any[]) => void) => {
      const list = handlers.get(event) ?? []
      list.push(handler)
      handlers.set(event, list)
    }),
    off: vi.fn((event: string, handler: (...args: any[]) => void) => {
      const list = handlers.get(event) ?? []
      handlers.set(
        event,
        list.filter(item => item !== handler),
      )
    }),
  }

  const emit = (event: string, ...args: unknown[]) => {
    for (const fn of handlers.get(event) ?? []) fn(...args)
  }

  return {
    mind,
    view,
    renderer,
    root,
    emit,
    commands,
    originalGoTargetNode,
    originalMoveNodeToCenter,
    originalSetRootNodeCenter,
  }
}

describe('computeMindmapComfortPanTarget 舒适区边缘跟随计算', () => {
  it('节点完整位于舒适区内时返回 null，视角保持静止', () => {
    const target = computeMindmapComfortPanTarget(
      { canvasWidth: 1000, canvasHeight: 600, scale: 1, x: 0, y: 0 },
      { left: 400, top: 250, width: 140, height: 44 },
    )
    expect(target).toBeNull()
  })

  it('节点仅触碰右侧舒适边界时，只沿水平方向平滑拉回，垂直方向零漂移', () => {
    // canvas 1000×600: 默认水平舒适边距 160px -> 右边界 840px
    const target = computeMindmapComfortPanTarget(
      { canvasWidth: 1000, canvasHeight: 600, scale: 1, x: 0, y: 0 },
      { left: 820, top: 260, width: 140, height: 40 },
    )
    expect(target).not.toBeNull()
    expect(target!.x).toBeCloseTo(840 - 960, 5)
    expect(target!.y).toBe(0)
  })

  it('节点同时超出顶部与左侧边界时，按当前缩放倍数换算并拉回舒适区', () => {
    // canvas 1000×600: padX = 160, padTop = max(72, 600*0.16=96) = 96
    // scale = 1.5, view=(20, 10) -> screenLeft = -50*1.5 + 20 = -55, screenTop = -20*1.5 + 10 = -20
    const target = computeMindmapComfortPanTarget(
      { canvasWidth: 1000, canvasHeight: 600, scale: 1.5, x: 20, y: 10 },
      { left: -50, top: -20, width: 100, height: 40 },
    )
    expect(target).not.toBeNull()
    expect(target!.x).toBeCloseTo(20 + (160 - -55), 5)
    expect(target!.y).toBeCloseTo(10 + (96 - -20), 5)
  })

  it('超宽节点大于舒适区宽度时自动水平居中，避免左右来回拉扯', () => {
    const target = computeMindmapComfortPanTarget(
      { canvasWidth: 800, canvasHeight: 600, scale: 1, x: 0, y: 0 },
      { left: 100, top: 260, width: 700, height: 40 },
    )
    expect(target).not.toBeNull()
    // 节点中心 450 -> 画布中心 400 -> dx = -50
    expect(target!.x).toBeCloseTo(-50, 5)
    expect(target!.y).toBe(0)
  })
})

describe('computeMindmapCenterPanTarget 居中目标计算', () => {
  it('按当前缩放倍率计算节点精确居中坐标，已在中心时返回 null', () => {
    const target = computeMindmapCenterPanTarget(
      { canvasWidth: 1000, canvasHeight: 600, scale: 1.5, x: 0, y: 0 },
      { left: 100, top: 80, width: 120, height: 40 },
    )
    expect(target).toEqual({
      x: 500 - 160 * 1.5,
      y: 300 - 100 * 1.5,
    })

    const alreadyCentered = computeMindmapCenterPanTarget(
      { canvasWidth: 1000, canvasHeight: 600, scale: 1.5, x: target!.x, y: target!.y },
      { left: 100, top: 80, width: 120, height: 40 },
    )
    expect(alreadyCentered).toBeNull()
  })
})

describe('stepCriticallyDampedSpring 临界阻尼弹簧解析积分', () => {
  it('从静止出发单调收敛至目标，全程零过冲且步长拆分结果精确一致', () => {
    let pos = 0
    let vel = 0
    const target = 300
    for (let i = 0; i < 40; i++) {
      const next = stepCriticallyDampedSpring(pos, target, vel, 16)
      expect(next.value).toBeGreaterThanOrEqual(pos)
      expect(next.value).toBeLessThanOrEqual(target + 1e-6)
      pos = next.value
      vel = next.velocity
    }
    expect(pos).toBeCloseTo(target, 1)

    // 帧率无关性：两次 16ms 积分应与一次 32ms 解析积分严格相等
    const twoStepsA = stepCriticallyDampedSpring(0, 240, 0, 16)
    const twoStepsB = stepCriticallyDampedSpring(twoStepsA.value, 240, twoStepsA.velocity, 16)
    const oneStep = stepCriticallyDampedSpring(0, 240, 0, 32)
    expect(twoStepsB.value).toBeCloseTo(oneStep.value, 8)
    expect(twoStepsB.velocity).toBeCloseTo(oneStep.velocity, 8)
  })
})

describe('attachMindmapSmoothPan 方向键平滑跟随与只读态导航', () => {
  it('目标节点已在舒适区内时，GO_TARGET_NODE 仅选中节点不移动视角', () => {
    const clock = createFrameClock()
    const root = makeFakeNode('root', { left: 420, top: 270, width: 120, height: 40 }, { isRoot: true })
    const nearChild = makeFakeNode('near', { left: 600, top: 270, width: 120, height: 40 })
    const { mind, view } = makeFakePanHost({ nodes: [root, nearChild] })
    const onSettled = vi.fn()

    const pan = attachMindmapSmoothPan(mind, {
      scheduleFrame: clock.scheduleFrame,
      cancelFrame: clock.cancelFrame,
      now: clock.now,
      onSettled,
    })

    mind.execCommand?.('GO_TARGET_NODE', nearChild)
    expect(nearChild.active).toHaveBeenCalledTimes(1)
    expect(pan.isAnimating()).toBe(false)
    expect(clock.pendingCount()).toBe(0)
    expect(view.x).toBe(0)
    expect(view.y).toBe(0)
    expect(view.emitEvent).not.toHaveBeenCalled()
    expect(onSettled).not.toHaveBeenCalled()

    pan.detach()
  })

  it('目标节点超出舒适区时，多帧平滑滑动到位并同步 (sx, sy)，收敛后仅触发一次 onSettled', () => {
    const clock = createFrameClock()
    const root = makeFakeNode('root', { left: 420, top: 270, width: 120, height: 40 }, { isRoot: true })
    const farRight = makeFakeNode('far', { left: 1120, top: 270, width: 160, height: 40 })
    const { mind, view } = makeFakePanHost({ nodes: [root, farRight] })
    const onSettled = vi.fn()
    const onBeforeStart = vi.fn()

    const pan = attachMindmapSmoothPan(mind, {
      scheduleFrame: clock.scheduleFrame,
      cancelFrame: clock.cancelFrame,
      now: clock.now,
      onBeforeStart,
      onSettled,
    })

    mind.execCommand?.('GO_TARGET_NODE', farRight)
    expect(onBeforeStart).toHaveBeenCalledTimes(1)
    expect(pan.isAnimating()).toBe(true)
    expect(view.x).toBe(0) // 尚未瞬移

    const traceX: number[] = []
    for (let i = 0; i < 60 && clock.pendingCount() > 0; i++) {
      clock.step(16)
      traceX.push(view.x)
    }

    // 目标为 840 - (1120 + 160) = -440
    expect(traceX.length).toBeGreaterThanOrEqual(8)
    expect(traceX[0]).toBeLessThan(0)
    expect(traceX[0]).toBeGreaterThan(-440)
    for (let i = 1; i < traceX.length; i++) {
      expect(traceX[i]).toBeLessThanOrEqual(traceX[i - 1] + 1e-6)
      expect(traceX[i]).toBeGreaterThanOrEqual(-440 - 1e-6)
    }
    expect(view.x).toBeCloseTo(-440, 2)
    expect(view.sx).toBeCloseTo(-440, 2)
    expect(view.y).toBe(0)
    expect(pan.isAnimating()).toBe(false)
    expect(onSettled).toHaveBeenCalledTimes(1)
    expect(view.emitEvent).toHaveBeenCalledWith('translate')

    pan.detach()
  })

  it('动画进行中连续快速切节点时无缝重定目标，不复位不卡顿且仅在最终静止时触发 onSettled', () => {
    const clock = createFrameClock()
    const root = makeFakeNode('root', { left: 420, top: 270, width: 120, height: 40 }, { isRoot: true })
    const hop1 = makeFakeNode('hop1', { left: 1000, top: 270, width: 140, height: 40 })
    const hop2 = makeFakeNode('hop2', { left: 1320, top: 270, width: 140, height: 40 })
    const { mind, view } = makeFakePanHost({ nodes: [root, hop1, hop2] })
    const onSettled = vi.fn()

    const pan = attachMindmapSmoothPan(mind, {
      scheduleFrame: clock.scheduleFrame,
      cancelFrame: clock.cancelFrame,
      now: clock.now,
      onSettled,
    })

    mind.execCommand?.('GO_TARGET_NODE', hop1)
    clock.step(16)
    clock.step(16)
    const midX = view.x
    expect(midX).toBeLessThan(0)
    expect(onSettled).not.toHaveBeenCalled()

    // 动画半程再次向右跳转
    mind.execCommand?.('GO_TARGET_NODE', hop2)
    clock.step(16)
    expect(view.x).toBeLessThan(midX)

    for (let i = 0; i < 80 && clock.pendingCount() > 0; i++) {
      clock.step(16)
    }

    // 最终落在 hop2 的舒适区右边界：840 - (1320 + 140) = -620
    expect(view.x).toBeCloseTo(-620, 2)
    expect(onSettled).toHaveBeenCalledTimes(1)

    pan.detach()
  })

  it('动画半程退回已在舒适区内的节点时立即停稳，不继续把画布拖离焦点', () => {
    const clock = createFrameClock()
    const root = makeFakeNode('root', { left: 420, top: 270, width: 120, height: 40 }, { isRoot: true })
    const farRight = makeFakeNode('far', { left: 1120, top: 270, width: 160, height: 40 })
    const { mind, view } = makeFakePanHost({ nodes: [root, farRight] })
    const onSettled = vi.fn()

    const pan = attachMindmapSmoothPan(mind, {
      scheduleFrame: clock.scheduleFrame,
      cancelFrame: clock.cancelFrame,
      now: clock.now,
      onSettled,
    })

    mind.execCommand?.('GO_TARGET_NODE', farRight)
    clock.step(16)
    const stoppedAtX = view.x
    // 此时 root 仍在舒适区内，立即切回 root
    mind.execCommand?.('GO_TARGET_NODE', root)
    expect(pan.isAnimating()).toBe(false)
    expect(clock.pendingCount()).toBe(0)
    expect(view.x).toBe(stoppedAtX)
    expect(onSettled).not.toHaveBeenCalled()

    pan.detach()
  })

  it('setRootNodeCenter 平滑将根节点滑回画布正中，且手动 mousedown / drag 立即接管中止动画', () => {
    const clock = createFrameClock()
    const root = makeFakeNode('root', { left: 440, top: 280, width: 120, height: 40 }, { isRoot: true })
    const { mind, view, renderer, emit } = makeFakePanHost({ x: -300, y: 200, nodes: [root] })
    const onSettled = vi.fn()

    const pan = attachMindmapSmoothPan(mind, {
      scheduleFrame: clock.scheduleFrame,
      cancelFrame: clock.cancelFrame,
      now: clock.now,
      onSettled,
    })

    renderer.setRootNodeCenter?.()
    expect(pan.isAnimating()).toBe(true)
    for (let i = 0; i < 80 && clock.pendingCount() > 0; i++) {
      clock.step(16)
    }
    // root 中心 (500, 300) 与 1000×600 画布中心重合 -> 目标 view = (0, 0)
    expect(view.x).toBeCloseTo(0, 2)
    expect(view.y).toBeCloseTo(0, 2)
    expect(onSettled).toHaveBeenCalledTimes(1)

    // 再次偏离后启动居中，中途用户按下鼠标拖拽应立即中止并不触发 onSettled
    onSettled.mockClear()
    view.x = -400
    renderer.setRootNodeCenter?.()
    expect(pan.isAnimating()).toBe(true)
    clock.step(16)
    const xBeforeInterrupt = view.x
    emit('mousedown')
    expect(pan.isAnimating()).toBe(false)
    expect(clock.pendingCount()).toBe(0)
    expect(view.x).toBe(xBeforeInterrupt)
    expect(onSettled).not.toHaveBeenCalled()

    pan.detach()
  })

  it('只读态支持方向键选中高亮 + 舒适区平滑跟随，以及单击节点设焦（不触发 expand 变更、拖拽后不误选）', () => {
    const clock = createFrameClock()
    const root = makeFakeNode('root', { left: 420, top: 270, width: 120, height: 40 }, { isRoot: true })
    const farNode = makeFakeNode('far', { left: 1080, top: 270, width: 140, height: 40 })
    const { mind, view, renderer, emit } = makeFakePanHost({ readonly: true, nodes: [root, farNode] })

    const pan = attachMindmapSmoothPan(mind, {
      scheduleFrame: clock.scheduleFrame,
      cancelFrame: clock.cancelFrame,
      now: clock.now,
    })

    // 方向键导航定位到远端节点：不调用 readonly 失效的 node.active()，也不调用 expandToNodeUid
    mind.execCommand?.('GO_TARGET_NODE', farNode)
    expect(renderer.expandToNodeUid).not.toHaveBeenCalled()
    expect(renderer.clearActiveNodeList).toHaveBeenCalledTimes(1)
    expect(renderer.addNodeToActiveList).toHaveBeenCalledWith(farNode, true)
    expect(renderer.emitNodeActiveEvent).toHaveBeenCalledWith(farNode)
    expect(farNode.data.isActive).toBe(true)
    expect(pan.isAnimating()).toBe(true)

    for (let i = 0; i < 80 && clock.pendingCount() > 0; i++) {
      clock.step(16)
    }
    expect(view.x).toBeCloseTo(840 - (1080 + 140), 2)

    // 单击节点设焦（即使伴随 <= 5px 手部微抖触发了 drag）：切换高亮、阻止事件冒泡到画布空白处，且不主动移动视角
    const viewXBeforeClick = view.x
    const clickEvent = { clientX: 202, clientY: 151, stopPropagation: vi.fn() }
    emit('mousedown', { clientX: 200, clientY: 150 })
    emit('drag', { clientX: 202, clientY: 151 })
    emit('node_click', root, clickEvent)
    expect(clickEvent.stopPropagation).toHaveBeenCalledTimes(1)
    expect(renderer.activeNodeList).toEqual([root])
    expect(root.data.isActive).toBe(true)
    expect(pan.isAnimating()).toBe(false)
    expect(view.x).toBe(viewXBeforeClick)

    // 真实拖动画布（位移超阈值）后松手补发的 node_click 不误选节点，同样阻断冒泡以免误清既有选中态
    const dragClickEvent = { clientX: 240, clientY: 150, stopPropagation: vi.fn() }
    emit('mousedown', { clientX: 200, clientY: 150 })
    emit('drag', { clientX: 240, clientY: 150 })
    emit('node_click', farNode, dragClickEvent)
    expect(dragClickEvent.stopPropagation).toHaveBeenCalledTimes(1)
    expect(renderer.activeNodeList).toEqual([root])

    pan.detach()
  })

  it('detach 还原 GO_TARGET_NODE 命令、renderer 方法并解绑事件监听', () => {
    const clock = createFrameClock()
    const {
      mind,
      renderer,
      commands,
      originalGoTargetNode,
      originalMoveNodeToCenter,
      originalSetRootNodeCenter,
    } = makeFakePanHost()

    const pan = attachMindmapSmoothPan(mind, {
      scheduleFrame: clock.scheduleFrame,
      cancelFrame: clock.cancelFrame,
      now: clock.now,
    })

    expect(renderer.goTargetNode).not.toBe(originalGoTargetNode)
    expect(renderer.moveNodeToCenter).not.toBe(originalMoveNodeToCenter)
    expect(renderer.setRootNodeCenter).toBe(originalSetRootNodeCenter)

    pan.detach()

    expect(renderer.goTargetNode).toBe(originalGoTargetNode)
    expect(renderer.moveNodeToCenter).toBe(originalMoveNodeToCenter)
    expect(renderer.setRootNodeCenter).toBe(originalSetRootNodeCenter)
    expect(commands.get('GO_TARGET_NODE')).toEqual([originalGoTargetNode])
    expect(mind.off).toHaveBeenCalledWith('mousedown', expect.any(Function))
    expect(mind.off).toHaveBeenCalledWith('drag', expect.any(Function))
    expect(mind.off).toHaveBeenCalledWith('node_click', expect.any(Function))
  })
})
