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

let NoteDetailSession: typeof import('./NoteDetailSession').NoteDetailSession
let setFaceDeclarations: typeof import('../facePlugins').setFaceDeclarations

const MARKDOWN_DECLARATION: FaceDeclaration = {
  protocolVersion: 1,
  kind: 'markdown',
  label: '文本',
  defaultFaceId: 'text',
  defaultFileName: 'text.md',
  capabilities: {
    editable: true,
    searchable: true,
    previewable: true,
    creatable: true,
    deletable: true,
  },
  settings: [],
}

type Deferred<T> = {
  promise: Promise<T>
  resolve: (value: T) => void
  reject: (err: unknown) => void
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  let reject!: (err: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function makeManifest(overrides?: Partial<HyperCortexNoteManifestV1>): HyperCortexNoteManifestV1 {
  return {
    schemaVersion: 2,
    id: 'n1',
    title: '旧标题',
    description: '旧简介',
    tags: [],
    createdAtMs: 1000,
    updatedAtMs: 1000,
    faceOrder: ['text'],
    faces: {
      text: {
        id: 'text',
        kind: 'markdown',
        title: '文本',
        file: 'text.md',
        settings: {},
        capabilities: MARKDOWN_DECLARATION.capabilities,
        createdAtMs: 1000,
        updatedAtMs: 1000,
      },
    },
    resources: [],
    ...overrides,
  }
}

function makeNoteMeta(overrides?: Partial<NoteMeta>): NoteMeta {
  return {
    id: 'n1',
    title: '旧标题',
    description: '旧简介',
    dir: 'Notes/n1',
    createdAtMs: 1000,
    updatedAtMs: 1000,
    ...overrides,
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
  setFaceDeclarations([MARKDOWN_DECLARATION])
  ;({ NoteDetailSession } = await import('./NoteDetailSession'))
}, 30_000)

function createMockGateway(initial: { manifest: HyperCortexNoteManifestV1; content: string }) {
  let currentManifest = initial.manifest
  let currentContent = initial.content
  let nextManifestDeferred: Deferred<HyperCortexNoteManifestV1> | null = null
  const toasts: string[] = []

  const loadNoteManifest = vi.fn(async () => {
    if (nextManifestDeferred) {
      const d = nextManifestDeferred
      nextManifestDeferred = null
      return d.promise
    }
    return currentManifest
  })
  const loadNoteFace = vi.fn(async (_scope: string, _dir: string, faceId: string) => ({
    id: faceId,
    packageDir: 'Notes/n1',
    noteId: currentManifest.id,
    noteTitle: currentManifest.title,
    noteDescription: currentManifest.description,
    face: currentManifest.faces[faceId],
    content: currentContent,
    exists: true,
    createdAtMs: currentManifest.createdAtMs,
    updatedAtMs: currentManifest.updatedAtMs,
    schemaVersion: 2 as const,
  }))
  const saveNoteFaces = vi.fn(async (_scope: string, input: any, expectedVersion?: number) => {
    if (expectedVersion !== undefined && expectedVersion !== currentManifest.updatedAtMs) {
      const err = new Error('版本冲突') as Error & { code?: string }
      err.code = 'VERSION_CONFLICT'
      throw err
    }
    const nextUpdated = currentManifest.updatedAtMs + 100
    const nextManifest: HyperCortexNoteManifestV1 = {
      ...currentManifest,
      title: input.title,
      description: input.description ?? currentManifest.description,
      tags: input.tags ?? currentManifest.tags,
      updatedAtMs: nextUpdated,
    }
    if (Array.isArray(input.faces) && input.faces.length > 0) {
      currentContent = input.faces[0].content
    }
    currentManifest = nextManifest
    const meta: NoteMeta = {
      id: nextManifest.id,
      title: nextManifest.title,
      description: nextManifest.description,
      dir: 'Notes/n1',
      createdAtMs: nextManifest.createdAtMs,
      updatedAtMs: nextManifest.updatedAtMs,
    }
    return { meta, manifest: nextManifest }
  })

  const gateway = {
    host: {
      toast: vi.fn(async (msg: string) => {
        toasts.push(msg)
      }),
      openVaultDir: vi.fn(async () => {}),
    },
    clipboard: {
      writeText: vi.fn(async () => {}),
    },
    notes: {
      loadNoteManifest,
      loadNoteFace,
      saveNoteFaces,
      saveFaceSettings: vi.fn(async () => ({ meta: makeNoteMeta(), manifest: currentManifest })),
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

  return {
    gateway,
    toasts,
    loadNoteManifest,
    loadNoteFace,
    saveNoteFaces,
    setServerState(manifest: HyperCortexNoteManifestV1, content: string) {
      currentManifest = manifest
      currentContent = content
    },
    deferNextManifestLoad() {
      const d = createDeferred<HyperCortexNoteManifestV1>()
      nextManifestDeferred = d
      return d
    },
  }
}

async function flushMicrotasks() {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
  })
}

describe('NoteDetailSession 外部同步与防误判冲突', () => {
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

  function renderSession(
    ref: React.RefObject<NoteDetailSessionHandle>,
    overrides: Omit<Partial<NoteDetailSessionProps>, 'gateway'> & { gateway: any },
  ) {
    const { gateway, ...rest } = overrides
    const note = rest.note ?? makeNoteMeta()
    const props: NoteDetailSessionProps = {
      gateway,
      scope: 'library',
      note,
      visible: rest.visible ?? true,
      noteIndexMap: { [note.id]: { title: note.title, faceIds: ['text'] } },
      allNotesById: { [note.id]: note },
      refRelationsEpoch: 0,
      externalChangeSignal: rest.externalChangeSignal ?? 0,
      consumeInitSnapshot: () => null,
      onOpenNote: () => {},
      onDirtyChange: rest.onDirtyChange,
      onSaved: rest.onSaved ?? (() => {}),
      trashEnabled: true,
      onRequestDeleteNote: () => {},
      graphSettings: DEFAULT_GRAPH_SETTINGS,
      ...rest,
    }
    root.render(<NoteDetailSession ref={ref} {...props} />)
  }

  it('外部修改标题/简介且索引先于快照到达时，阅读态未修改笔记不得误脏或触发冲突', async () => {
    const mock = createMockGateway({ manifest: makeManifest(), content: '旧正文' })
    const ref = React.createRef<NoteDetailSessionHandle>()
    const dirtyEvents: boolean[] = []

    await act(async () => {
      renderSession(ref, {
        gateway: mock.gateway,
        onDirtyChange: ({ dirty }) => dirtyEvents.push(dirty),
      })
    })
    await flushMicrotasks()
    expect(ref.current?.isDirty()).toBe(false)

    // 模拟外部 CLI 同时修改标题、简介与正文，且 loadNoteIndex 先返回（更新 note prop），
    // fetchExternalSnapshot 仍在等待 loadNoteManifest。
    const nextManifest = makeManifest({ title: '新标题', description: '新简介', updatedAtMs: 2000 })
    mock.setServerState(nextManifest, '新正文')
    const manifestDeferred = mock.deferNextManifestLoad()

    await act(async () => {
      renderSession(ref, {
        gateway: mock.gateway,
        note: makeNoteMeta({ title: '新标题', description: '新简介', updatedAtMs: 2000 }),
        externalChangeSignal: 1,
        onDirtyChange: ({ dirty }) => dirtyEvents.push(dirty),
      })
    })

    // 关键断言：索引先到期间绝不允许误标为 dirty。
    expect(ref.current?.isDirty()).toBe(false)
    expect(dirtyEvents).not.toContain(true)

    // 现在快照返回：应识别为干净刷新，而不是冲突。
    await act(async () => {
      manifestDeferred.resolve(nextManifest)
    })
    await flushMicrotasks()

    expect(ref.current?.isDirty()).toBe(false)
    expect(dirtyEvents).not.toContain(true)
    expect(container.querySelector('[aria-label="外部改动冲突"]')).toBeNull()
    expect(container.querySelector('[aria-label="有未保存改动"]')).toBeNull()
    expect(mock.toasts).toContain('笔记已被外部更新，已就地刷新')
  })

  it('外部将简介清空为空串时，即使快照先于索引到达也不回退旧简介、不误脏', async () => {
    const mock = createMockGateway({ manifest: makeManifest({ description: '旧简介' }), content: '正文' })
    const ref = React.createRef<NoteDetailSessionHandle>()

    await act(async () => {
      renderSession(ref, { gateway: mock.gateway })
    })
    await flushMicrotasks()

    const clearedManifest = makeManifest({ description: '', updatedAtMs: 2000 })
    mock.setServerState(clearedManifest, '正文')

    // 快照先到达（此时 note prop 还是旧简介）。
    await act(async () => {
      renderSession(ref, {
        gateway: mock.gateway,
        note: makeNoteMeta({ description: '旧简介' }),
        externalChangeSignal: 1,
      })
    })
    await flushMicrotasks()

    // 随后索引更新为清空后的简介。
    await act(async () => {
      renderSession(ref, {
        gateway: mock.gateway,
        note: makeNoteMeta({ description: '', updatedAtMs: 2000 }),
        externalChangeSignal: 1,
      })
    })
    await flushMicrotasks()

    expect(ref.current?.isDirty()).toBe(false)
    expect(container.querySelector('[aria-label="外部改动冲突"]')).toBeNull()
  })

  it('应用内同步元信息与图标（syncPersistedMeta）同步推进基线与版本，后续外部改动和本地保存均不误冲突', async () => {
    const mock = createMockGateway({ manifest: makeManifest(), content: '正文' })
    const ref = React.createRef<NoteDetailSessionHandle>()

    await act(async () => {
      renderSession(ref, { gateway: mock.gateway })
    })
    await flushMicrotasks()

    // 模拟索引页改标题/简介（磁盘版本推进到 2000）。
    const afterInfoEdit = makeManifest({ title: '索引页新标题', description: '索引页新简介', updatedAtMs: 2000 })
    mock.setServerState(afterInfoEdit, '正文')
    await act(async () => {
      ref.current?.syncPersistedMeta({
        title: '索引页新标题',
        description: '索引页新简介',
        updatedAtMs: 2000,
      })
      renderSession(ref, {
        gateway: mock.gateway,
        note: makeNoteMeta({ title: '索引页新标题', description: '索引页新简介', updatedAtMs: 2000 }),
      })
    })

    expect(ref.current?.isDirty()).toBe(false)

    // 模拟索引页改图标（磁盘版本推进到 2500）。
    const afterIconEdit = makeManifest({
      title: '索引页新标题',
      description: '索引页新简介',
      icon: { kind: 'library', name: 'star' },
      updatedAtMs: 2500,
    })
    mock.setServerState(afterIconEdit, '正文')
    await act(async () => {
      ref.current?.syncPersistedMeta({
        icon: { kind: 'library', name: 'star' },
        hasIcon: true,
        updatedAtMs: 2500,
      })
    })
    expect(ref.current?.isDirty()).toBe(false)

    // 随后本地真实改标题并保存：expectedVersion 应为 2500，不会误触 VERSION_CONFLICT。
    await act(async () => {
      ref.current?.enterEditMode()
    })
    const titleInput = container.querySelector('input[aria-label="编辑笔记标题"]') as HTMLInputElement
    expect(titleInput).not.toBeNull()
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      setter.call(titleInput, '本地真实改名')
      titleInput.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(ref.current?.isDirty()).toBe(true)

    await act(async () => {
      await ref.current?.save()
    })
    await flushMicrotasks()

    expect(mock.saveNoteFaces).toHaveBeenCalledTimes(1)
    expect(mock.saveNoteFaces.mock.calls[0][2]).toBe(2500)
    expect(ref.current?.isDirty()).toBe(false)
    expect(container.querySelector('[aria-label="外部改动冲突"]')).toBeNull()
  })

  it('干净笔记按保存快捷键不触发冗余写盘；真实冲突生效且手动改回原值后自动消解旧冲突', async () => {
    const mock = createMockGateway({ manifest: makeManifest(), content: '原文' })
    const ref = React.createRef<NoteDetailSessionHandle>()

    await act(async () => {
      renderSession(ref, { gateway: mock.gateway })
    })
    await flushMicrotasks()

    // 干净笔记调用 save()：不得发写盘 RPC。
    await act(async () => {
      await ref.current?.save()
    })
    expect(mock.saveNoteFaces).not.toHaveBeenCalled()

    // 进入编辑并做真实本地改动。
    await act(async () => {
      ref.current?.enterEditMode()
    })
    const titleInput = container.querySelector('input[aria-label="编辑笔记标题"]') as HTMLInputElement
    const setInputValue = (el: HTMLInputElement, value: string) => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      setter.call(el, value)
      el.dispatchEvent(new Event('input', { bubbles: true }))
    }

    await act(async () => {
      setInputValue(titleInput, '本地未保存标题')
    })
    expect(ref.current?.isDirty()).toBe(true)

    // 外部改动到达：因确实有未保存改动，必须亮出冲突绿点。
    const externalManifest = makeManifest({ title: '外部标题', updatedAtMs: 2000 })
    mock.setServerState(externalManifest, '外部正文')
    await act(async () => {
      renderSession(ref, {
        gateway: mock.gateway,
        note: makeNoteMeta({ title: '外部标题', updatedAtMs: 2000 }),
        externalChangeSignal: 1,
      })
    })
    await flushMicrotasks()

    expect(container.querySelector('[aria-label="外部改动冲突"]')).not.toBeNull()

    // 用户手动把本地修改改回原值（dirty 归零）：冲突应自动消解并就地采纳外部版本。
    await act(async () => {
      setInputValue(titleInput, '旧标题')
    })
    await flushMicrotasks()

    expect(ref.current?.isDirty()).toBe(false)
    expect(container.querySelector('[aria-label="外部改动冲突"]')).toBeNull()
    expect(titleInput.value).toBe('外部标题')
  })

  it('保存含首尾空格的标题后，编辑框与基线同时归一化，保存后立即恢复干净', async () => {
    const mock = createMockGateway({ manifest: makeManifest(), content: '原文' })
    const ref = React.createRef<NoteDetailSessionHandle>()

    await act(async () => {
      renderSession(ref, { gateway: mock.gateway })
    })
    await flushMicrotasks()

    await act(async () => {
      ref.current?.enterEditMode()
    })
    const titleInput = container.querySelector('input[aria-label="编辑笔记标题"]') as HTMLInputElement
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      setter.call(titleInput, '  带空格标题  ')
      titleInput.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(ref.current?.isDirty()).toBe(true)

    await act(async () => {
      await ref.current?.save()
    })
    await flushMicrotasks()

    expect(ref.current?.isDirty()).toBe(false)
    expect(titleInput.value).toBe('带空格标题')
  })

  it('未加载的后台标签在索引标题更新时不得误标为脏', async () => {
    const mock = createMockGateway({ manifest: makeManifest(), content: '原文' })
    const ref = React.createRef<NoteDetailSessionHandle>()
    const dirtyEvents: boolean[] = []

    await act(async () => {
      renderSession(ref, {
        gateway: mock.gateway,
        visible: false,
        onDirtyChange: ({ dirty }) => dirtyEvents.push(dirty),
      })
    })
    await act(async () => {
      renderSession(ref, {
        gateway: mock.gateway,
        visible: false,
        note: makeNoteMeta({ title: '后台标签外部新标题', updatedAtMs: 2000 }),
        onDirtyChange: ({ dirty }) => dirtyEvents.push(dirty),
      })
    })

    expect(ref.current?.isDirty()).toBe(false)
    expect(dirtyEvents).not.toContain(true)
  })

  it('真实冲突选择「保留我的修改」后正确落盘并清除冲突，不会被旧外部快照覆盖', async () => {
    const mock = createMockGateway({ manifest: makeManifest(), content: '原文' })
    const ref = React.createRef<NoteDetailSessionHandle>()

    await act(async () => {
      renderSession(ref, { gateway: mock.gateway })
    })
    await flushMicrotasks()

    await act(async () => {
      ref.current?.enterEditMode()
    })
    const titleInput = container.querySelector('input[aria-label="编辑笔记标题"]') as HTMLInputElement
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      setter.call(titleInput, '我要保留的标题')
      titleInput.dispatchEvent(new Event('input', { bubbles: true }))
    })

    const externalManifest = makeManifest({ title: '外部标题', updatedAtMs: 2000 })
    mock.setServerState(externalManifest, '外部正文')
    await act(async () => {
      renderSession(ref, {
        gateway: mock.gateway,
        note: makeNoteMeta({ title: '外部标题', updatedAtMs: 2000 }),
        externalChangeSignal: 1,
      })
    })
    await flushMicrotasks()

    // 点击冲突绿点打开三栏窗并选择默认的「保留我的修改」点接受。
    const conflictBtn = container.querySelector('button[aria-label="外部改动冲突"]') as HTMLButtonElement
    expect(conflictBtn).not.toBeNull()
    await act(async () => {
      conflictBtn.click()
    })
    const acceptBtn = Array.from(document.body.querySelectorAll('button')).find(b => b.textContent?.trim() === '接受')
    expect(acceptBtn).toBeDefined()
    await act(async () => {
      acceptBtn!.click()
    })
    await flushMicrotasks()

    expect(mock.saveNoteFaces).toHaveBeenCalledTimes(1)
    expect(mock.saveNoteFaces.mock.calls[0][2]).toBe(2000)
    expect(ref.current?.isDirty()).toBe(false)
    expect(titleInput.value).toBe('我要保留的标题')
    expect(container.querySelector('[aria-label="外部改动冲突"]')).toBeNull()
  })

  it('冲突状态下点击放弃本地改动时，应直接对齐盘上外部最新版本而非回退到过期版本', async () => {
    const mock = createMockGateway({ manifest: makeManifest(), content: '原文' })
    const ref = React.createRef<NoteDetailSessionHandle>()

    await act(async () => {
      renderSession(ref, { gateway: mock.gateway })
    })
    await flushMicrotasks()

    await act(async () => {
      ref.current?.enterEditMode()
    })
    const titleInput = container.querySelector('input[aria-label="编辑笔记标题"]') as HTMLInputElement
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      setter.call(titleInput, '本地临时标题')
      titleInput.dispatchEvent(new Event('input', { bubbles: true }))
    })

    const externalManifest = makeManifest({ title: '盘上最新外部标题', updatedAtMs: 2000 })
    mock.setServerState(externalManifest, '盘上最新正文')
    await act(async () => {
      renderSession(ref, {
        gateway: mock.gateway,
        note: makeNoteMeta({ title: '盘上最新外部标题', updatedAtMs: 2000 }),
        externalChangeSignal: 1,
      })
    })
    await flushMicrotasks()
    expect(container.querySelector('[aria-label="外部改动冲突"]')).not.toBeNull()

    await act(async () => {
      ref.current?.discardChanges()
    })
    await flushMicrotasks()

    expect(ref.current?.isDirty()).toBe(false)
    expect(container.querySelector('[aria-label="外部改动冲突"]')).toBeNull()
    expect(container.textContent).toContain('盘上最新外部标题')
    expect(mock.toasts).toContain('已放弃本地改动并同步外部更新')
  })
})
