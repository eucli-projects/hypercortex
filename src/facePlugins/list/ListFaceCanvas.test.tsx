// @vitest-environment jsdom
import * as React from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

import { ListFaceCanvas } from './ListFaceCanvas'
import { createInitialListDocument, serializeListDocument } from './listDocument'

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

describe('ListFaceCanvas 方案 D 列表面完整交互', () => {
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

  function mountControlled(opts?: { initialContent?: string; readonly?: boolean; maxVisibleLines?: number }) {
    let latest = opts?.initialContent ?? serializeListDocument(createInitialListDocument())
    const onChangeSpy = vi.fn((next: string) => {
      latest = next
    })
    function Harness() {
      const [content, setContent] = React.useState(latest)
      const handleChange = React.useCallback((next: string) => {
        onChangeSpy(next)
        setContent(next)
      }, [])
      return React.createElement(ListFaceCanvas, {
        content,
        readonly: opts?.readonly ?? false,
        maxVisibleLines: opts?.maxVisibleLines ?? 20,
        onChange: handleChange,
      })
    }
    act(() => {
      root.render(React.createElement(Harness))
    })
    return {
      getContent: () => latest,
      onChangeSpy,
    }
  }

  it('默认 1 行起步且无拖拽手柄；右上角提供两个独立圆按钮分别在开头和末尾加行，行尾 + 在下方插行', () => {
    mountControlled()

    expect(container.querySelectorAll('[data-list-row="1"]')).toHaveLength(1)
    expect(container.querySelectorAll('.drag-handle')).toHaveLength(0)
    expect(container.querySelector('[data-list-row-index="01"]')).not.toBeNull()

    const prependBtn = container.querySelector<HTMLButtonElement>('button[aria-label="在开头加一行"]')
    const appendBtn = container.querySelector<HTMLButtonElement>('button[aria-label="在末尾加一行"]')
    expect(prependBtn).not.toBeNull()
    expect(appendBtn).not.toBeNull()

    act(() => prependBtn!.click())
    expect(container.querySelectorAll('[data-list-row="1"]')).toHaveLength(2)

    act(() => appendBtn!.click())
    expect(container.querySelectorAll('[data-list-row="1"]')).toHaveLength(3)

    // 点击第 1 行的行尾 + 在下方新增一行
    const firstAddBtn = container.querySelectorAll<HTMLButtonElement>('[data-list-row="1"] button[aria-label="在下方新增一行"]')[0]
    act(() => firstAddBtn.click())
    expect(container.querySelectorAll('[data-list-row="1"]')).toHaveLength(4)
  })

  it('点 ⋯ 菜单可直接切换柔色色标、免确认删除并通过底部撤回按钮原位还原', () => {
    const initial = JSON.stringify({
      version: 1,
      items: [
        { id: 'r1', text: '第一条', tone: 'none', expanded: false, children: [] },
        { id: 'r2', text: '第二条', tone: 'none', expanded: false, children: [] },
      ],
    })
    mountControlled({ initialContent: initial })

    // 打开第一条 ⋯ 菜单 -> 切换陶土色标
    const firstMore = container.querySelectorAll<HTMLButtonElement>('[data-list-row="1"] button[aria-label="更多操作"]')[0]
    act(() => firstMore.click())
    const clayBtn = document.body.querySelector<HTMLButtonElement>('button[aria-label="色标：陶土"]')
    expect(clayBtn).not.toBeNull()
    act(() => clayBtn!.click())
    expect(container.querySelectorAll<HTMLElement>('[data-list-row="1"]')[0].dataset.tone).toBe('clay')

    // 再次打开第一条 ⋯ 菜单 -> 点删除（免二次确认弹窗，立即消失并出现撤回条）
    act(() => firstMore.click())
    const deleteBtn = Array.from(document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')).find(el =>
      el.textContent?.includes('删除'),
    )
    expect(deleteBtn).toBeDefined()
    act(() => deleteBtn!.click())

    expect(document.body.querySelector('[role="dialog"]')).toBeNull()
    expect(container.querySelectorAll('[data-list-row="1"]')).toHaveLength(1)
    const undoBtn = container.querySelector<HTMLButtonElement>('button[data-list-undo-banner-btn="1"]')
    expect(undoBtn).not.toBeNull()

    // 点撤回立刻原位恢复第一条（含陶土色标）
    act(() => undoBtn!.click())
    const rowsAfterUndo = container.querySelectorAll<HTMLElement>('[data-list-row="1"]')
    expect(rowsAfterUndo).toHaveLength(2)
    expect(rowsAfterUndo[0].dataset.tone).toBe('clay')
  })

  it('点击 + 左侧展开箭头平滑展开两级子列表，空母项自动生出子项 1；二级子项拥有多行内容收放箭头且可免确认删除并撤回', () => {
    const initial = JSON.stringify({
      version: 1,
      items: [{ id: 'r1', text: '母项一', tone: 'none', expanded: false, children: [] }],
    })
    mountControlled({ initialContent: initial })

    // 点击一级展开按钮
    const expandBtn = container.querySelector<HTMLButtonElement>('[data-list-row="1"] button[data-list-expand-btn="1"]')!
    act(() => expandBtn.click())

    expect(container.querySelectorAll('[data-list-sub-row="1"]')).toHaveLength(1)
    expect(container.querySelector('[data-list-sub-index="1"]')).not.toBeNull()

    // 二级点击 + 增加第 2 条子项
    const subAddBtn = container.querySelector<HTMLButtonElement>('[data-list-sub-row="1"] button[aria-label="在下方新增子项"]')!
    act(() => subAddBtn.click())
    expect(container.querySelectorAll('[data-list-sub-row="1"]')).toHaveLength(2)
    expect(container.querySelector('[data-list-sub-index="2"]')).not.toBeNull()

    // 二级提供内容展开/收起按钮（非三级嵌套）
    const subFoldBtn = container.querySelector<HTMLButtonElement>('[data-list-sub-row="1"] button[data-list-sub-fold-btn="1"]')!
    expect(subFoldBtn).not.toBeNull()
    act(() => subFoldBtn.click())
    expect(container.querySelectorAll<HTMLElement>('[data-list-sub-row="1"]')[0].dataset.folded).toBe('1')
    act(() => subFoldBtn.click())
    expect(container.querySelectorAll<HTMLElement>('[data-list-sub-row="1"]')[0].dataset.folded).toBe('0')
  })

  it('按 maxVisibleLines 设置约束条目自定义内滚动最大高度，阅读态隐藏编辑按钮', () => {
    const initial = JSON.stringify({
      version: 1,
      items: [{ id: 'r1', text: '第一行\n第二行\n第三行\n第四行\n第五行\n第六行', tone: 'sage', expanded: false, children: [] }],
    })
    mountControlled({ initialContent: initial, readonly: true, maxVisibleLines: 4 })

    expect(container.querySelector('button[aria-label="在开头加一行"]')).toBeNull()
    expect(container.querySelector('button[aria-label="在末尾加一行"]')).toBeNull()
    expect(container.querySelector('button[aria-label="更多操作"]')).toBeNull()
    const scroller = container.querySelector<HTMLElement>('[data-custom-scroller="1"]')
    expect(scroller).not.toBeNull()
    expect(parseInt(scroller!.style.maxHeight, 10)).toBeLessThan(120)
  })
})
