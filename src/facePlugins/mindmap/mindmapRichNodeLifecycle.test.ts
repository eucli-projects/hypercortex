// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'

import {
  bindMindmapNodeInteractions,
  createMindmapRichNodeController,
  type MindmapRichNodeLike,
} from './mindmapRichNodeLifecycle'

type FakeNode = Omit<MindmapRichNodeLike, 'isUseCustomNodeContent' | 'reRender' | 'children'> & {
  uid: string
  text: string
  custom: boolean
  sizeChangesOnReRender: boolean
  children: FakeNode[]
  isUseCustomNodeContent: () => boolean
  reRender: ReturnType<typeof vi.fn>
}

function makeFakeNode(opts: {
  uid: string
  text: string
  custom?: boolean
  sizeChangesOnReRender?: boolean
  children?: FakeNode[]
}): FakeNode {
  const node: FakeNode = {
    uid: opts.uid,
    text: opts.text,
    custom: Boolean(opts.custom),
    sizeChangesOnReRender: Boolean(opts.sizeChangesOnReRender),
    children: opts.children ?? [],
    getData: (key: string) => (key === 'uid' ? node.uid : key === 'text' ? node.text : undefined),
    isUseCustomNodeContent: () => node.custom,
    reRender: vi.fn(() => node.sizeChangesOnReRender),
  }
  return node
}

function makeFakeMind(root: FakeNode) {
  const handlers = new Map<string, Array<(...args: any[]) => void>>()
  const allNodes = new Map<string, FakeNode>()
  const register = (n: FakeNode) => {
    allNodes.set(n.uid, n)
    for (const c of n.children) register(c)
  }
  register(root)

  let editing = false
  let currentEditNode: FakeNode | null = null
  const pendingRenderCallbacks: Array<() => void> = []

  const textEdit = {
    isShowTextEdit: vi.fn(() => editing),
    getCurrentEditNode: vi.fn(() => currentEditNode),
    updateTextEditNode: vi.fn(),
    show: vi.fn(async (params: { node: FakeNode; isFromScale?: boolean }) => {
      if (params.node.isUseCustomNodeContent()) return
      editing = true
      currentEditNode = params.node
    }),
    hideEditTextBox: vi.fn(() => {
      if (!editing) return
      const prev = currentEditNode
      editing = false
      currentEditNode = null
      for (const h of handlers.get('hide_text_edit') ?? []) h(null, [], prev)
    }),
  }

  const mind = {
    handlers,
    pendingRenderCallbacks,
    on: vi.fn((event: string, fn: (...args: any[]) => void) => {
      const list = handlers.get(event) ?? []
      list.push(fn)
      handlers.set(event, list)
    }),
    off: vi.fn((event: string, fn: (...args: any[]) => void) => {
      const list = handlers.get(event) ?? []
      handlers.set(
        event,
        list.filter(item => item !== fn),
      )
    }),
    render: vi.fn((cb?: (() => void) | null) => {
      if (typeof cb === 'function') pendingRenderCallbacks.push(cb)
    }),
    reRender: vi.fn(),
    renderer: {
      root: root as FakeNode | null,
      isRendering: false,
      findNodeByUid: vi.fn((uid: string) => allNodes.get(uid) ?? null),
      textEdit,
    },
    flushRender() {
      const cbs = pendingRenderCallbacks.splice(0, pendingRenderCallbacks.length)
      for (const cb of cbs) cb()
    },
    emit(event: string, ...args: unknown[]) {
      for (const h of handlers.get(event) ?? []) h(...args)
    },
  }

  return { mind, textEdit }
}

describe('createMindmapRichNodeController 逐节点富渲染与文本编辑切换', () => {
  it('进入自定义节点文本编辑时仅将当前节点切回原文本并等待布局稳定后再打开编辑框，退出后自动恢复富渲染', async () => {
    const nodeA = makeFakeNode({ uid: 'a', text: '图 {{asset:img1.png||200}}', custom: true, sizeChangesOnReRender: true })
    const nodeB = makeFakeNode({ uid: 'b', text: '链接 [[note_id=n1]]', custom: true })
    const root = makeFakeNode({ uid: 'root', text: '根', children: [nodeA, nodeB] })
    const { mind, textEdit } = makeFakeMind(root)

    const controller = createMindmapRichNodeController()
    // 模拟导图库在 node.reRender() 时重新调用 customCreateNodeContent：编辑态返回 null，非编辑态保留自定义渲染。
    nodeA.reRender.mockImplementation(() => {
      nodeA.custom = !controller.isNodeEditing(nodeA)
      return nodeA.sizeChangesOnReRender
    })
    nodeB.reRender.mockImplementation(() => {
      nodeB.custom = !controller.isNodeEditing(nodeB)
      return false
    })

    const originalShow = textEdit.show
    const detach = controller.attach(mind as any, { isReadonly: () => false })

    const showPromise = mind.renderer.textEdit.show({ node: nodeA })
    expect(controller.isNodeEditing(nodeA)).toBe(true)
    expect(controller.isNodeEditing(nodeB)).toBe(false)
    expect(nodeA.custom).toBe(false)
    expect(nodeB.custom).toBe(true)
    expect(originalShow).not.toHaveBeenCalled()

    mind.flushRender()
    await showPromise
    expect(originalShow).toHaveBeenCalledTimes(1)
    expect(textEdit.isShowTextEdit()).toBe(true)

    // 结束编辑后立刻恢复节点 A 的富渲染并触发尺寸变化重排
    nodeA.reRender.mockClear()
    mind.render.mockClear()
    textEdit.hideEditTextBox()
    expect(controller.isNodeEditing(nodeA)).toBe(false)
    expect(nodeA.reRender).toHaveBeenCalledTimes(1)
    expect(nodeA.custom).toBe(true)
    expect(mind.render).toHaveBeenCalledTimes(1)

    detach()
    expect(mind.renderer.textEdit.show).toBe(originalShow)
  })

  it('从自定义节点 A 直接切换编辑自定义节点 B 时，先关闭并恢复 A 的富渲染再打开 B 的编辑框', async () => {
    const nodeA = makeFakeNode({ uid: 'a', text: '图 {{asset:img1.png}}', custom: true })
    const nodeB = makeFakeNode({ uid: 'b', text: '视频 {{asset:vid1.mp4}}', custom: true })
    const root = makeFakeNode({ uid: 'root', text: '根', children: [nodeA, nodeB] })
    const { mind, textEdit } = makeFakeMind(root)

    const controller = createMindmapRichNodeController()
    for (const n of [nodeA, nodeB]) {
      n.reRender.mockImplementation(() => {
        n.custom = !controller.isNodeEditing(n)
        return false
      })
    }

    controller.attach(mind as any, { isReadonly: () => false })
    await mind.renderer.textEdit.show({ node: nodeA })
    expect(controller.isNodeEditing(nodeA)).toBe(true)
    expect(nodeA.custom).toBe(false)

    await mind.renderer.textEdit.show({ node: nodeB })
    expect(textEdit.hideEditTextBox).toHaveBeenCalledTimes(1)
    expect(controller.isNodeEditing(nodeA)).toBe(false)
    expect(nodeA.custom).toBe(true)
    expect(controller.isNodeEditing(nodeB)).toBe(true)
    expect(nodeB.custom).toBe(false)
  })

  it('进入编辑被中断（如 beforeTextEdit 拒绝）时立刻退出编辑标记并恢复富渲染', async () => {
    const nodeA = makeFakeNode({ uid: 'a', text: '图 {{asset:img1.png}}', custom: true })
    const root = makeFakeNode({ uid: 'root', text: '根', children: [nodeA] })
    const { mind, textEdit } = makeFakeMind(root)
    textEdit.show.mockImplementation(async () => {
      // 模拟被拒绝：不开启 showTextEdit
    })

    const controller = createMindmapRichNodeController()
    nodeA.reRender.mockImplementation(() => {
      nodeA.custom = !controller.isNodeEditing(nodeA)
      return false
    })

    controller.attach(mind as any, { isReadonly: () => false })
    await mind.renderer.textEdit.show({ node: nodeA })

    expect(controller.isNodeEditing(nodeA)).toBe(false)
    expect(nodeA.custom).toBe(true)
  })

  it('编辑期间画布缩放触发 isFromScale 重定位时直接透传，不打断当前编辑态', async () => {
    const nodeA = makeFakeNode({ uid: 'a', text: '图 {{asset:img1.png}}', custom: true })
    const root = makeFakeNode({ uid: 'root', text: '根', children: [nodeA] })
    const { mind, textEdit } = makeFakeMind(root)
    const originalShow = textEdit.show

    const controller = createMindmapRichNodeController()
    nodeA.reRender.mockImplementation(() => {
      nodeA.custom = !controller.isNodeEditing(nodeA)
      return false
    })

    controller.attach(mind as any, { isReadonly: () => false })
    await mind.renderer.textEdit.show({ node: nodeA })
    textEdit.hideEditTextBox.mockClear()

    await mind.renderer.textEdit.show({ node: nodeA, isFromScale: true })
    expect(textEdit.hideEditTextBox).not.toHaveBeenCalled()
    expect(controller.isNodeEditing(nodeA)).toBe(true)
    expect(originalShow).toHaveBeenCalledTimes(2)
  })

  it('refreshRichNodes 原地刷新非编辑中的占位符节点，跳过正在编辑的节点且在尺寸变化后同步编辑框位置', async () => {
    const nodeA = makeFakeNode({ uid: 'a', text: '图A {{asset:a.png}}', custom: true })
    const nodeB = makeFakeNode({ uid: 'b', text: '图B {{asset:b.png}}', custom: true, sizeChangesOnReRender: true })
    const nodeC = makeFakeNode({ uid: 'c', text: '纯文本', custom: false })
    const root = makeFakeNode({ uid: 'root', text: '根', children: [nodeA, nodeB, nodeC] })
    const { mind, textEdit } = makeFakeMind(root)

    const controller = createMindmapRichNodeController()
    for (const n of [nodeA, nodeB]) {
      n.reRender.mockImplementation(() => {
        n.custom = !controller.isNodeEditing(n)
        return n.sizeChangesOnReRender
      })
    }

    controller.attach(mind as any, { isReadonly: () => false })
    await mind.renderer.textEdit.show({ node: nodeA })
    nodeA.reRender.mockClear()
    nodeB.reRender.mockClear()
    nodeC.reRender.mockClear()

    controller.refreshRichNodes()

    expect(nodeA.reRender).not.toHaveBeenCalled()
    expect(nodeB.reRender).toHaveBeenCalledTimes(1)
    expect(nodeC.reRender).not.toHaveBeenCalled()
    expect(mind.reRender).not.toHaveBeenCalled()
    expect(mind.render).toHaveBeenCalledTimes(1)

    mind.flushRender()
    expect(textEdit.updateTextEditNode).toHaveBeenCalledTimes(1)
  })

  it('资源在导图首帧异步布局期（isRendering=true 或 root=null）提前就绪时，挂起至 node_tree_render_end 后自动原地刷新不卡在加载中', () => {
    const nodeImg = makeFakeNode({ uid: 'img', text: '图 {{asset:a.png}}', custom: true, sizeChangesOnReRender: true })
    const root = makeFakeNode({ uid: 'root', text: '根', children: [nodeImg] })
    const { mind } = makeFakeMind(root)
    mind.renderer.root = null
    mind.renderer.isRendering = true

    const controller = createMindmapRichNodeController()
    controller.attach(mind as any, { isReadonly: () => false })

    // 模拟热缓存资源在 doLayout 微任务阶段就绪：此时不得贸然触发 mind.reRender()
    controller.refreshRichNodes()
    expect(mind.reRender).not.toHaveBeenCalled()
    expect(nodeImg.reRender).not.toHaveBeenCalled()

    // 布局完成后落位 root 并派发 node_tree_render_end：立即自动补跑原地刷新
    mind.renderer.root = root
    mind.renderer.isRendering = false
    mind.emit('node_tree_render_end')
    expect(nodeImg.reRender).toHaveBeenCalledTimes(1)
    expect(mind.render).toHaveBeenCalledTimes(1)
  })
})

describe('bindMindmapNodeInteractions 阅读态与编辑态媒体/链接交互边界', () => {
  it('阅读态单击链接、图片、视频卡片直接响应交互；编辑态普通单击透传给导图选节点，Ctrl/Cmd+点击或点击播放按钮才触发', () => {
    const el = document.createElement('div')
    document.body.appendChild(el)

    const link = document.createElement('a')
    link.setAttribute('data-mindmap-ref-note', 'n1')
    link.setAttribute('data-mindmap-ref-face', 'mindmap')
    const img = document.createElement('img')
    img.setAttribute('data-mindmap-asset-image', '1')
    const videoCard = document.createElement('div')
    videoCard.setAttribute('data-mindmap-asset-video', 'blob:v1')
    videoCard.setAttribute('data-mindmap-asset-title', '演示视频')
    const playBtn = document.createElement('button')
    playBtn.setAttribute('data-mindmap-asset-video-play', '1')
    videoCard.appendChild(playBtn)
    const audio = document.createElement('audio')
    audio.setAttribute('data-mindmap-asset-audio', '1')
    el.append(link, img, videoCard, audio)

    let readonly = false
    const onOpenRef = vi.fn()
    const onOpenImage = vi.fn()
    const onOpenVideo = vi.fn()
    const onPlayingChange = vi.fn()

    const dispose = bindMindmapNodeInteractions(el, {
      isReadonly: () => readonly,
      onOpenRef,
      onOpenImage,
      onOpenVideo,
      onPlayingChange,
    })

    // 编辑态：普通单击链接/图片/视频卡片主体不拦截，便于选中与双击编辑
    const plainImgClick = new MouseEvent('click', { bubbles: true, cancelable: true })
    img.dispatchEvent(plainImgClick)
    const plainLinkClick = new MouseEvent('click', { bubbles: true, cancelable: true })
    link.dispatchEvent(plainLinkClick)
    const plainCardClick = new MouseEvent('click', { bubbles: true, cancelable: true })
    videoCard.dispatchEvent(plainCardClick)

    expect(plainImgClick.defaultPrevented).toBe(false)
    expect(plainLinkClick.defaultPrevented).toBe(false)
    expect(plainCardClick.defaultPrevented).toBe(false)
    expect(onOpenImage).not.toHaveBeenCalled()
    expect(onOpenRef).not.toHaveBeenCalled()
    expect(onOpenVideo).not.toHaveBeenCalled()

    // 编辑态：Ctrl+点击链接/图片/视频卡片触发对应交互
    link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }))
    img.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }))
    videoCard.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, metaKey: true }))
    expect(onOpenRef).toHaveBeenCalledWith('n1', 'mindmap')
    expect(onOpenImage).toHaveBeenCalledWith(el, img)
    expect(onOpenVideo).toHaveBeenCalledWith({ src: 'blob:v1', title: '演示视频' })

    // 编辑态：直接点击显式播放按钮可立即播放视频
    onOpenVideo.mockClear()
    playBtn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    expect(onOpenVideo).toHaveBeenCalledWith({ src: 'blob:v1', title: '演示视频' })

    // 音频播放状态上报
    audio.dispatchEvent(new Event('play'))
    audio.dispatchEvent(new Event('pause'))
    expect(onPlayingChange).toHaveBeenNthCalledWith(1, true)
    expect(onPlayingChange).toHaveBeenNthCalledWith(2, false)

    // 切到阅读态：普通单击即可打开链接、图片与视频
    readonly = true
    onOpenRef.mockClear()
    onOpenImage.mockClear()
    onOpenVideo.mockClear()
    link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    img.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    videoCard.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    expect(onOpenRef).toHaveBeenCalledWith('n1', 'mindmap')
    expect(onOpenImage).toHaveBeenCalledWith(el, img)
    expect(onOpenVideo).toHaveBeenCalledWith({ src: 'blob:v1', title: '演示视频' })

    dispose()
    onOpenRef.mockClear()
    link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    expect(onOpenRef).not.toHaveBeenCalled()
    el.remove()
  })

  it('图片位于 SVG 画布内时，将 SVG 作为图集根传递给图片预览器，避开导图库离屏测量克隆节点造成重复图集', () => {
    const el = document.createElement('div')
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    const fo = document.createElementNS('http://www.w3.org/2000/svg', 'foreignObject')
    const realImg = document.createElement('img')
    realImg.setAttribute('data-mindmap-asset-image', '1')
    fo.appendChild(realImg)
    svg.appendChild(fo)

    const offscreenMeasureCache = document.createElement('div')
    const clonedImg = document.createElement('img')
    clonedImg.setAttribute('data-mindmap-asset-image', '1')
    offscreenMeasureCache.appendChild(clonedImg)

    el.append(svg, offscreenMeasureCache)
    document.body.appendChild(el)

    const onOpenImage = vi.fn()
    const dispose = bindMindmapNodeInteractions(el, {
      isReadonly: () => true,
      onOpenRef: vi.fn(),
      onOpenImage,
      onOpenVideo: vi.fn(),
      onPlayingChange: vi.fn(),
    })

    realImg.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    expect(onOpenImage).toHaveBeenCalledWith(svg, realImg)

    dispose()
    el.remove()
  })

  it('阅读态在图片或引用链接上左键拖动画布后，抑制尾随 click 不误触预览或跳转，短按单击照常生效', () => {
    const el = document.createElement('div')
    const link = document.createElement('a')
    link.setAttribute('data-mindmap-ref-note', 'n2')
    const img = document.createElement('img')
    img.setAttribute('data-mindmap-asset-image', '1')
    el.append(link, img)
    document.body.appendChild(el)

    const onOpenRef = vi.fn()
    const onOpenImage = vi.fn()
    const dispose = bindMindmapNodeInteractions(el, {
      isReadonly: () => true,
      onOpenRef,
      onOpenImage,
      onOpenVideo: vi.fn(),
      onPlayingChange: vi.fn(),
    })

    // 模拟左键按下图片并拖动 40px 后松开触发的尾随 click：不得打开图片预览
    img.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 100, clientY: 100 }))
    const draggedImgClick = new MouseEvent('click', { bubbles: true, cancelable: true, clientX: 140, clientY: 115 })
    img.dispatchEvent(draggedImgClick)
    expect(draggedImgClick.defaultPrevented).toBe(true)
    expect(onOpenImage).not.toHaveBeenCalled()

    // 模拟左键按下引用链接并拖动 30px 后松开触发的尾随 click：不得跳转笔记
    link.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 50, clientY: 50 }))
    const draggedLinkClick = new MouseEvent('click', { bubbles: true, cancelable: true, clientX: 80, clientY: 55 })
    link.dispatchEvent(draggedLinkClick)
    expect(draggedLinkClick.defaultPrevented).toBe(true)
    expect(onOpenRef).not.toHaveBeenCalled()

    // 正常短按单击（移动 <= 5px）：照常打开图片与跳转笔记
    img.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 100, clientY: 100 }))
    img.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: 102, clientY: 101 }))
    expect(onOpenImage).toHaveBeenCalledTimes(1)

    link.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 50, clientY: 50 }))
    link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: 51, clientY: 50 }))
    expect(onOpenRef).toHaveBeenCalledWith('n2', undefined)

    dispose()
    el.remove()
  })
})
