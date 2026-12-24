import { describe, expect, it } from 'vitest'

import type { HyperCortexNoteManifestV1 } from '../../noteSchema'
import { areNoteBaseFieldsEqual, type NoteBaseFields } from './noteDetailTools'
import {
  buildLoadedBaseFields,
  decideExternalSnapshotAction,
  reconcilePersistedMeta,
} from './noteExternalSync'

function makeManifest(overrides?: Partial<HyperCortexNoteManifestV1>): HyperCortexNoteManifestV1 {
  return {
    schemaVersion: 2,
    id: 'n1',
    title: '默认标题',
    description: '默认简介',
    tags: ['t1'],
    createdAtMs: 100,
    updatedAtMs: 200,
    faceOrder: ['text'],
    faces: {},
    resources: [{ assetId: 'a1', ext: 'png', name: 'img.png' }],
    ...overrides,
  }
}

describe('noteExternalSync 纯规则', () => {
  it('buildLoadedBaseFields 严格以 manifest 为权威源：空简介不得回退旧值，空标题兜底未命名', () => {
    const cleared = buildLoadedBaseFields(makeManifest({ description: '' }))
    expect(cleared.description).toBe('')
    expect(cleared.title).toBe('默认标题')

    const untitled = buildLoadedBaseFields(makeManifest({ title: '   ', description: undefined as any }))
    expect(untitled.title).toBe('未命名')
    expect(untitled.description).toBe('')
  })

  it('reconcilePersistedMeta 在干净状态下同步持久化元信息时同时推进基线与草稿，不产生假脏状态', () => {
    const base: NoteBaseFields = { title: '旧标题', description: '旧简介', tags: ['a'], resources: [] }
    const draft: NoteBaseFields = { title: '旧标题', description: '旧简介', tags: ['a'], resources: [] }

    const next = reconcilePersistedMeta({
      base,
      draft,
      patch: { title: '新标题', description: '新简介' },
    })

    expect(next.base.title).toBe('新标题')
    expect(next.base.description).toBe('新简介')
    expect(next.draft.title).toBe('新标题')
    expect(next.draft.description).toBe('新简介')
    expect(areNoteBaseFieldsEqual(next.draft, next.base)).toBe(true)
  })

  it('reconcilePersistedMeta 在部分字段已被用户修改时保留用户草稿，只推进未改动字段与基线', () => {
    const base: NoteBaseFields = { title: '旧标题', description: '旧简介', tags: [], resources: [] }
    const draft: NoteBaseFields = { title: '用户正在改的标题', description: '旧简介', tags: [], resources: [] }

    const next = reconcilePersistedMeta({
      base,
      draft,
      patch: { title: '外部标题', description: '外部简介' },
    })

    expect(next.base.title).toBe('外部标题')
    expect(next.base.description).toBe('外部简介')
    expect(next.draft.title).toBe('用户正在改的标题')
    expect(next.draft.description).toBe('外部简介')
    expect(areNoteBaseFieldsEqual(next.draft, next.base)).toBe(false)
  })

  it('reconcilePersistedMeta 支持将简介清空为空字符串且保持干净', () => {
    const base: NoteBaseFields = { title: '标题', description: '旧简介', tags: [], resources: [] }
    const draft: NoteBaseFields = { title: '标题', description: '旧简介', tags: [], resources: [] }

    const next = reconcilePersistedMeta({
      base,
      draft,
      patch: { description: '' },
    })

    expect(next.base.description).toBe('')
    expect(next.draft.description).toBe('')
    expect(areNoteBaseFieldsEqual(next.draft, next.base)).toBe(true)
  })

  it('decideExternalSnapshotAction 按版本新旧与脏标记精确分流', () => {
    expect(decideExternalSnapshotAction({ dirty: false, incomingUpdatedAtMs: 1000, currentUpdatedAtMs: 1000 })).toBe('ignore')
    expect(decideExternalSnapshotAction({ dirty: true, incomingUpdatedAtMs: 900, currentUpdatedAtMs: 1000 })).toBe('ignore')
    expect(decideExternalSnapshotAction({ dirty: false, incomingUpdatedAtMs: 1001, currentUpdatedAtMs: 1000 })).toBe('refresh')
    expect(decideExternalSnapshotAction({ dirty: true, incomingUpdatedAtMs: 1001, currentUpdatedAtMs: 1000 })).toBe('conflict')
  })
})
