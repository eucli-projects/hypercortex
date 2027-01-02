// @vitest-environment jsdom
import * as React from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.hoisted(() => {
  ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  if (typeof globalThis.ResizeObserver === 'undefined') {
    ;(globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  }
  if (typeof window !== 'undefined' && !window.matchMedia) {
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

import type { HyperCortexGateway } from '../../gateway'
import type { HyperCortexNoteFaceManifestV2 } from '../../noteFaces'
import type { HyperCortexNoteVersionSnapshot, HyperCortexNoteVersionSummary } from '../../noteVersions'
import { WorkspaceVisibilityProvider } from '../workspaceVisibility'
import { NoteVersionHistoryDialog } from './NoteVersionHistoryDialog'
import {
  VERSION_HISTORY_MODAL_HEIGHT,
  buildVersionTimelineItems,
  findPreviousVersionSummary,
  formatVersionTimestamp,
  resolveDiffBaseline,
  resolveOrderedFaceIds,
} from './versionHistoryModel'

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

function makeFaceManifest(id: string, kind: string, title: string, file: string): HyperCortexNoteFaceManifestV2 {
  return {
    id,
    kind,
    title,
    file,
    settings: {},
    capabilities: {
      editable: true,
      searchable: true,
      previewable: true,
      creatable: true,
      deletable: true,
    },
  }
}

const TEXT_FACE = makeFaceManifest('text', 'markdown', '正文', 'text.md')
const HTML_FACE = makeFaceManifest('page', 'html', 'HTML 面', 'page.html')
const LIST_FACE = makeFaceManifest('checklist', 'list', '任务清单', 'checklist.list.json')
const MINDMAP_FACE = makeFaceManifest('map', 'mindmap', '思维导图', 'map.mindmap.json')
const NOTES_FACE = makeFaceManifest('notes', 'unknown', '原始备注', 'notes.txt')

const SAMPLE_VERSIONS: HyperCortexNoteVersionSummary[] = [
  {
    versionId: 'v2',
    commitName: '完善正文结构',
    title: '架构设计笔记',
    description: '无线条极简重构记录',
    contentHash: 'hash-v2',
    faceIds: ['text', 'notes'],
    createdAtMs: new Date(2026, 11, 31, 22, 15).getTime(),
  },
  {
    versionId: 'v1',
    commitName: '初稿立项',
    title: '架构设计笔记',
    description: '',
    contentHash: 'hash-v1',
    faceIds: ['text'],
    createdAtMs: new Date(2026, 11, 30, 10, 5).getTime(),
  },
]

const SAMPLE_SNAPSHOTS: Record<string, HyperCortexNoteVersionSnapshot> = {
  v2: {
    schemaVersion: 2,
    versionId: 'v2',
    noteId: 'n1',
    packageDir: 'Notes/2026-12/n1',
    commitName: '完善正文结构',
    contentHash: 'hash-v2',
    createdAtMs: SAMPLE_VERSIONS[0].createdAtMs,
    manifest: {
      schemaVersion: 2,
      id: 'n1',
      title: '架构设计笔记',
      description: '无线条极简重构记录',
      tags: ['设计'],
      createdAtMs: SAMPLE_VERSIONS[1].createdAtMs,
      updatedAtMs: SAMPLE_VERSIONS[0].createdAtMs,
      faceOrder: ['text', 'page', 'checklist', 'map', 'notes'],
      faces: { text: TEXT_FACE, page: HTML_FACE, checklist: LIST_FACE, map: MINDMAP_FACE, notes: NOTES_FACE },
      resources: [],
    },
    faces: {
      text: {
        manifest: TEXT_FACE,
        content: '# 第二版标题\n\n这是一段 **富文本预览** 内容，包含公式 $E = mc^2$ 与双向引用 [[note_id=n2|face=mindmap|title=关联导图]]。',
      },
      page: {
        manifest: HTML_FACE,
        content: '<section><h1>新版页面</h1></section>',
      },
      checklist: {
        manifest: LIST_FACE,
        content: JSON.stringify({
          version: 1,
          items: [
            { id: 'li_1', text: '升级面插件 Diff 协议', tone: 'sage', children: [] },
            { id: 'li_2', text: '新增列表差分项', tone: 'none', children: [] },
          ],
        }),
      },
      map: {
        manifest: MINDMAP_FACE,
        content: JSON.stringify({
          data: { text: '导图根', uid: 'r' },
          children: [
            { data: { text: '新版节点', uid: 'c1' }, children: [] },
            { data: { text: '新增分支', uid: 'c2' }, children: [] },
          ],
        }),
      },
      notes: {
        manifest: NOTES_FACE,
        content: 'plain text fallback note',
      },
    },
  },
  v1: {
    schemaVersion: 2,
    versionId: 'v1',
    noteId: 'n1',
    packageDir: 'Notes/2026-12/n1',
    commitName: '初稿立项',
    contentHash: 'hash-v1',
    createdAtMs: SAMPLE_VERSIONS[1].createdAtMs,
    manifest: {
      schemaVersion: 2,
      id: 'n1',
      title: '架构设计笔记',
      description: '',
      tags: [],
      createdAtMs: SAMPLE_VERSIONS[1].createdAtMs,
      updatedAtMs: SAMPLE_VERSIONS[1].createdAtMs,
      faceOrder: ['text', 'page', 'checklist', 'map'],
      faces: { text: TEXT_FACE, page: HTML_FACE, checklist: LIST_FACE, map: MINDMAP_FACE },
      resources: [],
    },
    faces: {
      text: {
        manifest: TEXT_FACE,
        content: '# 初稿\n\n第一版内容。',
      },
      page: {
        manifest: HTML_FACE,
        content: '<section><h1>初版页面</h1></section>',
      },
      checklist: {
        manifest: LIST_FACE,
        content: JSON.stringify({
          version: 1,
          items: [{ id: 'li_1', text: '旧版面插件协议', tone: 'none', children: [] }],
        }),
      },
      map: {
        manifest: MINDMAP_FACE,
        content: JSON.stringify({
          data: { text: '导图根', uid: 'r' },
          children: [{ data: { text: '旧版节点', uid: 'c1' }, children: [] }],
        }),
      },
    },
  },
}

function makeGateway(overrides?: {
  versions?: HyperCortexNoteVersionSummary[]
  publishVersion?: (scope: string, dir: string, name: string) => Promise<HyperCortexNoteVersionSummary>
}) {
  const list = overrides?.versions ? [...overrides.versions] : [...SAMPLE_VERSIONS]
  const toast = vi.fn(async () => {})
  const listNoteVersions = vi.fn(async () => [...list])
  const loadNoteVersion = vi.fn(async (_scope: string, _dir: string, id: string) => SAMPLE_SNAPSHOTS[id])
  const publishNoteVersion = vi.fn(
    overrides?.publishVersion ??
      (async (_scope: string, _dir: string, name: string) => {
        const created: HyperCortexNoteVersionSummary = {
          versionId: 'v3',
          commitName: name,
          title: '架构设计笔记',
          description: '',
          contentHash: 'hash-v3',
          faceIds: ['text', 'notes'],
          createdAtMs: Date.now(),
        }
        list.unshift(created)
        SAMPLE_SNAPSHOTS.v3 = { ...SAMPLE_SNAPSHOTS.v2, versionId: 'v3', commitName: name }
        return created
      }),
  )
  return {
    gateway: {
      host: { toast },
      notes: { listNoteVersions, loadNoteVersion, publishNoteVersion },
    } as unknown as HyperCortexGateway,
    toast,
    listNoteVersions,
    loadNoteVersion,
    publishNoteVersion,
  }
}

async function flush() {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })
}

function renderDialog(props: Partial<React.ComponentProps<typeof NoteVersionHistoryDialog>> & { gateway: HyperCortexGateway }) {
  activeHost = document.createElement('div')
  document.body.appendChild(activeHost)
  activeRoot = createRoot(activeHost)
  act(() => {
    activeRoot!.render(
      <WorkspaceVisibilityProvider visible={true}>
        <NoteVersionHistoryDialog
          open={true}
          scope="library"
          packageDir="Notes/2026-12/n1"
          dirty={false}
          onClose={vi.fn()}
          onSaveCurrent={vi.fn(async () => {})}
          onRestoreVersion={vi.fn(async () => {})}
          {...props}
        />
      </WorkspaceVisibilityProvider>,
    )
  })
}

describe('versionHistoryModel 纯领域视图模型', () => {
  it('按时间格式化、面排序去重与最新标记输出稳定视图', () => {
    expect(VERSION_HISTORY_MODAL_HEIGHT).toBe('min(88vh, 840px)')
    expect(formatVersionTimestamp(0)).toBe('')
    expect(formatVersionTimestamp(new Date(2026, 11, 31, 9, 5).getTime())).toBe('2026/12/31 09:05')
    expect(resolveOrderedFaceIds(SAMPLE_SNAPSHOTS.v2)).toEqual(['text', 'page', 'checklist', 'map', 'notes'])
    expect(findPreviousVersionSummary(SAMPLE_VERSIONS, 'v2')?.versionId).toBe('v1')
    expect(findPreviousVersionSummary(SAMPLE_VERSIONS, 'v1')).toBeNull()
    expect(resolveDiffBaseline(SAMPLE_VERSIONS[1], SAMPLE_SNAPSHOTS.v1, 'text')).toMatchObject({
      beforeContent: '# 初稿\n\n第一版内容。',
      isInitialVersion: false,
      isFaceNewlyAdded: false,
    })
    expect(resolveDiffBaseline(null, null, 'text')).toMatchObject({
      beforeContent: '',
      isInitialVersion: true,
      isFaceNewlyAdded: false,
    })

    const items = buildVersionTimelineItems(SAMPLE_VERSIONS, 'v1')
    expect(items[0]).toMatchObject({ versionId: 'v2', isLatest: true, isSelected: false })
    expect(items[1]).toMatchObject({ versionId: 'v1', isLatest: false, isSelected: true })
  })
})

describe('NoteVersionHistoryDialog 无线条单栏视野重构契约与交互', () => {
  it('定高且无底部动作栏、无分割线组件、支持 Markdown 富排版预览与面切换', async () => {
    const { gateway } = makeGateway()
    renderDialog({ gateway })
    await flush()

    // 严格遵守模态窗布局与无线条规范：无底部 DialogActions、无 MUI Divider
    expect(document.querySelector('.MuiDialogActions-root')).toBeNull()
    expect(document.querySelector('.MuiDivider-root')).toBeNull()
    expect(document.querySelector('[data-version-history-dialog]')).not.toBeNull()

    // Markdown 面通过静态渲染引擎呈现出富文本 .hc-render（含 KaTeX 公式与双向引用胶囊）
    const rendered = document.querySelector('.hc-render')
    expect(rendered).not.toBeNull()
    expect(rendered?.innerHTML).toContain('<strong>富文本预览</strong>')
    expect(rendered?.querySelector('.katex')).not.toBeNull()
    const noteRefPill = rendered?.querySelector('.hc-note-ref')
    expect(noteRefPill?.textContent).toContain('关联导图')
    expect(noteRefPill?.querySelector('.hc-note-ref-badge')?.textContent).toBe('mindmap')

    // 切换到非富文本面可展示原始文本
    const faceBtn = Array.from(document.querySelectorAll<HTMLElement>('[data-version-face-tab]')).find(
      el => el.textContent?.includes('原始备注'),
    )
    expect(faceBtn).not.toBeNull()
    act(() => {
      faceBtn!.click()
    })
    expect(document.body.textContent).toContain('plain text fallback note')

    // 点击旧版本卡片切换快照
    const v1Card = document.querySelector<HTMLElement>('[data-version-card="v1"]')
    expect(v1Card).not.toBeNull()
    act(() => {
      v1Card!.click()
    })
    await flush()
    expect(document.querySelector('.hc-render')?.textContent).toContain('第一版内容')
  })

  it('支持在顶栏直接命名发布新版本，脏态恢复弹出无线条内联确认窗', async () => {
    const { gateway, publishNoteVersion } = makeGateway()
    const onSaveCurrent = vi.fn(async () => {})
    const onRestoreVersion = vi.fn(async () => {})
    const onClose = vi.fn()
    renderDialog({ gateway, dirty: true, onSaveCurrent, onRestoreVersion, onClose })
    await flush()

    // 顶部输入提交名并发布：脏态会先保存当前改动再发布
    const input = document.querySelector<HTMLInputElement>('input[aria-label="版本提交名"]')!
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    act(() => {
      setter.call(input, '第三版发布')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const publishBtn = document.querySelector<HTMLButtonElement>('[data-version-publish-btn]')!
    await act(async () => {
      publishBtn.click()
      await Promise.resolve()
    })
    await flush()
    expect(onSaveCurrent).toHaveBeenCalledTimes(1)
    expect(publishNoteVersion).toHaveBeenCalledWith('library', 'Notes/2026-12/n1', '第三版发布')

    // 脏态点击「恢复此版本」弹出无线条无底栏确认窗，确认后触发恢复
    const restoreBtn = document.querySelector<HTMLButtonElement>('[data-version-restore-btn]')!
    act(() => {
      restoreBtn.click()
    })
    expect(document.querySelector('.MuiDialogActions-root')).toBeNull()
    const confirmBtn = document.querySelector<HTMLButtonElement>('[data-version-restore-confirm]')!
    await act(async () => {
      confirmBtn.click()
      await Promise.resolve()
    })
    expect(onRestoreVersion).toHaveBeenCalledWith('v3')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('文本面与 HTML 面支持切换统一代码 Diff 视图（对比上一版本），非源码面自动隐藏 Diff 开关', async () => {
    const { gateway } = makeGateway()
    renderDialog({ gateway })
    await flush()
    await flush()

    // 文本面默认处于预览态，且顶部存在「预览 / Diff」切换开关
    expect(document.querySelector('[data-version-view-mode-switch]')).not.toBeNull()
    expect(document.querySelector('.hc-render')).not.toBeNull()

    // 点击 Diff 切入统一代码源码差异视图：不再渲染富文本，展示增删源码与行号
    const diffBtn = document.querySelector<HTMLElement>('[data-version-mode-diff]')!
    act(() => {
      diffBtn.click()
    })
    expect(document.querySelector('.hc-render')).toBeNull()
    const diffView = document.querySelector('[data-version-diff-view]')
    expect(diffView).not.toBeNull()
    expect(diffView?.textContent).toContain('初稿立项')
    expect(diffView?.querySelectorAll('[data-diff-line-kind="removed"]').length).toBeGreaterThan(0)
    expect(diffView?.querySelectorAll('[data-diff-line-kind="added"]').length).toBeGreaterThan(0)
    expect(diffView?.textContent).toContain('# 初稿')
    expect(diffView?.textContent).toContain('# 第二版标题')

    // 切换到 HTML 面：同样支持源码 Diff 视图
    const htmlTab = Array.from(document.querySelectorAll<HTMLElement>('[data-version-face-tab]')).find(el =>
      el.textContent?.includes('HTML 面'),
    )!
    act(() => {
      htmlTab.click()
    })
    expect(document.querySelector('[data-version-view-mode-switch]')).not.toBeNull()
    expect(document.querySelector('[data-version-diff-view]')?.textContent).toContain('初版页面')
    expect(document.querySelector('[data-version-diff-view]')?.textContent).toContain('新版页面')

    // 切换到列表面：由列表面插件提供结构化 Diff（含条目内嵌代码 Diff）
    const listTab = Array.from(document.querySelectorAll<HTMLElement>('[data-version-face-tab]')).find(el =>
      el.textContent?.includes('任务清单'),
    )!
    act(() => {
      listTab.click()
    })
    expect(document.querySelector('[data-version-view-mode-switch]')).not.toBeNull()
    expect(document.querySelector('[data-face-diff-view="list"]')).not.toBeNull()
    expect(document.querySelector('[data-list-diff-item="added"]')?.textContent).toContain('新增列表差分项')

    // 切换到思维导图面：由导图面插件提供染色导图 Diff 视图
    const mapTab = Array.from(document.querySelectorAll<HTMLElement>('[data-version-face-tab]')).find(el =>
      el.textContent?.includes('思维导图'),
    )!
    act(() => {
      mapTab.click()
    })
    expect(document.querySelector('[data-version-view-mode-switch]')).not.toBeNull()
    expect(document.querySelector('[data-face-diff-view="mindmap"]')).not.toBeNull()

    // 切换到未注册 DiffView 的未知扩展面：自动隐藏 Diff 开关并回到正常内容展示
    const nonDiffTab = Array.from(document.querySelectorAll<HTMLElement>('[data-version-face-tab]')).find(el =>
      el.textContent?.includes('原始备注'),
    )!
    act(() => {
      nonDiffTab.click()
    })
    expect(document.querySelector('[data-version-view-mode-switch]')).toBeNull()
    expect(document.querySelector('[data-version-diff-view]')).toBeNull()
    expect(document.body.textContent).toContain('plain text fallback note')

    // 切回文本面并选中首个历史版本 v1：显示全部为新增源码
    const textTab = Array.from(document.querySelectorAll<HTMLElement>('[data-version-face-tab]')).find(el =>
      el.textContent?.includes('正文'),
    )!
    act(() => {
      textTab.click()
    })
    const v1Card = document.querySelector<HTMLElement>('[data-version-card="v1"]')!
    act(() => {
      v1Card.click()
    })
    await flush()
    await flush()
    const initialDiff = document.querySelector('[data-version-diff-view]')
    expect(initialDiff?.textContent).toContain('首个历史版本')
    expect(initialDiff?.querySelectorAll('[data-diff-line-kind="removed"]').length).toBe(0)
    expect(initialDiff?.querySelectorAll('[data-diff-line-kind="added"]').length).toBeGreaterThan(0)
  })

  it('源码门禁：版本历史弹窗与公共/插件 Diff 视图严禁引入 Divider、DialogActions、渐变或硬边框线', () => {
    const dir = path.resolve(__dirname)
    const files = [
      path.join(dir, 'NoteVersionHistoryDialog.tsx'),
      path.join(dir, 'VersionTimelineList.tsx'),
      path.join(dir, 'VersionSnapshotStage.tsx'),
      path.resolve(dir, '../../facePlugins/diff/TextDiffView.tsx'),
      path.resolve(dir, '../../facePlugins/list/ListDiffView.tsx'),
      path.resolve(dir, '../../facePlugins/mindmap/MindmapDiffView.tsx'),
    ]
    for (const file of files) {
      const code = fs.readFileSync(file, 'utf8')
      expect(code).not.toMatch(/\bDivider\b/)
      expect(code).not.toMatch(/\bDialogActions\b/)
      expect(code).not.toMatch(/border(Top|Right|Bottom|Left)?\s*:\s*['"`]\d+px\s+solid/i)
      expect(code).not.toMatch(/linear-gradient|radial-gradient|conic-gradient/i)
    }
  })
})
