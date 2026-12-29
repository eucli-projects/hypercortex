import { describe, expect, it, vi } from 'vitest'

import {
  attachMindmapSmoothZoom,
  normalizeWheelDeltaPx,
  type MindmapSmoothZoomHost,
} from './mindmapSmoothZoom'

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

function makeFakeZoomHost(initial?: { scale?: number; x?: number; y?: number; sx?: number; sy?: number }) {
  const view = {
    scale: initial?.scale ?? 1,
    x: initial?.x ?? 0,
    y: initial?.y ?? 0,
    sx: initial?.sx ?? (initial?.x ?? 0),
    sy: initial?.sy ?? (initial?.y ?? 0),
    transform: vi.fn(),
    emitEvent: vi.fn(),
    scaleInCenter: vi.fn(function (this: any, scale: number, cx = 400, cy = 300) {
      const ratio = 1 - scale / this.scale
      this.x += (cx - this.x) * ratio
      this.y += (cy - this.y) * ratio
      this.scale = scale
    }),
  }
  const event = {
    isRightMousedown: false,
    isMiddleMousedown: false,
    mousemovePos: { x: 400, y: 300 },
  }
  const drag = {
    isDragging: false,
    offsetX: 20,
    offsetY: 10,
    drawTransform: { scaleX: 1, scaleY: 1, translateX: 0, translateY: 0 },
  }
  const mind: MindmapSmoothZoomHost = {
    width: 800,
    height: 600,
    toPos: (clientX: number, clientY: number) => ({ x: clientX, y: clientY }),
    draw: {
      transform: () => ({ scaleX: view.scale, scaleY: view.scale, translateX: view.x, translateY: view.y }),
    },
    view,
    event,
    drag,
  }
  return { mind, view, event, drag }
}

describe('normalizeWheelDeltaPx 滚轮增量跨设备归一化', () => {
  it('按像素/行/页模式归一化并限制单次异常尖峰', () => {
    expect(normalizeWheelDeltaPx({ deltaY: -100, deltaMode: 0 })).toBe(-100)
    expect(normalizeWheelDeltaPx({ deltaY: 3, deltaMode: 1 })).toBe(96)
    expect(normalizeWheelDeltaPx({ deltaY: -1, deltaMode: 2 })).toBe(-240)
    expect(normalizeWheelDeltaPx({ deltaY: 9999, deltaMode: 0 })).toBe(240)
  })
})

describe('attachMindmapSmoothZoom 连续顺滑缩放与拖拽防跳动', () => {
  it('滚轮放大时按帧连续插值过渡而非一格硬跳，收敛后自动停止动画循环', () => {
    const clock = createFrameClock()
    const { mind, view } = makeFakeZoomHost({ scale: 1, x: 0, y: 0 })
    const zoom = attachMindmapSmoothZoom(mind, {
      minScale: 0.2,
      maxScale: 4,
      scheduleFrame: clock.scheduleFrame,
      cancelFrame: clock.cancelFrame,
      now: clock.now,
    })

    zoom.handleWheel({ deltaY: -100, deltaMode: 0, clientX: 400, clientY: 300 })
    expect(clock.pendingCount()).toBe(1)
    expect(view.scale).toBe(1)

    const trace: number[] = []
    for (let i = 0; i < 30 && clock.pendingCount() > 0; i++) {
      clock.step(16)
      trace.push(view.scale)
    }

    // 至少跨越多个连续平滑帧，单调递增且收敛到目标倍数（约 1.15x）并自动停帧
    expect(trace.length).toBeGreaterThanOrEqual(4)
    expect(trace[0]).toBeGreaterThan(1)
    expect(trace[0]).toBeLessThan(trace[trace.length - 1])
    for (let i = 1; i < trace.length; i++) {
      expect(trace[i]).toBeGreaterThanOrEqual(trace[i - 1])
    }
    expect(view.scale).toBeCloseTo(Math.exp(0.14), 3)
    expect(clock.pendingCount()).toBe(0)
    expect(view.emitEvent).toHaveBeenCalledWith('scale')

    zoom.detach()
  })

  it('一边右键拖动画布一边滚轮缩放时，同步修正拖拽锚点 (sx, sy)，后续移动不再来回乱跳', () => {
    const clock = createFrameClock()
    // 模拟右键按下时 (sx, sy) = (100, 50)，已拖动偏移 (+40, +20) 到达 (x, y) = (140, 70)
    const { mind, view, event } = makeFakeZoomHost({ scale: 1, x: 140, y: 70, sx: 100, sy: 50 })
    event.isRightMousedown = true
    event.mousemovePos = { x: 500, y: 320 }

    const zoom = attachMindmapSmoothZoom(mind, {
      minScale: 0.2,
      maxScale: 4,
      scheduleFrame: clock.scheduleFrame,
      cancelFrame: clock.cancelFrame,
      now: clock.now,
    })

    zoom.handleWheel({ deltaY: -120, deltaMode: 0, clientX: 500, clientY: 320 })
    clock.step(16)

    const xAfterZoomFrame = view.x
    const yAfterZoomFrame = view.y
    // 缩放把画布以鼠标 (500, 320) 为中心发生了平移，此时 (x - sx, y - sy) 必须仍精确等于当前拖动偏移 (+40, +20)
    expect(xAfterZoomFrame).not.toBe(140)
    expect(view.x - view.sx).toBeCloseTo(40, 6)
    expect(view.y - view.sy).toBeCloseTo(20, 6)

    // 紧接着鼠标再拖动 1px（偏移变成 +41, +20）：按 View.js 逻辑 x = sx + 41
    const nextDragX = view.sx + 41
    const nextDragY = view.sy + 20
    expect(nextDragX - xAfterZoomFrame).toBeCloseTo(1, 6)
    expect(nextDragY - yAfterZoomFrame).toBeCloseTo(0, 6)

    zoom.detach()
  })

  it('拖拽节点期间同时缩放时，同步缩放节点抓取偏移并刷新 drawTransform 防止克隆虚影瞬移', () => {
    const clock = createFrameClock()
    const { mind, view, drag } = makeFakeZoomHost({ scale: 1, x: 0, y: 0 })
    drag.isDragging = true
    drag.offsetX = 40
    drag.offsetY = 20

    const zoom = attachMindmapSmoothZoom(mind, {
      minScale: 0.2,
      maxScale: 4,
      scheduleFrame: clock.scheduleFrame,
      cancelFrame: clock.cancelFrame,
      now: clock.now,
    })

    zoom.handleWheel({ deltaY: -100, deltaMode: 0, clientX: 300, clientY: 200 })
    clock.step(16)

    expect(drag.offsetX).toBeCloseTo(40 * view.scale, 6)
    expect(drag.offsetY).toBeCloseTo(20 * view.scale, 6)
    expect(drag.drawTransform.scaleX).toBeCloseTo(view.scale, 6)

    zoom.detach()
  })

  it('直接调用 view.scaleInCenter（如 Ctrl+= / Ctrl+-）时同样同步 (sx, sy)，且 cancel() 立即终止进行中的惯性缩放', () => {
    const clock = createFrameClock()
    const { mind, view } = makeFakeZoomHost({ scale: 1, x: 140, y: 70, sx: 100, sy: 50 })
    const origScaleInCenter = view.scaleInCenter

    const zoom = attachMindmapSmoothZoom(mind, {
      minScale: 0.2,
      maxScale: 4,
      scheduleFrame: clock.scheduleFrame,
      cancelFrame: clock.cancelFrame,
      now: clock.now,
    })

    view.scaleInCenter(1.5, 400, 300)
    expect(view.x - view.sx).toBeCloseTo(40, 6)
    expect(view.y - view.sy).toBeCloseTo(20, 6)

    zoom.handleWheel({ deltaY: -100, deltaMode: 0, clientX: 400, clientY: 300 })
    expect(clock.pendingCount()).toBe(1)
    expect(zoom.isAnimating()).toBe(true)
    zoom.cancel()
    expect(clock.pendingCount()).toBe(0)
    expect(zoom.isAnimating()).toBe(false)

    zoom.detach()
    expect(view.scaleInCenter).toBe(origScaleInCenter)
  })

  it('滚轮平滑缩放自然收敛时触发一次 onSettled，被 cancel 中断时不误触发', () => {
    const clock = createFrameClock()
    const { mind } = makeFakeZoomHost({ scale: 1, x: 0, y: 0 })
    const onSettled = vi.fn()
    const zoom = attachMindmapSmoothZoom(mind, {
      minScale: 0.2,
      maxScale: 4,
      scheduleFrame: clock.scheduleFrame,
      cancelFrame: clock.cancelFrame,
      now: clock.now,
      onSettled,
    })

    zoom.handleWheel({ deltaY: -100, deltaMode: 0, clientX: 400, clientY: 300 })
    expect(zoom.isAnimating()).toBe(true)
    expect(onSettled).not.toHaveBeenCalled()

    for (let i = 0; i < 30 && clock.pendingCount() > 0; i++) {
      clock.step(16)
    }
    expect(zoom.isAnimating()).toBe(false)
    expect(onSettled).toHaveBeenCalledTimes(1)

    onSettled.mockClear()
    zoom.handleWheel({ deltaY: 100, deltaMode: 0, clientX: 400, clientY: 300 })
    zoom.cancel()
    expect(onSettled).not.toHaveBeenCalled()

    zoom.detach()
  })

  it('阅读态左键拖动画布并同时滚轮缩放时，跟随实时左键指针锚点平滑缩放不跳动', () => {
    const clock = createFrameClock()
    const { mind, view } = makeFakeZoomHost({ scale: 1, x: 100, y: 50, sx: 60, sy: 30 })
    ;(mind as any).opt = { useLeftKeySelectionRightKeyDrag: false }
    ;(mind.event as any).isLeftMousedown = true
    mind.event!.mousemovePos = { x: 520, y: 310 }

    const zoom = attachMindmapSmoothZoom(mind, {
      minScale: 0.2,
      maxScale: 4,
      scheduleFrame: clock.scheduleFrame,
      cancelFrame: clock.cancelFrame,
      now: clock.now,
    })

    // 滚轮事件记录的是旧坐标 (200, 150)，但左键拖拽中鼠标已实时移动到 (520, 310)
    zoom.handleWheel({ deltaY: -100, deltaMode: 0, clientX: 200, clientY: 150 })
    clock.step(16)

    // 缩放应以实时拖动位置 (520, 310) 为焦心，并同步维持 x - sx === 40, y - sy === 20
    expect(view.x - view.sx).toBeCloseTo(40, 6)
    expect(view.y - view.sy).toBeCloseTo(20, 6)
    const expectedX = 100 + (520 - 100) * (1 - view.scale)
    expect(view.x).toBeCloseTo(expectedX, 5)

    zoom.detach()
  })
})
