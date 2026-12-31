// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import * as React from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react'
import { ColorPresetProvider } from '../../ui/colorPresetContext'
import { getColorPreset } from '../../ui/colorPresets'

/**
 * 行为锁定测试（096 · 思维导图面）：
 * 锁定「容器宽高为 0 时不得实例化导图库、尺寸就绪后再实例化、卸载即销毁」这一运行时语义，
 * 以及「画布容器必须带确定高度」的布局约定（否则 height:100% 在流式宿主里解析为 0）。
 */

const mocks = vi.hoisted(() => {
  const instances: FakeMindMap[] = []
  const observers: FakeResizeObserver[] = []

  const root = {
    isRoot: true,
    children: [{}],
    getData: (key: string) => (key === 'uid' ? 'root-uid' : key === 'expand' ? true : key === 'text' ? '根' : ''),
  }
  const childNode = {
    isRoot: false,
    children: [{}],
    getData: (key: string) => (key === 'uid' ? 'node-uid' : key === 'expand' ? true : key === 'text' ? '子节点' : ''),
  }
  const collapsedLeafNode = {
    isRoot: false,
    children: [],
    getData: (key: string) => (key === 'uid' ? 'leaf-uid' : key === 'expand' ? false : key === 'text' ? '叶节点' : ''),
  }

  class FakeMindMap {
    handlers = new Map<string, Array<(...args: any[]) => void>>()
    options: Record<string, unknown>
    callOrder: string[] = []
    width = 800
    height = 600
    editNodeClassList = ['smm-node-edit-wrap']
    view = {
      scale: 1,
      x: 0,
      y: 0,
      sx: 0,
      sy: 0,
      setScale: vi.fn(),
      fit: vi.fn(),
      transform: vi.fn(),
      emitEvent: vi.fn(),
      scaleInCenter: vi.fn(),
    }
    toPos = vi.fn((x: number, y: number) => ({ x, y }))
    draw = {
      transform: vi.fn(() => ({ scaleX: 1, scaleY: 1, translateX: 0, translateY: 0 })),
    }
    event = {
      isLeftMousedown: false,
      isRightMousedown: false,
      isMiddleMousedown: false,
      mousemovePos: { x: 0, y: 0 },
      emit: vi.fn(),
    }
    select = {
      onMousedown: vi.fn(),
    }
    drag = {
      isDragging: false,
      offsetX: 0,
      offsetY: 0,
      drawTransform: { scaleX: 1, scaleY: 1, translateX: 0, translateY: 0 },
    }
    destroy = vi.fn()
    setData = vi.fn()
    setLayout = vi.fn()
    setThemeConfig = vi.fn()
    render = vi.fn()
    reRender = vi.fn()
    resize = vi.fn()
    appendCss = vi.fn()
    execCommand = vi.fn()
    export = vi.fn(async (format: string) => `data:application/octet-stream;base64,${format}`)
    associativeLine = {
      createLine: vi.fn(),
    }
    rainbowLines = {
      updateRainLinesConfig: vi.fn(),
    }
    keyCommand = {
      addShortcut: vi.fn(),
      removeShortcut: vi.fn(),
    }
    command = {
      originAddHistory: vi.fn(() => {
        this.callOrder.push('originAddHistory')
      }),
    }
    renderer = {
      root,
      activeNodeList: [] as unknown[],
      beingCopyData: null as unknown,
      findNodeByUid: vi.fn((uid: string) => (uid === 'node-uid' ? childNode : null)),
      setRootNodeCenter: vi.fn(),
      copy: vi.fn(() => {
        this.renderer.beingCopyData = [{ data: { text: '子节点' }, children: [] }]
      }),
      cut: vi.fn(() => {
        this.renderer.beingCopyData = [{ data: { text: '子节点' }, children: [] }]
      }),
      paste: vi.fn(),
      renderTimer: null as number | ReturnType<typeof setTimeout> | null,
      emitNodeActiveEventTimer: null as number | ReturnType<typeof setTimeout> | null,
      textEdit: {
        isShowTextEdit: vi.fn(() => false),
        getCurrentEditNode: vi.fn(() => null),
        show: vi.fn(async (_params?: unknown) => {}),
        hideEditTextBox: vi.fn(),
        updateTextEditNode: vi.fn(),
      },
    }
    static usePlugin = vi.fn()
    on = vi.fn((event: string, handler: (...args: any[]) => void) => {
      if (event === 'data_change') this.callOrder.push('on:data_change')
      const list = this.handlers.get(event) ?? []
      list.push(handler)
      this.handlers.set(event, list)
    })
    off = vi.fn((event: string, handler: (...args: any[]) => void) => {
      const list = this.handlers.get(event) ?? []
      this.handlers.set(
        event,
        list.filter(item => item !== handler),
      )
    })
    constructor(options: { el?: HTMLElement | null; viewData?: { state?: { scale?: number; x?: number; y?: number; sx?: number; sy?: number } } }) {
      const el = options?.el
      if (!el || el.clientWidth <= 0 || el.clientHeight <= 0) {
        throw new Error('容器元素el的宽高不能为0')
      }
      this.width = el.clientWidth
      this.height = el.clientHeight
      if (options.viewData?.state) {
        const st = options.viewData.state
        if (typeof st.scale === 'number') this.view.scale = st.scale
        if (typeof st.x === 'number') this.view.x = st.x
        if (typeof st.y === 'number') this.view.y = st.y
        if (typeof st.sx === 'number') this.view.sx = st.sx
        if (typeof st.sy === 'number') this.view.sy = st.sy
      }
      this.options = options as unknown as Record<string, unknown>
      instances.push(this)
    }
  }

  class FakeResizeObserver {
    constructor(public callback: ResizeObserverCallback) {
      observers.push(this)
    }
    observe = vi.fn()
    unobserve = vi.fn()
    disconnect = vi.fn()
    trigger() {
      this.callback([], this as unknown as ResizeObserver)
    }
  }

  return { instances, observers, FakeMindMap, FakeResizeObserver, root, childNode, collapsedLeafNode }
})

vi.mock('./mindmapEngine', () => ({ MindMap: mocks.FakeMindMap }))

import { MindmapCanvas } from './MindmapCanvas'
import { clearSharedMindmapClipboard } from './mindmapClipboard'

beforeAll(() => {
  ;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
  ;(globalThis as any).ResizeObserver = mocks.FakeResizeObserver
  if (!globalThis.requestAnimationFrame) {
    ;(globalThis as any).requestAnimationFrame = (cb: FrameRequestCallback) => setTimeout(() => cb(0), 0)
  }
  if (!globalThis.cancelAnimationFrame) {
    ;(globalThis as any).cancelAnimationFrame = (id: number) => clearTimeout(id)
  }
})

const originalClientWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth')
const originalClientHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight')

function mockSize(w: number, h: number) {
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => w })
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => h })
}

function restoreSize() {
  if (originalClientWidth) Object.defineProperty(HTMLElement.prototype, 'clientWidth', originalClientWidth)
  else delete (HTMLElement.prototype as any).clientWidth
  if (originalClientHeight) Object.defineProperty(HTMLElement.prototype, 'clientHeight', originalClientHeight)
  else delete (HTMLElement.prototype as any).clientHeight
}

let activeRoot: Root | null = null
let host: HTMLDivElement | null = null

beforeEach(() => {
  mocks.instances.length = 0
  mocks.observers.length = 0
  clearSharedMindmapClipboard()
})

afterEach(() => {
  if (activeRoot) {
    act(() => activeRoot!.unmount())
    activeRoot = null
  }
  if (host) {
    host.remove()
    host = null
  }
  restoreSize()
})

function renderCanvas(
  readonly = true,
  extra?: {
    content?: string
    theme?: string
    rainbowLines?: boolean
    visible?: boolean
    shortcuts?: Record<string, string>
    clipboard?: { writeText: (text: string) => Promise<void>; readText?: () => Promise<string> }
    onContentChange?: (next: string) => void
    onToggleRainbowLines?: (next: boolean) => void
    onDownloadFile?: (url: string, fileName: string) => void
    onUploadFiles?: (files: File[]) => Promise<any[]>
    onResourcesAdded?: (resources: any[]) => void
    onPlayingChange?: (playing: boolean) => void
  },
): HTMLDivElement {
  host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  activeRoot = root
  act(() => {
    root.render(
      React.createElement(MindmapCanvas, {
        content: extra?.content ?? '{"data":{"text":"根"},"children":[]}',
        readonly,
        layout: 'mindMap',
        theme: extra?.theme ?? 'default',
        rainbowLines: extra?.rainbowLines ?? false,
        scale: 1,
        visible: extra?.visible,
        shortcuts: extra?.shortcuts,
        clipboard: extra?.clipboard,
        onContentChange: extra?.onContentChange,
        onToggleRainbowLines: extra?.onToggleRainbowLines,
        onDownloadFile: extra?.onDownloadFile,
        onUploadFiles: extra?.onUploadFiles,
        onResourcesAdded: extra?.onResourcesAdded,
        onPlayingChange: extra?.onPlayingChange,
      }),
    )
  })
  return host
}

describe('MindmapCanvas 尺寸语义', () => {
  it('容器宽高为 0 时不实例化导图库，也不抛错', () => {
    mockSize(0, 0)
    expect(() => renderCanvas()).not.toThrow()
    expect(mocks.instances).toHaveLength(0)
    expect(mocks.observers.length).toBeGreaterThan(0)
  })

  it('尺寸就绪后（ResizeObserver 触发）实例化一次', () => {
    mockSize(0, 0)
    renderCanvas()
    expect(mocks.instances).toHaveLength(0)

    mockSize(800, 600)
    act(() => {
      for (const observer of mocks.observers) observer.trigger()
    })
    expect(mocks.instances).toHaveLength(1)
  })

  it('尺寸已就绪时挂载即实例化', () => {
    mockSize(800, 600)
    renderCanvas()
    expect(mocks.instances).toHaveLength(1)
  })

  it('侧边栏收起/展开或窗口缩放导致画布尺寸变化时，持续同步调用 mind.resize() 避免 SVG 裁剪', () => {
    mockSize(800, 600)
    renderCanvas()
    expect(mocks.instances).toHaveLength(1)
    const instance = mocks.instances[0]
    expect(mocks.observers.length).toBeGreaterThan(0)
    expect(instance.resize).not.toHaveBeenCalled()

    // 侧边栏收起，画布变宽：必须通知导图库扩容 SVG
    mockSize(1080, 600)
    act(() => {
      for (const observer of mocks.observers) observer.trigger()
    })
    expect(instance.resize).toHaveBeenCalledTimes(1)

    // 相同尺寸的重复回调不冗余触发 resize
    act(() => {
      for (const observer of mocks.observers) observer.trigger()
    })
    expect(instance.resize).toHaveBeenCalledTimes(1)

    // 切换页签隐藏（尺寸归零）时不得调用 resize，避免导图库抛宽高为 0 异常
    mockSize(0, 0)
    act(() => {
      for (const observer of mocks.observers) observer.trigger()
    })
    expect(instance.resize).toHaveBeenCalledTimes(1)

    // 再次展开侧边栏（画布缩回 860×600）：继续准确同步
    mockSize(860, 600)
    act(() => {
      for (const observer of mocks.observers) observer.trigger()
    })
    expect(instance.resize).toHaveBeenCalledTimes(2)
  })

  it('卸载时销毁导图实例并清理未执行的内部渲染定时器，防止快速切阅读/编辑态时残留回调空指针', async () => {
    mockSize(800, 600)
    renderCanvas()
    expect(mocks.instances).toHaveLength(1)
    const instance = mocks.instances[0]
    const leakedRenderCallback = vi.fn()
    instance.renderer.renderTimer = setTimeout(leakedRenderCallback, 0)
    const createContent = instance.options.customCreateNodeContent as ((node: any) => HTMLElement | null) | undefined

    act(() => activeRoot!.unmount())
    activeRoot = null
    expect(instance.destroy).toHaveBeenCalledTimes(1)
    expect(instance.renderer.renderTimer).toBeNull()
    expect(createContent?.({ getData: (k: string) => (k === 'text' ? '[[note_id=n1]]' : '') })).toBeNull()

    await new Promise(resolve => setTimeout(resolve, 20))
    expect(leakedRenderCallback).not.toHaveBeenCalled()
  })

  it('画布容器带确定高度，避免 height:100% 在流式宿主中解析为 0', () => {
    mockSize(800, 600)
    const root = renderCanvas()
    const canvas = root.firstElementChild as HTMLElement | null
    expect(canvas).not.toBeNull()
    expect(Number.parseInt(canvas!.style.minHeight || '0', 10)).toBeGreaterThan(0)
  })
})

function findAddChildButton(root: HTMLElement): HTMLButtonElement | null {
  return root.querySelector('button[aria-label="添加子节点"]')
}

function getCanvasContainer(root: HTMLElement): HTMLElement {
  return (root.firstElementChild as HTMLElement).firstElementChild as HTMLElement
}

function dispatchNodeActive(instance: InstanceType<typeof mocks.FakeMindMap>, list: unknown[]): void {
  act(() => {
    for (const handler of instance.handlers.get('node_active') ?? []) handler(null, list)
  })
}

function dispatchBlankDblclick(root: HTMLElement): void {
  act(() => {
    getCanvasContainer(root).dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
  })
}

describe('MindmapCanvas 引擎装配与交互配置', () => {
  it('编辑态同样启用左键拖动画布、保留右键拖动画布，并把框选收敛为 Ctrl+左键', () => {
    mockSize(800, 600)
    host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    activeRoot = root
    act(() => {
      root.render(
        React.createElement(MindmapCanvas, {
          content: '{"data":{"text":"根"},"children":[]}',
          readonly: false,
          layout: 'logicalStructure',
          theme: 'default',
          scale: 1,
        }),
      )
    })
    const instance = mocks.instances[0]
    expect(instance.options.useLeftKeySelectionRightKeyDrag).toBe(false)
    expect(typeof instance.options.customHandleMousewheel).toBe('function')
    expect(instance.options.rainbowLinesConfig).toEqual({ open: true })

    // 普通右键按下不得触发 Select 框选；仅 Ctrl + 左键触发 Select 框选
    for (const h of instance.handlers.get('mousedown') ?? []) {
      h({ ctrlKey: false, metaKey: false, button: 2, which: 3 })
    }
    expect(instance.select.onMousedown).not.toHaveBeenCalled()

    const ctrlLeft = { ctrlKey: true, metaKey: false, button: 0, which: 1 }
    for (const h of instance.handlers.get('mousedown') ?? []) {
      h(ctrlLeft)
    }
    expect(instance.select.onMousedown).toHaveBeenCalledTimes(1)
    expect(instance.select.onMousedown).toHaveBeenCalledWith(ctrlLeft)

    // 编辑态同样保留右键拖动画布桥接
    const rightMoveEvent = { ctrlKey: false, metaKey: false, preventDefault: vi.fn() }
    const rightState = { isLeftMousedown: false, isRightMousedown: true, isMiddleMousedown: false }
    for (const h of instance.handlers.get('mousemove') ?? []) {
      h(rightMoveEvent, rightState)
    }
    expect(instance.event.emit).toHaveBeenCalledWith('drag', rightMoveEvent, rightState)
  })

  it('阅读态启用左键拖动画布，同时保留右键拖动画布能力，并通过只读样式与空回调屏蔽快捷加号（不污染全局原型）', () => {
    mockSize(800, 600)
    const rootEl = renderCanvas(true)
    const instance = mocks.instances[0]
    expect(instance.options.useLeftKeySelectionRightKeyDrag).toBe(false)
    expect(instance.options.isShowCreateChildBtnIcon).toBeUndefined()
    expect(typeof instance.options.customQuickCreateChildBtnClick).toBe('function')
    expect(rootEl.querySelector('[data-mindmap-canvas-shell="1"]')?.getAttribute('data-readonly')).toBe('1')
    expect(instance.appendCss).toHaveBeenCalledWith(
      'hc-mindmap-readonly-ui',
      expect.stringContaining('.smm-quick-create-child-btn'),
    )

    // 右键拖动桥接：单按右键移动时转发 drag 事件，保持右键也能拖动画布
    const rightMoveEvent = { preventDefault: vi.fn() }
    const rightState = { isLeftMousedown: false, isRightMousedown: true, isMiddleMousedown: false }
    for (const h of instance.handlers.get('mousemove') ?? []) {
      h(rightMoveEvent, rightState)
    }
    expect(rightMoveEvent.preventDefault).toHaveBeenCalledTimes(1)
    expect(instance.event.emit).toHaveBeenCalledWith('drag', rightMoveEvent, rightState)

    // 左键已按下时由引擎自身发射 drag，不再重复桥接
    instance.event.emit.mockClear()
    const bothState = { isLeftMousedown: true, isRightMousedown: true, isMiddleMousedown: false }
    for (const h of instance.handlers.get('mousemove') ?? []) {
      h(rightMoveEvent, bothState)
    }
    expect(instance.event.emit).not.toHaveBeenCalled()
  })
})

describe('MindmapCanvas 添加节点交互', () => {
  it('编辑态：无选中时「添加子节点」置灰，选中后可用并调用插入命令', () => {
    mockSize(800, 600)
    const host = renderCanvas(false)
    const instance = mocks.instances[0]

    expect(findAddChildButton(host)!.disabled).toBe(true)

    dispatchNodeActive(instance, [mocks.childNode])
    const button = findAddChildButton(host)!
    expect(button.disabled).toBe(false)

    act(() => button.click())
    expect(instance.execCommand).toHaveBeenCalledWith('INSERT_CHILD_NODE')
  })

  it('编辑态：双击空白处在最近选中的节点下新增子节点', () => {
    mockSize(800, 600)
    const host = renderCanvas(false)
    const instance = mocks.instances[0]

    dispatchNodeActive(instance, [mocks.childNode])
    dispatchNodeActive(instance, [])
    dispatchBlankDblclick(host)

    expect(instance.renderer.findNodeByUid).toHaveBeenCalledWith('node-uid')
    expect(instance.execCommand).toHaveBeenCalledWith('INSERT_CHILD_NODE', true, [mocks.childNode])
  })

  it('编辑态：从未选中过节点时，双击空白处新增到根节点', () => {
    mockSize(800, 600)
    const host = renderCanvas(false)
    const instance = mocks.instances[0]

    dispatchBlankDblclick(host)

    expect(instance.execCommand).toHaveBeenCalledWith('INSERT_CHILD_NODE', true, [mocks.root])
  })

  it('阅读态：不显示「添加子节点」，双击空白处不插入', () => {
    mockSize(800, 600)
    const host = renderCanvas(true)
    const instance = mocks.instances[0]

    expect(findAddChildButton(host)).toBeNull()
    dispatchBlankDblclick(host)

    expect(instance.execCommand).not.toHaveBeenCalled()
  })
})

function dispatchDataChange(instance: InstanceType<typeof mocks.FakeMindMap>, data: unknown): void {
  act(() => {
    for (const handler of instance.handlers.get('data_change') ?? []) handler(data)
  })
}

describe('MindmapCanvas 外部同步与防误脏', () => {
  it('关闭构造期延迟入栈，并在绑定 data_change 之前同步写入初始历史', () => {
    mockSize(800, 600)
    const onContentChange = vi.fn()
    renderCanvas(false, { onContentChange })
    const instance = mocks.instances[0]

    expect(instance.options.addHistoryOnInit).toBe(false)
    expect(instance.command.originAddHistory).toHaveBeenCalledTimes(1)
    expect(instance.callOrder.indexOf('originAddHistory')).toBeLessThan(instance.callOrder.indexOf('on:data_change'))
    expect(onContentChange).not.toHaveBeenCalled()
  })

  it('外部刷新触发 setData 后，引擎仅补全运行态字段的 data_change 回声不得触发 onContentChange', () => {
    mockSize(800, 600)
    const onContentChange = vi.fn()
    renderCanvas(false, {
      content: '{"data":{"text":"旧根"},"children":[]}',
      onContentChange,
    })
    const instance = mocks.instances[0]

    const externalContent = JSON.stringify({
      data: { text: '外部更新根' },
      children: [{ data: { text: '子项' }, children: [] }],
    })
    act(() => {
      activeRoot!.render(
        React.createElement(MindmapCanvas, {
          content: externalContent,
          readonly: false,
          layout: 'mindMap',
          theme: 'default',
          scale: 1,
          onContentChange,
        }),
      )
    })
    expect(instance.setData).toHaveBeenCalledTimes(1)

    // 模拟 simple-mind-map + MindMapLayoutPro 在 setData 后 100ms 发出的水合回声（注入 uid/expand/isActive/dir/smmVersion）。
    dispatchDataChange(instance, {
      smmVersion: '0.14.0-fix.3',
      data: { text: '外部更新根', uid: 'root-uid', expand: true, isActive: false },
      children: [{ data: { text: '子项', uid: 'child-uid', expand: true, isActive: false, dir: 'right' }, children: [] }],
    })

    expect(onContentChange).not.toHaveBeenCalled()

    // 随后真实用户编辑必须照常上报。
    dispatchDataChange(instance, {
      smmVersion: '0.14.0-fix.3',
      data: { text: '用户改过的根', uid: 'root-uid', expand: true, isActive: false },
      children: [{ data: { text: '子项', uid: 'child-uid', expand: true, isActive: false }, children: [] }],
    })

    expect(onContentChange).toHaveBeenCalledTimes(1)
  })

  it('即使在 setData 之后立刻发生真实用户改动，也不能被误当成回声吞掉', () => {
    mockSize(800, 600)
    const onContentChange = vi.fn()
    renderCanvas(false, {
      content: '{"data":{"text":"旧根"},"children":[]}',
      onContentChange,
    })
    const instance = mocks.instances[0]

    act(() => {
      activeRoot!.render(
        React.createElement(MindmapCanvas, {
          content: '{"data":{"text":"外部根"},"children":[]}',
          readonly: false,
          layout: 'mindMap',
          theme: 'default',
          scale: 1,
          onContentChange,
        }),
      )
    })

    dispatchDataChange(instance, {
      smmVersion: '0.14.0-fix.3',
      data: { text: '用户立刻修改', uid: 'root-uid', expand: true, isActive: false },
      children: [],
    })

    expect(onContentChange).toHaveBeenCalledTimes(1)
  })
})

function dispatchNodeContextMenu(
  instance: InstanceType<typeof mocks.FakeMindMap>,
  node: unknown,
  coords: { clientX: number; clientY: number },
): void {
  const event = new MouseEvent('contextmenu', {
    bubbles: true,
    cancelable: true,
    button: 2,
    clientX: coords.clientX,
    clientY: coords.clientY,
  })
  act(() => {
    for (const handler of instance.handlers.get('node_contextmenu') ?? []) handler(event, node)
  })
}

function dispatchRightMousedown(root: HTMLElement, coords: { clientX: number; clientY: number }): void {
  act(() => {
    getCanvasContainer(root).dispatchEvent(
      new MouseEvent('mousedown', {
        bubbles: true,
        cancelable: true,
        button: 2,
        clientX: coords.clientX,
        clientY: coords.clientY,
      }),
    )
  })
}

function findMenuItem(label: string): HTMLElement | null {
  return (
    Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]')).find(
      el => el.textContent?.trim() === label,
    ) ?? null
  )
}

describe('MindmapCanvas 键盘导航与快捷键守卫', () => {
  it('编辑态关闭仅悬停画布限制，并在可见且无遮罩时放行导图键盘事件；阅读态、隐藏态与外部输入态一律拦截', () => {
    mockSize(800, 600)
    const rootEl = renderCanvas(false, { visible: true })
    const instance = mocks.instances[0]

    expect(instance.options.enableShortcutOnlyWhenMouseInSvg).toBe(false)
    const check = instance.options.customCheckEnableShortcut as (e: KeyboardEvent) => boolean
    expect(typeof check).toBe('function')

    const bodyEvent = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })
    Object.defineProperty(bodyEvent, 'target', { value: document.body })
    expect(check(bodyEvent)).toBe(true)

    const canvasEvent = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })
    Object.defineProperty(canvasEvent, 'target', { value: getCanvasContainer(rootEl) })
    expect(check(canvasEvent)).toBe(true)

    const nodeEditEl = document.createElement('div')
    nodeEditEl.className = 'smm-node-edit-wrap'
    const nodeEditEvent = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
    Object.defineProperty(nodeEditEvent, 'target', { value: nodeEditEl })
    expect(check(nodeEditEvent)).toBe(true)

    const externalInput = document.createElement('input')
    document.body.appendChild(externalInput)
    const inputEvent = new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })
    Object.defineProperty(inputEvent, 'target', { value: externalInput })
    expect(check(inputEvent)).toBe(false)
    externalInput.remove()

    const dialog = document.createElement('div')
    dialog.setAttribute('role', 'dialog')
    document.body.appendChild(dialog)
    expect(check(bodyEvent)).toBe(false)
    dialog.remove()

    act(() => {
      activeRoot!.render(
        React.createElement(MindmapCanvas, {
          content: '{"data":{"text":"根"},"children":[]}',
          readonly: false,
          layout: 'mindMap',
          theme: 'default',
          scale: 1,
          visible: false,
        }),
      )
    })
    expect(check(bodyEvent)).toBe(false)
  })

  it('阅读态下 customCheckEnableShortcut 仅放行方向键浏览导航，严格拦截编辑/删除快捷键与隐藏态', () => {
    mockSize(800, 600)
    renderCanvas(true, { visible: true })
    const instance = mocks.instances[0]
    const check = instance.options.customCheckEnableShortcut as (e: KeyboardEvent) => boolean
    expect(typeof check).toBe('function')

    const arrowEvent = new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true })
    Object.defineProperty(arrowEvent, 'target', { value: document.body })
    expect(check(arrowEvent)).toBe(true)

    const deleteEvent = new KeyboardEvent('keydown', { key: 'Delete', bubbles: true })
    Object.defineProperty(deleteEvent, 'target', { value: document.body })
    expect(check(deleteEvent)).toBe(false)

    const undoEvent = new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true })
    Object.defineProperty(undoEvent, 'target', { value: document.body })
    expect(check(undoEvent)).toBe(false)

    act(() => {
      activeRoot!.render(
        React.createElement(MindmapCanvas, {
          content: '{"data":{"text":"根"},"children":[]}',
          readonly: true,
          layout: 'mindMap',
          theme: 'default',
          scale: 1,
          visible: false,
        }),
      )
    })
    expect(check(arrowEvent)).toBe(false)
  })
})

describe('MindmapCanvas 声明式面快捷键（创建下级/同级节点）', () => {
  it('编辑态移除导图库写死的 Tab/Insert/Enter 快捷键，并按生效配置分发命令', () => {
    mockSize(800, 600)
    renderCanvas(false, {
      visible: true,
      shortcuts: { insertChildNode: 'Tab', insertSiblingNode: 'Enter' },
    })
    const instance = mocks.instances[0]

    expect(instance.keyCommand.removeShortcut).toHaveBeenCalledWith('Tab')
    expect(instance.keyCommand.removeShortcut).toHaveBeenCalledWith('Insert')
    expect(instance.keyCommand.removeShortcut).toHaveBeenCalledWith('Enter')

    act(() => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }))
    })
    expect(instance.execCommand).toHaveBeenLastCalledWith('INSERT_CHILD_NODE')

    act(() => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    })
    expect(instance.execCommand).toHaveBeenLastCalledWith('INSERT_NODE')

    instance.execCommand.mockClear()
    act(() => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Insert', bubbles: true, cancelable: true }))
    })
    expect(instance.execCommand).not.toHaveBeenCalled()
  })

  it('改键后仅新键生效、旧键失效；清空后完全禁用', () => {
    mockSize(800, 600)
    renderCanvas(false, {
      visible: true,
      shortcuts: { insertChildNode: 'Ctrl+M', insertSiblingNode: '' },
    })
    const instance = mocks.instances[0]

    act(() => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }))
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    })
    expect(instance.execCommand).not.toHaveBeenCalled()

    act(() => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', ctrlKey: true, bubbles: true, cancelable: true }))
    })
    expect(instance.execCommand).toHaveBeenCalledTimes(1)
    expect(instance.execCommand).toHaveBeenCalledWith('INSERT_CHILD_NODE')
  })

  it('节点文本编辑中、隐藏态、阅读态或弹窗打开时不触发建节点快捷键', () => {
    mockSize(800, 600)
    renderCanvas(false, {
      visible: true,
      shortcuts: { insertChildNode: 'Ctrl+M', insertSiblingNode: 'Enter' },
    })
    const instance = mocks.instances[0]

    instance.renderer.textEdit.isShowTextEdit.mockReturnValue(true)
    act(() => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', ctrlKey: true, bubbles: true, cancelable: true }))
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    })
    expect(instance.execCommand).not.toHaveBeenCalled()

    instance.renderer.textEdit.isShowTextEdit.mockReturnValue(false)
    const dialog = document.createElement('div')
    dialog.setAttribute('role', 'dialog')
    document.body.appendChild(dialog)
    act(() => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', ctrlKey: true, bubbles: true, cancelable: true }))
    })
    expect(instance.execCommand).not.toHaveBeenCalled()
    dialog.remove()
  })
})

describe('MindmapCanvas 节点右键菜单', () => {
  it('编辑态短按右键普通节点弹出四项菜单，点击分别执行对应命令', async () => {
    mockSize(800, 600)
    const rootEl = renderCanvas(false, { visible: true })
    const instance = mocks.instances[0]

    dispatchRightMousedown(rootEl, { clientX: 120, clientY: 140 })
    dispatchNodeContextMenu(instance, mocks.childNode, { clientX: 122, clientY: 141 })

    const addChild = findMenuItem('添加子节点')
    const addSibling = findMenuItem('添加同级节点')
    const removeSubtree = findMenuItem('删除节点（含子节点）')
    const removeSelf = findMenuItem('仅删当前节点（保留子节点）')

    expect(addChild).not.toBeNull()
    expect(addSibling).not.toBeNull()
    expect(removeSubtree).not.toBeNull()
    expect(removeSelf).not.toBeNull()

    act(() => removeSubtree!.click())
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 0))
    })
    expect(instance.execCommand).toHaveBeenCalledWith('REMOVE_NODE', [mocks.childNode])
    expect(findMenuItem('删除节点（含子节点）')).toBeNull()

    dispatchRightMousedown(rootEl, { clientX: 120, clientY: 140 })
    dispatchNodeContextMenu(instance, mocks.childNode, { clientX: 120, clientY: 140 })
    act(() => findMenuItem('仅删当前节点（保留子节点）')!.click())
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 0))
    })
    expect(instance.execCommand).toHaveBeenCalledWith('REMOVE_CURRENT_NODE', [mocks.childNode])

    dispatchRightMousedown(rootEl, { clientX: 120, clientY: 140 })
    dispatchNodeContextMenu(instance, mocks.childNode, { clientX: 120, clientY: 140 })
    act(() => findMenuItem('添加同级节点')!.click())
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 0))
    })
    expect(instance.execCommand).toHaveBeenCalledWith('INSERT_NODE', true, [mocks.childNode])

    dispatchRightMousedown(rootEl, { clientX: 120, clientY: 140 })
    dispatchNodeContextMenu(instance, mocks.childNode, { clientX: 120, clientY: 140 })
    act(() => findMenuItem('添加子节点')!.click())
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 0))
    })
    expect(instance.execCommand).toHaveBeenCalledWith('INSERT_CHILD_NODE', true, [mocks.childNode])
  })

  it('编辑态右键根节点时仅「添加子节点」可用，同级与两项删除均禁用', () => {
    mockSize(800, 600)
    const rootEl = renderCanvas(false, { visible: true })
    const instance = mocks.instances[0]

    dispatchRightMousedown(rootEl, { clientX: 100, clientY: 100 })
    dispatchNodeContextMenu(instance, mocks.root, { clientX: 100, clientY: 100 })

    expect(findMenuItem('添加子节点')?.getAttribute('aria-disabled')).not.toBe('true')
    expect(findMenuItem('添加同级节点')?.getAttribute('aria-disabled')).toBe('true')
    expect(findMenuItem('删除节点（含子节点）')?.getAttribute('aria-disabled')).toBe('true')
    expect(findMenuItem('仅删当前节点（保留子节点）')?.getAttribute('aria-disabled')).toBe('true')

    act(() => findMenuItem('添加子节点')!.click())
    expect(instance.execCommand).toHaveBeenCalledWith('INSERT_CHILD_NODE', true, [mocks.root])
  })

  it('右键拖拽画布超过阈值（即使节点阻止 mousedown 冒泡）不弹出节点菜单，阅读态也不弹出菜单', () => {
    mockSize(800, 600)
    const rootEl = renderCanvas(false, { visible: true })
    const instance = mocks.instances[0]

    // 模拟 simple-mind-map 非根节点在 mousedown 冒泡期调用 stopPropagation。
    const fakeNodeEl = document.createElement('div')
    fakeNodeEl.addEventListener('mousedown', event => event.stopPropagation())
    getCanvasContainer(rootEl).appendChild(fakeNodeEl)
    act(() => {
      fakeNodeEl.dispatchEvent(
        new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 2, clientX: 100, clientY: 100 }),
      )
    })
    dispatchNodeContextMenu(instance, mocks.childNode, { clientX: 130, clientY: 105 })
    expect(findMenuItem('删除节点（含子节点）')).toBeNull()

    act(() => activeRoot!.unmount())
    activeRoot = null
    host?.remove()
    host = null

    renderCanvas(true, { visible: true })
    const readonlyInstance = mocks.instances[1]
    dispatchNodeContextMenu(readonlyInstance, mocks.childNode, { clientX: 100, clientY: 100 })
    expect(findMenuItem('删除节点（含子节点）')).toBeNull()
  })

  it('编辑态右键菜单支持展开收起、复制剪切粘贴、概要、关联线与外框，根节点禁用剪切/概要/外框', async () => {
    mockSize(800, 600)
    const rootEl = renderCanvas(false, { visible: true })
    const instance = mocks.instances[0]

    // 普通有子节点节点
    dispatchRightMousedown(rootEl, { clientX: 120, clientY: 140 })
    dispatchNodeContextMenu(instance, mocks.childNode, { clientX: 120, clientY: 140 })
    expect(findMenuItem('收起子节点')?.getAttribute('aria-disabled')).not.toBe('true')
    act(() => findMenuItem('收起子节点')!.click())
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
    expect(instance.execCommand).toHaveBeenCalledWith('SET_NODE_EXPAND', mocks.childNode, false)

    dispatchRightMousedown(rootEl, { clientX: 120, clientY: 140 })
    dispatchNodeContextMenu(instance, mocks.childNode, { clientX: 120, clientY: 140 })
    act(() => findMenuItem('复制节点')!.click())
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
    expect(instance.renderer.copy).toHaveBeenCalledTimes(1)

    dispatchRightMousedown(rootEl, { clientX: 120, clientY: 140 })
    dispatchNodeContextMenu(instance, mocks.childNode, { clientX: 120, clientY: 140 })
    act(() => findMenuItem('剪切节点')!.click())
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
    expect(instance.renderer.cut).toHaveBeenCalledTimes(1)

    dispatchRightMousedown(rootEl, { clientX: 120, clientY: 140 })
    dispatchNodeContextMenu(instance, mocks.childNode, { clientX: 120, clientY: 140 })
    act(() => findMenuItem('粘贴节点')!.click())
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
    expect(instance.renderer.paste).not.toHaveBeenCalled()
    expect(instance.execCommand).toHaveBeenCalledWith('INSERT_MULTI_CHILD_NODE', [mocks.childNode], [
      { data: { text: '子节点' }, children: [] },
    ])

    dispatchRightMousedown(rootEl, { clientX: 120, clientY: 140 })
    dispatchNodeContextMenu(instance, mocks.childNode, { clientX: 120, clientY: 140 })
    act(() => findMenuItem('添加概要')!.click())
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
    expect(instance.execCommand).toHaveBeenCalledWith('ADD_GENERALIZATION')

    dispatchRightMousedown(rootEl, { clientX: 120, clientY: 140 })
    dispatchNodeContextMenu(instance, mocks.childNode, { clientX: 120, clientY: 140 })
    act(() => findMenuItem('添加关联线')!.click())
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
    expect(instance.associativeLine.createLine).toHaveBeenCalledWith(mocks.childNode)

    dispatchRightMousedown(rootEl, { clientX: 120, clientY: 140 })
    dispatchNodeContextMenu(instance, mocks.childNode, { clientX: 120, clientY: 140 })
    act(() => findMenuItem('添加外框')!.click())
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
    expect(instance.execCommand).toHaveBeenCalledWith('ADD_OUTER_FRAME', [mocks.childNode])

    // 根节点禁用剪切/概要/外框
    dispatchRightMousedown(rootEl, { clientX: 100, clientY: 100 })
    dispatchNodeContextMenu(instance, mocks.root, { clientX: 100, clientY: 100 })
    expect(findMenuItem('剪切节点')?.getAttribute('aria-disabled')).toBe('true')
    expect(findMenuItem('添加概要')?.getAttribute('aria-disabled')).toBe('true')
    expect(findMenuItem('添加外框')?.getAttribute('aria-disabled')).toBe('true')
    expect(findMenuItem('添加关联线')?.getAttribute('aria-disabled')).not.toBe('true')
  })
})

describe('MindmapCanvas 悬浮工具条增强、暗色适配与导出', () => {
  it('编辑态提供撤销/重做（跟随 back_forward 状态），通用提供适配全图、回到中心、彩虹线条与导出 PNG/SVG/XMind', async () => {
    mockSize(800, 600)
    const onToggleRainbowLines = vi.fn()
    const onDownloadFile = vi.fn()
    const rootEl = renderCanvas(false, {
      visible: true,
      theme: 'dark',
      rainbowLines: true,
      onToggleRainbowLines,
      onDownloadFile,
    })
    const instance = mocks.instances[0]

    expect(instance.options.rainbowLinesConfig).toEqual({ open: true })

    // 暗色主题下工具条不使用亮白背景
    const toolbar = rootEl.querySelector('[data-mindmap-toolbar="1"]') as HTMLElement | null
    expect(toolbar).not.toBeNull()
    expect(toolbar!.getAttribute('data-theme')).toBe('dark')

    const undoBtn = rootEl.querySelector<HTMLButtonElement>('button[aria-label="撤销"]')!
    const redoBtn = rootEl.querySelector<HTMLButtonElement>('button[aria-label="重做"]')!
    expect(undoBtn.disabled).toBe(true)
    expect(redoBtn.disabled).toBe(true)

    act(() => {
      for (const h of instance.handlers.get('back_forward') ?? []) h(1, 3)
    })
    expect(undoBtn.disabled).toBe(false)
    expect(redoBtn.disabled).toBe(false)
    act(() => undoBtn.click())
    expect(instance.execCommand).toHaveBeenCalledWith('BACK')
    act(() => redoBtn.click())
    expect(instance.execCommand).toHaveBeenCalledWith('FORWARD')

    act(() => rootEl.querySelector<HTMLButtonElement>('button[aria-label="适配全图"]')!.click())
    expect(instance.view.fit).toHaveBeenCalledTimes(1)

    act(() => rootEl.querySelector<HTMLButtonElement>('button[aria-label="回到中心"]')!.click())
    expect(instance.renderer.setRootNodeCenter).toHaveBeenCalledTimes(1)

    act(() => rootEl.querySelector<HTMLButtonElement>('button[aria-label="彩虹线条"]')!.click())
    expect(onToggleRainbowLines).toHaveBeenCalledWith(false)

    // 导出菜单：生成数据后交由统一下载管线处理
    act(() => rootEl.querySelector<HTMLButtonElement>('button[aria-label="导出"]')!.click())
    act(() => findMenuItem('导出 PNG 图片')!.click())
    expect(instance.export).toHaveBeenCalledWith('png', false, expect.any(String))

    act(() => rootEl.querySelector<HTMLButtonElement>('button[aria-label="导出"]')!.click())
    act(() => findMenuItem('导出 SVG 矢量图')!.click())
    expect(instance.export).toHaveBeenCalledWith('svg', false, expect.any(String))

    act(() => rootEl.querySelector<HTMLButtonElement>('button[aria-label="导出"]')!.click())
    act(() => findMenuItem('导出 XMind')!.click())
    expect(instance.export).toHaveBeenCalledWith('xmind', false, expect.any(String))

    await act(async () => {
      await Promise.resolve()
    })
    expect(onDownloadFile).toHaveBeenNthCalledWith(1, 'data:application/octet-stream;base64,png', '根.png')
    expect(onDownloadFile).toHaveBeenNthCalledWith(2, 'data:application/octet-stream;base64,svg', '根.svg')
    expect(onDownloadFile).toHaveBeenNthCalledWith(3, 'data:application/octet-stream;base64,xmind', '根.xmind')
  })
})

describe('MindmapCanvas 粘贴上传附件与媒体弹窗', () => {
  it('编辑态粘贴图片文件时上传并登记笔记资源，把 {{asset:...}} 追加到当前选中节点', async () => {
    mockSize(800, 600)
    const onUploadFiles = vi.fn(async () => [{ assetId: 'img9', ext: 'png', kind: 'image', mime: 'image/png', name: '截图.png' }])
    const onResourcesAdded = vi.fn()
    renderCanvas(false, { visible: true, onUploadFiles, onResourcesAdded })
    const instance = mocks.instances[0]
    instance.renderer.activeNodeList = [mocks.childNode]

    const file = new File([new Uint8Array([1, 2, 3])], 'clip.png', { type: 'image/png' })
    const pasteEvent = new Event('paste', { bubbles: true, cancelable: true }) as ClipboardEvent
    Object.defineProperty(pasteEvent, 'clipboardData', {
      value: { files: [file], items: [] },
    })

    await act(async () => {
      document.body.dispatchEvent(pasteEvent)
      await new Promise(resolve => setTimeout(resolve, 0))
    })

    expect(pasteEvent.defaultPrevented).toBe(true)
    expect(onUploadFiles).toHaveBeenCalledWith([file])
    expect(onResourcesAdded).toHaveBeenCalledWith([{ assetId: 'img9', ext: 'png', kind: 'image', mime: 'image/png', name: '截图.png' }])
    expect(instance.execCommand).toHaveBeenCalledWith('SET_NODE_TEXT', mocks.childNode, '子节点\n{{asset:img9.png||320}}')
  })

  it('初始化禁用导图库自带剪贴板并移除 Control+v；Ctrl+V 粘贴分支走原生 paste 事件，绝不调用 navigator.clipboard.read', async () => {
    mockSize(800, 600)
    const browserRead = vi.fn(async () => [])
    const browserReadText = vi.fn(async () => '')
    const prevDescriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { read: browserRead, readText: browserReadText, writeText: vi.fn(async () => {}) },
    })

    try {
      const clipboard = {
        writeText: vi.fn(async () => {}),
        readText: vi.fn(async () => '子节点'),
      }
      const rootEl = renderCanvas(false, { visible: true, clipboard })
      const instance = mocks.instances[0]
      instance.renderer.activeNodeList = [mocks.childNode]

      expect(instance.options.disabledClipboard).toBe(true)
      expect(instance.keyCommand.removeShortcut).toHaveBeenCalledWith('Control+v')

      // 右键复制节点 -> 通过桌面剪贴板写入纯文本
      dispatchRightMousedown(rootEl, { clientX: 120, clientY: 140 })
      dispatchNodeContextMenu(instance, mocks.childNode, { clientX: 120, clientY: 140 })
      act(() => findMenuItem('复制节点')!.click())
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
      expect(clipboard.writeText).toHaveBeenCalledWith('子节点')

      // 触发标准 Ctrl+V paste 事件 -> 直接粘贴分支子树，零调用 navigator.clipboard.read
      instance.execCommand.mockClear()
      const pasteEvent = new Event('paste', { bubbles: true, cancelable: true }) as ClipboardEvent
      Object.defineProperty(pasteEvent, 'clipboardData', {
        value: {
          files: [],
          items: [],
          getData: (type: string) => (type === 'text/plain' ? '子节点' : ''),
        },
      })
      await act(async () => {
        document.body.dispatchEvent(pasteEvent)
        await new Promise(resolve => setTimeout(resolve, 0))
      })

      expect(pasteEvent.defaultPrevented).toBe(true)
      expect(instance.execCommand).toHaveBeenCalledWith('INSERT_MULTI_CHILD_NODE', [], [
        { data: { text: '子节点' }, children: [] },
      ])
      expect(browserRead).not.toHaveBeenCalled()
      expect(browserReadText).not.toHaveBeenCalled()
    } finally {
      if (prevDescriptor) {
        Object.defineProperty(navigator, 'clipboard', prevDescriptor)
      } else {
        delete (navigator as unknown as Record<string, unknown>).clipboard
      }
    }
  })

  it('阅读态点击导图节点内的图片或视频卡片时打开对应预览弹窗并上报播放态', () => {
    mockSize(800, 600)
    const onPlayingChange = vi.fn()
    const rootEl = renderCanvas(true, { visible: true, onPlayingChange })
    const container = getCanvasContainer(rootEl)

    const img = document.createElement('img')
    img.setAttribute('data-mindmap-asset-image', '1')
    img.setAttribute('src', 'blob:mindmap-pic')
    img.setAttribute('alt', '架构图')
    container.appendChild(img)

    act(() => {
      img.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    expect(document.querySelector('img[src="blob:mindmap-pic"]')).not.toBeNull()
    expect(document.querySelector('[role="dialog"]')).not.toBeNull()

    const videoBtn = document.createElement('button')
    videoBtn.setAttribute('data-mindmap-asset-video', 'blob:mindmap-vid')
    videoBtn.setAttribute('data-mindmap-asset-title', '演示片段')
    container.appendChild(videoBtn)

    act(() => {
      videoBtn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    const videoEl = document.querySelector<HTMLVideoElement>('video[src="blob:mindmap-vid"]')
    expect(videoEl).not.toBeNull()
    act(() => {
      videoEl!.dispatchEvent(new Event('play'))
    })
    expect(onPlayingChange).toHaveBeenCalledWith(true)
  })

  it('阅读态切换主题时调用 reRender 清空节点缓存池以刷新自定义节点暗色配色', () => {
    mockSize(800, 600)
    renderCanvas(true, { visible: true, theme: 'default' })
    const instance = mocks.instances[0]

    act(() => {
      activeRoot!.render(
        React.createElement(MindmapCanvas, {
          content: '{"data":{"text":"根"},"children":[]}',
          readonly: true,
          layout: 'mindMap',
          theme: 'dark',
          rainbowLines: false,
          scale: 1,
          visible: true,
        }),
      )
    })
    expect(instance.reRender).toHaveBeenCalledTimes(1)
  })

  it('编辑态按节点逐个启用富内容渲染：非编辑态节点渲染占位符，仅当前进入文本编辑的节点退回原始文本', async () => {
    mockSize(800, 600)
    const rootEl = renderCanvas(false, { visible: true })
    const instance = mocks.instances[0]

    expect(instance.options.isUseCustomNodeContent).toBe(true)
    const createContent = instance.options.customCreateNodeContent as ((node: any) => HTMLElement | null) | undefined
    expect(typeof createContent).toBe('function')

    let nodeACustom = true
    const nodeA = {
      isRoot: false,
      children: [],
      getData: (key: string) =>
        key === 'uid' ? 'node-a' : key === 'text' ? '图例 {{asset:pic1.png||200}}' : undefined,
      isUseCustomNodeContent: () => nodeACustom,
      reRender: vi.fn(() => {
        nodeACustom = Boolean(createContent!(nodeA))
        return false
      }),
    }
    const nodeB = {
      isRoot: false,
      children: [],
      getData: (key: string) =>
        key === 'uid' ? 'node-b' : key === 'text' ? '关联 [[note_id=n2|title=目标笔记]]' : undefined,
      isUseCustomNodeContent: () => true,
      reRender: vi.fn(() => false),
    }

    // 非编辑态：两个节点均正常渲染富内容
    expect(createContent!(nodeA)).not.toBeNull()
    expect(createContent!(nodeB)).not.toBeNull()

    // 仅让 nodeA 进入文本编辑态：nodeA 退回原始文本，nodeB 仍保持富渲染
    instance.renderer.textEdit.isShowTextEdit.mockReturnValue(true)
    await act(async () => {
      await instance.renderer.textEdit.show({ node: nodeA })
    })
    expect(createContent!(nodeA)).toBeNull()
    expect(createContent!(nodeB)).not.toBeNull()

    // 右键菜单提供「编辑节点」入口并可唤起对应节点编辑框
    dispatchRightMousedown(rootEl, { clientX: 120, clientY: 140 })
    dispatchNodeContextMenu(instance, mocks.childNode, { clientX: 120, clientY: 140 })
    const editNodeItem = findMenuItem('编辑节点')
    expect(editNodeItem).not.toBeNull()
    act(() => editNodeItem!.click())
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 0))
    })

    // 退出编辑后 nodeA 立刻恢复富渲染
    instance.renderer.textEdit.isShowTextEdit.mockReturnValue(false)
    act(() => {
      for (const h of instance.handlers.get('hide_text_edit') ?? []) h(null, [], nodeA)
    })
    expect(createContent!(nodeA)).not.toBeNull()
  })

  it('编辑态挂载媒体预览弹窗：普通单击图片不弹窗，Ctrl+点击图片与点击视频播放按钮打开对应弹窗', () => {
    mockSize(800, 600)
    const onPlayingChange = vi.fn()
    const rootEl = renderCanvas(false, { visible: true, onPlayingChange })
    const container = getCanvasContainer(rootEl)

    const img = document.createElement('img')
    img.setAttribute('data-mindmap-asset-image', '1')
    img.setAttribute('src', 'blob:edit-pic')
    img.setAttribute('alt', '编辑态配图')
    container.appendChild(img)

    act(() => {
      img.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    expect(document.querySelector('[role="dialog"]')).toBeNull()

    act(() => {
      img.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }))
    })
    expect(document.querySelector('img[src="blob:edit-pic"]')).not.toBeNull()

    const videoCard = document.createElement('div')
    videoCard.setAttribute('data-mindmap-asset-video', 'blob:edit-vid')
    videoCard.setAttribute('data-mindmap-asset-title', '编辑态视频')
    const playBtn = document.createElement('button')
    playBtn.setAttribute('data-mindmap-asset-video-play', '1')
    videoCard.appendChild(playBtn)
    container.appendChild(videoCard)

    act(() => {
      playBtn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    const videoEl = document.querySelector<HTMLVideoElement>('video[src="blob:edit-vid"]')
    expect(videoEl).not.toBeNull()
    act(() => {
      videoEl!.dispatchEvent(new Event('play'))
    })
    expect(onPlayingChange).toHaveBeenCalledWith(true)
  })
})

describe('MindmapCanvas 阅读/编辑态切换视角持久化', () => {
  it('携带历史视角挂载时首帧注入 viewData 且不回退到默认 scale，拖拽/卸载时自动回传最新视角', () => {
    mockSize(800, 600)
    const onViewportChange = vi.fn()
    const savedViewport = { scale: 1.65, x: -135, y: 64, canvasWidth: 800, canvasHeight: 600, sourceId: 99 }

    host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    activeRoot = root
    act(() => {
      root.render(
        React.createElement(MindmapCanvas, {
          content: '{"data":{"text":"根"},"children":[]}',
          readonly: false,
          layout: 'logicalStructure',
          theme: 'default',
          scale: 1.2,
          viewport: savedViewport,
          onViewportChange,
        }),
      )
    })

    const instance = mocks.instances[0]
    expect(instance.options.viewData).toEqual({
      state: { scale: 1.65, x: -135, y: 64, sx: -135, sy: 64 },
      transform: { origin: [0, 0], scale: 1.65, translate: [-135, 64] },
    })
    // 存在已保存视角时，不得被默认设置 scale=1.2 覆写
    expect(instance.view.setScale).not.toHaveBeenCalled()
    expect(host.textContent).toContain('165%')

    // 模拟拖动画布并在 mouseup 收口时持久化新视角
    instance.view.x = -210
    instance.view.y = 110
    act(() => {
      for (const h of instance.handlers.get('drag') ?? []) h()
      for (const h of instance.handlers.get('mouseup') ?? []) h()
    })
    expect(onViewportChange).toHaveBeenCalledWith(
      expect.objectContaining({ scale: 1.65, x: -210, y: 110, canvasWidth: 800, canvasHeight: 600 }),
    )

    // 模拟卸载前视角又有未提交变动（如快捷键切模式瞬间）：卸载清理必须补刷最新视角
    onViewportChange.mockClear()
    instance.view.scale = 1.8
    instance.view.x = -240
    instance.view.y = 130
    act(() => activeRoot!.unmount())
    activeRoot = null
    expect(onViewportChange).toHaveBeenCalledWith(
      expect.objectContaining({ scale: 1.8, x: -240, y: 130, canvasWidth: 800, canvasHeight: 600 }),
    )
  })

  it('新挂载实例若在下一拍收到旧实例卸载补刷的视角快照，未发生用户交互时立即应用且不重置视角', () => {
    mockSize(800, 600)
    host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    activeRoot = root
    act(() => {
      root.render(
        React.createElement(MindmapCanvas, {
          content: '{"data":{"text":"根"},"children":[]}',
          readonly: true,
          layout: 'logicalStructure',
          theme: 'default',
          scale: 1,
          viewport: null,
        }),
      )
    })

    const instance = mocks.instances[0]
    expect(instance.view.scale).toBe(1)

    const flushedFromPrevMode = { scale: 1.45, x: -95, y: 55, canvasWidth: 800, canvasHeight: 600, sourceId: 9999 }
    act(() => {
      root.render(
        React.createElement(MindmapCanvas, {
          content: '{"data":{"text":"根"},"children":[]}',
          readonly: true,
          layout: 'logicalStructure',
          theme: 'default',
          scale: 1,
          viewport: flushedFromPrevMode,
        }),
      )
    })

    expect(instance.view.scale).toBe(1.45)
    expect(instance.view.x).toBe(-95)
    expect(instance.view.y).toBe(55)
    expect(instance.view.transform).toHaveBeenCalled()
    expect(host.textContent).toContain('145%')
  })
})

describe('MindmapCanvas 与应用颜色预设实时联动', () => {
  it('默认态与暗色态均随 ColorPresetProvider 实时重算导图主题与悬浮工具条，消除写死白底', () => {
    mockSize(800, 600)
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    activeRoot = root

    act(() => {
      root.render(
        React.createElement(
          ColorPresetProvider,
          { value: getColorPreset('claude-paper') },
          React.createElement(MindmapCanvas, {
            content: '{"data":{"text":"根"},"children":[]}',
            readonly: true,
            layout: 'logicalStructure',
            theme: 'default',
            scale: 1,
          }),
        ),
      )
    })

    const instance = mocks.instances[0]
    expect((instance.options.themeConfig as Record<string, any>).backgroundColor).toBe('#f5f4ed')
    expect((instance.options.themeConfig as Record<string, any>).root.fillColor).toBe('#c96442')
    const shell = host.querySelector<HTMLElement>('[data-mindmap-canvas-shell="1"]')!
    expect(shell.getAttribute('data-color-preset')).toBe('claude-paper')
    const toolbar = host.querySelector<HTMLElement>('[data-mindmap-toolbar="1"]')!
    expect(toolbar.getAttribute('data-color-preset')).toBe('claude-paper')

    // 实时切换全局颜色预设 -> 立即更新导图背景与配色
    act(() => {
      root.render(
        React.createElement(
          ColorPresetProvider,
          { value: getColorPreset('gruvbox-walnut') },
          React.createElement(MindmapCanvas, {
            content: '{"data":{"text":"根"},"children":[]}',
            readonly: true,
            layout: 'logicalStructure',
            theme: 'default',
            scale: 1,
          }),
        ),
      )
    })

    expect(instance.setThemeConfig).toHaveBeenCalledWith(
      expect.objectContaining({
        backgroundColor: '#f2e5bc',
        lineColor: '#af3a03',
      }),
    )
    expect(host.querySelector<HTMLElement>('[data-mindmap-toolbar="1"]')?.getAttribute('data-color-preset')).toBe('gruvbox-walnut')

    // 切到暗色主题 -> 取当前预设的深色代码区底色 (#282828)
    instance.setThemeConfig.mockClear()
    act(() => {
      root.render(
        React.createElement(
          ColorPresetProvider,
          { value: getColorPreset('gruvbox-walnut') },
          React.createElement(MindmapCanvas, {
            content: '{"data":{"text":"根"},"children":[]}',
            readonly: true,
            layout: 'logicalStructure',
            theme: 'dark',
            scale: 1,
          }),
        ),
      )
    })

    expect(instance.setThemeConfig).toHaveBeenCalledWith(
      expect.objectContaining({
        backgroundColor: '#282828',
      }),
    )
  })
})
