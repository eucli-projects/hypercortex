// @vitest-environment jsdom
import * as React from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type { NoteMeta } from '../core'
import { DEFAULT_GRAPH_SETTINGS } from '../graphSettings'
import type { HyperCortexNoteManifestV1 } from '../noteSchema'
import type { FaceDeclaration } from '../shared/faceDeclarations'
import type { NoteDetailSessionHandle, NoteDetailSessionProps } from './NoteDetailSession'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// Mock MindmapCanvas to keep integration test focused on NoteDetailSession <-> face plugin full-stage contract
vi.mock('../facePlugins/mindmap/MindmapCanvas', () => ({
  MindmapCanvas: (props: { readonly: boolean }) =>
    React.createElement(
      'div',
      { 'data-testid': 'mock-mindmap-canvas', 'data-readonly': props.readonly ? '1' : '0' },
      React.createElement('div', { 'data-mindmap-toolbar': '1' }, '导图悬浮条'),
    ),
}))

let NoteDetailSession: typeof import('./NoteDetailSession').NoteDetailSession
let setFaceDeclarations: typeof import('../facePlugins').setFaceDeclarations

const DECLARATIONS: FaceDeclaration[] = [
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
  {
    protocolVersion: 1,
    kind: 'list',
    label: '列表',
    defaultFaceId: 'list',
    defaultFileName: 'list.json',
    capabilities: { editable: true, searchable: true, previewable: true, creatable: true, deletable: true },
    settings: [
      {
        key: 'maxVisibleLines',
        kind: 'number',
        label: '条目内滚动行数上限',
        format: 'lines',
        default: 20,
        min: 3,
        max: 100,
        step: 1,
      },
    ],
  },
]

function makeManifest(): HyperCortexNoteManifestV1 {
  return {
    schemaVersion: 2,
    id: 'n1',
    title: '全幅协议笔记',
    description: '',
    tags: ['重点'],
    createdAtMs: 1000,
    updatedAtMs: 1000,
    faceOrder: ['text', 'mindmap'],
    faces: {
      text: {
        id: 'text',
        kind: 'markdown',
        title: '文本',
        file: 'text.md',
        settings: {},
        capabilities: DECLARATIONS[0].capabilities,
        createdAtMs: 1000,
        updatedAtMs: 1000,
      },
      mindmap: {
        id: 'mindmap',
        kind: 'mindmap',
        title: '思维导图',
        file: 'mindmap.json',
        settings: {},
        capabilities: DECLARATIONS[2].capabilities,
        createdAtMs: 1000,
        updatedAtMs: 1000,
      },
    },
    resources: [],
  }
}

function makeNoteMeta(): NoteMeta {
  return {
    id: 'n1',
    title: '全幅协议笔记',
    description: '',
    dir: 'Notes/n1',
    createdAtMs: 1000,
    updatedAtMs: 1000,
  }
}

beforeAll(async () => {
  if (typeof Range !== 'undefined' && typeof Range.prototype.getClientRects !== 'function') {
    Range.prototype.getClientRects = () => ({ length: 0, item: () => null, [Symbol.iterator]: function* () {} } as unknown as DOMRectList)
  }
  if (typeof Range !== 'undefined' && typeof Range.prototype.getBoundingClientRect !== 'function') {
    Range.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 0, 0)
  }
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
  ;({ setFaceDeclarations } = await import('../facePlugins'))
  setFaceDeclarations(DECLARATIONS)
  ;({ NoteDetailSession } = await import('./NoteDetailSession'))
}, 30_000)

async function flushMicrotasks() {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
  })
}

function createGateway() {
  const manifest = makeManifest()
  return {
    host: {
      toast: vi.fn(async () => {}),
      openVaultDir: vi.fn(async () => {}),
    },
    clipboard: {
      writeText: vi.fn(async () => {}),
    },
    notes: {
      loadNoteManifest: vi.fn(async () => manifest),
      loadNoteFace: vi.fn(async (_scope: string, _dir: string, faceId: string) => ({
        id: faceId,
        packageDir: 'Notes/n1',
        noteId: manifest.id,
        noteTitle: manifest.title,
        noteDescription: manifest.description,
        face: manifest.faces[faceId],
        content: faceId === 'mindmap' ? '{"root":{"data":{"text":"根"},"children":[]}}' : '正文内容',
        exists: true,
        createdAtMs: 1000,
        updatedAtMs: 1000,
        schemaVersion: 2 as const,
      })),
      saveNoteFaces: vi.fn(),
      saveFaceSettings: vi.fn(async () => ({ meta: makeNoteMeta(), manifest })),
      deleteNoteFace: vi.fn(),
      restoreNoteVersion: vi.fn(),
    },
    refs: {
      loadRefIndex: vi.fn(async () => ({ version: 1, bySource: {}, byTarget: {} })),
      queryRelations: vi.fn(async () => ({ nodes: [], edges: [] })),
    },
    assets: {
      readAssetDataUrl: vi.fn(async () => ''),
      getAssetBlobUrl: vi.fn(async () => ''),
    },
  }
}

describe('NoteDetailSession 扩大面插件接管范围与全局顶部栏跨面入口', () => {
  let container: HTMLDivElement
  let faceBarSlot: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement('div')
    faceBarSlot = document.createElement('div')
    document.body.appendChild(faceBarSlot)
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    faceBarSlot.remove()
  })

  it('跨面切换与新增面挂载到全局顶部栏槽位，面内不再重复；切至思维导图后启用导图专属内部顶栏并保留悬浮导图工具栏', async () => {
    const gateway = createGateway()
    const ref = React.createRef<NoteDetailSessionHandle>()
    const note = makeNoteMeta()
    const props: NoteDetailSessionProps = {
      gateway: gateway as any,
      scope: 'library',
      note,
      visible: true,
      faceBarSlot,
      noteIndexMap: { [note.id]: { title: note.title, faceIds: ['text', 'mindmap'] } },
      allNotesById: { [note.id]: note },
      refRelationsEpoch: 0,
      consumeInitSnapshot: () => null,
      onOpenNote: () => {},
      onSaved: () => {},
      trashEnabled: true,
      onRequestDeleteNote: () => {},
      graphSettings: DEFAULT_GRAPH_SETTINGS,
    }

    await act(async () => {
      root.render(React.createElement(NoteDetailSession, { ref, ...props }))
    })
    await flushMicrotasks()

    // 跨面切换器与新增面在全局顶部栏槽位，不在笔记内容区内
    expect(faceBarSlot.querySelector('[data-face-tab="text"]')).not.toBeNull()
    expect(faceBarSlot.querySelector('[data-face-tab="mindmap"]')).not.toBeNull()
    expect(faceBarSlot.querySelector('button[aria-label="新增面"]')).not.toBeNull()
    expect(container.querySelector('[data-face-tab="text"]')).toBeNull()
    expect(container.querySelector('button[aria-label="新增面"]')).toBeNull()

    // 文本面通过标准文档壳渲染标题、标签和文档正文
    expect(container.querySelector('[data-document-face-shell="1"]')).not.toBeNull()
    expect(container.textContent).toContain('全幅协议笔记')
    expect(container.textContent).toContain('重点')

    // 点击全局顶部栏中的思维导图面
    await act(async () => {
      faceBarSlot.querySelector<HTMLElement>('[data-face-tab="mindmap"]')!.click()
    })

    // 切换后由思维导图面自行接管顶栏与全幅画布，宿主不额外套文档壳
    expect(container.querySelector('[data-document-face-shell="1"]')).toBeNull()
    expect(container.querySelector('[data-mindmap-note-header="1"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="mock-mindmap-canvas"]')).not.toBeNull()
    expect(container.querySelector('[data-mindmap-toolbar="1"]')).not.toBeNull()
    expect(container.textContent).toContain('全幅协议笔记')

    // 文本面工具栏直接提供「收藏到收藏夹」星标按钮
    expect(container.querySelector('button[aria-label="收藏到收藏夹"]')).not.toBeNull()

    // 在思维导图内部顶栏提供「收藏到收藏夹」星标按钮，点「更多操作」唤出宿主文件菜单且不再重复「收藏到…」
    const moreBtn = container.querySelector<HTMLButtonElement>('button[aria-label="更多操作"]')
    expect(moreBtn).not.toBeNull()
    await act(async () => {
      moreBtn!.click()
    })
    expect(document.body.textContent).toContain('打开当前笔记文件夹')
    expect(document.body.textContent).toContain('删除当前整个笔记…')
    expect(document.body.textContent).not.toContain('收藏到…')

    // 在全局顶部栏点「新增面」可一步新增 HTML 面
    const addBtn = faceBarSlot.querySelector<HTMLButtonElement>('button[aria-label="新增面"]')
    await act(async () => {
      addBtn!.click()
    })
    const htmlItem = document.body.querySelector<HTMLElement>('[data-add-face-kind="html"]')
    expect(htmlItem).not.toBeNull()
    await act(async () => {
      htmlItem!.click()
    })
    expect(faceBarSlot.querySelector('[data-face-tab="html"]')).not.toBeNull()
  })

  it('新增尚未保存的面立即点亮未保存黄点并启用保存；右键顶部栏该面移除时不调后端且自动恢复干净', async () => {
    const gateway = createGateway()
    const ref = React.createRef<NoteDetailSessionHandle>()
    const dirtyEvents: boolean[] = []
    const note = makeNoteMeta()

    await act(async () => {
      root.render(
        React.createElement(NoteDetailSession, {
          ref,
          gateway: gateway as any,
          scope: 'library',
          note,
          visible: true,
          faceBarSlot,
          noteIndexMap: { [note.id]: { title: note.title, faceIds: ['text', 'mindmap'] } },
          allNotesById: { [note.id]: note },
          refRelationsEpoch: 0,
          consumeInitSnapshot: () => null,
          onDirtyChange: ({ dirty }) => dirtyEvents.push(dirty),
          onOpenNote: () => {},
          onSaved: () => {},
          trashEnabled: true,
          onRequestDeleteNote: () => {},
          graphSettings: DEFAULT_GRAPH_SETTINGS,
        }),
      )
    })
    await flushMicrotasks()

    expect(ref.current?.isDirty()).toBe(false)
    expect(container.querySelector('[aria-label="有未保存改动"]')).toBeNull()
    expect(container.querySelector<HTMLButtonElement>('button[aria-label="保存笔记"]')?.disabled).toBe(true)

    // 点击顶部栏「+」新增尚未保存的 HTML 面
    await act(async () => {
      faceBarSlot.querySelector<HTMLButtonElement>('button[aria-label="新增面"]')!.click()
    })
    await act(async () => {
      document.body.querySelector<HTMLElement>('[data-add-face-kind="html"]')!.click()
    })
    await flushMicrotasks()

    // 统一脏态模型：新增未保存面立即进入未保存态（黄点、保存可用、放弃按钮、onDirtyChange）
    expect(ref.current?.isDirty()).toBe(true)
    expect(dirtyEvents[dirtyEvents.length - 1]).toBe(true)
    expect(container.querySelector('[aria-label="有未保存改动"]')).not.toBeNull()
    expect(container.querySelector<HTMLButtonElement>('button[aria-label="保存笔记"]')?.disabled).toBe(false)
    expect(container.querySelector<HTMLButtonElement>('button[aria-label="放弃未保存改动"]')).not.toBeNull()

    // 右键顶部栏中刚添加的未保存 HTML 面 -> 点「删除此面…」
    const htmlTab = faceBarSlot.querySelector<HTMLElement>('[data-face-tab="html"]')!
    expect(htmlTab).not.toBeNull()
    await act(async () => {
      htmlTab.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 280, clientY: 20 }))
    })
    const deleteMenuItem = Array.from(document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')).find(
      el => el.textContent?.trim() === '删除此面…',
    )
    expect(deleteMenuItem).toBeDefined()
    await act(async () => {
      deleteMenuItem!.click()
    })

    // 确认窗识别为未保存面移除，点击「移除」后仅内存移除、不调用后端删除接口，并自动恢复干净
    expect(document.body.textContent).toContain('移除未保存的面')
    const confirmRemoveBtn = Array.from(document.body.querySelectorAll<HTMLButtonElement>('button')).find(
      btn => btn.textContent?.trim() === '移除',
    )
    expect(confirmRemoveBtn).toBeDefined()
    await act(async () => {
      confirmRemoveBtn!.click()
    })
    await flushMicrotasks()

    expect(gateway.notes.deleteNoteFace).not.toHaveBeenCalled()
    expect(faceBarSlot.querySelector('[data-face-tab="html"]')).toBeNull()
    expect(ref.current?.isDirty()).toBe(false)
    expect(dirtyEvents[dirtyEvents.length - 1]).toBe(false)
    expect(container.querySelector('[aria-label="有未保存改动"]')).toBeNull()
    expect(container.querySelector<HTMLButtonElement>('button[aria-label="保存笔记"]')?.disabled).toBe(true)
  })

  it('同时存在未保存面时，右键删除另一个已落盘面调用后端删除且保留未保存面与脏态', async () => {
    const gateway = createGateway()
    const baseManifest = makeManifest()
    const afterDeleteManifest: HyperCortexNoteManifestV1 = {
      ...baseManifest,
      updatedAtMs: 2000,
      faceOrder: ['text'],
      faces: { text: baseManifest.faces.text },
    }
    gateway.notes.deleteNoteFace.mockResolvedValue({
      meta: { ...makeNoteMeta(), updatedAtMs: 2000 },
      manifest: afterDeleteManifest,
    })

    const ref = React.createRef<NoteDetailSessionHandle>()
    const note = makeNoteMeta()

    await act(async () => {
      root.render(
        React.createElement(NoteDetailSession, {
          ref,
          gateway: gateway as any,
          scope: 'library',
          note,
          visible: true,
          faceBarSlot,
          noteIndexMap: { [note.id]: { title: note.title, faceIds: ['text', 'mindmap'] } },
          allNotesById: { [note.id]: note },
          refRelationsEpoch: 0,
          consumeInitSnapshot: () => null,
          onOpenNote: () => {},
          onSaved: () => {},
          trashEnabled: true,
          onRequestDeleteNote: () => {},
          graphSettings: DEFAULT_GRAPH_SETTINGS,
        }),
      )
    })
    await flushMicrotasks()

    // 先新增一个未保存的 HTML 面
    await act(async () => {
      faceBarSlot.querySelector<HTMLButtonElement>('button[aria-label="新增面"]')!.click()
    })
    await act(async () => {
      document.body.querySelector<HTMLElement>('[data-add-face-kind="html"]')!.click()
    })
    await flushMicrotasks()
    expect(ref.current?.isDirty()).toBe(true)

    // 再右键已落盘的思维导图面 -> 删除此面… -> 移入回收站
    const mindmapTab = faceBarSlot.querySelector<HTMLElement>('[data-face-tab="mindmap"]')!
    await act(async () => {
      mindmapTab.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 20 }))
    })
    await act(async () => {
      Array.from(document.body.querySelectorAll<HTMLElement>('[role="menuitem"]'))
        .find(el => el.textContent?.trim() === '删除此面…')!
        .click()
    })

    expect(document.body.textContent).toContain('移入回收站')
    const confirmTrashBtn = Array.from(document.body.querySelectorAll<HTMLButtonElement>('button')).find(
      btn => btn.textContent?.trim() === '移入回收站',
    )
    expect(confirmTrashBtn).toBeDefined()
    await act(async () => {
      confirmTrashBtn!.click()
    })
    await flushMicrotasks()

    expect(gateway.notes.deleteNoteFace).toHaveBeenCalledWith('library', 'Notes/n1', 'mindmap', 'trash')
    expect(faceBarSlot.querySelector('[data-face-tab="mindmap"]')).toBeNull()
    expect(faceBarSlot.querySelector('[data-face-tab="html"]')).not.toBeNull()
    expect(ref.current?.isDirty()).toBe(true)
    expect(container.querySelector('[aria-label="有未保存改动"]')).not.toBeNull()
  })

  it('新增未保存面后点击保存会落盘并推进基线，未保存黄点随之熄灭；点击放弃也会移除新面并恢复干净', async () => {
    const gateway = createGateway()
    const baseManifest = makeManifest()
    const savedManifest: HyperCortexNoteManifestV1 = {
      ...baseManifest,
      updatedAtMs: 2500,
      faceOrder: ['text', 'mindmap', 'html'],
      faces: {
        ...baseManifest.faces,
        html: {
          id: 'html',
          kind: 'html',
          title: 'HTML',
          file: 'html-view.html',
          settings: {},
          capabilities: DECLARATIONS[1].capabilities,
          createdAtMs: 2500,
          updatedAtMs: 2500,
        },
      },
    }
    gateway.notes.saveNoteFaces.mockResolvedValue({
      meta: { ...makeNoteMeta(), updatedAtMs: 2500 },
      manifest: savedManifest,
    })

    const ref = React.createRef<NoteDetailSessionHandle>()
    const note = makeNoteMeta()

    await act(async () => {
      root.render(
        React.createElement(NoteDetailSession, {
          ref,
          gateway: gateway as any,
          scope: 'library',
          note,
          visible: true,
          faceBarSlot,
          noteIndexMap: { [note.id]: { title: note.title, faceIds: ['text', 'mindmap'] } },
          allNotesById: { [note.id]: note },
          refRelationsEpoch: 0,
          consumeInitSnapshot: () => null,
          onOpenNote: () => {},
          onSaved: () => {},
          trashEnabled: true,
          onRequestDeleteNote: () => {},
          graphSettings: DEFAULT_GRAPH_SETTINGS,
        }),
      )
    })
    await flushMicrotasks()

    // 新增 HTML 面 -> 变脏 -> 点放弃改动 -> 回到干净且 HTML 面消失
    await act(async () => {
      faceBarSlot.querySelector<HTMLButtonElement>('button[aria-label="新增面"]')!.click()
    })
    await act(async () => {
      document.body.querySelector<HTMLElement>('[data-add-face-kind="html"]')!.click()
    })
    await flushMicrotasks()
    expect(ref.current?.isDirty()).toBe(true)

    await act(async () => {
      container.querySelector<HTMLButtonElement>('button[aria-label="放弃未保存改动"]')!.click()
    })
    await flushMicrotasks()
    expect(faceBarSlot.querySelector('[data-face-tab="html"]')).toBeNull()
    expect(ref.current?.isDirty()).toBe(false)

    // 再次新增 HTML 面 -> 点保存 -> 落盘并恢复干净
    await act(async () => {
      faceBarSlot.querySelector<HTMLButtonElement>('button[aria-label="新增面"]')!.click()
    })
    await act(async () => {
      document.body.querySelector<HTMLElement>('[data-add-face-kind="html"]')!.click()
    })
    await flushMicrotasks()
    expect(ref.current?.isDirty()).toBe(true)

    await act(async () => {
      container.querySelector<HTMLButtonElement>('button[aria-label="保存笔记"]')!.click()
    })
    await flushMicrotasks()

    expect(gateway.notes.saveNoteFaces).toHaveBeenCalledTimes(1)
    expect(gateway.notes.saveNoteFaces.mock.calls[0][1].faceKinds).toContain('html')
    expect(ref.current?.isDirty()).toBe(false)
    expect(container.querySelector('[aria-label="有未保存改动"]')).toBeNull()
  })
})
