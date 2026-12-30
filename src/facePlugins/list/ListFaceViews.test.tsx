// @vitest-environment jsdom
import * as React from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

import type { FaceViewContext } from '../protocol'
import { ListEditView } from './editView'
import { ListReadView } from './readView'

beforeAll(() => {
  if (typeof window.matchMedia !== 'function') {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: (query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }),
    })
  }
})

function makeMinimalContext(): FaceViewContext {
  return {
    gateway: {} as FaceViewContext['gateway'],
    scope: 'library',
    noteIndexMap: {},
    getNoteMeta: () => undefined,
    onOpenNote: () => {},
    uploadFiles: async () => [],
    onResourcesAdded: () => {},
    settings: { maxVisibleLines: 20 },
    noteSettings: {},
    globalSettings: {},
    shortcuts: {},
  }
}

describe('ListReadView / ListEditView 跨阅读-编辑模式切换的临时缓存保持', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  it('在阅读态与编辑态之间反复切换时保留一级与二级展开缓存，同时绝不写入笔记持久化内容', () => {
    const initialContent = JSON.stringify({
      version: 1,
      items: [
        {
          id: 'r1',
          text: '需要优化的地方',
          tone: 'none',
          children: [
            { id: 'c1', text: '第一条子项\n第二行详细内容', tone: 'none' },
            { id: 'c2', text: '第二条子项\n第二行详细内容', tone: 'sage' },
          ],
        },
        {
          id: 'r2',
          text: '另一条一级',
          tone: 'clay',
          children: [{ id: 'c3', text: '子项三\n补充', tone: 'none' }],
        },
      ],
    })

    let latestContent = initialContent
    const onChangeSpy = vi.fn((next: string) => {
      latestContent = next
    })
    let setEditingHost!: React.Dispatch<React.SetStateAction<boolean>>
    let resetHostSession!: () => void

    function HostSessionHarness() {
      const [editing, setEditing] = React.useState(false)
      const [content, setContent] = React.useState(initialContent)
      const [faceViewState, setFaceViewState] = React.useState<Record<string, unknown>>({})
      const context = React.useMemo(() => makeMinimalContext(), [])

      setEditingHost = setEditing
      resetHostSession = () => {
        setEditing(false)
        setFaceViewState({})
      }

      const handleViewStateChange = React.useCallback((patch: Record<string, unknown>) => {
        setFaceViewState(prev => ({ ...prev, ...patch }))
      }, [])

      const handleContentChange = React.useCallback((next: string) => {
        onChangeSpy(next)
        setContent(next)
      }, [])

      return editing
        ? React.createElement(ListEditView, {
            content,
            visible: true,
            viewState: faceViewState,
            onViewStateChange: handleViewStateChange,
            onChange: handleContentChange,
            context,
          })
        : React.createElement(ListReadView, {
            content,
            visible: true,
            viewState: faceViewState,
            onViewStateChange: handleViewStateChange,
            context,
          })
    }

    act(() => {
      root.render(React.createElement(HostSessionHarness))
    })

    // 1. 初始打开（阅读态）：所有一级默认收起
    const readExpandBtns = container.querySelectorAll<HTMLButtonElement>('[data-list-row="1"] button[data-list-expand-btn="1"]')
    expect(readExpandBtns[0].getAttribute('aria-expanded')).toBe('false')
    expect(readExpandBtns[1].getAttribute('aria-expanded')).toBe('false')

    // 2. 在阅读态展开第一条一级，并展开它的第 1 条多行子项（第 2 条保持折叠）
    act(() => readExpandBtns[0].click())
    const readSubFoldBtns = container.querySelectorAll<HTMLButtonElement>('[data-list-row-id="r1"] button[data-list-sub-fold-btn="1"]')
    act(() => readSubFoldBtns[0].click())
    expect(onChangeSpy).not.toHaveBeenCalled()

    // 3. 阅读态 -> 编辑态：第 1 条一级与第 1 条子项必须保持展开，第 2 条一级与第 2 条子项保持收起
    act(() => setEditingHost(true))
    const editExpandBtns = container.querySelectorAll<HTMLButtonElement>('[data-list-row="1"] button[data-list-expand-btn="1"]')
    expect(editExpandBtns[0].getAttribute('aria-expanded')).toBe('true')
    expect(editExpandBtns[1].getAttribute('aria-expanded')).toBe('false')
    const editR1Subs = container.querySelectorAll<HTMLElement>('[data-list-row-id="r1"] [data-list-sub-row="1"]')
    expect(editR1Subs[0].dataset.folded).toBe('0')
    expect(editR1Subs[1].dataset.folded).toBe('1')
    expect(onChangeSpy).not.toHaveBeenCalled()

    // 4. 在编辑态继续展开第 2 条子项，再从编辑态切回阅读态：展开缓存依然完整保留
    const editR1SubFoldBtns = container.querySelectorAll<HTMLButtonElement>('[data-list-row-id="r1"] button[data-list-sub-fold-btn="1"]')
    act(() => editR1SubFoldBtns[1].click())
    act(() => setEditingHost(false))

    const backReadExpandBtns = container.querySelectorAll<HTMLButtonElement>('[data-list-row="1"] button[data-list-expand-btn="1"]')
    expect(backReadExpandBtns[0].getAttribute('aria-expanded')).toBe('true')
    const backReadR1Subs = container.querySelectorAll<HTMLElement>('[data-list-row-id="r1"] [data-list-sub-row="1"]')
    expect(backReadR1Subs[0].dataset.folded).toBe('0')
    expect(backReadR1Subs[1].dataset.folded).toBe('0')
    expect(onChangeSpy).not.toHaveBeenCalled()
    expect(latestContent).not.toContain('"expanded"')
    expect(latestContent).not.toContain('"collapsed"')

    // 5. 模拟关闭标签页后重新打开笔记（新会话空 faceViewState）：重新回到默认全收起
    act(() => resetHostSession())
    const reopenedExpandBtns = container.querySelectorAll<HTMLButtonElement>('[data-list-row="1"] button[data-list-expand-btn="1"]')
    expect(reopenedExpandBtns[0].getAttribute('aria-expanded')).toBe('false')
    expect(reopenedExpandBtns[1].getAttribute('aria-expanded')).toBe('false')
  })
})
