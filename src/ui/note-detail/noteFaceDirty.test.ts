import { describe, expect, it } from 'vitest'

import type { HyperCortexNoteManifestV1 } from '../../noteSchema'
import {
  computeFacesDirty,
  hasFaceSetDiff,
  isFacePersistedOnDisk,
  mergeUnsavedFacesIntoManifest,
} from './noteFaceDirty'

describe('noteFaceDirty 面集合基线与未保存状态单一判定模型', () => {
  it('当前面集合与基线一致且无内容改动时判定为干净；新增未保存面立即判定为脏', () => {
    const baseline = new Set(['text'])
    const cleanStores = {
      text: { isDirty: () => false },
      mindmap: { isDirty: () => false },
    }

    expect(hasFaceSetDiff(['text'], baseline)).toBe(false)
    expect(computeFacesDirty({ faces: ['text'], baselineFaceIds: baseline, stores: cleanStores })).toBe(false)

    // 新增尚未落盘的面（即使内容为空、store.isDirty() === false），整体必须判定为未保存（脏）
    expect(hasFaceSetDiff(['text', 'mindmap'], baseline)).toBe(true)
    expect(computeFacesDirty({ faces: ['text', 'mindmap'], baselineFaceIds: baseline, stores: cleanStores })).toBe(true)

    // 移除该未保存面后回到基线，自动恢复干净
    expect(hasFaceSetDiff(['text'], baseline)).toBe(false)
    expect(computeFacesDirty({ faces: ['text'], baselineFaceIds: baseline, stores: cleanStores })).toBe(false)
  })

  it('面集合一致但某面内容 store 为脏时仍判定为脏；忽略已移除面的残留 store 引用', () => {
    const baseline = new Set(['text'])
    expect(
      computeFacesDirty({
        faces: ['text'],
        baselineFaceIds: baseline,
        stores: {
          text: { isDirty: () => false },
          ghost: { isDirty: () => true },
        },
      }),
    ).toBe(false)

    expect(
      computeFacesDirty({
        faces: ['text'],
        baselineFaceIds: baseline,
        stores: {
          text: { isDirty: () => true },
        },
      }),
    ).toBe(true)
  })

  it('仅非草稿、存在目录且属于基线集合的面才判定为已落盘', () => {
    const baseline = new Set(['text'])
    expect(isFacePersistedOnDisk({ isDraft: false, noteDir: 'Notes/n1', faceId: 'text', baselineFaceIds: baseline })).toBe(true)
    expect(isFacePersistedOnDisk({ isDraft: false, noteDir: 'Notes/n1', faceId: 'html', baselineFaceIds: baseline })).toBe(false)
    expect(isFacePersistedOnDisk({ isDraft: true, noteDir: '', faceId: 'text', baselineFaceIds: baseline })).toBe(false)
    expect(isFacePersistedOnDisk({ isDraft: false, noteDir: '', faceId: 'text', baselineFaceIds: baseline })).toBe(false)
  })

  it('已落盘面删除返回最新清单时，保留本会话其他尚未落盘的新增面', () => {
    const caps = { editable: true, searchable: true, previewable: true, creatable: true, deletable: true }
    const persistedManifest: HyperCortexNoteManifestV1 = {
      schemaVersion: 2,
      id: 'n1',
      title: '笔记',
      description: '',
      tags: [],
      createdAtMs: 1000,
      updatedAtMs: 2000,
      faceOrder: ['text'],
      faces: {
        text: { id: 'text', kind: 'markdown', title: '文本', file: 'text.md', settings: {}, capabilities: caps, createdAtMs: 1000, updatedAtMs: 1000 },
      },
      resources: [],
    }
    const htmlFace = { id: 'html', kind: 'html', title: 'HTML', file: 'html-view.html', settings: {}, capabilities: caps, createdAtMs: 1500, updatedAtMs: 1500 }

    const merged = mergeUnsavedFacesIntoManifest({
      persistedManifest,
      previousBaselineFaceIds: new Set(['text', 'mindmap']),
      currentFaces: ['text', 'mindmap', 'html'],
      currentFaceManifests: {
        text: persistedManifest.faces.text,
        html: htmlFace,
      },
      deletedFaceId: 'mindmap',
    })

    expect(Object.keys(merged.faces)).toEqual(['text', 'html'])
    expect(merged.faceOrder).toEqual(['text', 'html'])
  })
})
