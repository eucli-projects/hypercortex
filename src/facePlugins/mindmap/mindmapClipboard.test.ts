// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  attachMindmapClipboard,
  clearSharedMindmapClipboard,
  cloneSubtreesForPaste,
  resolveMindmapPastePayload,
  serializeMindmapSubtreesToText,
  type MindmapCopiedSubtree,
} from './mindmapClipboard'

function makeFakeMind(initialCopied: MindmapCopiedSubtree[] | null = null) {
  const shortcuts = new Map<string, Array<() => void>>()
  let textEditing = false
  const rootNode = {
    isRoot: true,
    children: [],
    getData: (key: string) => (key === 'text' ? '根节点' : key === 'uid' ? 'root' : ''),
  }
  const activeNode = {
    isRoot: false,
    children: [],
    getData: (key: string) => (key === 'text' ? '目标分支' : key === 'uid' ? 'target-1' : ''),
  }
  const mind: any = {
    keyCommand: {
      addShortcut: vi.fn((key: string, fn: () => void) => {
        const list = shortcuts.get(key) ?? []
        list.push(fn)
        shortcuts.set(key, list)
      }),
      removeShortcut: vi.fn((key: string) => {
        shortcuts.delete(key)
      }),
    },
    execCommand: vi.fn(),
    renderer: {
      root: rootNode,
      activeNodeList: [activeNode],
      beingCopyData: null as MindmapCopiedSubtree[] | null,
      findNodeByUid: vi.fn(() => null),
      copy: vi.fn(() => {
        mind.renderer.beingCopyData = initialCopied
      }),
      cut: vi.fn(() => {
        mind.renderer.beingCopyData = initialCopied
      }),
      paste: vi.fn(),
      textEdit: {
        isShowTextEdit: () => textEditing,
      },
    },
  }
  return {
    mind,
    rootNode,
    activeNode,
    shortcuts,
    setTextEditing(next: boolean) {
      textEditing = next
    },
  }
}

beforeEach(() => {
  clearSharedMindmapClipboard()
})

afterEach(() => {
  clearSharedMindmapClipboard()
})

describe('mindmapClipboard 纯逻辑：子树序列化、去 UID 深拷贝与粘贴判定', () => {
  const sampleTree: MindmapCopiedSubtree[] = [
    {
      data: { text: '主分支', uid: 'u-1', color: '#111' },
      children: [
        {
          data: { text: '子分支A', uid: 'u-2' },
          children: [{ data: { text: '孙节点', uid: 'u-3' }, children: [] }],
        },
        { data: { text: '子分支B', uid: 'u-4' }, children: [] },
      ],
    },
  ]

  it('将分支子树格式化为缩进可读纯文本，深拷贝并移除所有层级 uid', () => {
    expect(serializeMindmapSubtreesToText(sampleTree)).toBe('主分支\n  子分支A\n    孙节点\n  子分支B')

    const cloned = cloneSubtreesForPaste(sampleTree)
    expect(cloned[0].data.text).toBe('主分支')
    expect(cloned[0].data.color).toBe('#111')
    expect(cloned[0].data.uid).toBeUndefined()
    expect(cloned[0].children[0].data.uid).toBeUndefined()
    expect(cloned[0].children[0].children[0].data.uid).toBeUndefined()
    // 不可共享可变引用
    cloned[0].data.text = '被改写'
    expect(sampleTree[0].data.text).toBe('主分支')
  })

  it('系统剪贴板文本与刚复制的分支一致（含 CRLF 差异）时粘贴完整子树；外部文本变化后改为粘贴新文本行', () => {
    const plainText = serializeMindmapSubtreesToText(sampleTree)
    const buffered = { nodes: cloneSubtreesForPaste(sampleTree), plainText }

    // CRLF 换行仍识别为同一份导图分支，保留完整子树
    const matched = resolveMindmapPastePayload({
      clipboardText: plainText.replace(/\n/g, '\r\n'),
      buffered,
      localBeingCopyData: null,
    })
    expect(matched?.kind).toBe('subtrees')
    if (matched?.kind === 'subtrees') {
      expect(matched.nodes[0].children).toHaveLength(2)
      expect(matched.nodes[0].children[0].children[0].data.text).toBe('孙节点')
    }

    // 用户从外部复制了新文本：粘贴为新子节点，不强行贴旧分支
    const external = resolveMindmapPastePayload({
      clipboardText: '外部第一行\r\n外部第二行',
      buffered,
      localBeingCopyData: null,
    })
    expect(external).toEqual({ kind: 'textLines', lines: ['外部第一行', '外部第二行'] })

    // 外部剪贴板里是标准 SMM JSON（例如跨窗口复制）：还原为完整子树且剥离旧 uid
    const smmJson = JSON.stringify({ simpleMindMap: true, data: sampleTree })
    const parsedSmm = resolveMindmapPastePayload({
      clipboardText: smmJson,
      buffered: null,
      localBeingCopyData: null,
    })
    expect(parsedSmm?.kind).toBe('subtrees')
    if (parsedSmm?.kind === 'subtrees') {
      expect(parsedSmm.nodes[0].data.uid).toBeUndefined()
      expect(parsedSmm.nodes[0].children[0].data.text).toBe('子分支A')
    }
  })
})

describe('attachMindmapClipboard 零弹窗复制粘贴编排', () => {
  it('移除导图库内置 Control+v，支持同导图与跨笔记子树复制粘贴，全程零调用 navigator.clipboard.read', async () => {
    const copiedBranch: MindmapCopiedSubtree[] = [
      {
        data: { text: '待复用分支', uid: 'orig-1' },
        children: [{ data: { text: '下级项', uid: 'orig-2' }, children: [] }],
      },
    ]
    const writeText = vi.fn(async () => {})
    const readText = vi.fn(async () => '待复用分支\n  下级项')

    const noteA = makeFakeMind(copiedBranch)
    const noteB = makeFakeMind(null)

    const ctrlA = attachMindmapClipboard(noteA.mind, {
      isActive: () => true,
      clipboard: { writeText, readText },
      resolvePasteTarget: () => noteA.activeNode,
    })
    const ctrlB = attachMindmapClipboard(noteB.mind, {
      isActive: () => true,
      clipboard: { writeText, readText },
      resolvePasteTarget: () => noteB.activeNode,
    })

    // 必须移除导图库自带 Control+v（彻底杜绝其内部调用 navigator.clipboard.read）
    expect(noteA.mind.keyCommand.removeShortcut).toHaveBeenCalledWith('Control+v')
    expect(noteA.shortcuts.has('Control+v')).toBe(false)

    // 在笔记 A 复制分支
    ctrlA.copy()
    expect(noteA.mind.renderer.copy).toHaveBeenCalledTimes(1)
    expect(writeText).toHaveBeenCalledWith('待复用分支\n  下级项')

    // 切到笔记 B，通过标准 paste 事件（Ctrl+V）粘贴到目标节点
    ctrlA.detach()
    const pasteEvent = new Event('paste', { bubbles: true, cancelable: true }) as ClipboardEvent
    Object.defineProperty(pasteEvent, 'clipboardData', {
      value: {
        files: [],
        items: [],
        getData: (type: string) => (type === 'text/plain' ? '待复用分支\r\n  下级项' : ''),
      },
    })
    document.body.dispatchEvent(pasteEvent)

    expect(pasteEvent.defaultPrevented).toBe(true)
    expect(noteB.mind.renderer.paste).not.toHaveBeenCalled()
    expect(noteB.mind.execCommand).toHaveBeenCalledWith('INSERT_MULTI_CHILD_NODE', [], [
      {
        data: { text: '待复用分支' },
        children: [{ data: { text: '下级项' }, children: [] }],
      },
    ])

    // 在笔记 B 通过右键「粘贴节点」走桌面原生 readText，精准贴到指定目标节点
    noteB.mind.execCommand.mockClear()
    await ctrlB.pasteFromMenu(noteB.activeNode)
    expect(readText).toHaveBeenCalledTimes(1)
    expect(noteB.mind.execCommand).toHaveBeenCalledWith('INSERT_MULTI_CHILD_NODE', [noteB.activeNode], [
      {
        data: { text: '待复用分支' },
        children: [{ data: { text: '下级项' }, children: [] }],
      },
    ])

    ctrlB.detach()
  })

  it('在外部输入框或节点行内文本编辑时，粘贴纯文本放行给浏览器原生编辑框，不误插入导图子节点', () => {
    const { mind, activeNode, setTextEditing } = makeFakeMind(null)
    const ctrl = attachMindmapClipboard(mind, {
      isActive: () => true,
      resolvePasteTarget: () => activeNode,
    })

    // 1. 焦点在外部输入框（如笔记标题）
    const input = document.createElement('input')
    document.body.appendChild(input)
    const inputPaste = new Event('paste', { bubbles: true, cancelable: true }) as ClipboardEvent
    Object.defineProperty(inputPaste, 'clipboardData', {
      value: { files: [], items: [], getData: () => '粘贴标题' },
    })
    input.dispatchEvent(inputPaste)
    expect(inputPaste.defaultPrevented).toBe(false)
    expect(mind.execCommand).not.toHaveBeenCalled()
    input.remove()

    // 2. 正在节点行内文本编辑中
    setTextEditing(true)
    const inlinePaste = new Event('paste', { bubbles: true, cancelable: true }) as ClipboardEvent
    Object.defineProperty(inlinePaste, 'clipboardData', {
      value: { files: [], items: [], getData: () => '行内文本' },
    })
    document.body.dispatchEvent(inlinePaste)
    expect(inlinePaste.defaultPrevented).toBe(false)
    expect(mind.execCommand).not.toHaveBeenCalled()

    ctrl.detach()
  })
})
