import { describe, expect, it } from 'vitest'

import { extractListFaceRefs } from './extractRefs'
import {
  areListContentsEquivalent,
  createInitialListDocument,
  deleteListChild,
  deleteListItem,
  duplicateListChild,
  duplicateListItem,
  insertListChild,
  insertListItem,
  moveListChild,
  moveListItem,
  parseListDocument,
  reorderListChild,
  reorderListItem,
  serializeListDocument,
  setListChildTone,
  setListItemTone,
  updateListChildText,
  updateListItemText,
} from './listDocument'

describe('listDocument 纯数据模型与两级嵌套操作', () => {
  it('空串解析为默认单行列表，序列化不含展开/折叠等运行态字段，且兼容忽略旧版 expanded/collapsed 字段', () => {
    const empty = parseListDocument('')
    expect(empty.version).toBe(1)
    expect(empty.items).toHaveLength(1)
    expect(empty.items[0].text).toBe('')
    expect(empty.items[0].tone).toBe('none')
    expect(empty.items[0].children).toEqual([])

    const rawClean = serializeListDocument(createInitialListDocument())
    expect(rawClean).not.toContain('"expanded"')
    expect(rawClean).not.toContain('"collapsed"')

    // 读旧写新：旧笔记里遗留的 expanded / collapsed 字段可无损读取、判等时忽略，且重新序列化时自动剥离。
    const legacyRaw = JSON.stringify(
      {
        version: 1,
        items: [
          {
            id: 'legacy-1',
            text: '旧笔记母项',
            tone: 'clay',
            expanded: true,
            children: [
              { id: 'legacy-c1', text: '旧笔记子项', tone: 'sage', collapsed: true },
            ],
          },
        ],
      },
      null,
      2,
    )
    const parsedLegacy = parseListDocument(legacyRaw)
    expect(parsedLegacy.items[0].text).toBe('旧笔记母项')
    expect(parsedLegacy.items[0].children[0].text).toBe('旧笔记子项')

    const reserialized = serializeListDocument(parsedLegacy)
    expect(reserialized).not.toContain('"expanded"')
    expect(reserialized).not.toContain('"collapsed"')
    expect(areListContentsEquivalent(legacyRaw, reserialized)).toBe(true)
  })

  it('支持开头插入、末尾追加、指定位置插入、改色标、上下移动、拖拽重排、复制与删除', () => {
    let doc = createInitialListDocument()
    doc = updateListItemText(doc, doc.items[0].id, '原始条')

    // 开头插入
    const prepended = insertListItem(doc, 0)
    doc = updateListItemText(prepended.doc, prepended.createdId, '开头条')
    expect(doc.items.map(i => i.text)).toEqual(['开头条', '原始条'])

    // 末尾追加
    const appended = insertListItem(doc, doc.items.length)
    doc = updateListItemText(appended.doc, appended.createdId, '末尾条')
    expect(doc.items.map(i => i.text)).toEqual(['开头条', '原始条', '末尾条'])

    // 色标、移动与拖拽重排
    doc = setListItemTone(doc, doc.items[0].id, 'clay')
    expect(doc.items[0].tone).toBe('clay')

    doc = moveListItem(doc, doc.items[0].id, 1)
    expect(doc.items.map(i => i.text)).toEqual(['原始条', '开头条', '末尾条'])

    doc = reorderListItem(doc, doc.items[2].id, doc.items[0].id, true)
    expect(doc.items.map(i => i.text)).toEqual(['末尾条', '原始条', '开头条'])

    // 复制与删除
    const dup = duplicateListItem(doc, doc.items[0].id)
    doc = dup.doc
    expect(doc.items.map(i => i.text)).toEqual(['末尾条', '末尾条', '原始条', '开头条'])

    doc = deleteListItem(doc, doc.items[1].id)
    expect(doc.items.map(i => i.text)).toEqual(['末尾条', '原始条', '开头条'])
  })

  it('严格两级嵌套：支持在顶部/底部/指定位置插入子项，以及子项改色标、上下移、拖拽重排、复制与删除', () => {
    let doc = createInitialListDocument()
    const parentId = doc.items[0].id

    const first = insertListChild(doc, parentId, 0)
    doc = updateListChildText(first.doc, parentId, first.createdId, '子一\n第二行')

    const tail = insertListChild(doc, parentId, doc.items[0].children.length)
    doc = updateListChildText(tail.doc, parentId, tail.createdId, '子二')

    const head = insertListChild(doc, parentId, 0)
    doc = updateListChildText(head.doc, parentId, head.createdId, '顶部子项')
    expect(doc.items[0].children.map(c => c.text)).toEqual(['顶部子项', '子一\n第二行', '子二'])

    const c0 = doc.items[0].children[0].id
    const c1 = doc.items[0].children[1].id
    const c2 = doc.items[0].children[2].id

    doc = setListChildTone(doc, parentId, c1, 'sage')
    expect(doc.items[0].children[1].tone).toBe('sage')

    doc = moveListChild(doc, parentId, c1, 1)
    expect(doc.items[0].children.map(c => c.id)).toEqual([c0, c2, c1])

    doc = reorderListChild(doc, parentId, c1, c0, true)
    expect(doc.items[0].children.map(c => c.id)).toEqual([c1, c0, c2])

    const dupChild = duplicateListChild(doc, parentId, c2)
    doc = dupChild.doc
    expect(doc.items[0].children).toHaveLength(4)

    for (const ch of doc.items[0].children.slice()) {
      doc = deleteListChild(doc, parentId, ch.id)
    }
    expect(doc.items[0].children).toHaveLength(0)

    const serialized = serializeListDocument(doc)
    expect(serialized).not.toContain('"expanded"')
    expect(serialized).not.toContain('"collapsed"')
  })

  it('从一级与二级条目的正文中提取笔记引用占位符', () => {
    let doc = createInitialListDocument()
    const pId = doc.items[0].id
    doc = updateListItemText(doc, pId, '参见 [[note_id=n10]]')
    const added = insertListChild(doc, pId, 0)
    doc = updateListChildText(added.doc, pId, added.createdId, '详见 [[note_id=n20|face=text]]')

    const refs = extractListFaceRefs(serializeListDocument(doc))
    expect(refs).toEqual([
      { noteId: 'n10' },
      { noteId: 'n20', faceId: 'text' },
    ])
  })
})
