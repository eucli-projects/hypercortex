// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'

import { attachMindmapDragAndSelectPolicy, shouldStartMindmapBoxSelect } from './mindmapCanvasDrag'

describe('mindmapCanvasDrag 画布拖拽与 Ctrl+左键框选策略', () => {
  it('仅 Ctrl/Meta + 左键允许触发框选，普通左键、普通右键、Ctrl+右键与中键一律拒绝框选', () => {
    expect(shouldStartMindmapBoxSelect({ ctrlKey: true, metaKey: false, button: 0, which: 1 })).toBe(true)
    expect(shouldStartMindmapBoxSelect({ ctrlKey: false, metaKey: true, button: 0, which: 1 })).toBe(true)

    expect(shouldStartMindmapBoxSelect({ ctrlKey: false, metaKey: false, button: 0, which: 1 })).toBe(false)
    expect(shouldStartMindmapBoxSelect({ ctrlKey: false, metaKey: false, button: 2, which: 3 })).toBe(false)
    expect(shouldStartMindmapBoxSelect({ ctrlKey: true, metaKey: false, button: 2, which: 3 })).toBe(false)
    expect(shouldStartMindmapBoxSelect({ ctrlKey: true, metaKey: false, button: 1, which: 2 })).toBe(false)
  })

  it('接管 Select 插件 mousedown 使其只响应 Ctrl/Meta + 左键，同时桥接普通右键拖动画布并在卸载后还原', () => {
    const handlers = new Map<string, Array<(...args: any[]) => void>>()
    const origSelectMousedown = vi.fn()
    const eventEmit = vi.fn()

    const mind = {
      on: vi.fn((name: string, fn: (...args: any[]) => void) => {
        const list = handlers.get(name) ?? []
        list.push(fn)
        handlers.set(name, list)
      }),
      off: vi.fn((name: string, fn: (...args: any[]) => void) => {
        const list = handlers.get(name) ?? []
        handlers.set(
          name,
          list.filter(item => item !== fn),
        )
      }),
      event: { emit: eventEmit },
      select: { onMousedown: origSelectMousedown },
    }
    // 模拟 Select 构造函数已把原 onMousedown 挂到 mind 上
    mind.on('mousedown', origSelectMousedown)

    const detach = attachMindmapDragAndSelectPolicy(mind)

    const fire = (name: string, ...args: any[]) => {
      for (const fn of [...(handlers.get(name) ?? [])]) fn(...args)
    }

    // 1. 普通左键、普通右键、Ctrl+右键按下均不进入 Select 框选
    fire('mousedown', { ctrlKey: false, metaKey: false, button: 0, which: 1 })
    fire('mousedown', { ctrlKey: false, metaKey: false, button: 2, which: 3 })
    fire('mousedown', { ctrlKey: true, metaKey: false, button: 2, which: 3 })
    expect(origSelectMousedown).not.toHaveBeenCalled()

    // 2. Ctrl + 左键按下进入 Select 框选
    const ctrlLeftDown = { ctrlKey: true, metaKey: false, button: 0, which: 1 }
    fire('mousedown', ctrlLeftDown)
    expect(origSelectMousedown).toHaveBeenCalledTimes(1)
    expect(origSelectMousedown).toHaveBeenCalledWith(ctrlLeftDown)

    // 3. 普通右键拖动时桥接发射 drag，不与左键/中键或 Ctrl 修饰键冲突
    const rightMove = { ctrlKey: false, metaKey: false, preventDefault: vi.fn() }
    const rightState = { isLeftMousedown: false, isRightMousedown: true, isMiddleMousedown: false }
    fire('mousemove', rightMove, rightState)
    expect(rightMove.preventDefault).toHaveBeenCalledTimes(1)
    expect(eventEmit).toHaveBeenCalledWith('drag', rightMove, rightState)

    eventEmit.mockClear()
    fire('mousemove', rightMove, { isLeftMousedown: true, isRightMousedown: true, isMiddleMousedown: false })
    fire('mousemove', { ctrlKey: true, metaKey: false, preventDefault: vi.fn() }, rightState)
    expect(eventEmit).not.toHaveBeenCalled()

    // 4. 卸载后解绑右键拖动并还原 Select 原监听
    detach()
    eventEmit.mockClear()
    fire('mousemove', rightMove, rightState)
    expect(eventEmit).not.toHaveBeenCalled()
    expect(handlers.get('mousedown')).toContain(origSelectMousedown)
  })

  it('拖动画布期间保持当前节点选中态不消失；仅在空白处短点时允许清空选中态', () => {
    const handlers = new Map<string, Array<(...args: any[]) => void>>()
    const origClearOnDrawClick = vi.fn()
    const view = { firstDrag: true }
    const renderer = { clearActiveNodeListOnDrawClick: origClearOnDrawClick }

    const mind = {
      on: vi.fn((name: string, fn: (...args: any[]) => void) => {
        const list = handlers.get(name) ?? []
        list.push(fn)
        handlers.set(name, list)
      }),
      off: vi.fn((name: string, fn: (...args: any[]) => void) => {
        const list = handlers.get(name) ?? []
        handlers.set(
          name,
          list.filter(item => item !== fn),
        )
      }),
      event: { emit: vi.fn() },
      view,
      renderer,
    }

    const detach = attachMindmapDragAndSelectPolicy(mind)
    const fire = (name: string, ...args: any[]) => {
      for (const fn of [...(handlers.get(name) ?? [])]) fn(...args)
    }

    // 1. 按下鼠标准备拖动画布 -> 将 view.firstDrag 置为 false，阻止 View.js 首帧 drag 清除选中节点
    fire('mousedown', { ctrlKey: false, metaKey: false, button: 0, which: 1, clientX: 200, clientY: 200 })
    expect(view.firstDrag).toBe(false)
    fire('drag')

    // 2. 拖拽松手后浏览器补发 draw_click -> 绝不调用原 clearActiveNodeListOnDrawClick
    renderer.clearActiveNodeListOnDrawClick({ clientX: 260, clientY: 210 }, 'click')
    expect(origClearOnDrawClick).not.toHaveBeenCalled()

    // 3. 哪怕未触发 drag 事件，只要按下与点击位移超过 5px 也视为拖拽而非空白短点
    fire('mousedown', { ctrlKey: false, metaKey: false, button: 0, which: 1, clientX: 100, clientY: 100 })
    renderer.clearActiveNodeListOnDrawClick({ clientX: 112, clientY: 100 }, 'click')
    expect(origClearOnDrawClick).not.toHaveBeenCalled()

    // 4. 在画布空白处真实短点（即使按下后发生 <= 5px 的手部微抖并触发了 drag）-> 仍应正常清空选中态
    fire('mousedown', { ctrlKey: false, metaKey: false, button: 0, which: 1, clientX: 300, clientY: 300 })
    fire('drag', { clientX: 302, clientY: 301 })
    const shortClickEvent = { clientX: 302, clientY: 301 }
    renderer.clearActiveNodeListOnDrawClick(shortClickEvent, 'click')
    expect(origClearOnDrawClick).toHaveBeenCalledTimes(1)
    expect(origClearOnDrawClick).toHaveBeenCalledWith(shortClickEvent, 'click')

    // 5. 卸载还原原 clearActiveNodeListOnDrawClick
    detach()
    expect(renderer.clearActiveNodeListOnDrawClick).toBe(origClearOnDrawClick)
  })

  it('多选多个节点后右键已选中节点时保留全部多选态；右键未选中节点时仍正常切换单选', () => {
    const handlers = new Map<string, Array<(...args: any[]) => void>>()
    const origClearActiveNodeList = vi.fn()
    const elA = document.createElement('div')
    const elB = document.createElement('div')
    const elC = document.createElement('div')
    const container = document.createElement('div')
    container.append(elA, elB, elC)

    const nodeA = { group: { node: elA }, getData: () => true }
    const nodeB = { group: { node: elB }, getData: () => true }
    const renderer = {
      activeNodeList: [nodeA, nodeB],
      clearActiveNodeList: origClearActiveNodeList,
    }
    const mind = {
      el: container,
      on: vi.fn((name: string, fn: (...args: any[]) => void) => {
        const list = handlers.get(name) ?? []
        list.push(fn)
        handlers.set(name, list)
      }),
      off: vi.fn((name: string, fn: (...args: any[]) => void) => {
        handlers.set(
          name,
          (handlers.get(name) ?? []).filter(item => item !== fn),
        )
      }),
      renderer,
    }

    const detach = attachMindmapDragAndSelectPolicy(mind)

    // 1. 右键已处于多选集中的 nodeB -> 拦截一次 MindMapNode.js 内部的 clearActiveNodeList，保住完整多选
    elB.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))
    renderer.clearActiveNodeList()
    expect(origClearActiveNodeList).not.toHaveBeenCalled()

    // 2. 随后再次正常调用 clearActiveNodeList -> 标志已消耗，正常放行
    renderer.clearActiveNodeList()
    expect(origClearActiveNodeList).toHaveBeenCalledTimes(1)

    // 3. 右键不在多选集中的 nodeC -> 绝不拦截，照常清空并切换到 nodeC
    origClearActiveNodeList.mockClear()
    elC.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))
    renderer.clearActiveNodeList()
    expect(origClearActiveNodeList).toHaveBeenCalledTimes(1)

    // 4. 卸载后还原 clearActiveNodeList
    detach()
    expect(renderer.clearActiveNodeList).toBe(origClearActiveNodeList)
  })

  it('框选拖动与松手均同步按当前选区精确更新 activeNodeList，彻底消除 Select 300ms 节流残留', () => {
    const handlers = new Map<string, Array<(...args: any[]) => void>>()
    const makeNode = (left: number, top: number, active: boolean) => {
      const state = { active }
      return {
        left,
        top,
        width: 100,
        height: 28,
        children: [] as any[],
        state,
        getData: (key: string) => (key === 'isActive' ? state.active : true),
      }
    }
    const root = makeNode(0, 100, false)
    const inside = makeNode(120, 40, false)
    const stale = makeNode(120, 140, true) // 曾划过但已缩回选区外的节点
    root.children = [inside, stale]

    const activeList: any[] = [stale]
    const origCheckInNodes = vi.fn()
    const origMouseup = vi.fn()
    const select = {
      isMousedown: true,
      isSelecting: true,
      mouseDownX: 110,
      mouseDownY: 30,
      mouseMoveX: 230,
      mouseMoveY: 80, // 只框住 inside(40..68)，明确避开 stale(140..168)
      checkInNodes: origCheckInNodes,
      onMouseup: origMouseup,
    }
    const renderer = {
      root,
      activeNodeList: activeList,
      addNodeToActiveList: vi.fn((node: any) => {
        node.state.active = true
        activeList.push(node)
      }),
      removeNodeFromActiveList: vi.fn((node: any) => {
        node.state.active = false
        const idx = activeList.indexOf(node)
        if (idx >= 0) activeList.splice(idx, 1)
      }),
      emitNodeActiveEvent: vi.fn(),
    }
    const mind = {
      opt: { readonly: false },
      draw: { transform: () => ({ scaleX: 1, scaleY: 1, translateX: 0, translateY: 0 }) },
      select,
      renderer,
      on: (name: string, fn: (...args: any[]) => void) => {
        const list = handlers.get(name) ?? []
        list.push(fn)
        handlers.set(name, list)
      },
      off: (name: string, fn: (...args: any[]) => void) => {
        handlers.set(name, (handlers.get(name) ?? []).filter(h => h !== fn))
      },
    }
    mind.on('mouseup', origMouseup)

    const detach = attachMindmapDragAndSelectPolicy(mind)

    // 1. 拖动过程中调用 select.checkInNodes -> 立即同步生效，不走原生 300ms 延迟节流
    select.checkInNodes()
    expect(origCheckInNodes).not.toHaveBeenCalled()
    expect(activeList).toEqual([inside])
    expect(inside.state.active).toBe(true)
    expect(stale.state.active).toBe(false)

    // 2. 拖动继续变化后松手 -> 松手前同样同步收敛，再调用原 onMouseup
    select.mouseMoveY = 175
    for (const fn of [...(handlers.get('mouseup') ?? [])]) fn()
    expect(activeList).toEqual([inside, stale])
    expect(origMouseup).toHaveBeenCalledTimes(1)

    detach()
    expect(select.checkInNodes).toBe(origCheckInNodes)
    expect(handlers.get('mouseup')).toContain(origMouseup)
  })
})
