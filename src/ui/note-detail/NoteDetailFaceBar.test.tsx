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

import type { HyperCortexNoteFaceManifestV2 } from '../../noteFaces'
import { setFaceDeclarations } from '../../facePlugins'
import '../../facePlugins'
import type { FaceDeclaration } from '../../shared/faceDeclarations'
import { NoteDetailFaceBar, type NoteDetailFaceBarProps } from './NoteDetailFaceBar'

beforeAll(() => {
  ;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
  setFaceDeclarations(CREATABLE_DECLARATIONS)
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

function makeFaceManifest(id: string, kind: string, title: string): HyperCortexNoteFaceManifestV2 {
  return {
    id,
    kind,
    title,
    file: `${id}.txt`,
    settings: {},
    capabilities: { editable: true, searchable: true, previewable: true, creatable: true, deletable: true },
    createdAtMs: 1000,
    updatedAtMs: 1000,
  }
}

const CREATABLE_DECLARATIONS: FaceDeclaration[] = [
  {
    protocolVersion: 1,
    kind: 'markdown',
    label: '文本',
    defaultFaceId: 'text',
    defaultFileName: 'text.md',
    capabilities: { editable: true, searchable: true, previewable: true, creatable: true, deletable: true },
    settings: [],
  },
  {
    protocolVersion: 1,
    kind: 'html',
    label: 'HTML',
    defaultFaceId: 'html',
    defaultFileName: 'html-view.html',
    capabilities: { editable: true, searchable: false, previewable: true, creatable: true, deletable: true },
    settings: [],
  },
  {
    protocolVersion: 1,
    kind: 'mindmap',
    label: '思维导图',
    defaultFaceId: 'mindmap',
    defaultFileName: 'mindmap.json',
    capabilities: { editable: true, searchable: true, previewable: true, creatable: true, deletable: true },
    settings: [],
  },
]

function renderFaceBar(overrides?: Partial<NoteDetailFaceBarProps>) {
  host = document.createElement('div')
  document.body.appendChild(host)
  const onSelectFace = vi.fn()
  const onCopyFaceRef = vi.fn()
  const onAddFace = vi.fn()
  const defaultManifests: Record<string, HyperCortexNoteFaceManifestV2> = {
    text: makeFaceManifest('text', 'markdown', '文本'),
    mindmap: makeFaceManifest('mindmap', 'mindmap', '思维导图'),
  }
  const props: NoteDetailFaceBarProps = {
    face: 'text',
    faces: ['text', 'mindmap'],
    faceManifests: defaultManifests,
    creatableFaceDeclarations: CREATABLE_DECLARATIONS,
    onSelectFace,
    onCopyFaceRef,
    onAddFace,
    availableWidthOverride: 600,
    ...overrides,
  }
  const root = createRoot(host)
  activeRoot = root
  act(() => {
    root.render(React.createElement(NoteDetailFaceBar, props))
  })
  return { container: host, onSelectFace, onCopyFaceRef, onAddFace }
}

describe('NoteDetailFaceBar 全局顶部栏跨面切换器', () => {
  it('空间充足时平铺展示各面胶囊，支持点击切面与复制面引用，不显示更多面下拉', () => {
    const { container, onSelectFace, onCopyFaceRef } = renderFaceBar()

    expect(container.querySelector('button[aria-label="更多面"]')).toBeNull()
    const mindmapTab = container.querySelector<HTMLElement>('[data-face-tab="mindmap"]')
    expect(mindmapTab).not.toBeNull()
    act(() => {
      mindmapTab!.click()
    })
    expect(onSelectFace).toHaveBeenCalledWith('mindmap')

    const copyBtn = container.querySelector<HTMLButtonElement>('button[aria-label="复制 思维导图 面引用"]')
    expect(copyBtn).not.toBeNull()
    act(() => {
      copyBtn!.click()
    })
    expect(onCopyFaceRef).toHaveBeenCalledWith('mindmap')
  })

  it('面较多超出宽度时保证当前激活面平铺可见，其余收进更多面下拉并支持直选与复制引用', () => {
    const ids = ['f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7', 'f8']
    const manifests = Object.fromEntries(ids.map((id, idx) => [id, makeFaceManifest(id, 'markdown', `面${idx + 1}`)]))

    const { container, onSelectFace, onCopyFaceRef } = renderFaceBar({
      face: 'f8',
      faces: ids,
      faceManifests: manifests,
      availableWidthOverride: 280,
    })

    // 激活面 f8 必须直接在平铺区可见
    expect(container.querySelector('[data-face-tab="f8"]')).not.toBeNull()
    const moreBtn = container.querySelector<HTMLButtonElement>('button[aria-label="更多面"]')
    expect(moreBtn).not.toBeNull()

    act(() => {
      moreBtn!.click()
    })

    const overflowItem = document.body.querySelector<HTMLElement>('[data-overflow-face-item="f4"]')
    expect(overflowItem).not.toBeNull()
    act(() => {
      overflowItem!.click()
    })
    expect(onSelectFace).toHaveBeenCalledWith('f4')

    // 重新打开溢出菜单，点击其中面的复制引用按钮
    act(() => {
      moreBtn!.click()
    })
    const overflowCopyBtn = document.body.querySelector<HTMLButtonElement>('button[aria-label="复制 面5 面引用"]')
    expect(overflowCopyBtn).not.toBeNull()
    act(() => {
      overflowCopyBtn!.click()
    })
    expect(onCopyFaceRef).toHaveBeenCalledWith('f5')
  })

  it('点击新增面下拉只列出尚未添加的可创建面，点击一项一步添加；全齐时按钮禁用', () => {
    const { container, onAddFace } = renderFaceBar()
    const addBtn = container.querySelector<HTMLButtonElement>('button[aria-label="新增面"]')
    expect(addBtn).not.toBeNull()
    expect(addBtn?.disabled).toBe(false)

    act(() => {
      addBtn!.click()
    })

    // 已有 markdown 与 mindmap，仅展示尚未添加的 HTML
    const htmlOption = document.body.querySelector<HTMLElement>('[data-add-face-kind="html"]')
    expect(htmlOption).not.toBeNull()
    expect(document.body.querySelector('[data-add-face-kind="markdown"]')).toBeNull()
    expect(document.body.querySelector('[data-add-face-kind="mindmap"]')).toBeNull()

    act(() => {
      htmlOption!.click()
    })
    expect(onAddFace).toHaveBeenCalledWith('html')
  })

  it('已拥有全部可创建面时，新增面按钮呈禁用态', () => {
    const { container } = renderFaceBar({
      face: 'text',
      faces: ['text', 'html', 'mindmap'],
      faceManifests: {
        text: makeFaceManifest('text', 'markdown', '文本'),
        html: makeFaceManifest('html', 'html', 'HTML'),
        mindmap: makeFaceManifest('mindmap', 'mindmap', '思维导图'),
      },
    })
    const addBtn = container.querySelector<HTMLButtonElement>('button[aria-label="新增面"]')
    expect(addBtn).not.toBeNull()
    expect(addBtn?.disabled).toBe(true)
  })
})
