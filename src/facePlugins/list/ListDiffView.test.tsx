// @vitest-environment jsdom
import * as React from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'

import { serializeListDocument, type ListDocumentV1 } from './listDocument'
import { ListDiffView } from './ListDiffView'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let activeRoot: Root | null = null
let activeHost: HTMLDivElement | null = null

afterEach(() => {
  if (activeRoot) {
    act(() => {
      activeRoot!.unmount()
    })
    activeRoot = null
  }
  activeHost?.remove()
  activeHost = null
  document.body.innerHTML = ''
})

function doc(items: ListDocumentV1['items']): string {
  return serializeListDocument({ version: 1, items })
}

function render(node: React.ReactElement) {
  activeHost = document.createElement('div')
  document.body.appendChild(activeHost)
  activeRoot = createRoot(activeHost)
  act(() => {
    activeRoot!.render(node)
  })
}

describe('ListDiffView 列表面结构差分视图', () => {
  it('按列表结构呈现新增/删除条目，并对内部修改的条目嵌入平台代码 Diff 视图', () => {
    const before = doc([
      {
        id: 'li_1',
        text: '第一阶段：梳理协议',
        tone: 'none',
        children: [
          { id: 'lc_1', text: '旧子项文案', tone: 'none' },
          { id: 'lc_2', text: '被删除的子项', tone: 'none' },
        ],
      },
      { id: 'li_2', text: '被删除的一级条目', tone: 'none', children: [] },
    ])
    const after = doc([
      {
        id: 'li_1',
        text: '第一阶段：升级面插件统一协议',
        tone: 'sage',
        children: [
          { id: 'lc_1', text: '新子项文案（含补充）', tone: 'none' },
          { id: 'lc_3', text: '新增的子项', tone: 'none' },
        ],
      },
      { id: 'li_3', text: '新增的一级条目', tone: 'clay', children: [] },
    ])

    render(<ListDiffView beforeContent={before} afterContent={after} caption="相较上一版本" />)

    const root = document.querySelector('[data-face-diff-view="list"]')
    expect(root).not.toBeNull()
    expect(root?.textContent).toContain('相较上一版本')
    expect(root?.querySelector('[data-diff-stat-added]')?.textContent).toContain('+2')
    expect(root?.querySelector('[data-diff-stat-removed]')?.textContent).toContain('-2')
    expect(root?.querySelector('[data-diff-stat-modified]')?.textContent).toContain('~2')

    // 一级条目的增删改状态标记
    expect(root?.querySelectorAll('[data-list-diff-item="added"]').length).toBe(1)
    expect(root?.querySelectorAll('[data-list-diff-item="removed"]').length).toBe(1)
    expect(root?.querySelectorAll('[data-list-diff-item="modified"]').length).toBe(1)

    // 修改的条目与修改的子项内部均嵌入了代码 Diff 视图（含增删行与行内字符高亮）
    const embeddedDiffs = root?.querySelectorAll('[data-face-diff-view="text"]')
    expect(embeddedDiffs?.length).toBe(2)
    expect(root?.querySelectorAll('[data-diff-line-kind="removed"]').length).toBe(2)
    expect(root?.querySelectorAll('[data-diff-line-kind="added"]').length).toBe(2)
    expect(root?.querySelectorAll('[data-diff-inline-changed="1"]').length).toBeGreaterThan(0)

    // 色标变化提示可见
    expect(root?.textContent).toContain('原纸 → 鼠尾草')
  })

  it('无改动时展示稳定未变更胶囊提示，非法 JSON 自动回退为平台文本 Diff', () => {
    const same = doc([{ id: 'li_1', text: '完全一致', tone: 'none', children: [] }])
    render(<ListDiffView beforeContent={same} afterContent={same} unchangedLabel="与改前一致" />)
    expect(document.body.textContent).toContain('与改前一致')

    render(<ListDiffView beforeContent="bad-json-a" afterContent="bad-json-b" />)
    expect(document.querySelector('[data-face-diff-view="text"]')).not.toBeNull()
  })
})
