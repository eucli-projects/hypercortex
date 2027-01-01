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

function dispatchPointer(
  target: Element,
  type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel',
  coords: { clientX: number; clientY: number; pointerId?: number; button?: number },
): void {
  const EventCtor = typeof PointerEvent !== 'undefined' ? PointerEvent : MouseEvent
  const evt = new EventCtor(type, {
    bubbles: true,
    cancelable: true,
    clientX: coords.clientX,
    clientY: coords.clientY,
    button: coords.button ?? 0,
  })
  if (typeof PointerEvent === 'undefined') {
    Object.defineProperty(evt, 'pointerId', { value: coords.pointerId ?? 1 })
  }
  target.dispatchEvent(evt)
}

function mockElementRect(el: Element, rect: { top: number; height: number; left?: number; width?: number }): void {
  const left = rect.left ?? 0
  const width = rect.width ?? 400
  const bottom = rect.top + rect.height
  const right = left + width
  Object.defineProperty(el, 'getBoundingClientRect', {
    configurable: true,
    value: () => ({
      top: rect.top,
      bottom,
      left,
      right,
      width,
      height: rect.height,
      x: left,
      y: rect.top,
      toJSON: () => ({}),
    }),
  })
}

function isBefore(first: Node, second: Node): boolean {
  return Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING)
}

describe('ListFaceCanvas 列表面交互、方案 A 视觉、临时展开态与指针拖拽', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    vi.restoreAllMocks()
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

  it('方案 A 暖石内嵌下沉：消除二级默认纯白遮罩与纯白聚焦底色', () => {
    mountControlled()
    const styleEl = container.querySelector<HTMLStyleElement>('style[data-hc-list-styles="1"]')
    expect(styleEl).not.toBeNull()
    const css = styleEl!.textContent || ''
    expect(css).not.toContain('--hc-list-surface-pure: #ffffff')
    expect(css).not.toContain('rgba(255, 255, 255, 0.68)')
    expect(css).not.toContain('rgba(255, 255, 255, 0.84)')
  })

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

    const firstAddBtn = container.querySelectorAll<HTMLButtonElement>('[data-list-row="1"] button[aria-label="在下方新增一行"]')[0]
    act(() => firstAddBtn.click())
    expect(container.querySelectorAll('[data-list-row="1"]')).toHaveLength(4)
  })

  it('展开与收起均为纯临时状态：初始全部默认收起，切换已有母项/子项展开收起不触发数据变更也不持久化', () => {
    // 即使旧数据里带有 expanded: true / collapsed: false，打开时也一律默认收起。
    const legacyInitial = JSON.stringify({
      version: 1,
      items: [
        {
          id: 'r1',
          text: '需要优化的地方',
          tone: 'none',
          expanded: true,
          children: [
            { id: 'c1', text: '子项一\n第二行', tone: 'none', collapsed: false },
            { id: 'c2', text: '子项二\n第二行', tone: 'sage', collapsed: false },
          ],
        },
      ],
    })
    const { onChangeSpy } = mountControlled({ initialContent: legacyInitial })

    const expandBtn = container.querySelector<HTMLButtonElement>('[data-list-row="1"] button[data-list-expand-btn="1"]')!
    expect(expandBtn.getAttribute('aria-expanded')).toBe('false')

    // 展开已有子项的母项：不触发 onChange，且全部子项初始默认折叠为单行
    act(() => expandBtn.click())
    expect(expandBtn.getAttribute('aria-expanded')).toBe('true')
    expect(onChangeSpy).not.toHaveBeenCalled()

    const subRows = container.querySelectorAll<HTMLElement>('[data-list-sub-row="1"]')
    expect(subRows).toHaveLength(2)
    expect(subRows[0].dataset.folded).toBe('1')
    expect(subRows[1].dataset.folded).toBe('1')

    // 展开/收起子项多行内容：同样不触发 onChange
    const firstFoldBtn = subRows[0].querySelector<HTMLButtonElement>('button[data-list-sub-fold-btn="1"]')!
    act(() => firstFoldBtn.click())
    expect(container.querySelectorAll<HTMLElement>('[data-list-sub-row="1"]')[0].dataset.folded).toBe('0')
    expect(onChangeSpy).not.toHaveBeenCalled()

    // 收起母项：同样不触发 onChange
    act(() => expandBtn.click())
    expect(expandBtn.getAttribute('aria-expanded')).toBe('false')
    expect(onChangeSpy).not.toHaveBeenCalled()
  })

  it('一级仅在展开时在 ^ 左侧显示 ③一键收起子项、②顶部加子项、①底部加子项，且无已展开子项时 ③ 置灰', () => {
    const initial = JSON.stringify({
      version: 1,
      items: [
        {
          id: 'r1',
          text: '母项一',
          tone: 'none',
          children: [
            { id: 'c1', text: '旧子项 A\n补充', tone: 'none' },
            { id: 'c2', text: '旧子项 B\n补充', tone: 'clay' },
          ],
        },
      ],
    })
    const { onChangeSpy, getContent } = mountControlled({ initialContent: initial })

    // 一级收起时：③ ② ① 均不出现
    expect(container.querySelector('button[data-list-fold-all-children-btn="1"]')).toBeNull()
    expect(container.querySelector('button[data-list-prepend-child-btn="1"]')).toBeNull()
    expect(container.querySelector('button[data-list-append-child-btn="1"]')).toBeNull()

    // 展开一级
    const expandBtn = container.querySelector<HTMLButtonElement>('[data-list-row="1"] button[data-list-expand-btn="1"]')!
    act(() => expandBtn.click())

    const foldAllBtn = container.querySelector<HTMLButtonElement>('button[data-list-fold-all-children-btn="1"]')!
    const prependChildBtn = container.querySelector<HTMLButtonElement>('button[data-list-prepend-child-btn="1"]')!
    const appendChildBtn = container.querySelector<HTMLButtonElement>('button[data-list-append-child-btn="1"]')!
    expect(foldAllBtn).not.toBeNull()
    expect(prependChildBtn).not.toBeNull()
    expect(appendChildBtn).not.toBeNull()

    // 排列顺序严格为：③ -> ②(顶部加) -> ①(底部加) -> ^(展开/收起)
    expect(isBefore(foldAllBtn, prependChildBtn)).toBe(true)
    expect(isBefore(prependChildBtn, appendChildBtn)).toBe(true)
    expect(isBefore(appendChildBtn, expandBtn)).toBe(true)

    // 初始全部子项均为折叠态 -> ③ 按钮常驻但置灰禁用
    expect(foldAllBtn.disabled).toBe(true)

    // 展开两条子项后 -> ③ 变为可用；点 ③ 一键全部收起且不污染笔记数据
    const subFoldBtns = container.querySelectorAll<HTMLButtonElement>('[data-list-sub-row="1"] button[data-list-sub-fold-btn="1"]')
    act(() => subFoldBtns[0].click())
    act(() => subFoldBtns[1].click())
    expect(foldAllBtn.disabled).toBe(false)

    act(() => foldAllBtn.click())
    expect(onChangeSpy).not.toHaveBeenCalled()
    expect(foldAllBtn.disabled).toBe(true)
    Array.from(container.querySelectorAll<HTMLElement>('[data-list-sub-row="1"]')).forEach(el => {
      expect(el.dataset.folded).toBe('1')
    })

    // 点 ② 在子列表顶部添加子项（新子项默认展开便于直接输入多行）
    act(() => prependChildBtn.click())
    let subInputs = container.querySelectorAll<HTMLTextAreaElement>('[data-list-sub-row="1"] textarea')
    expect(subInputs).toHaveLength(3)
    expect(subInputs[0].value).toBe('')
    expect(subInputs[1].value).toBe('旧子项 A\n补充')
    expect(container.querySelectorAll<HTMLElement>('[data-list-sub-row="1"]')[0].dataset.folded).toBe('0')
    // 新增子项处于展开态，③ 立即可点
    expect(foldAllBtn.disabled).toBe(false)

    // 点 ① 在子列表底部添加子项
    act(() => appendChildBtn.click())
    subInputs = container.querySelectorAll<HTMLTextAreaElement>('[data-list-sub-row="1"] textarea')
    expect(subInputs).toHaveLength(4)
    expect(subInputs[3].value).toBe('')
    expect(getContent()).not.toContain('"expanded"')
    expect(getContent()).not.toContain('"collapsed"')
  })

  it('阅读态一级展开时也常驻显示 ③ 一键收起按钮（无展开子项时置灰）并隐藏 ①② 新增按钮', () => {
    const initial = JSON.stringify({
      version: 1,
      items: [
        {
          id: 'r1',
          text: '阅读母项',
          tone: 'none',
          children: [
            { id: 'c1', text: '多行子项\n第二行', tone: 'none' },
            { id: 'c2', text: '单行子项', tone: 'sage' },
          ],
        },
      ],
    })
    mountControlled({ initialContent: initial, readonly: true })

    expect(container.querySelector('button[data-list-fold-all-children-btn="1"]')).toBeNull()

    const expandBtn = container.querySelector<HTMLButtonElement>('[data-list-row="1"] button[data-list-expand-btn="1"]')!
    act(() => expandBtn.click())

    const foldAllBtn = container.querySelector<HTMLButtonElement>('button[data-list-fold-all-children-btn="1"]')!
    expect(foldAllBtn).not.toBeNull()
    expect(foldAllBtn.disabled).toBe(true)
    expect(container.querySelector('button[data-list-prepend-child-btn="1"]')).toBeNull()
    expect(container.querySelector('button[data-list-append-child-btn="1"]')).toBeNull()

    // 阅读态只有多行子项展示展开按钮，展开后 ③ 激活，点 ③ 一键全收起
    const readFoldBtns = container.querySelectorAll<HTMLButtonElement>('[data-list-sub-row="1"] button[data-list-sub-fold-btn="1"]')
    expect(readFoldBtns).toHaveLength(1)
    act(() => readFoldBtns[0].click())
    expect(foldAllBtn.disabled).toBe(false)

    act(() => foldAllBtn.click())
    expect(foldAllBtn.disabled).toBe(true)
    expect(container.querySelectorAll<HTMLElement>('[data-list-sub-row="1"]')[0].dataset.folded).toBe('1')
  })

  it('采用指针事件拖拽排序（兼容 WebView2）：支持一级重排与同父二级重排，严格禁止跨父拖拽且不启用 HTML5 draggable', () => {
    const initial = JSON.stringify({
      version: 1,
      items: [
        {
          id: 'r1',
          text: '一级 A',
          tone: 'none',
          children: [
            { id: 'a1', text: 'A-1', tone: 'none' },
            { id: 'a2', text: 'A-2', tone: 'none' },
          ],
        },
        {
          id: 'r2',
          text: '一级 B',
          tone: 'none',
          children: [{ id: 'b1', text: 'B-1', tone: 'none' }],
        },
      ],
    })
    mountControlled({ initialContent: initial })

    // 确认不使用原生 HTML5 draggable
    const rows = container.querySelectorAll<HTMLElement>('[data-list-row="1"]')
    const row0Index = rows[0].querySelector<HTMLElement>('[data-list-row-index="01"]')!
    act(() => {
      row0Index.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    })
    expect(rows[0].draggable).toBe(false)

    // 布置一级条带几何位置，通过指针拖拽把「一级 A」拖到「一级 B」下半区
    mockElementRect(rows[0], { top: 0, height: 60 })
    mockElementRect(rows[1], { top: 70, height: 60 })
    Object.defineProperty(document, 'elementFromPoint', {
      configurable: true,
      value: vi.fn((_x: number, y: number) => (y >= 70 ? rows[1] : rows[0])),
    })

    act(() => {
      dispatchPointer(row0Index, 'pointerdown', { clientX: 20, clientY: 20 })
      dispatchPointer(rows[0], 'pointermove', { clientX: 20, clientY: 115 })
      dispatchPointer(rows[0], 'pointerup', { clientX: 20, clientY: 115 })
    })

    const reorderedL1 = Array.from(container.querySelectorAll<HTMLTextAreaElement>('[data-list-row="1"] > .hc-list-row-head textarea')).map(
      el => el.value,
    )
    expect(reorderedL1).toEqual(['一级 B', '一级 A'])

    // 展开两个一级，验证同父二级拖拽重排，并验证跨父二级拖拽被拦截
    const expandBtns = container.querySelectorAll<HTMLButtonElement>('[data-list-row="1"] button[data-list-expand-btn="1"]')
    act(() => expandBtns[0].click())
    act(() => expandBtns[1].click())

    const allSubRows = container.querySelectorAll<HTMLElement>('[data-list-sub-row="1"]')
    // allSubRows: [0]=B-1, [1]=A-1, [2]=A-2
    expect(allSubRows).toHaveLength(3)
    mockElementRect(allSubRows[0], { top: 100, height: 40 })
    mockElementRect(allSubRows[1], { top: 200, height: 40 })
    mockElementRect(allSubRows[2], { top: 250, height: 40 })

    Object.defineProperty(document, 'elementFromPoint', {
      configurable: true,
      value: vi.fn((_x: number, y: number) => {
        if (y < 160) return allSubRows[0]
        if (y < 245) return allSubRows[1]
        return allSubRows[2]
      }),
    })

    // 1) 同父拖拽：把 A-1 拖到 A-2 下半区 -> 顺序变为 [A-2, A-1]
    const a1Index = allSubRows[1].querySelector<HTMLElement>('[data-list-sub-index="1"]')!
    act(() => {
      dispatchPointer(a1Index, 'pointerdown', { clientX: 60, clientY: 215 })
      dispatchPointer(allSubRows[1], 'pointermove', { clientX: 60, clientY: 280 })
      dispatchPointer(allSubRows[1], 'pointerup', { clientX: 60, clientY: 280 })
    })

    const subRowsAfter = container.querySelectorAll<HTMLElement>('[data-list-sub-row="1"]')
    const aTexts = [
      subRowsAfter[1].querySelector<HTMLTextAreaElement>('textarea')!.value,
      subRowsAfter[2].querySelector<HTMLTextAreaElement>('textarea')!.value,
    ]
    expect(aTexts).toEqual(['A-2', 'A-1'])

    // 2) 跨父拖拽：试图把 A 的子项拖到 B-1 上 -> 必须被拒绝，两边子项数量不变
    const aFirstIndex = subRowsAfter[1].querySelector<HTMLElement>('[data-list-sub-index="1"]')!
    act(() => {
      dispatchPointer(aFirstIndex, 'pointerdown', { clientX: 60, clientY: 215 })
      dispatchPointer(subRowsAfter[1], 'pointermove', { clientX: 60, clientY: 115 })
      dispatchPointer(subRowsAfter[1], 'pointerup', { clientX: 60, clientY: 115 })
    })
    const rowsAfterCross = container.querySelectorAll<HTMLElement>('[data-list-row="1"]')
    expect(rowsAfterCross[0].querySelectorAll('[data-list-sub-row="1"]')).toHaveLength(1)
    expect(rowsAfterCross[1].querySelectorAll('[data-list-sub-row="1"]')).toHaveLength(2)
  })

  it('指针拖拽防误触与缝隙吸附：在输入框/按钮/微移(<5px)不触发拖拽，落点在卡片缝隙时按纵坐标就近吸附', () => {
    const initial = JSON.stringify({
      version: 1,
      items: [
        { id: 'r1', text: '第一项', tone: 'none', children: [] },
        { id: 'r2', text: '第二项', tone: 'none', children: [] },
      ],
    })
    const { onChangeSpy } = mountControlled({ initialContent: initial })

    const rows = container.querySelectorAll<HTMLElement>('[data-list-row="1"]')
    const row0Textarea = rows[0].querySelector<HTMLTextAreaElement>('textarea')!
    const row0Index = rows[0].querySelector<HTMLElement>('[data-list-row-index="01"]')!
    const itemsBox = container.querySelector<HTMLElement>('.hc-list-items')!

    mockElementRect(rows[0], { top: 0, height: 60 })
    mockElementRect(rows[1], { top: 70, height: 60 })

    // 1) 从 textarea 按下拖动不触发整行拖拽
    Object.defineProperty(document, 'elementFromPoint', {
      configurable: true,
      value: vi.fn(() => rows[1]),
    })
    act(() => {
      dispatchPointer(row0Textarea, 'pointerdown', { clientX: 80, clientY: 20 })
      dispatchPointer(rows[0], 'pointermove', { clientX: 80, clientY: 115 })
      dispatchPointer(rows[0], 'pointerup', { clientX: 80, clientY: 115 })
    })
    expect(onChangeSpy).not.toHaveBeenCalled()

    // 2) 从序号按下但位移小于 5px 阈值不触发重排
    act(() => {
      dispatchPointer(row0Index, 'pointerdown', { clientX: 20, clientY: 20 })
      dispatchPointer(rows[0], 'pointermove', { clientX: 22, clientY: 23 })
      dispatchPointer(rows[0], 'pointerup', { clientX: 22, clientY: 23 })
    })
    expect(onChangeSpy).not.toHaveBeenCalled()

    // 3) 指针移到卡片缝隙（elementFromPoint 命中外层列表容器而非具体行），按纵坐标回退吸附到第二项下半区
    Object.defineProperty(document, 'elementFromPoint', {
      configurable: true,
      value: vi.fn(() => itemsBox),
    })
    act(() => {
      dispatchPointer(row0Index, 'pointerdown', { clientX: 20, clientY: 20 })
      dispatchPointer(rows[0], 'pointermove', { clientX: 20, clientY: 118 })
      dispatchPointer(rows[0], 'pointerup', { clientX: 20, clientY: 118 })
    })

    const textsAfterGapDrop = Array.from(
      container.querySelectorAll<HTMLTextAreaElement>('[data-list-row="1"] > .hc-list-row-head textarea'),
    ).map(el => el.value)
    expect(textsAfterGapDrop).toEqual(['第二项', '第一项'])
  })

  it('点 ⋯ 菜单可直接切换柔色色标、免确认删除并通过底部撤回按钮原位还原', () => {
    const initial = JSON.stringify({
      version: 1,
      items: [
        { id: 'r1', text: '第一条', tone: 'none', children: [] },
        { id: 'r2', text: '第二条', tone: 'none', children: [] },
      ],
    })
    mountControlled({ initialContent: initial })

    const firstMore = container.querySelectorAll<HTMLButtonElement>('[data-list-row="1"] button[aria-label="更多操作"]')[0]
    act(() => firstMore.click())
    const clayBtn = document.body.querySelector<HTMLButtonElement>('button[aria-label="色标：陶土"]')
    expect(clayBtn).not.toBeNull()
    act(() => clayBtn!.click())
    expect(container.querySelectorAll<HTMLElement>('[data-list-row="1"]')[0].dataset.tone).toBe('clay')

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

    act(() => undoBtn!.click())
    const rowsAfterUndo = container.querySelectorAll<HTMLElement>('[data-list-row="1"]')
    expect(rowsAfterUndo).toHaveLength(2)
    expect(rowsAfterUndo[0].dataset.tone).toBe('clay')
  })

  it('按 maxVisibleLines 设置约束条目自定义内滚动最大高度，阅读态隐藏编辑按钮', () => {
    const initial = JSON.stringify({
      version: 1,
      items: [{ id: 'r1', text: '第一行\n第二行\n第三行\n第四行\n第五行\n第六行', tone: 'sage', children: [] }],
    })
    mountControlled({ initialContent: initial, readonly: true, maxVisibleLines: 4 })

    expect(container.querySelector('button[aria-label="在开头加一行"]')).toBeNull()
    expect(container.querySelector('button[aria-label="在末尾加一行"]')).toBeNull()
    expect(container.querySelector('button[aria-label="更多操作"]')).toBeNull()
    const scroller = container.querySelector<HTMLElement>('[data-custom-scroller="1"]')
    expect(scroller).not.toBeNull()
    expect(parseInt(scroller!.style.maxHeight, 10)).toBeLessThan(120)
  })

  it('阅读态禁止文字选中，且一级条带任意非控件位置（头部、序号、正文与卡片外侧空白边距）均可双向展开与收起', () => {
    const initial = JSON.stringify({
      version: 1,
      items: [
        {
          id: 'r1',
          text: '可展开母项',
          tone: 'none',
          children: [{ id: 'c1', text: '子项内容\n第二行', tone: 'none' }],
        },
        {
          id: 'r2',
          text: '无子项母项',
          tone: 'sage',
          children: [],
        },
      ],
    })
    const { onChangeSpy } = mountControlled({ initialContent: initial, readonly: true })

    // 阅读态挂载 .is-readonly 且样式表对阅读态文字施加 user-select: none
    const rootEl = container.querySelector<HTMLElement>('.hc-list-root')!
    expect(rootEl.classList.contains('is-readonly')).toBe(true)
    const css = container.querySelector<HTMLStyleElement>('style[data-hc-list-styles="1"]')?.textContent || ''
    expect(css).toContain('.hc-list-root.is-readonly')
    expect(css).toContain('user-select: none')

    const rows = container.querySelectorAll<HTMLElement>('[data-list-row="1"]')
    const rowHeads = container.querySelectorAll<HTMLElement>('[data-list-row="1"] > .hc-list-row-head')
    expect(rowHeads).toHaveLength(2)
    expect(rows[0].classList.contains('is-read-toggleable')).toBe(true)
    expect(rows[1].classList.contains('is-read-toggleable')).toBe(false)

    const expandBtn = container.querySelector<HTMLButtonElement>('[data-list-row-id="r1"] button[data-list-expand-btn="1"]')!
    expect(expandBtn.getAttribute('aria-expanded')).toBe('false')

    // 1) 点击一级头部任意位置 -> 展开；再次点击 -> 收起
    act(() => rowHeads[0].click())
    expect(expandBtn.getAttribute('aria-expanded')).toBe('true')
    act(() => rowHeads[0].click())
    expect(expandBtn.getAttribute('aria-expanded')).toBe('false')

    // 2) 点击一级序号（01）-> 展开；点一级正文 -> 收起
    const rowIndex = rowHeads[0].querySelector<HTMLElement>('.hc-list-row-index')!
    const rowReadText = rowHeads[0].querySelector<HTMLElement>('.hc-list-read-text')!
    act(() => rowIndex.click())
    expect(expandBtn.getAttribute('aria-expanded')).toBe('true')
    act(() => rowReadText.click())
    expect(expandBtn.getAttribute('aria-expanded')).toBe('false')

    // 3) 展开后点击一级卡片左侧/外侧留白区域（.hc-list-sub-list 容器空白处）-> 同样可收起一级
    act(() => rowHeads[0].click())
    expect(expandBtn.getAttribute('aria-expanded')).toBe('true')
    const subListBlank = rows[0].querySelector<HTMLElement>('.hc-list-sub-list')!
    act(() => subListBlank.click())
    expect(expandBtn.getAttribute('aria-expanded')).toBe('false')

    // 4) 点击右侧按钮仍只触发单次切换，不会因冒泡二次抵消
    act(() => expandBtn.click())
    expect(expandBtn.getAttribute('aria-expanded')).toBe('true')
    act(() => expandBtn.click())
    expect(expandBtn.getAttribute('aria-expanded')).toBe('false')

    // 5) 无子项的一级点击无副作用
    act(() => rows[1].click())
    expect(container.querySelectorAll('[data-list-row-id="r2"] .hc-list-sub-wrap')).toHaveLength(0)
    expect(onChangeSpy).not.toHaveBeenCalled()
  })

  it('阅读态多行二级子项任意非控件位置均可双向展开与收起，绝不误收起母项且单行子项不响应', () => {
    const initial = JSON.stringify({
      version: 1,
      items: [
        {
          id: 'r1',
          text: '母项标题',
          tone: 'none',
          children: [
            { id: 'c1', text: '第一行摘要\n第二行详细\n第三行补充', tone: 'none' },
            { id: 'c2', text: '单行子项', tone: 'butter' },
          ],
        },
      ],
    })
    const { onChangeSpy } = mountControlled({ initialContent: initial, readonly: true })

    const rowHead = container.querySelector<HTMLElement>('[data-list-row-id="r1"] > .hc-list-row-head')!
    const expandBtn = container.querySelector<HTMLButtonElement>('[data-list-row-id="r1"] button[data-list-expand-btn="1"]')!
    act(() => rowHead.click())
    expect(expandBtn.getAttribute('aria-expanded')).toBe('true')

    const subRows = container.querySelectorAll<HTMLElement>('[data-list-sub-row="1"]')
    expect(subRows).toHaveLength(2)
    expect(subRows[0].classList.contains('is-read-toggleable')).toBe(true)
    expect(subRows[1].classList.contains('is-read-toggleable')).toBe(false)
    expect(subRows[0].dataset.folded).toBe('1')

    // 1) 点击二级条目自身空白区（含顶部空白内边距）-> 展开，且母项保持展开
    act(() => subRows[0].click())
    expect(subRows[0].dataset.folded).toBe('0')
    expect(expandBtn.getAttribute('aria-expanded')).toBe('true')

    // 2) 再次点击二级条目自身空白区 -> 收起回单行，且母项依然保持展开
    act(() => subRows[0].click())
    expect(subRows[0].dataset.folded).toBe('1')
    expect(expandBtn.getAttribute('aria-expanded')).toBe('true')

    // 3) 点击二级序号（1）-> 展开；点击二级正文区 -> 收起
    const subIndex = subRows[0].querySelector<HTMLElement>('.hc-list-sub-index')!
    const subReadText = subRows[0].querySelector<HTMLElement>('.hc-list-read-text')!
    act(() => subIndex.click())
    expect(subRows[0].dataset.folded).toBe('0')
    act(() => subReadText.click())
    expect(subRows[0].dataset.folded).toBe('1')

    // 4) 点击 +2 行角标 -> 单次展开（不冒泡二次抵消）
    const foldBadge = subRows[0].querySelector<HTMLElement>('.hc-list-sub-fold-badge')!
    act(() => foldBadge.click())
    expect(subRows[0].dataset.folded).toBe('0')

    // 5) 点击二级右侧折叠按钮 -> 单次收起
    const subFoldBtn = subRows[0].querySelector<HTMLButtonElement>('button[data-list-sub-fold-btn="1"]')!
    act(() => subFoldBtn.click())
    expect(subRows[0].dataset.folded).toBe('1')

    // 6) 点击单行子项既不改变自身折叠态也不冒泡误收起母项
    act(() => subRows[1].click())
    expect(subRows[1].dataset.folded).toBe('1')
    expect(expandBtn.getAttribute('aria-expanded')).toBe('true')
    expect(onChangeSpy).not.toHaveBeenCalled()
  })

  it('阅读态不受外部页面选区阻挡且自定义滚动条不误触发收起，编辑态保持文字可选与点击展开不误收起', () => {
    const initial = JSON.stringify({
      version: 1,
      items: [
        {
          id: 'r1',
          text: '母项说明\n母项第二行',
          tone: 'none',
          children: [{ id: 'c1', text: '子项第一行\n子项第二行\n子项第三行', tone: 'clay' }],
        },
      ],
    })
    mountControlled({ initialContent: initial, readonly: true })

    const rowHead = container.querySelector<HTMLElement>('[data-list-row-id="r1"] > .hc-list-row-head')!
    const expandBtn = container.querySelector<HTMLButtonElement>('[data-list-row-id="r1"] button[data-list-expand-btn="1"]')!
    act(() => rowHead.click())
    const subRow = container.querySelector<HTMLElement>('[data-list-sub-row="1"]')!
    act(() => subRow.click())
    expect(expandBtn.getAttribute('aria-expanded')).toBe('true')
    expect(subRow.dataset.folded).toBe('0')

    // 1) 即使页面其他位置存在文本选区，阅读态点击二级/一级正文依然流畅双向收起与展开
    const getSelectionSpy = vi.spyOn(window, 'getSelection').mockReturnValue({
      isCollapsed: false,
      toString: () => '页面别处选中的文字',
    } as unknown as Selection)

    act(() => subRow.querySelector<HTMLElement>('.hc-list-read-text')!.click())
    expect(subRow.dataset.folded).toBe('1')
    act(() => subRow.querySelector<HTMLElement>('.hc-list-read-text')!.click())
    expect(subRow.dataset.folded).toBe('0')
    getSelectionSpy.mockRestore()

    // 2) 自定义滚动条点击及滑块按下后在容器内松开触发的 click 均不得误收起
    const scrollbar = subRow.querySelector<HTMLElement>('.hc-custom-scrollbar')!
    const thumb = subRow.querySelector<HTMLElement>('.hc-custom-scrollbar-thumb')!
    const scrollHost = subRow.querySelector<HTMLElement>('.hc-scroll-host')!
    act(() => {
      scrollbar.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
      scrollbar.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    expect(subRow.dataset.folded).toBe('0')

    act(() => {
      thumb.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
      window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))
      scrollHost.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    expect(subRow.dataset.folded).toBe('0')

    // 3) 验证编辑态不回归：无 .is-readonly（可自由选字），点折叠二级文本区按 mousedown 展开，已展开点击不误收起
    act(() => root.unmount())
    root = createRoot(container)
    mountControlled({ initialContent: initial, readonly: false })

    expect(container.querySelector<HTMLElement>('.hc-list-root')!.classList.contains('is-readonly')).toBe(false)
    const editRow = container.querySelector<HTMLElement>('[data-list-row-id="r1"]')!
    const editRowHead = container.querySelector<HTMLElement>('[data-list-row-id="r1"] > .hc-list-row-head')!
    const editExpandBtn = container.querySelector<HTMLButtonElement>('[data-list-row-id="r1"] button[data-list-expand-btn="1"]')!
    expect(editRow.classList.contains('is-read-toggleable')).toBe(false)

    // 编辑态点击一级头部不触发展开/收起
    act(() => editRowHead.click())
    expect(editExpandBtn.getAttribute('aria-expanded')).toBe('false')

    // 通过按钮展开一级后，点击折叠的二级文本区按 mousedown 展开
    act(() => editExpandBtn.click())
    const editSubRow = container.querySelector<HTMLElement>('[data-list-sub-row="1"]')!
    const editSubTextarea = editSubRow.querySelector<HTMLTextAreaElement>('textarea')!
    expect(editSubRow.dataset.folded).toBe('1')

    act(() => {
      editSubTextarea.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
      editSubTextarea.click()
    })
    expect(editSubRow.dataset.folded).toBe('0')

    // 已展开状态下再次点击二级正文或二级行空白区，编辑态绝不收起
    act(() => {
      editSubTextarea.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
      editSubTextarea.click()
      editSubRow.click()
      editRowHead.click()
    })
    expect(editSubRow.dataset.folded).toBe('0')
    expect(editExpandBtn.getAttribute('aria-expanded')).toBe('true')
  })

  it('阅读态无换行符但自动折行的长段落子项同样支持双向点击展开/收起，并联动母项一键收起按钮', () => {
    const scrollHeightDesc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollHeight')
    Object.defineProperty(HTMLElement.prototype, 'scrollHeight', {
      configurable: true,
      get(this: HTMLElement) {
        if (this.classList.contains('hc-list-read-text') && (this.textContent || '').includes('自动折行长段落')) {
          return 64
        }
        return 24
      },
    })

    try {
      const initial = JSON.stringify({
        version: 1,
        items: [
          {
            id: 'r1',
            text: '母项',
            tone: 'none',
            children: [
              { id: 'c1', text: '这是一段没有换行符但会自动折行长段落的连续文本内容', tone: 'none' },
            ],
          },
        ],
      })
      mountControlled({ initialContent: initial, readonly: true })

      const rowHead = container.querySelector<HTMLElement>('[data-list-row-id="r1"] > .hc-list-row-head')!
      act(() => rowHead.click())

      const subRow = container.querySelector<HTMLElement>('[data-list-sub-row="1"]')!
      const foldAllBtn = container.querySelector<HTMLButtonElement>('button[data-list-fold-all-children-btn="1"]')!
      expect(subRow.classList.contains('is-read-toggleable')).toBe(true)
      expect(subRow.querySelector('button[data-list-sub-fold-btn="1"]')).not.toBeNull()
      expect(subRow.dataset.folded).toBe('1')
      expect(foldAllBtn.disabled).toBe(true)

      // 点击展开 -> 一键收起按钮激活
      act(() => subRow.click())
      expect(subRow.dataset.folded).toBe('0')
      expect(foldAllBtn.disabled).toBe(false)

      // 再点一次 -> 原地收起 -> 一键收起按钮恢复置灰
      act(() => subRow.click())
      expect(subRow.dataset.folded).toBe('1')
      expect(foldAllBtn.disabled).toBe(true)
    } finally {
      if (scrollHeightDesc) {
        Object.defineProperty(HTMLElement.prototype, 'scrollHeight', scrollHeightDesc)
      } else {
        delete (HTMLElement.prototype as { scrollHeight?: number }).scrollHeight
      }
    }
  })
})
