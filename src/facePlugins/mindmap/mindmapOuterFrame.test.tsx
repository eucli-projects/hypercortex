// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  MINDMAP_OUTER_FRAME_PRESETS,
  attachMindmapOuterFrame,
  collectOuterFrameGroupNodes,
  isOuterFrameDashed,
  isOuterFrameTextEditing,
  nodeHasOuterFrame,
  type MindmapOuterFrameContextMenuEvent,
  type MindmapOuterFrameHost,
  type MindmapOuterFrameNodeLike,
} from './mindmapOuterFrame'
import {
  buildMindmapNodeContextMenuItems,
  buildMindmapOuterFrameContextMenuItems,
} from './mindmapContextMenu'

type FakeSvgElement = {
  tag: string
  attrs: Record<string, unknown>
  classes: Set<string>
  handlers: Map<string, Array<(e: any) => void>>
  removed: boolean
  cleared: number
  childrenCount: number
  cacheStyle?: { dasharray?: string }
  node: { getBoundingClientRect: () => DOMRect }
  x: (v?: number) => any
  y: (v?: number) => any
  width: (v?: number) => any
  height: (v?: number) => any
  size: (w: number, h: number) => FakeSvgElement
  radius: (r: number) => FakeSvgElement
  stroke: (opt: Record<string, unknown>) => FakeSvgElement
  fill: (opt: Record<string, unknown>) => FakeSvgElement
  addClass: (cls: string) => FakeSvgElement
  removeClass: (cls: string) => FakeSvgElement
  on: (event: string, fn: (e: any) => void) => FakeSvgElement
  off: (event: string, fn?: (e: any) => void) => FakeSvgElement
  click: (fn: (e: any) => void) => FakeSvgElement
  remove: () => void
  clear: () => void
  children: () => unknown[]
  insertAfter: (target: FakeSvgElement) => FakeSvgElement
  emit: (event: string, payload?: any) => void
}

function createFakeSvgEl(tag: string, init: { x?: number; y?: number; width?: number; height?: number } = {}): FakeSvgElement {
  const state = {
    x: init.x ?? 10,
    y: init.y ?? 20,
    width: init.width ?? 120,
    height: init.height ?? 60,
  }
  const el: FakeSvgElement = {
    tag,
    attrs: {},
    classes: new Set<string>(),
    handlers: new Map(),
    removed: false,
    cleared: 0,
    childrenCount: 0,
    node: {
      getBoundingClientRect: () =>
        ({ left: state.x, top: state.y, width: state.width, height: state.height, right: state.x + state.width, bottom: state.y + state.height, x: state.x, y: state.y, toJSON: () => ({}) }) as DOMRect,
    },
    x(v?: number) {
      if (v === undefined) return state.x
      state.x = v
      return el
    },
    y(v?: number) {
      if (v === undefined) return state.y
      state.y = v
      return el
    },
    width(v?: number) {
      if (v === undefined) return state.width
      state.width = v
      return el
    },
    height(v?: number) {
      if (v === undefined) return state.height
      state.height = v
      return el
    },
    size(w: number, h: number) {
      state.width = w
      state.height = h
      return el
    },
    radius(r: number) {
      el.attrs.radius = r
      return el
    },
    stroke(opt: Record<string, unknown>) {
      el.attrs.stroke = { ...(el.attrs.stroke as Record<string, unknown> | undefined), ...opt }
      return el
    },
    fill(opt: Record<string, unknown>) {
      el.attrs.fill = opt
      return el
    },
    addClass(cls: string) {
      el.classes.add(cls)
      return el
    },
    removeClass(cls: string) {
      el.classes.delete(cls)
      return el
    },
    on(event: string, fn: (e: any) => void) {
      const list = el.handlers.get(event) ?? []
      list.push(fn)
      el.handlers.set(event, list)
      return el
    },
    off(event: string, fn?: (e: any) => void) {
      if (!fn) {
        el.handlers.delete(event)
      } else {
        const list = el.handlers.get(event) ?? []
        el.handlers.set(event, list.filter(h => h !== fn))
      }
      return el
    },
    click(fn: (e: any) => void) {
      return el.on('click', fn)
    },
    remove() {
      el.removed = true
    },
    clear() {
      el.cleared += 1
      el.childrenCount = 0
    },
    children() {
      return Array.from({ length: el.childrenCount })
    },
    insertAfter() {
      return el
    },
    emit(event: string, payload: any = {}) {
      const e = {
        clientX: 100,
        clientY: 120,
        stopPropagation: vi.fn(),
        preventDefault: vi.fn(),
        ...payload,
      }
      for (const fn of [...(el.handlers.get(event) ?? [])]) fn(e)
    },
  }
  return el
}

function createFakeNode(
  uid: string,
  outerFrame: Record<string, unknown> | null = null,
  parent: MindmapOuterFrameNodeLike | null = null,
  rect: { left?: number; top?: number; width?: number; height?: number } = {},
): MindmapOuterFrameNodeLike & { data: Record<string, unknown> } {
  const data: Record<string, unknown> = { uid, text: uid, expand: true }
  if (outerFrame !== null) data.outerFrame = outerFrame
  const node: MindmapOuterFrameNodeLike & { data: Record<string, unknown> } = {
    uid,
    isRoot: parent === null,
    left: rect.left ?? 100,
    top: rect.top ?? 100,
    width: rect.width ?? 120,
    height: rect.height ?? 28,
    parent,
    children: [],
    data,
    getData(key: string) {
      return data[key]
    },
  }
  return node
}

function createFakeOuterFrameHost(options: { readonly?: boolean } = {}) {
  const listeners = new Map<string, Array<(...args: any[]) => void>>()
  const shortcuts = new Map<string, Array<() => void>>()
  const commands = new Map<string, Array<(...args: any[]) => void>>()
  const createdRects: FakeSvgElement[] = []
  const historySnapshots: Array<Array<{ uid: string; outerFrame: unknown; outerFrames: unknown }>> = []
  let commandPaused = false

  const root = createFakeNode('root', null, null, { left: 0, top: 100 })
  const childA = createFakeNode(
    'a',
    { groupId: 'g1', text: '分组A', strokeDasharray: '5,5', strokeColor: '#0984e3' },
    root,
    { left: 180, top: 40 },
  )
  const childB = createFakeNode(
    'b',
    { groupId: 'g1', text: '分组A', strokeDasharray: '5,5', strokeColor: '#0984e3' },
    root,
    { left: 180, top: 90 },
  )
  const childC = createFakeNode('c', null, root, { left: 180, top: 140 })
  root.children = [childA, childB, childC]

  const emit = (event: string, ...args: any[]) => {
    for (const fn of [...(listeners.get(event) ?? [])]) fn(...args)
  }

  const recordHistory = () => {
    if (commandPaused) return
    historySnapshots.push(
      root.children!.map(c => ({
        uid: String(c.getData('uid')),
        outerFrame: c.getData('outerFrame') ? { ...(c.getData('outerFrame') as Record<string, unknown>) } : null,
        outerFrames: Array.isArray(c.getData('outerFrames'))
          ? [...(c.getData('outerFrames') as Array<Record<string, unknown>>)]
          : null,
      })),
    )
    emit('data_change', {})
  }

  const textEditNode = document.createElement('div')
  textEditNode.className = 'outer-frame-text-edit-warp'
  textEditNode.style.display = 'none'
  document.body.appendChild(textEditNode)

  const showEditTextBoxSpy = vi.fn((_g: FakeSvgElement) => {
    outerFrame.showTextEdit = true
    textEditNode.style.display = 'block'
    emit('before_show_text_edit')
  })

  const outerFrame: any = {
    draw: {
      rect: () => {
        const r = createFakeSvgEl('rect')
        createdRects.push(r)
        return r
      },
      group: () => createFakeSvgEl('g'),
    },
    isNotRenderOuterFrames: false,
    textNodeList: [] as FakeSvgElement[],
    outerFrameElList: [] as FakeSvgElement[],
    activeOuterFrame: null as any,
    textEditNode,
    showTextEdit: false,
    getStyle(node: MindmapOuterFrameNodeLike) {
      return {
        radius: 5,
        strokeWidth: 2,
        strokeColor: '#0984e3',
        strokeDasharray: '5,5',
        fill: 'rgba(9,132,227,0.05)',
        textFill: '#0984e3',
        ...((node.getData('outerFrame') as Record<string, unknown> | undefined) ?? {}),
      }
    },
    getText(node: MindmapOuterFrameNodeLike) {
      const of = node.getData('outerFrame') as Record<string, unknown> | undefined
      return of && typeof of.text === 'string' ? of.text : ''
    },
    getRangeNodeList(node: MindmapOuterFrameNodeLike, range: [number, number]) {
      return (node.children ?? []).slice(range[0], range[1] + 1).filter(c => Boolean(c.getData('outerFrame')))
    },
    getNodeRangeFirstNode(node: MindmapOuterFrameNodeLike, range: [number, number]) {
      return (node.children ?? [])[range[0]]
    },
    styleOuterFrame(el: FakeSvgElement, styleConfig: Record<string, unknown>) {
      el.radius(Number(styleConfig.radius ?? 5))
        .stroke({
          width: styleConfig.strokeWidth,
          color: styleConfig.strokeColor,
          dasharray: styleConfig.strokeDasharray,
        })
        .fill({ color: styleConfig.fill })
    },
    addOuterFrame: vi.fn(),
    createOuterFrameEl(x: number, y: number, width: number, height: number, styleConfig: Record<string, unknown> = {}) {
      const el = createFakeSvgEl('rect', { x, y, width, height })
      outerFrame.styleOuterFrame(el, styleConfig)
      el.cacheStyle = { dasharray: String(styleConfig.strokeDasharray ?? '5,5') }
      outerFrame.outerFrameElList.push(el)
      return el
    },
    renderText(str: string, _rect: FakeSvgElement, textNode: FakeSvgElement) {
      // 真实还原 simple-mind-map outerFrameText.js:140 的原生 bug：if (!str) return 在 clear() 之前！
      if (!str) return
      textNode.clear()
      textNode.childrenCount = 1
    },
    createText(el: FakeSvgElement, cur: MindmapOuterFrameNodeLike, range: [number, number]) {
      const g = createFakeSvgEl('g', { x: el.x(), y: el.y() - 24, width: 48, height: 24 })
      g.click((e: any) => {
        e.stopPropagation()
        if (!outerFrame.activeOuterFrame || outerFrame.activeOuterFrame.el !== el) {
          outerFrame.setActiveOuterFrame(el, cur, range, g)
        }
      })
      g.on('dblclick', (e: any) => {
        e.stopPropagation()
        outerFrame.setActiveOuterFrame(el, cur, range, g)
        outerFrame.showEditTextBox(g)
      })
      return g
    },
    showEditTextBox: showEditTextBoxSpy,
    hideEditTextBox: vi.fn(() => {
      if (!outerFrame.showTextEdit) return
      outerFrame.showTextEdit = false
      textEditNode.style.display = 'none'
      emit('hide_text_edit')
    }),
    setIsShowTextEdit(val: boolean) {
      outerFrame.showTextEdit = val
    },
    setActiveOuterFrame(el: FakeSvgElement, node: MindmapOuterFrameNodeLike, range: [number, number], textNode: FakeSvgElement) {
      mind.execCommand('CLEAR_ACTIVE_NODE')
      outerFrame.clearActiveOuterFrame()
      outerFrame.activeOuterFrame = { el, node, range, textNode }
      el.stroke({ dasharray: 'none' })
      if (!outerFrame.getText(outerFrame.getNodeRangeFirstNode(node, range))) {
        outerFrame.renderText(mind.opt?.defaultOuterFrameText ?? '外框', el, textNode, node, range)
      }
      emit('outer_frame_active', el, node, range)
    },
    clearActiveOuterFrame() {
      if (!outerFrame.activeOuterFrame) return
      const { el, textNode, node, range } = outerFrame.activeOuterFrame
      el.stroke({ dasharray: el.cacheStyle?.dasharray || '5,5' })
      outerFrame.hideEditTextBox()
      if (!outerFrame.getText(outerFrame.getNodeRangeFirstNode(node, range))) {
        textNode.clear()
      }
      outerFrame.activeOuterFrame = null
      emit('outer_frame_deactivate')
    },
    clearTextNodes() {
      outerFrame.textNodeList.forEach((item: FakeSvgElement) => item.remove())
    },
    clearOuterFrameElList() {
      outerFrame.outerFrameElList.forEach((item: FakeSvgElement) => item.remove())
      outerFrame.outerFrameElList = []
      outerFrame.activeOuterFrame = null
    },
    updateOuterFrameStyle() {
      const { el, node, range, textNode } = outerFrame.activeOuterFrame
      const firstNode = outerFrame.getNodeRangeFirstNode(node, range)
      const styleConfig = outerFrame.getStyle(firstNode)
      outerFrame.styleOuterFrame(el, { ...styleConfig, strokeDasharray: 'none' })
      outerFrame.renderText(outerFrame.getText(firstNode), el, textNode, node, range)
    },
    updateActiveOuterFrame(config: Record<string, unknown> = {}) {
      if (!outerFrame.activeOuterFrame) return
      outerFrame.isNotRenderOuterFrames = true
      const { el, node, range } = outerFrame.activeOuterFrame
      let nextDash = ''
      outerFrame.getRangeNodeList(node, range).forEach((child: MindmapOuterFrameNodeLike) => {
        const nextData = { ...(child.getData('outerFrame') as Record<string, unknown>), ...config }
        nextDash = String(nextData.strokeDasharray ?? '')
        mind.execCommand('SET_NODE_DATA', child, { outerFrame: nextData })
      })
      el.cacheStyle = { dasharray: nextDash }
      outerFrame.updateOuterFrameStyle()
    },
    removeActiveOuterFrame() {
      if (!outerFrame.activeOuterFrame) return
      const { node, range } = outerFrame.activeOuterFrame
      outerFrame.getRangeNodeList(node, range).forEach((child: MindmapOuterFrameNodeLike) => {
        mind.execCommand('SET_NODE_DATA', child, { outerFrame: null })
      })
      emit('outer_frame_delete')
    },
    renderOuterFrames() {
      if (outerFrame.isNotRenderOuterFrames) {
        outerFrame.isNotRenderOuterFrames = false
        return
      }
      outerFrame.clearActiveOuterFrame()
      outerFrame.clearTextNodes()
      outerFrame.clearOuterFrameElList()
      const framed = root.children!.filter(c => Boolean(c.getData('outerFrame')))
      if (framed.length === 0) return
      const startIdx = root.children!.indexOf(framed[0])
      const endIdx = root.children!.indexOf(framed[framed.length - 1])
      const range: [number, number] = [startIdx, endIdx]
      const el = createFakeSvgEl('rect', { x: 40, y: 50, width: 200, height: 90 })
      const style = outerFrame.getStyle(framed[0])
      outerFrame.styleOuterFrame(el, style)
      el.cacheStyle = { dasharray: style.strokeDasharray }
      outerFrame.outerFrameElList.push(el)
      const textNode = outerFrame.createText(el, root, range)
      outerFrame.textNodeList.push(textNode)
      outerFrame.renderText(outerFrame.getText(framed[0]), el, textNode, root, range)
      el.on('click', (e: any) => {
        e.stopPropagation()
        outerFrame.setActiveOuterFrame(el, root, range, textNode)
      })
    },
  }

  // 与真实 OuterFrame.bindEvent 保持一致：把绑定后的实例方法挂在事件与快捷键上
  outerFrame.renderOuterFrames = outerFrame.renderOuterFrames.bind(outerFrame)
  outerFrame.clearActiveOuterFrame = outerFrame.clearActiveOuterFrame.bind(outerFrame)
  outerFrame.removeActiveOuterFrame = outerFrame.removeActiveOuterFrame.bind(outerFrame)

  const containerEl = document.createElement('div')
  containerEl.tabIndex = -1
  Object.defineProperty(containerEl, 'clientWidth', { configurable: true, value: 800 })
  Object.defineProperty(containerEl, 'clientHeight', { configurable: true, value: 600 })
  document.body.appendChild(containerEl)

  const mind: MindmapOuterFrameHost & {
    emit: (event: string, ...args: any[]) => void
    triggerShortcut: (key: string) => void
  } = {
    el: containerEl,
    opt: {
      readonly: Boolean(options.readonly),
      defaultOuterFrameText: '外框',
    },
    renderer: {
      root,
      activeNodeList: [],
    },
    outerFrame,
    command: {
      add: vi.fn((name: string, fn: (...args: any[]) => void) => {
        const list = commands.get(name) ?? []
        list.push(fn)
        commands.set(name, list)
      }),
      remove: vi.fn((name: string) => {
        commands.delete(name)
      }),
      pause: vi.fn(() => {
        commandPaused = true
      }),
      recovery: vi.fn(() => {
        commandPaused = false
      }),
      originAddHistory: vi.fn(() => {
        recordHistory()
      }),
    },
    keyCommand: {
      addShortcut: vi.fn((key: string, fn: () => void) => {
        const list = shortcuts.get(key) ?? []
        list.push(fn)
        shortcuts.set(key, list)
      }),
      removeShortcut: vi.fn((key: string, fn?: () => void) => {
        if (!fn) shortcuts.delete(key)
        else shortcuts.set(key, (shortcuts.get(key) ?? []).filter(h => h !== fn))
      }),
    },
    execCommand: vi.fn((cmd: string, ...args: unknown[]) => {
      if (cmd === 'SET_NODE_DATA') {
        const [target, patch] = args as [any, Record<string, unknown> | undefined]
        if (target && patch) {
          Object.assign(target.data, patch)
          if (!commandPaused) recordHistory()
        }
        return
      }
      for (const fn of [...(commands.get(cmd) ?? [])]) fn(...args)
    }),
    render: vi.fn(() => {
      emit('node_tree_render_end')
    }),
    appendCss: vi.fn(),
    removeAppendCss: vi.fn(),
    getElRectInfo: vi.fn(),
    on(event: string, handler: (...args: any[]) => void) {
      const list = listeners.get(event) ?? []
      list.push(handler)
      listeners.set(event, list)
    },
    off(event: string, handler: (...args: any[]) => void) {
      listeners.set(event, (listeners.get(event) ?? []).filter(h => h !== handler))
    },
    emit,
    triggerShortcut(key: string) {
      for (const fn of [...(shortcuts.get(key) ?? [])]) fn()
    },
  }

  mind.on('node_tree_render_end', outerFrame.renderOuterFrames)
  mind.on('data_change', outerFrame.renderOuterFrames)
  mind.on('draw_click', outerFrame.clearActiveOuterFrame)
  mind.on('node_click', outerFrame.clearActiveOuterFrame)
  mind.command!.add!('ADD_OUTER_FRAME', outerFrame.addOuterFrame)
  mind.keyCommand!.addShortcut!('Del|Backspace', outerFrame.removeActiveOuterFrame)

  return {
    mind,
    root,
    childA,
    childB,
    childC,
    outerFrame,
    containerEl,
    textEditNode,
    showEditTextBoxSpy,
    createdRects,
    historySnapshots,
    cleanupDom: () => {
      containerEl.remove()
      textEditNode.remove()
    },
  }
}

const cleanupCallbacks: Array<() => void> = []

afterEach(() => {
  while (cleanupCallbacks.length > 0) {
    cleanupCallbacks.pop()?.()
  }
})

describe('思维导图外框纯领域辅助函数', () => {
  it('nodeHasOuterFrame 准确区分存在外框对象与空值', () => {
    const parent = createFakeNode('root')
    const framed = createFakeNode('a', { groupId: 'g1' }, parent)
    const plain = createFakeNode('b', null, parent)
    expect(nodeHasOuterFrame(framed)).toBe(true)
    expect(nodeHasOuterFrame(plain)).toBe(false)
    expect(nodeHasOuterFrame(null)).toBe(false)
  })

  it('collectOuterFrameGroupNodes 收集同 groupId 的全部兄弟节点，并兼容无 groupId 的单节点旧数据', () => {
    const parent = createFakeNode('root')
    const a = createFakeNode('a', { groupId: 'g1' }, parent)
    const b = createFakeNode('b', { groupId: 'g1' }, parent)
    const c = createFakeNode('c', { groupId: 'g2' }, parent)
    const legacy = createFakeNode('legacy', { text: '旧外框' }, parent)
    const plain = createFakeNode('plain', null, parent)
    parent.children = [a, b, c, legacy, plain]

    expect(collectOuterFrameGroupNodes(a)).toEqual([a, b])
    expect(collectOuterFrameGroupNodes(b)).toEqual([a, b])
    expect(collectOuterFrameGroupNodes(c)).toEqual([c])
    expect(collectOuterFrameGroupNodes(legacy)).toEqual([legacy])
    expect(collectOuterFrameGroupNodes(plain)).toEqual([])
  })

  it('isOuterFrameDashed 与 isOuterFrameTextEditing 准确判断虚线状态与编辑状态', () => {
    expect(isOuterFrameDashed({ strokeDasharray: '5,5' })).toBe(true)
    expect(isOuterFrameDashed({ strokeDasharray: 'none' })).toBe(false)
    expect(isOuterFrameDashed({ strokeDasharray: '' })).toBe(false)
    expect(isOuterFrameTextEditing({ outerFrame: { showTextEdit: true } })).toBe(true)
    expect(isOuterFrameTextEditing({ outerFrame: { showTextEdit: false } })).toBe(false)
  })
})

describe('attachMindmapOuterFrame 交互、右键菜单、只读守卫与原子变更', () => {
  it('编辑态渲染外框自动挂载宽命中环、选中态视觉增强与聚焦，并保留真实虚实线外观', () => {
    const env = createFakeOuterFrameHost({ readonly: false })
    cleanupCallbacks.push(env.cleanupDom)
    const onContextMenu = vi.fn()
    const onDeactivate = vi.fn()
    const controller = attachMindmapOuterFrame(env.mind, {
      containerEl: env.containerEl,
      isReadonly: () => false,
      getRightDownPos: () => ({ x: 100, y: 120 }),
      onContextMenu,
      onDeactivate,
    })
    cleanupCallbacks.push(() => controller.detach())

    env.mind.emit('node_tree_render_end')
    expect(env.outerFrame.outerFrameElList).toHaveLength(1)
    const frameEl: FakeSvgElement = env.outerFrame.outerFrameElList[0]
    expect(frameEl.classes.has('hc-outer-frame-rect')).toBe(true)

    const hitRect = env.createdRects.find(r => r.classes.has('hc-outer-frame-hit'))
    expect(hitRect).toBeDefined()
    expect(hitRect!.attrs.stroke).toEqual(expect.objectContaining({ color: 'transparent' }))

    // 悬停宽命中环触发高亮类
    hitRect!.emit('mouseenter')
    expect(frameEl.classes.has('hc-outer-frame-hover')).toBe(true)
    hitRect!.emit('mouseleave')
    expect(frameEl.classes.has('hc-outer-frame-hover')).toBe(false)

    // 先把焦点放在外部按钮，再点击命中环：应选中外框、加激活类、保留原始虚线并把键盘焦点拉回画布容器
    const externalBtn = document.createElement('button')
    document.body.appendChild(externalBtn)
    cleanupCallbacks.push(() => externalBtn.remove())
    externalBtn.focus()
    expect(document.activeElement).toBe(externalBtn)

    hitRect!.emit('click', { clientX: 50, clientY: 50 })
    expect(env.outerFrame.activeOuterFrame).not.toBeNull()
    expect(frameEl.classes.has('hc-outer-frame-active')).toBe(true)
    expect((frameEl.attrs.stroke as Record<string, unknown>).dasharray).toBe('5,5')
    expect(document.activeElement).toBe(env.containerEl)

    // 拖动画布后派发的 draw_click 不得清掉已选中的外框
    env.mind.emit('mousedown', { clientX: 200, clientY: 200, button: 0 })
    env.mind.emit('drag', { clientX: 240, clientY: 210 })
    env.mind.emit('draw_click', { clientX: 240, clientY: 210 })
    expect(env.outerFrame.activeOuterFrame).not.toBeNull()

    // 原地短点空白画布才取消外框选中并通知关闭外框菜单
    env.mind.emit('mousedown', { clientX: 300, clientY: 300, button: 0 })
    env.mind.emit('draw_click', { clientX: 301, clientY: 301 })
    expect(env.outerFrame.activeOuterFrame).toBeNull()
    expect(frameEl.classes.has('hc-outer-frame-active')).toBe(false)
    expect(onDeactivate).toHaveBeenCalled()
  })

  it('编辑态在外框边框、宽命中环或标题上短按右键时激活外框并弹出菜单；右键拖动画布时不弹菜单', () => {
    const env = createFakeOuterFrameHost({ readonly: false })
    cleanupCallbacks.push(env.cleanupDom)
    let rightDown = { x: 100, y: 120 }
    const received: MindmapOuterFrameContextMenuEvent[] = []
    const controller = attachMindmapOuterFrame(env.mind, {
      containerEl: env.containerEl,
      isReadonly: () => false,
      getRightDownPos: () => rightDown,
      onContextMenu: evt => received.push(evt),
    })
    cleanupCallbacks.push(() => controller.detach())

    env.mind.emit('node_tree_render_end')
    const hitRect = env.createdRects.find(r => r.classes.has('hc-outer-frame-hit'))!
    const textNode: FakeSvgElement = env.outerFrame.textNodeList[0]

    // 右键拖动超过阈值 -> 抑制菜单
    rightDown = { x: 100, y: 120 }
    hitRect.emit('contextmenu', { clientX: 130, clientY: 140 })
    expect(received).toHaveLength(0)

    // 短按右键命中环 -> 激活并上报当前外框状态
    rightDown = { x: 100, y: 120 }
    hitRect.emit('contextmenu', { clientX: 102, clientY: 121 })
    expect(received).toHaveLength(1)
    expect(received[0]).toEqual({
      x: 102,
      y: 121,
      hasText: true,
      dashed: true,
      strokeColor: '#0984e3',
    })
    expect(env.outerFrame.activeOuterFrame).not.toBeNull()

    // 在标题徽章上短按右键同样激活并触发菜单
    textNode.emit('contextmenu', { clientX: 101, clientY: 120 })
    expect(received).toHaveLength(2)
  })

  it('双击外框边框或命中环阻止冒泡到空白画布建节点，改为直接进入外框标题编辑', () => {
    const env = createFakeOuterFrameHost({ readonly: false })
    cleanupCallbacks.push(env.cleanupDom)
    const controller = attachMindmapOuterFrame(env.mind, {
      containerEl: env.containerEl,
      isReadonly: () => false,
      getRightDownPos: () => null,
      onContextMenu: vi.fn(),
    })
    cleanupCallbacks.push(() => controller.detach())

    env.mind.emit('node_tree_render_end')
    const hitRect = env.createdRects.find(r => r.classes.has('hc-outer-frame-hit'))!
    const stopPropagation = vi.fn()
    hitRect.emit('dblclick', { stopPropagation })
    expect(stopPropagation).toHaveBeenCalled()
    expect(env.showEditTextBoxSpy).toHaveBeenCalledTimes(1)
    expect(controller.isTextEditing()).toBe(true)

    // 按 Escape 取消编辑且不污染数据
    const escEvent = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    env.textEditNode.dispatchEvent(escEvent)
    expect(controller.isTextEditing()).toBe(false)
    expect(env.childA.getData('outerFrame')).toEqual(expect.objectContaining({ text: '分组A' }))
  })

  it('清除标题、切换虚实线、切换配色、删除外框与从节点移除外框均为原子单步历史，且真正清空残留文字', () => {
    const env = createFakeOuterFrameHost({ readonly: false })
    cleanupCallbacks.push(env.cleanupDom)
    const onDelete = vi.fn()
    env.mind.on('outer_frame_delete', onDelete)
    const controller = attachMindmapOuterFrame(env.mind, {
      containerEl: env.containerEl,
      isReadonly: () => false,
      getRightDownPos: () => null,
      onContextMenu: vi.fn(),
    })
    cleanupCallbacks.push(() => controller.detach())

    env.mind.emit('node_tree_render_end')
    const frameEl: FakeSvgElement = env.outerFrame.outerFrameElList[0]
    const textNode: FakeSvgElement = env.outerFrame.textNodeList[0]

    // 通过节点 API 选中外框
    expect(controller.selectNodeOuterFrame(env.childB)).toBe(true)
    expect(env.outerFrame.activeOuterFrame).not.toBeNull()

    // 1. 清除标题：同步写入全部同组节点（单次历史），并修复库原生 bug 真正清空 textNode
    controller.clearActiveOuterFrameText()
    expect(env.historySnapshots).toHaveLength(1)
    expect((env.childA.getData('outerFrame') as Record<string, unknown>).text).toBe('')
    expect((env.childB.getData('outerFrame') as Record<string, unknown>).text).toBe('')
    expect(textNode.childrenCount).toBe(0)
    expect(env.outerFrame.activeOuterFrame).not.toBeNull()

    // 清空标题后再次点编辑标题：先渲染默认占位定位再打开编辑框
    controller.editActiveOuterFrameText()
    expect(textNode.childrenCount).toBe(1)
    expect(env.showEditTextBoxSpy).toHaveBeenCalledWith(textNode)
    env.outerFrame.hideEditTextBox()

    // 2. 切换为实线边框：即时呈现实线且仍保持选中态
    controller.toggleActiveOuterFrameDashed()
    expect(env.historySnapshots).toHaveLength(2)
    expect((env.childA.getData('outerFrame') as Record<string, unknown>).strokeDasharray).toBe('none')
    expect((env.childB.getData('outerFrame') as Record<string, unknown>).strokeDasharray).toBe('none')
    expect((frameEl.attrs.stroke as Record<string, unknown>).dasharray).toBe('none')
    expect(env.outerFrame.activeOuterFrame).not.toBeNull()

    // 3. 应用配色预设：同步更新边框色、底色与标题色且保持选中态
    const emerald = MINDMAP_OUTER_FRAME_PRESETS.find(p => p.id === 'emerald')!
    controller.applyActiveOuterFrameColor(emerald)
    expect(env.historySnapshots).toHaveLength(3)
    expect(env.childA.getData('outerFrame')).toEqual(
      expect.objectContaining({
        strokeColor: emerald.strokeColor,
        fill: emerald.fill,
        textFill: emerald.textFill,
      }),
    )
    expect(env.childB.getData('outerFrame')).toEqual(
      expect.objectContaining({
        strokeColor: emerald.strokeColor,
      }),
    )
    expect(env.outerFrame.activeOuterFrame).not.toBeNull()

    // 4. 删除当前激活外框（也同步覆盖 Del/Backspace 快捷键路径）：单步原子清除全组外框
    env.mind.triggerShortcut('Del|Backspace')
    expect(env.historySnapshots).toHaveLength(4)
    expect(env.childA.getData('outerFrame')).toBeNull()
    expect(env.childB.getData('outerFrame')).toBeNull()
    expect(env.outerFrame.outerFrameElList).toHaveLength(0)
    expect(onDelete).toHaveBeenCalledTimes(1)

    // 5. 从节点右键直接「移除外框」：同样清除整个同组外框
    env.childA.data.outerFrame = { groupId: 'g2', text: '新组' }
    env.childB.data.outerFrame = { groupId: 'g2', text: '新组' }
    env.mind.emit('node_tree_render_end')
    expect(env.outerFrame.outerFrameElList).toHaveLength(1)

    expect(controller.removeNodeOuterFrame(env.childB)).toBe(true)
    expect(env.childA.getData('outerFrame')).toBeNull()
    expect(env.childB.getData('outerFrame')).toBeNull()
    expect(env.outerFrame.outerFrameElList).toHaveLength(0)
  })

  it('只读态严格禁止外框点击激活、双击编辑、右键菜单与按键删除', () => {
    const env = createFakeOuterFrameHost({ readonly: true })
    cleanupCallbacks.push(env.cleanupDom)
    const onContextMenu = vi.fn()
    const controller = attachMindmapOuterFrame(env.mind, {
      containerEl: env.containerEl,
      isReadonly: () => true,
      getRightDownPos: () => ({ x: 100, y: 120 }),
      onContextMenu,
    })
    cleanupCallbacks.push(() => controller.detach())

    env.mind.emit('node_tree_render_end')
    const frameEl: FakeSvgElement = env.outerFrame.outerFrameElList[0]
    const textNode: FakeSvgElement = env.outerFrame.textNodeList[0]

    frameEl.emit('click')
    textNode.emit('click')
    textNode.emit('dblclick')
    frameEl.emit('contextmenu', { clientX: 100, clientY: 120 })
    env.mind.triggerShortcut('Del|Backspace')

    expect(env.outerFrame.activeOuterFrame).toBeNull()
    expect(env.showEditTextBoxSpy).not.toHaveBeenCalled()
    expect(onContextMenu).not.toHaveBeenCalled()
    expect(env.childA.getData('outerFrame')).not.toBeNull()
  })

  it('构造期已同步渲染的历史外框在挂载后立即可选中/右键，平移画布松手不误选中，且 detach 完全还原', () => {
    const env = createFakeOuterFrameHost({ readonly: false })
    cleanupCallbacks.push(env.cleanupDom)
    // 模拟 new MindMap(...) 构造期内已经跑完一次首轮外框渲染
    env.mind.emit('node_tree_render_end')
    expect(env.outerFrame.outerFrameElList).toHaveLength(1)
    expect(env.outerFrame.outerFrameElList[0].classes.has('hc-outer-frame-rect')).toBe(false)

    const onContextMenu = vi.fn()
    const controller = attachMindmapOuterFrame(env.mind, {
      containerEl: env.containerEl,
      isReadonly: () => false,
      getRightDownPos: () => ({ x: 80, y: 90 }),
      onContextMenu,
    })

    // 挂载后立刻为已存在外框补齐宽命中环与右键能力
    const frameEl: FakeSvgElement = env.outerFrame.outerFrameElList[0]
    expect(frameEl.classes.has('hc-outer-frame-rect')).toBe(true)
    const hitRect = env.createdRects.find(r => r.classes.has('hc-outer-frame-hit') && !r.removed)!
    expect(hitRect).toBeDefined()

    // 从外框内部拖动画布平移后松手触发 click，不得误选中外框
    env.mind.emit('mousedown', { clientX: 60, clientY: 60, button: 0 })
    env.mind.emit('drag', { clientX: 120, clientY: 80 })
    frameEl.emit('click', { clientX: 120, clientY: 80 })
    expect(env.outerFrame.activeOuterFrame).toBeNull()

    // 正常右键命中
    hitRect.emit('contextmenu', { clientX: 81, clientY: 90 })
    expect(onContextMenu).toHaveBeenCalledTimes(1)

    // 卸载清理命中环与追加样式
    controller.detach()
    expect(hitRect.removed).toBe(true)
    expect(env.mind.removeAppendCss).toHaveBeenCalledWith('hc-mindmap-outer-frame')
  })

  it('允许自由外框交叠与同级嵌套：框选“框内节点+框外节点”新建外框时完整保留旧框并生成新框，且各自独立改色与删除', () => {
    const env = createFakeOuterFrameHost({ readonly: false })
    cleanupCallbacks.push(env.cleanupDom)
    const controller = attachMindmapOuterFrame(env.mind, {
      containerEl: env.containerEl,
      isReadonly: () => false,
      getRightDownPos: () => ({ x: 80, y: 90 }),
      onContextMenu: vi.fn(),
    })
    cleanupCallbacks.push(() => controller.detach())

    env.mind.emit('node_tree_render_end')
    expect(env.outerFrame.outerFrameElList).toHaveLength(1)

    // 已有外框 g1 包裹 [childA, childB]；现在多选 [childB(框内), childC(框外)] 新建外框 -> 两者同时被新框包裹，旧框 g1 完整保留
    env.mind.execCommand('ADD_OUTER_FRAME', [env.childB, env.childC])
    expect(env.outerFrame.outerFrameElList).toHaveLength(2)

    const bFrames = env.childB.getData('outerFrames') as Array<Record<string, unknown>>
    expect(Array.isArray(bFrames)).toBe(true)
    expect(bFrames).toHaveLength(2)
    expect(bFrames[0].groupId).toBe('g1')
    expect(bFrames[1].groupId).not.toBe('g1')
    // 自动切到与旧蓝框不同的配色预设
    expect(bFrames[1].strokeColor).not.toBe('#0984e3')

    // 选中并删除新框（childC 只属于新框）-> 仅删新框，旧框 g1（[childA, childB]）完好无损
    expect(controller.selectNodeOuterFrame(env.childC)).toBe(true)
    controller.removeActiveOuterFrame()
    expect(env.outerFrame.outerFrameElList).toHaveLength(1)
    expect(env.childC.getData('outerFrame')).toBeNull()
    expect((env.childB.getData('outerFrame') as Record<string, unknown>).groupId).toBe('g1')
    expect(env.childB.getData('outerFrames')).toBeNull()
  })

  it('多选包含父节点与部分子节点新建外框时标记 scope=exact，精确只框所选节点而不吞掉未选兄弟', () => {
    const env = createFakeOuterFrameHost({ readonly: false })
    cleanupCallbacks.push(env.cleanupDom)
    const sub1 = createFakeNode('sub1', { groupId: 'inner-sub', text: '子小框' }, env.childC, { left: 360, top: 120 })
    const sub2 = createFakeNode('sub2', { groupId: 'inner-sub', text: '子小框' }, env.childC, { left: 360, top: 180 })
    env.childC.children = [sub1, sub2]

    const controller = attachMindmapOuterFrame(env.mind, {
      containerEl: env.containerEl,
      isReadonly: () => false,
      getRightDownPos: () => ({ x: 80, y: 90 }),
      onContextMenu: vi.fn(),
    })
    cleanupCallbacks.push(() => controller.detach())

    env.mind.emit('node_tree_render_end')
    // 多选 [childC, sub1]（刻意不选 sub2）新建外框 -> 两者都挂上 scope: 'exact'，sub2 完全不受影响
    env.mind.execCommand('ADD_OUTER_FRAME', [env.childC, sub1])
    const cFrame = env.childC.getData('outerFrame') as Record<string, unknown>
    expect(cFrame?.scope).toBe('exact')
    const sub1Frames = sub1.getData('outerFrames') as Array<Record<string, unknown>>
    expect(sub1Frames).toHaveLength(2)
    expect(sub1Frames[1].groupId).toBe(cFrame.groupId)
    expect(sub1Frames[1].scope).toBe('exact')
    expect(sub2.getData('outerFrames')).toBeUndefined()
    expect((sub2.getData('outerFrame') as Record<string, unknown>).groupId).toBe('inner-sub')
  })
})

describe('外框与节点右键菜单构造器', () => {
  it('节点已有外框时展示「选中外框」与「移除外框」，无外框时展示「添加外框」', () => {
    const onAddOuterFrame = vi.fn()
    const onSelectOuterFrame = vi.fn()
    const onRemoveOuterFrame = vi.fn()
    const baseHandlers = {
      isRoot: false,
      hasChildren: false,
      expanded: true,
      onEditNode: vi.fn(),
      onInsertChild: vi.fn(),
      onInsertSibling: vi.fn(),
      onToggleExpand: vi.fn(),
      onCopy: vi.fn(),
      onCut: vi.fn(),
      onPaste: vi.fn(),
      onAddGeneralization: vi.fn(),
      onAddAssociativeLine: vi.fn(),
      onAddOuterFrame,
      onSelectOuterFrame,
      onRemoveOuterFrame,
      onRemoveNode: vi.fn(),
      onRemoveCurrentNode: vi.fn(),
    }

    const plainItems = buildMindmapNodeContextMenuItems({ ...baseHandlers, hasOuterFrame: false })
    expect(plainItems.some(i => i.id === 'add-outer-frame')).toBe(true)
    expect(plainItems.some(i => i.id === 'remove-outer-frame')).toBe(false)

    const framedItems = buildMindmapNodeContextMenuItems({ ...baseHandlers, hasOuterFrame: true })
    expect(framedItems.some(i => i.id === 'add-outer-frame')).toBe(false)
    const selectItem = framedItems.find(i => i.id === 'select-outer-frame') as any
    const removeItem = framedItems.find(i => i.id === 'remove-outer-frame') as any
    expect(selectItem?.label).toBe('选中外框')
    expect(removeItem?.label).toBe('移除外框')
    selectItem.onSelect()
    removeItem.onSelect()
    expect(onSelectOuterFrame).toHaveBeenCalledTimes(1)
    expect(onRemoveOuterFrame).toHaveBeenCalledTimes(1)

    // 多选多个节点时：同时提供「添加外框」（支持合并成框）与「移除外框」（当选中集合含已有外框时），并禁用单节点专属动作
    const multiItems = buildMindmapNodeContextMenuItems({
      ...baseHandlers,
      selectedCount: 3,
      hasOuterFrame: true,
    })
    expect((multiItems.find(i => i.id === 'edit-node') as any)?.disabled).toBe(true)
    expect((multiItems.find(i => i.id === 'add-associative-line') as any)?.disabled).toBe(true)
    expect(multiItems.some(i => i.id === 'add-outer-frame')).toBe(true)
    expect(multiItems.some(i => i.id === 'remove-outer-frame')).toBe(true)
    expect(multiItems.some(i => i.id === 'select-outer-frame')).toBe(false)
  })

  it('外框右键菜单提供编辑标题、清除标题、虚实线切换、配色二级菜单与删除外框', () => {
    const onEditTitle = vi.fn()
    const onClearTitle = vi.fn()
    const onToggleDashed = vi.fn()
    const onSelectColor = vi.fn()
    const onRemoveOuterFrame = vi.fn()

    const items = buildMindmapOuterFrameContextMenuItems({
      hasText: false,
      dashed: true,
      strokeColor: MINDMAP_OUTER_FRAME_PRESETS[0].strokeColor,
      onEditTitle,
      onClearTitle,
      onToggleDashed,
      onSelectColor,
      onRemoveOuterFrame,
    })

    const editItem = items.find(i => i.id === 'outer-frame-edit-title') as any
    const clearItem = items.find(i => i.id === 'outer-frame-clear-title') as any
    const dashItem = items.find(i => i.id === 'outer-frame-toggle-dashed') as any
    const colorItem = items.find(i => i.id === 'outer-frame-color') as any
    const removeItem = items.find(i => i.id === 'outer-frame-remove') as any

    expect(editItem.label).toBe('编辑外框标题')
    expect(clearItem.disabled).toBe(true)
    expect(dashItem.label).toBe('改为实线边框')
    expect(colorItem.children).toHaveLength(MINDMAP_OUTER_FRAME_PRESETS.length)
    expect(removeItem.danger).toBe(true)

    editItem.onSelect()
    dashItem.onSelect()
    colorItem.children[1].onSelect()
    removeItem.onSelect()
    expect(onEditTitle).toHaveBeenCalledTimes(1)
    expect(onToggleDashed).toHaveBeenCalledTimes(1)
    expect(onSelectColor).toHaveBeenCalledWith(MINDMAP_OUTER_FRAME_PRESETS[1])
    expect(onRemoveOuterFrame).toHaveBeenCalledTimes(1)
  })
})
