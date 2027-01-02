// @vitest-environment jsdom
import * as React from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const canvasCalls = vi.hoisted(() => ({
  props: [] as Array<Record<string, unknown>>,
}))

vi.mock('./MindmapCanvas', () => ({
  MindmapCanvas: (props: Record<string, unknown>) => {
    canvasCalls.props.push(props)
    return React.createElement('div', {
      'data-mock-mindmap-canvas': '1',
      'data-readonly': props.readonly ? '1' : '0',
      'data-rainbow': props.rainbowLines ? '1' : '0',
      'data-content': String(props.content || ''),
    })
  },
}))

import { serializeMindmap } from './mindmapContent'
import { MindmapDiffView } from './MindmapDiffView'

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
  canvasCalls.props.length = 0
})

function render(node: React.ReactElement) {
  activeHost = document.createElement('div')
  document.body.appendChild(activeHost)
  activeRoot = createRoot(activeHost)
  act(() => {
    activeRoot!.render(node)
  })
}

describe('MindmapDiffView 思维导图差分视图', () => {
  it('顶部展示增删改图例统计胶囊，并把合并后的染色导图 JSON 传给只读 MindmapCanvas', () => {
    const before = serializeMindmap({
      data: { text: '核心规划', uid: 'r' },
      children: [
        { data: { text: '旧节点', uid: 'n1' }, children: [] },
        { data: { text: '删除节点', uid: 'n2' }, children: [] },
      ],
    })
    const after = serializeMindmap({
      data: { text: '核心规划', uid: 'r' },
      children: [
        { data: { text: '新节点', uid: 'n1' }, children: [] },
        { data: { text: '新增节点', uid: 'n3' }, children: [] },
      ],
    })

    render(<MindmapDiffView beforeContent={before} afterContent={after} caption="导图版本对比" />)

    const root = document.querySelector('[data-face-diff-view="mindmap"]')
    expect(root).not.toBeNull()
    expect(root?.textContent).toContain('导图版本对比')
    expect(root?.querySelector('[data-diff-stat-added]')?.textContent).toContain('+1')
    expect(root?.querySelector('[data-diff-stat-removed]')?.textContent).toContain('-1')
    expect(root?.querySelector('[data-diff-stat-modified]')?.textContent).toContain('~1')

    const canvas = root?.querySelector('[data-mock-mindmap-canvas="1"]')
    expect(canvas).not.toBeNull()
    expect(canvas?.getAttribute('data-readonly')).toBe('1')
    expect(canvas?.getAttribute('data-rainbow')).toBe('0')

    const merged = JSON.parse(canvas?.getAttribute('data-content') || '{}')
    expect(merged.children.map((c: { data?: { text?: string } }) => c.data?.text)).toEqual([
      '旧节点 → 新节点',
      '- 删除节点',
      '+ 新增节点',
    ])
  })

  it('无改动时展示未变更胶囊；非法 JSON 回退至平台文本 Diff', () => {
    const same = serializeMindmap({ data: { text: '稳定导图', uid: 'r' }, children: [] })
    render(<MindmapDiffView beforeContent={same} afterContent={same} unchangedLabel="与上一版本一致" />)
    expect(document.body.textContent).toContain('与上一版本一致')

    render(<MindmapDiffView beforeContent="not-json" afterContent="{}" />)
    expect(document.querySelector('[data-face-diff-view="text"]')).not.toBeNull()
  })
})
