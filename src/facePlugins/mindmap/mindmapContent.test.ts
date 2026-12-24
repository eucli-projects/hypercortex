// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'

import { areMindmapContentsEquivalent } from './mindmapContent'
import { mindmapFaceViewPlugin } from './index'

describe('mindmapContent 语义等价与存储脏判定', () => {
  it('外部写入的精简 JSON 与导图引擎补全运行态字段后的 JSON 判定为等价', () => {
    const cliWritten = JSON.stringify({
      data: { text: '中心主题' },
      children: [
        { data: { text: '分支一' }, children: [] },
        {
          data: {
            text: '分支二',
            generalization: [{ text: '概要' }],
          },
          children: [],
        },
      ],
    })

    const engineHydrated = JSON.stringify({
      smmVersion: '0.14.0-fix.3',
      children: [
        {
          children: [],
          data: { isActive: false, uid: 'u-1', expand: true, dir: 'right', text: '分支一' },
        },
        {
          data: {
            uid: 'u-2',
            text: '分支二',
            isActive: false,
            expand: true,
            dir: 'left',
            generalization: [{ text: '概要', uid: 'g-1', isActive: false }],
          },
          children: [],
        },
      ],
      data: { expand: true, uid: 'root-uid', isActive: false, text: '中心主题' },
    })

    expect(areMindmapContentsEquivalent(cliWritten, engineHydrated)).toBe(true)
  })

  it('真实内容变化（改字、增删节点、折叠、样式/方向变化）必须判定为不等价', () => {
    const base = JSON.stringify({
      data: { text: '中心主题' },
      children: [{ data: { text: '分支一' }, children: [] }],
    })

    const textChanged = JSON.stringify({
      data: { text: '中心主题' },
      children: [{ data: { text: '分支一（改）', uid: 'u1', expand: true, isActive: false }, children: [] }],
      smmVersion: '0.14.0-fix.3',
    })
    const nodeAdded = JSON.stringify({
      data: { text: '中心主题' },
      children: [
        { data: { text: '分支一' }, children: [] },
        { data: { text: '分支二' }, children: [] },
      ],
    })
    const collapsed = JSON.stringify({
      data: { text: '中心主题' },
      children: [{ data: { text: '分支一', expand: false }, children: [] }],
    })
    const dirChanged = JSON.stringify({
      data: { text: '中心主题' },
      children: [{ data: { text: '分支一', dir: 'left' }, children: [] }],
    })

    expect(areMindmapContentsEquivalent(base, textChanged)).toBe(false)
    expect(areMindmapContentsEquivalent(base, nodeAdded)).toBe(false)
    expect(areMindmapContentsEquivalent(base, collapsed)).toBe(false)
    expect(areMindmapContentsEquivalent(base, dirChanged)).toBe(false)
  })

  it('非法 JSON 仅在原串完全相同时才等价', () => {
    expect(areMindmapContentsEquivalent('{bad', '{bad')).toBe(true)
    expect(areMindmapContentsEquivalent('{bad', '{"data":{"text":"x"},"children":[]}')).toBe(false)
  })

  it('导图面内容存储在仅包含引擎补全字段变化时不标脏，真实改动时标脏', () => {
    const saved = JSON.stringify({ data: { text: '根' }, children: [] })
    const hydrated = JSON.stringify({
      data: { text: '根', uid: 'abc', expand: true, isActive: false },
      children: [],
      smmVersion: '0.14.0-fix.3',
    })
    const edited = JSON.stringify({
      data: { text: '根（改）', uid: 'abc', expand: true, isActive: false },
      children: [],
      smmVersion: '0.14.0-fix.3',
    })

    const store = mindmapFaceViewPlugin.createContentStore({
      faceId: 'mindmap',
      initialContent: saved,
      savedContent: saved,
    })

    expect(store.isDirty()).toBe(false)
    store.setContent(hydrated)
    expect(store.isDirty()).toBe(false)

    store.setContent(edited)
    expect(store.isDirty()).toBe(true)

    // 模拟撤销回到原始语义树（保留引擎字段）：脏标记必须恢复干净。
    store.setContent(hydrated)
    expect(store.isDirty()).toBe(false)
  })
})
