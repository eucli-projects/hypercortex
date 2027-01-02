// @vitest-environment jsdom
import * as React from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.hoisted(() => {
  ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

vi.mock('../../facePlugins/mindmap/MindmapCanvas', () => ({
  MindmapCanvas: (props: Record<string, unknown>) =>
    React.createElement('div', {
      'data-mock-mindmap-canvas': '1',
      'data-readonly': props.readonly ? '1' : '0',
      'data-content': String(props.content || ''),
    }),
}))

import '../../facePlugins'
import { serializeListDocument } from '../../facePlugins/list/listDocument'
import { serializeMindmap } from '../../facePlugins/mindmap/mindmapContent'
import { NoteConflictDialog } from './NoteConflictDialog'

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
  vi.restoreAllMocks()
})

function renderDialog(props: Partial<React.ComponentProps<typeof NoteConflictDialog>> = {}) {
  if (!activeHost) {
    activeHost = document.createElement('div')
    document.body.appendChild(activeHost)
    activeRoot = createRoot(activeHost)
  }
  act(() => {
    activeRoot!.render(
      <NoteConflictDialog
        open={true}
        noteTitle="架构评审"
        faceLabel="正文"
        faceKind="markdown"
        base={'第一行\n旧段落'}
        mine={'第一行\n我的修订段落'}
        external={'第一行\n外部 AI 修订段落'}
        busy={false}
        onAccept={vi.fn()}
        onClose={vi.fn()}
        {...props}
      />,
    )
  })
}

describe('NoteConflictDialog 无线条双栏插件化 Diff 冲突弹窗', () => {
  it('采用双栏 Diff 对比布局（我的修改 vs 外部修改），无旧三栏与无底栏且支持切换选中并重置状态', () => {
    const onAccept = vi.fn()
    renderDialog({ onAccept })

    // 严格遵守模态窗单栏视野与无线条规范：无底栏、无分割线、无旧 RadioGroup、无第三栏「改前原文」
    expect(document.querySelector('.MuiDialogActions-root')).toBeNull()
    expect(document.querySelector('.MuiDivider-root')).toBeNull()
    expect(document.querySelector('[data-conflict-dialog="1"]')).not.toBeNull()
    expect(document.querySelectorAll('[data-conflict-pane]').length).toBe(2)

    const minePane = document.querySelector('[data-conflict-pane="mine"]')!
    const externalPane = document.querySelector('[data-conflict-pane="external"]')!
    expect(minePane.querySelector('[data-face-diff-view="text"]')).not.toBeNull()
    expect(externalPane.querySelector('[data-face-diff-view="text"]')).not.toBeNull()
    expect(minePane.textContent).toContain('我的修订段落')
    expect(externalPane.textContent).toContain('外部 AI 修订段落')

    // 点击右侧卡片头部切换到「外部修改」并点击「接受」
    const selectExternal = document.querySelector<HTMLElement>('[data-conflict-select="external"]')!
    act(() => {
      selectExternal.click()
    })
    const acceptBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent?.trim() === '接受')!
    expect(acceptBtn).toBeDefined()
    act(() => {
      acceptBtn.click()
    })
    expect(onAccept).toHaveBeenCalledWith('external')

    // 关闭后再打开，默认选中应无副作用重置回 mine
    onAccept.mockClear()
    renderDialog({ open: false, onAccept })
    renderDialog({ open: true, onAccept })
    const acceptBtnAfterReopen = Array.from(document.querySelectorAll('button')).find(
      b => b.textContent?.trim() === '接受',
    )!
    act(() => {
      acceptBtnAfterReopen.click()
    })
    expect(onAccept).toHaveBeenCalledWith('mine')
  })

  it('列表面自动装配列表结构 Diff，思维导图面自动装配导图染色 Diff，未知面安全回退至平台文本 Diff', () => {
    const baseList = serializeListDocument({
      version: 1,
      items: [{ id: 'li_1', text: '旧列表条目', tone: 'none', children: [] }],
    })
    const mineList = serializeListDocument({
      version: 1,
      items: [{ id: 'li_1', text: '我的列表条目', tone: 'none', children: [] }],
    })
    const externalList = serializeListDocument({
      version: 1,
      items: [
        { id: 'li_1', text: '旧列表条目', tone: 'none', children: [] },
        { id: 'li_2', text: '外部新增条目', tone: 'sage', children: [] },
      ],
    })
    renderDialog({ faceKind: 'list', faceLabel: '列表面', base: baseList, mine: mineList, external: externalList })
    expect(document.querySelectorAll('[data-face-diff-view="list"]').length).toBe(2)
    expect(document.querySelector('[data-conflict-pane="mine"] [data-face-diff-view="text"]')).not.toBeNull()
    expect(document.querySelector('[data-conflict-pane="external"] [data-list-diff-item="added"]')).not.toBeNull()

    const baseMap = serializeMindmap({
      data: { text: '中心', uid: 'r' },
      children: [{ data: { text: '旧节点', uid: 'c1' }, children: [] }],
    })
    const mineMap = serializeMindmap({
      data: { text: '中心', uid: 'r' },
      children: [{ data: { text: '我改的节点', uid: 'c1' }, children: [] }],
    })
    const externalMap = serializeMindmap({
      data: { text: '中心', uid: 'r' },
      children: [
        { data: { text: '旧节点', uid: 'c1' }, children: [] },
        { data: { text: '外部新节点', uid: 'c2' }, children: [] },
      ],
    })
    renderDialog({ faceKind: 'mindmap', faceLabel: '思维导图', base: baseMap, mine: mineMap, external: externalMap })
    expect(document.querySelectorAll('[data-face-diff-view="mindmap"]').length).toBe(2)
    expect(document.querySelectorAll('[data-mock-mindmap-canvas="1"]').length).toBe(2)

    renderDialog({ faceKind: 'custom-unknown', faceLabel: '扩展面', base: 'a', mine: 'b', external: 'c' })
    expect(document.querySelectorAll('[data-face-diff-view="text"]').length).toBe(2)
  })

  it('源码门禁：冲突弹窗严禁使用 Divider、DialogActions、渐变、硬边框线与 useEffect', () => {
    const code = fs.readFileSync(path.resolve(__dirname, 'NoteConflictDialog.tsx'), 'utf8')
    expect(code).not.toMatch(/\bDivider\b/)
    expect(code).not.toMatch(/\bDialogActions\b/)
    expect(code).not.toMatch(/\buseEffect\b/)
    expect(code).not.toMatch(/border(Top|Right|Bottom|Left)?\s*:\s*['"`]\d+px\s+solid/i)
    expect(code).not.toMatch(/linear-gradient|radial-gradient|conic-gradient/i)
  })
})
