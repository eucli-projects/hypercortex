// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'

// 面插件总入口导入 markdown 渲染链路时会触发 plyr 读取 window.matchMedia，先补齐 jsdom 桩。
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

import { sanitizeAppSettingsForSave } from '../appSettingsModel'
import type { FaceDeclaration } from '../shared/faceDeclarations'
import { listFaceViewPlugins, registerFaceViewPlugin, type FaceShortcutDeclaration, type FaceViewPlugin } from './protocol'
import {
  isFaceShortcutCustomized,
  listDeclaredFaceShortcutGroups,
  normalizeFacePluginShortcutsContainer,
  resolveFaceShortcutBindings,
  updateFacePluginShortcutOverride,
} from './shortcuts'
import './index'

const SAMPLE_SHORTCUTS: readonly FaceShortcutDeclaration[] = [
  { id: 'insertChildNode', label: '创建下级节点', defaultChord: 'Tab' },
  { id: 'insertSiblingNode', label: '创建同级节点', defaultChord: 'Enter' },
  { id: 'optionalAction', label: '无默认动作' },
]

describe('面插件快捷键归一化与解析', () => {
  it('非法容器回退为空对象，合法条目保留修剪后的字符串（含显式空串禁用）', () => {
    expect(normalizeFacePluginShortcutsContainer(null)).toEqual({})
    expect(normalizeFacePluginShortcutsContainer([])).toEqual({})
    expect(
      normalizeFacePluginShortcutsContainer({
        mindmap: { insertChildNode: ' Ctrl+M ', insertSiblingNode: '', invalid: 123 },
        '': { a: 'B' },
        broken: 'not-an-object',
      }),
    ).toEqual({
      mindmap: { insertChildNode: 'Ctrl+M', insertSiblingNode: '' },
    })
  })

  it('未覆盖时回退默认值，显式空串覆盖视为禁用而非回退默认', () => {
    expect(resolveFaceShortcutBindings(SAMPLE_SHORTCUTS, undefined)).toEqual({
      insertChildNode: 'Tab',
      insertSiblingNode: 'Enter',
      optionalAction: '',
    })

    expect(
      resolveFaceShortcutBindings(SAMPLE_SHORTCUTS, {
        insertChildNode: 'Ctrl+Enter',
        insertSiblingNode: '',
      }),
    ).toEqual({
      insertChildNode: 'Ctrl+Enter',
      insertSiblingNode: '',
      optionalAction: '',
    })
  })

  it('updateFacePluginShortcutOverride 写回改键、显式清空与恢复默认（保持容器精简）', () => {
    const custom = updateFacePluginShortcutOverride({}, 'mindmap', 'insertChildNode', 'Ctrl+M', 'Tab')
    expect(custom).toEqual({ mindmap: { insertChildNode: 'Ctrl+M' } })

    const cleared = updateFacePluginShortcutOverride(custom, 'mindmap', 'insertChildNode', '', 'Tab')
    expect(cleared).toEqual({ mindmap: { insertChildNode: '' } })

    const restoredByUndefined = updateFacePluginShortcutOverride(cleared, 'mindmap', 'insertChildNode', undefined, 'Tab')
    expect(restoredByUndefined).toEqual({})

    const restoredBySameAsDefault = updateFacePluginShortcutOverride(custom, 'mindmap', 'insertChildNode', 'Tab', 'Tab')
    expect(restoredBySameAsDefault).toEqual({})

    const clearedNoDefault = updateFacePluginShortcutOverride(
      { custom: { opt: 'Alt+X' } },
      'custom',
      'opt',
      '',
      '',
    )
    expect(clearedNoDefault).toEqual({})
  })

  it('isFaceShortcutCustomized 准确区分默认态、自定义态与显式清空态', () => {
    const item = SAMPLE_SHORTCUTS[0]
    expect(isFaceShortcutCustomized(item, 'Tab')).toBe(false)
    expect(isFaceShortcutCustomized(item, 'Ctrl+M')).toBe(true)
    expect(isFaceShortcutCustomized(item, '')).toBe(true)

    const noDefault = SAMPLE_SHORTCUTS[2]
    expect(isFaceShortcutCustomized(noDefault, '')).toBe(false)
    expect(isFaceShortcutCustomized(noDefault, 'Alt+K')).toBe(true)
  })

  it('思维导图面插件声明了创建下级节点与创建同级节点快捷键，且分组汇总按声明顺序输出', () => {
    const mindmapPlugin = listFaceViewPlugins().find(plugin => plugin.kind === 'mindmap')
    expect(mindmapPlugin?.shortcuts).toEqual([
      { id: 'insertChildNode', label: '创建下级节点', defaultChord: 'Tab' },
      { id: 'insertSiblingNode', label: '创建同级节点', defaultChord: 'Enter' },
    ])

    const declarations: FaceDeclaration[] = [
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
        kind: 'mindmap',
        label: '思维导图',
        defaultFaceId: 'mindmap',
        defaultFileName: 'mindmap.json',
        capabilities: { editable: true, searchable: true, previewable: true, creatable: true, deletable: true },
        protocolVersion: 1,
        settings: [],
      },
    ]

    const groups = listDeclaredFaceShortcutGroups(declarations, { mindmap: { insertChildNode: 'Ctrl+M' } })
    expect(groups).toEqual([
      {
        kind: 'mindmap',
        label: '思维导图',
        items: [
          { id: 'insertChildNode', label: '创建下级节点', defaultChord: 'Tab', chord: 'Ctrl+M', customized: true },
          { id: 'insertSiblingNode', label: '创建同级节点', defaultChord: 'Enter', chord: 'Enter', customized: false },
        ],
      },
    ])
  })

  it('旧版应用设置缺少 facePluginShortcuts 时平滑兼容为空容器，新容器保留显式空串', () => {
    const legacy = sanitizeAppSettingsForSave({ version: 1 })
    expect(legacy.facePluginShortcuts).toEqual({})

    const saved = sanitizeAppSettingsForSave({
      version: 1,
      facePluginShortcuts: { mindmap: { insertChildNode: '', insertSiblingNode: ' Ctrl+Enter ' } },
    })
    expect(saved.facePluginShortcuts).toEqual({
      mindmap: { insertChildNode: '', insertSiblingNode: 'Ctrl+Enter' },
    })
  })

  it('registerFaceViewPlugin 快速拒绝非法面快捷键声明', () => {
    const makePlugin = (kind: string, shortcuts: FaceViewPlugin['shortcuts']): FaceViewPlugin => ({
      kind,
      defaultViewState: {},
      ReadView: () => null,
      createContentStore: () => ({
        getContent: () => '',
        setContent: () => {},
        subscribe: () => () => {},
        reset: () => {},
        isDirty: () => false,
      }),
      shortcuts,
    })

    expect(() =>
      registerFaceViewPlugin(
        makePlugin('test-bad-dup-shortcut', [
          { id: 'dup', label: '动作一' },
          { id: 'dup', label: '动作二' },
        ]),
      ),
    ).toThrow(/重复/)

    expect(() =>
      registerFaceViewPlugin(makePlugin('test-bad-empty-id', [{ id: '  ', label: '动作' }])),
    ).toThrow(/标识/)

    expect(() =>
      registerFaceViewPlugin(makePlugin('test-bad-empty-label', [{ id: 'act', label: ' ' }])),
    ).toThrow(/名称/)
  })
})
