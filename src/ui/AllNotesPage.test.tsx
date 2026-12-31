// @vitest-environment jsdom
import * as React from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { NoteMeta } from '../core'
import { AllNotesPage, filterAllNotes } from './AllNotesPage'
import type { NoteCardInfo } from './noteCardInfo'

beforeAll(() => {
  ;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
})

let activeRoot: Root | null = null
let host: HTMLDivElement | null = null

afterEach(() => {
  if (activeRoot) {
    act(() => activeRoot!.unmount())
    activeRoot = null
  }
  host?.remove()
  host = null
})

function makeNote(id: string, title: string, description = ''): NoteMeta {
  return {
    id,
    title,
    description,
    dir: `notes/${id}`,
    createdAtMs: 1000,
    updatedAtMs: 2000,
  }
}

const NOTES: NoteMeta[] = [
  makeNote('n1', '欢迎使用 HyperCortex (b001)', '新手入门指南'),
  makeNote('n2', '多面能力演示 (b001)', '包含导图与文本'),
  makeNote('n3', 'HTML 与素材演示 (b001)', '嵌入素材页面'),
]

const INFO_BY_ID: Record<string, NoteCardInfo> = {
  n1: { tags: ['展示', '入门'], faceLabels: ['文本面'], faceIds: ['text'] },
  n2: { tags: ['展示', '多面'], faceLabels: ['文本面', '思维导图面'], faceIds: ['text', 'mindmap'] },
  n3: { tags: ['展示', '素材'], faceLabels: ['文本面', 'HTML 面'], faceIds: ['text', 'html'] },
}

function setNativeInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  setter.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

describe('AllNotesPage 顶部搜索框与实时过滤', () => {
  it('支持按标题、标签、简介、面类型及多关键字实时匹配', () => {
    expect(filterAllNotes(NOTES, INFO_BY_ID, '').map(n => n.id)).toEqual(['n1', 'n2', 'n3'])
    expect(filterAllNotes(NOTES, INFO_BY_ID, '思维导图').map(n => n.id)).toEqual(['n2'])
    expect(filterAllNotes(NOTES, INFO_BY_ID, '入门').map(n => n.id)).toEqual(['n1'])
    expect(filterAllNotes(NOTES, INFO_BY_ID, '展示 素材').map(n => n.id)).toEqual(['n3'])
    expect(filterAllNotes(NOTES, INFO_BY_ID, '不存在的内容')).toEqual([])
  })

  it('在普通页面中显示居中搜索框，输入即时过滤并支持一键清空', () => {
    host = document.createElement('div')
    document.body.appendChild(host)
    activeRoot = createRoot(host)

    act(() => {
      activeRoot!.render(
        React.createElement(AllNotesPage, {
          notes: NOTES,
          layout: 'grid',
          noteCardInfoById: INFO_BY_ID,
          onLayoutToggle: vi.fn(),
          onOpenNote: vi.fn(),
          onCopyRef: vi.fn(),
          onMore: vi.fn(),
        }),
      )
    })

    const input = host.querySelector<HTMLInputElement>('input[aria-label="搜索全部笔记"]')!
    expect(input).not.toBeNull()
    expect(host.textContent).toContain('欢迎使用 HyperCortex')
    expect(host.textContent).toContain('多面能力演示')
    expect(host.textContent).toContain('HTML 与素材演示')

    act(() => {
      setNativeInputValue(input, '导图')
    })

    expect(host.textContent).toContain('多面能力演示')
    expect(host.textContent).not.toContain('欢迎使用 HyperCortex')
    expect(host.textContent).not.toContain('HTML 与素材演示')

    const clearBtn = host.querySelector<HTMLButtonElement>('button[aria-label="清空搜索"]')!
    expect(clearBtn).not.toBeNull()
    act(() => {
      clearBtn.click()
    })

    expect(input.value).toBe('')
    expect(host.textContent).toContain('欢迎使用 HyperCortex')
    expect(host.textContent).toContain('HTML 与素材演示')
  })

  it('作为拾取器嵌入时隐藏内置搜索框并沿用外部 filterText', () => {
    host = document.createElement('div')
    document.body.appendChild(host)
    activeRoot = createRoot(host)

    act(() => {
      activeRoot!.render(
        React.createElement(AllNotesPage, {
          notes: NOTES,
          layout: 'list',
          noteCardInfoById: INFO_BY_ID,
          filterText: 'HTML',
          picker: { alreadyIds: new Set<string>(), onPick: vi.fn() },
          onLayoutToggle: vi.fn(),
          onOpenNote: vi.fn(),
          onCopyRef: vi.fn(),
          onMore: vi.fn(),
        }),
      )
    })

    expect(host.querySelector('input[aria-label="搜索全部笔记"]')).toBeNull()
    expect(host.textContent).toContain('HTML 与素材演示')
    expect(host.textContent).not.toContain('多面能力演示')
  })
})
