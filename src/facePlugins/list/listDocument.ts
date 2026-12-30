/**
 * 列表面（list）纯数据模型与两级嵌套不可变操作集合：
 * 与后端 backend-go/faceplugins/list/document.go 共享 v1 JSON 契约，
 * 严格约束最多两级嵌套（一级条目 + 二级子项）。
 */

export type ListTone = 'none' | 'clay' | 'sage' | 'butter'

export type ListToneOption = {
  id: ListTone
  label: string
  dot: string
}

export const LIST_TONE_OPTIONS: readonly ListToneOption[] = [
  { id: 'none', label: '原纸', dot: '#d1cfc5' },
  { id: 'clay', label: '陶土', dot: '#c96442' },
  { id: 'sage', label: '鼠尾草', dot: '#4e6343' },
  { id: 'butter', label: '暖黄', dot: '#b39134' },
]

export type ListChildItem = {
  id: string
  text: string
  tone: ListTone
  collapsed: boolean
}

export type ListItem = {
  id: string
  text: string
  tone: ListTone
  expanded: boolean
  children: ListChildItem[]
}

export type ListDocumentV1 = {
  version: 1
  items: ListItem[]
}

const VALID_TONES = new Set<ListTone>(['none', 'clay', 'sage', 'butter'])

let runtimeIdSeq = 1

function generateItemId(prefix: 'li' | 'lc'): string {
  const seq = runtimeIdSeq++
  const stamp = Date.now().toString(36)
  return `${prefix}_${stamp}_${seq}`
}

function normalizeTone(raw: unknown): ListTone {
  return typeof raw === 'string' && VALID_TONES.has(raw as ListTone) ? (raw as ListTone) : 'none'
}

function makeEmptyChild(overrides?: Partial<ListChildItem>): ListChildItem {
  return {
    id: generateItemId('lc'),
    text: '',
    tone: 'none',
    collapsed: false,
    ...overrides,
  }
}

function makeEmptyItem(overrides?: Partial<ListItem>): ListItem {
  return {
    id: generateItemId('li'),
    text: '',
    tone: 'none',
    expanded: false,
    children: [],
    ...overrides,
  }
}

/** 构造默认单行空白列表文档（与后端 newDocument 契约一致）。 */
export function createInitialListDocument(): ListDocumentV1 {
  return {
    version: 1,
    items: [
      {
        id: 'li_1',
        text: '',
        tone: 'none',
        expanded: false,
        children: [],
      },
    ],
  }
}

function normalizeChildItem(raw: unknown, fallbackIndex: number): ListChildItem {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      id: `lc_${fallbackIndex + 1}`,
      text: '',
      tone: 'none',
      collapsed: false,
    }
  }
  const rec = raw as Record<string, unknown>
  const id = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : `lc_${fallbackIndex + 1}`
  return {
    id,
    text: typeof rec.text === 'string' ? rec.text : '',
    tone: normalizeTone(rec.tone),
    collapsed: Boolean(rec.collapsed),
  }
}

function normalizeListItem(raw: unknown, fallbackIndex: number): ListItem {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      id: `li_${fallbackIndex + 1}`,
      text: '',
      tone: 'none',
      expanded: false,
      children: [],
    }
  }
  const rec = raw as Record<string, unknown>
  const id = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : `li_${fallbackIndex + 1}`
  const rawChildren = Array.isArray(rec.children) ? rec.children : []
  const seenChildIds = new Set<string>()
  const children = rawChildren.map((child, idx) => {
    const normalized = normalizeChildItem(child, idx)
    let uniqueId = normalized.id
    if (seenChildIds.has(uniqueId)) {
      uniqueId = `${uniqueId}_${idx + 1}`
    }
    seenChildIds.add(uniqueId)
    return uniqueId === normalized.id ? normalized : { ...normalized, id: uniqueId }
  })
  return {
    id,
    text: typeof rec.text === 'string' ? rec.text : '',
    tone: normalizeTone(rec.tone),
    expanded: Boolean(rec.expanded),
    children,
  }
}

/** 严格尝试解析 JSON 字符串为列表文档；非法内容返回 null。 */
export function tryParseListDocument(content: string): ListDocumentV1 | null {
  const trimmed = String(content || '').trim()
  if (!trimmed) return null
  try {
    const parsed = JSON.parse(trimmed)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    const rec = parsed as Record<string, unknown>
    if (!Array.isArray(rec.items)) return null
    const seenIds = new Set<string>()
    const items = rec.items.map((item, idx) => {
      const normalized = normalizeListItem(item, idx)
      let uniqueId = normalized.id
      if (seenIds.has(uniqueId)) {
        uniqueId = `${uniqueId}_${idx + 1}`
      }
      seenIds.add(uniqueId)
      return uniqueId === normalized.id ? normalized : { ...normalized, id: uniqueId }
    })
    return { version: 1, items }
  } catch {
    return null
  }
}

/** 解析列表面内容；空串或非结构内容回退为默认 1 行空白列表。 */
export function parseListDocument(content: string): ListDocumentV1 {
  return tryParseListDocument(content) ?? createInitialListDocument()
}

/** 将列表文档序列化为稳定紧凑 JSON 字符串。 */
export function serializeListDocument(doc: ListDocumentV1): string {
  const payload: ListDocumentV1 = {
    version: 1,
    items: doc.items.map(item => ({
      id: item.id,
      text: item.text,
      tone: normalizeTone(item.tone),
      expanded: Boolean(item.expanded),
      children: item.children.map(child => ({
        id: child.id,
        text: child.text,
        tone: normalizeTone(child.tone),
        collapsed: Boolean(child.collapsed),
      })),
    })),
  }
  return JSON.stringify(payload)
}

function canonicalizeForEquality(doc: ListDocumentV1): string {
  return JSON.stringify({
    version: 1,
    items: doc.items.map(item => ({
      text: item.text,
      tone: normalizeTone(item.tone),
      expanded: Boolean(item.expanded),
      children: item.children.map(child => ({
        text: child.text,
        tone: normalizeTone(child.tone),
        collapsed: Boolean(child.collapsed),
      })),
    })),
  })
}

/**
 * 业务语义判等：忽略 JSON 缩进空白、键顺序与运行态自动生成 id 差异，
 * 用于驱动面脏状态判断，避免无实质改动误亮未保存圆点。
 */
export function areListContentsEquivalent(left: string, right: string): boolean {
  if (left === right) return true
  const leftTrimmed = String(left || '').trim()
  const rightTrimmed = String(right || '').trim()
  const parsedLeft = leftTrimmed ? tryParseListDocument(leftTrimmed) : createInitialListDocument()
  const parsedRight = rightTrimmed ? tryParseListDocument(rightTrimmed) : createInitialListDocument()
  if (!parsedLeft || !parsedRight) return false
  return canonicalizeForEquality(parsedLeft) === canonicalizeForEquality(parsedRight)
}

/** 遍历一级条目与二级子项的全部文本（供引用提取与纯文本摘要复用）。 */
export function walkListTexts(doc: ListDocumentV1, visit: (text: string) => void): void {
  for (const item of doc.items) {
    visit(item.text)
    for (const child of item.children) {
      visit(child.text)
    }
  }
}

/* ==================== 一级条目不可变操作 ==================== */

export function insertListItem(doc: ListDocumentV1, index: number): { doc: ListDocumentV1; createdId: string } {
  const created = makeEmptyItem()
  const clamped = Math.max(0, Math.min(doc.items.length, index))
  const nextItems = doc.items.slice()
  nextItems.splice(clamped, 0, created)
  return { doc: { version: 1, items: nextItems }, createdId: created.id }
}

export function deleteListItem(doc: ListDocumentV1, rowId: string): ListDocumentV1 {
  const nextItems = doc.items.filter(item => item.id !== rowId)
  if (nextItems.length === doc.items.length) return doc
  return { version: 1, items: nextItems }
}

export function moveListItem(doc: ListDocumentV1, rowId: string, delta: number): ListDocumentV1 {
  const idx = doc.items.findIndex(item => item.id === rowId)
  const target = idx + delta
  if (idx < 0 || target < 0 || target >= doc.items.length || idx === target) return doc
  const nextItems = doc.items.slice()
  const [moved] = nextItems.splice(idx, 1)
  nextItems.splice(target, 0, moved)
  return { version: 1, items: nextItems }
}

export function reorderListItem(
  doc: ListDocumentV1,
  fromId: string,
  targetId: string,
  placeBefore: boolean,
): ListDocumentV1 {
  if (fromId === targetId) return doc
  const fromIdx = doc.items.findIndex(item => item.id === fromId)
  if (fromIdx < 0 || !doc.items.some(item => item.id === targetId)) return doc
  const nextItems = doc.items.slice()
  const [moved] = nextItems.splice(fromIdx, 1)
  const adjustedTarget = nextItems.findIndex(item => item.id === targetId)
  if (adjustedTarget < 0) return doc
  nextItems.splice(placeBefore ? adjustedTarget : adjustedTarget + 1, 0, moved)
  return { version: 1, items: nextItems }
}

export function duplicateListItem(doc: ListDocumentV1, rowId: string): { doc: ListDocumentV1; createdId: string } {
  const idx = doc.items.findIndex(item => item.id === rowId)
  if (idx < 0) return { doc, createdId: '' }
  const src = doc.items[idx]
  const copy: ListItem = {
    ...src,
    id: generateItemId('li'),
    children: src.children.map(child => ({ ...child, id: generateItemId('lc') })),
  }
  const nextItems = doc.items.slice()
  nextItems.splice(idx + 1, 0, copy)
  return { doc: { version: 1, items: nextItems }, createdId: copy.id }
}

export function setListItemTone(doc: ListDocumentV1, rowId: string, tone: ListTone): ListDocumentV1 {
  const normalized = normalizeTone(tone)
  let changed = false
  const nextItems = doc.items.map(item => {
    if (item.id !== rowId || item.tone === normalized) return item
    changed = true
    return { ...item, tone: normalized }
  })
  return changed ? { version: 1, items: nextItems } : doc
}

export function updateListItemText(doc: ListDocumentV1, rowId: string, text: string): ListDocumentV1 {
  let changed = false
  const nextItems = doc.items.map(item => {
    if (item.id !== rowId || item.text === text) return item
    changed = true
    return { ...item, text }
  })
  return changed ? { version: 1, items: nextItems } : doc
}

export function toggleListItemExpand(
  doc: ListDocumentV1,
  rowId: string,
  opts?: { autoCreateFirstChild?: boolean },
): { doc: ListDocumentV1; createdChildId: string | null } {
  let createdChildId: string | null = null
  let changed = false
  const nextItems = doc.items.map(item => {
    if (item.id !== rowId) return item
    changed = true
    if (item.expanded) {
      return { ...item, expanded: false }
    }
    if (opts?.autoCreateFirstChild && item.children.length === 0) {
      const firstChild = makeEmptyChild()
      createdChildId = firstChild.id
      return { ...item, expanded: true, children: [firstChild] }
    }
    return { ...item, expanded: true }
  })
  return { doc: changed ? { version: 1, items: nextItems } : doc, createdChildId }
}

/* ==================== 二级子项不可变操作 ==================== */

function mapParentItem(doc: ListDocumentV1, parentId: string, updater: (item: ListItem) => ListItem): ListDocumentV1 {
  let changed = false
  const nextItems = doc.items.map(item => {
    if (item.id !== parentId) return item
    const next = updater(item)
    if (next !== item) changed = true
    return next
  })
  return changed ? { version: 1, items: nextItems } : doc
}

export function insertListChild(
  doc: ListDocumentV1,
  parentId: string,
  index: number,
): { doc: ListDocumentV1; createdId: string } {
  const created = makeEmptyChild()
  const nextDoc = mapParentItem(doc, parentId, item => {
    const clamped = Math.max(0, Math.min(item.children.length, index))
    const nextChildren = item.children.slice()
    nextChildren.splice(clamped, 0, created)
    return { ...item, expanded: true, children: nextChildren }
  })
  return { doc: nextDoc, createdId: nextDoc === doc ? '' : created.id }
}

export function deleteListChild(doc: ListDocumentV1, parentId: string, childId: string): ListDocumentV1 {
  return mapParentItem(doc, parentId, item => {
    const nextChildren = item.children.filter(child => child.id !== childId)
    if (nextChildren.length === item.children.length) return item
    return {
      ...item,
      expanded: nextChildren.length === 0 ? false : item.expanded,
      children: nextChildren,
    }
  })
}

export function moveListChild(doc: ListDocumentV1, parentId: string, childId: string, delta: number): ListDocumentV1 {
  return mapParentItem(doc, parentId, item => {
    const idx = item.children.findIndex(child => child.id === childId)
    const target = idx + delta
    if (idx < 0 || target < 0 || target >= item.children.length || idx === target) return item
    const nextChildren = item.children.slice()
    const [moved] = nextChildren.splice(idx, 1)
    nextChildren.splice(target, 0, moved)
    return { ...item, children: nextChildren }
  })
}

export function reorderListChild(
  doc: ListDocumentV1,
  parentId: string,
  fromChildId: string,
  targetChildId: string,
  placeBefore: boolean,
): ListDocumentV1 {
  if (fromChildId === targetChildId) return doc
  return mapParentItem(doc, parentId, item => {
    const fromIdx = item.children.findIndex(child => child.id === fromChildId)
    if (fromIdx < 0 || !item.children.some(child => child.id === targetChildId)) return item
    const nextChildren = item.children.slice()
    const [moved] = nextChildren.splice(fromIdx, 1)
    const adjustedTarget = nextChildren.findIndex(child => child.id === targetChildId)
    if (adjustedTarget < 0) return item
    nextChildren.splice(placeBefore ? adjustedTarget : adjustedTarget + 1, 0, moved)
    return { ...item, children: nextChildren }
  })
}

export function duplicateListChild(
  doc: ListDocumentV1,
  parentId: string,
  childId: string,
): { doc: ListDocumentV1; createdId: string } {
  let createdId = ''
  const nextDoc = mapParentItem(doc, parentId, item => {
    const idx = item.children.findIndex(child => child.id === childId)
    if (idx < 0) return item
    const copy: ListChildItem = { ...item.children[idx], id: generateItemId('lc') }
    createdId = copy.id
    const nextChildren = item.children.slice()
    nextChildren.splice(idx + 1, 0, copy)
    return { ...item, children: nextChildren }
  })
  return { doc: nextDoc, createdId }
}

export function setListChildTone(
  doc: ListDocumentV1,
  parentId: string,
  childId: string,
  tone: ListTone,
): ListDocumentV1 {
  const normalized = normalizeTone(tone)
  return mapParentItem(doc, parentId, item => {
    let changed = false
    const nextChildren = item.children.map(child => {
      if (child.id !== childId || child.tone === normalized) return child
      changed = true
      return { ...child, tone: normalized }
    })
    return changed ? { ...item, children: nextChildren } : item
  })
}

export function toggleListChildFold(doc: ListDocumentV1, parentId: string, childId: string): ListDocumentV1 {
  return mapParentItem(doc, parentId, item => {
    let changed = false
    const nextChildren = item.children.map(child => {
      if (child.id !== childId) return child
      changed = true
      return { ...child, collapsed: !child.collapsed }
    })
    return changed ? { ...item, children: nextChildren } : item
  })
}

export function updateListChildText(
  doc: ListDocumentV1,
  parentId: string,
  childId: string,
  text: string,
): ListDocumentV1 {
  return mapParentItem(doc, parentId, item => {
    let changed = false
    const nextChildren = item.children.map(child => {
      if (child.id !== childId || child.text === text) return child
      changed = true
      return { ...child, text }
    })
    return changed ? { ...item, children: nextChildren } : item
  })
}
