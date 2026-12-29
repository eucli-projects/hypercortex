// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import * as React from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'

vi.hoisted(() => {
  if (typeof window !== 'undefined' && typeof window.matchMedia !== 'function') {
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia
  }
})

import { DEFAULT_SHORTCUT_BINDINGS } from '../shortcuts'
import { setFaceDeclarations } from '../facePlugins'
import '../facePlugins'
import { ShortcutSettingsPanel } from './ShortcutSettingsPanel'

beforeAll(() => {
  ;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
  setFaceDeclarations([
    {
      kind: 'markdown',
      label: '文本',
      defaultFaceId: 'text',
      defaultFileName: 'text.md',
      capabilities: { editable: true, searchable: true, previewable: true, creatable: true, deletable: true },
      protocolVersion: 1,
      settings: [],
    },
    {
      kind: 'html',
      label: 'HTML',
      defaultFaceId: 'html',
      defaultFileName: 'html-view.html',
      capabilities: { editable: true, searchable: false, previewable: true, creatable: true, deletable: true },
      protocolVersion: 1,
      settings: [],
    },
    {
      kind: 'mindmap',
      label: '思维导图',
      defaultFaceId: 'mindmap',
      defaultFileName: 'mindmap.json',
      capabilities: { editable: true, searchable: true, previewable: true, creatable: true, deletable: true },
      protocolVersion: 1,
      settings: [],
    },
  ])
})

let activeRoot: Root | null = null
let host: HTMLDivElement | null = null

afterEach(() => {
  if (activeRoot) {
    act(() => activeRoot!.unmount())
    activeRoot = null
  }
  if (host) {
    host.remove()
    host = null
  }
})

function renderPanel(props: {
  facePluginShortcuts?: Record<string, Record<string, string>>
  onFacePluginShortcutChange?: (kind: string, id: string, nextChord: string | undefined) => void
  onRecordingChange?: (active: boolean) => void
}): HTMLDivElement {
  host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  activeRoot = root
  act(() => {
    root.render(
      React.createElement(ShortcutSettingsPanel, {
        bindings: DEFAULT_SHORTCUT_BINDINGS,
        onChange: vi.fn(),
        facePluginShortcuts: props.facePluginShortcuts,
        onFacePluginShortcutChange: props.onFacePluginShortcutChange,
        onRecordingChange: props.onRecordingChange,
      }),
    )
  })
  return host
}

function findRowByTitle(root: HTMLElement, title: string): HTMLElement {
  const match = Array.from(root.querySelectorAll<HTMLElement>('[data-shortcut-row]')).find(
    el => el.getAttribute('data-shortcut-row') === title,
  )
  if (!match) throw new Error(`找不到快捷键行：${title}`)
  return match
}

function findButton(container: HTMLElement, label: string): HTMLButtonElement {
  const match = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
    btn => btn.textContent?.trim() === label,
  )
  if (!match) throw new Error(`找不到按钮：${label}`)
  return match
}

describe('ShortcutSettingsPanel 面插件快捷键声明展示与录制', () => {
  it('按面插件声明自动渲染思维导图面快捷键及默认键位', () => {
    const root = renderPanel({ facePluginShortcuts: {}, onFacePluginShortcutChange: vi.fn() })
    expect(root.textContent).toContain('思维导图面快捷键')

    const childRow = findRowByTitle(root, 'face:mindmap:insertChildNode')
    expect(childRow.textContent).toContain('创建下级节点')
    expect(childRow.textContent).toContain('Tab')
    expect(findButton(childRow, '恢复默认').disabled).toBe(true)

    const siblingRow = findRowByTitle(root, 'face:mindmap:insertSiblingNode')
    expect(siblingRow.textContent).toContain('创建同级节点')
    expect(siblingRow.textContent).toContain('Enter')
  })

  it('录制面快捷键时回调写入新组合键，按 Esc 取消不写回', () => {
    const onFacePluginShortcutChange = vi.fn()
    const onRecordingChange = vi.fn()
    const root = renderPanel({
      facePluginShortcuts: {},
      onFacePluginShortcutChange,
      onRecordingChange,
    })

    const childRow = findRowByTitle(root, 'face:mindmap:insertChildNode')
    act(() => findButton(childRow, '录制').click())
    expect(onRecordingChange).toHaveBeenCalledWith(true)

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    })
    expect(onFacePluginShortcutChange).not.toHaveBeenCalled()
    expect(onRecordingChange).toHaveBeenLastCalledWith(false)

    act(() => findButton(childRow, '录制').click())
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true, cancelable: true }))
    })
    expect(onFacePluginShortcutChange).toHaveBeenCalledWith('mindmap', 'insertChildNode', 'Ctrl+Enter')
  })

  it('清空写回显式空串，非默认态可点击恢复默认写回 undefined', () => {
    const onFacePluginShortcutChange = vi.fn()
    const root = renderPanel({
      facePluginShortcuts: { mindmap: { insertChildNode: 'Ctrl+M', insertSiblingNode: '' } },
      onFacePluginShortcutChange,
    })

    const childRow = findRowByTitle(root, 'face:mindmap:insertChildNode')
    expect(childRow.textContent).toContain('Ctrl+M')
    act(() => findButton(childRow, '清空').click())
    expect(onFacePluginShortcutChange).toHaveBeenCalledWith('mindmap', 'insertChildNode', '')

    expect(findButton(childRow, '恢复默认').disabled).toBe(false)
    act(() => findButton(childRow, '恢复默认').click())
    expect(onFacePluginShortcutChange).toHaveBeenCalledWith('mindmap', 'insertChildNode', undefined)

    const siblingRow = findRowByTitle(root, 'face:mindmap:insertSiblingNode')
    expect(siblingRow.textContent).toContain('（未设置）')
    expect(findButton(siblingRow, '恢复默认').disabled).toBe(false)
  })
})
