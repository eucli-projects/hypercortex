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
  toggleListChildFold,
  toggleListItemExpand,
  updateListChildText,
  updateListItemText,
} from './listDocument'

describe('listDocument 纯数据模型与两级嵌套操作', () => {
  it('空串解析为默认单行列表，语义判等忽略纯空白与字段顺序差异', () => {
    const empty = parseListDocument('')
    expect(empty.version).toBe(1)
    expect(empty.items).toHaveLength(1)
    expect(empty.items[0].text).toBe('')
    expect(empty.items[0].tone).toBe('none')
    expect(empty.items[0].children).toEqual([])

    const rawA = serializeListDocument(createInitialListDocument())
    const rawB = JSON.stringify({ items: [{ children: [], expanded: false, id: 'other', text: '', tone: 'none' }], version: 1 }, null, 2)
    expect(areListContentsEquivalent(rawA, rawB)).toBe(true)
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

  it('严格两级嵌套：空母项展开自动生出第 1 条空白子项，支持子项增删排序改色标与多行折叠，删空自动收起母项', () => {
    let doc = createInitialListDocument()
    const parentId = doc.items[0].id

    // 首次展开空母项：自动创建第 1 条子项
    const expanded = toggleListItemExpand(doc, parentId, { autoCreateFirstChild: true })
    doc = expanded.doc
    expect(doc.items[0].expanded).toBe(true)
    expect(doc.items[0].children).toHaveLength(1)
    expect(expanded.createdChildId).toBe(doc.items[0].children[0].id)

    doc = updateListChildText(doc, parentId, doc.items[0].children[0].id, '子一\n第二行')
    const added = insertListChild(doc, parentId, 1)
    doc = updateListChildText(added.doc, parentId, added.createdId, '子二')
    expect(doc.items[0].children.map(c => c.text)).toEqual(['子一\n第二行', '子二'])

    // 子项改色标、折叠、移动、拖拽、复制
    const c1 = doc.items[0].children[0].id
    const c2 = doc.items[0].children[1].id
    doc = setListChildTone(doc, parentId, c1, 'sage')
    doc = toggleListChildFold(doc, parentId, c1)
    expect(doc.items[0].children[0].tone).toBe('sage')
    expect(doc.items[0].children[0].collapsed).toBe(true)

    doc = moveListChild(doc, parentId, c1, 1)
    expect(doc.items[0].children.map(c => c.id)).toEqual([c2, c1])
    doc = reorderListChild(doc, parentId, c1, c2, true)
    expect(doc.items[0].children.map(c => c.id)).toEqual([c1, c2])

    const dupChild = duplicateListChild(doc, parentId, c2)
    doc = dupChild.doc
    expect(doc.items[0].children).toHaveLength(3)

    // 删光全部子项后母项自动收起
    for (const ch of doc.items[0].children.slice()) {
      doc = deleteListChild(doc, parentId, ch.id)
    }
    expect(doc.items[0].children).toHaveLength(0)
    expect(doc.items[0].expanded).toBe(false)
  })

  it('从一级与二级条目的正文中提取笔记引用占位符', () => {
    let doc = createInitialListDocument()
    const pId = doc.items[0].id
    doc = updateListItemText(doc, pId, '参见 [[note_id=n10]]')
    const exp = toggleListItemExpand(doc, pId, { autoCreateFirstChild: true })
    doc = updateListChildText(exp.doc, pId, exp.createdChildId!, '详见 [[note_id=n20|face=text]]')

    const refs = extractListFaceRefs(serializeListDocument(doc))
    expect(refs).toEqual([
      { noteId: 'n10' },
      { noteId: 'n20', faceId: 'text' },
    ])
  })
})
