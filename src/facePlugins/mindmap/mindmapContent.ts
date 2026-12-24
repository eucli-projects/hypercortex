import { extractRefsFromText, type NoteRef } from '../../noteRefs'

/** 导图节点：与前端导图库数据格式对齐（{data:{text},children:[]}）。 */
export type MindmapNode = {
  data?: { text?: string; [key: string]: unknown }
  children?: MindmapNode[]
  [key: string]: unknown
}

/** 严格解析面内容为导图数据；非法内容返回 null。 */
export function tryParseMindmap(content: string): MindmapNode | null {
  try {
    const parsed = JSON.parse(String(content || ''))
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as MindmapNode
  } catch {
    return null
  }
  return null
}

/** 单个根节点的空导图。 */
export function emptyMindmap(): MindmapNode {
  return { data: { text: '中心主题' }, children: [] }
}

/** 解析面内容为可渲染的导图数据；非法内容回退为单个根节点。 */
export function parseMindmapForRender(content: string): MindmapNode {
  return tryParseMindmap(content) ?? emptyMindmap()
}

/** 序列化导图数据为面内容字符串。 */
export function serializeMindmap(data: unknown): string {
  return JSON.stringify(data)
}

function canonicalizePlainValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalizePlainValue)
  if (!value || typeof value !== 'object') return value
  const record = value as Record<string, unknown>
  const out: Record<string, unknown> = {}
  for (const key of Object.keys(record).sort()) {
    const v = record[key]
    if (v !== undefined) out[key] = canonicalizePlainValue(v)
  }
  return out
}

function canonicalizeGeneralization(value: unknown): unknown {
  const stripItem = (item: unknown): unknown => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return canonicalizePlainValue(item)
    const record = item as Record<string, unknown>
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(record).sort()) {
      if (key === 'uid' || key === 'isActive') continue
      const v = record[key]
      if (v !== undefined) out[key] = canonicalizePlainValue(v)
    }
    return out
  }
  if (Array.isArray(value)) return value.map(stripItem)
  return stripItem(value)
}

/**
 * 归一化导图节点以做语义等价比较：
 * 剥离导图引擎与布局插件在加载/渲染时自动补全的运行态字段
 * （smmVersion、uid、isActive、默认 expand=true、一级节点默认左右分支 dir），
 * 保留全部业务内容与显式状态（如 expand=false 折叠态、非默认分支方向、样式、概要文本与子节点树）。
 */
function canonicalizeMindmapNode(node: MindmapNode, defaultDir?: 'left' | 'right', isRoot = true): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  const rawData = node.data && typeof node.data === 'object' && !Array.isArray(node.data) ? node.data : {}
  const dataOut: Record<string, unknown> = {}
  for (const key of Object.keys(rawData).sort()) {
    if (key === 'uid' || key === 'isActive') continue
    const value = rawData[key]
    if (value === undefined) continue
    if (key === 'expand' && value === true) continue
    if (key === 'dir' && defaultDir && value === defaultDir) continue
    if (key === 'generalization') {
      dataOut[key] = canonicalizeGeneralization(value)
      continue
    }
    dataOut[key] = canonicalizePlainValue(value)
  }
  out.data = dataOut
  const children = Array.isArray(node.children) ? node.children : []
  const rightCount = Math.ceil(children.length / 2)
  out.children = children.map((child, index) => {
    if (!child || typeof child !== 'object') return canonicalizePlainValue(child)
    const childDefaultDir = isRoot ? (index < rightCount ? 'right' : 'left') : undefined
    return canonicalizeMindmapNode(child, childDefaultDir, false)
  })

  for (const key of Object.keys(node).sort()) {
    if (key === 'data' || key === 'children' || key === 'smmVersion' || key.startsWith('_')) continue
    const value = node[key]
    if (value !== undefined) out[key] = canonicalizePlainValue(value)
  }
  return out
}

/** 判断两棵导图数据树在业务语义上是否等价（忽略引擎运行态补全字段与键序差异）。 */
export function areMindmapDataEquivalent(left: MindmapNode, right: MindmapNode): boolean {
  return JSON.stringify(canonicalizeMindmapNode(left)) === JSON.stringify(canonicalizeMindmapNode(right))
}

/** 判断两份导图面序列化字符串在业务语义上是否等价；非法 JSON 退回原串精确比对。 */
export function areMindmapContentsEquivalent(left: string, right: string): boolean {
  if (left === right) return true
  const parsedLeft = tryParseMindmap(left)
  const parsedRight = tryParseMindmap(right)
  if (!parsedLeft || !parsedRight) return false
  return areMindmapDataEquivalent(parsedLeft, parsedRight)
}

/** 先根深度遍历导图节点文本。 */
export function walkMindmapTexts(node: MindmapNode | null | undefined, visit: (text: string) => void): void {
  if (!node || typeof node !== 'object') return
  const text = node.data?.text
  if (typeof text === 'string') visit(text)
  for (const child of node.children ?? []) walkMindmapTexts(child, visit)
}

/** 从导图内容提取系统引用（以节点文本为源）。 */
export function extractMindmapRefs(content: string): NoteRef[] {
  const root = tryParseMindmap(content)
  if (!root) return []
  const byKey = new Map<string, NoteRef>()
  walkMindmapTexts(root, text => {
    for (const ref of extractRefsFromText(text)) {
      byKey.set(`${ref.noteId}\u0000${ref.faceId || ''}`, ref)
    }
  })
  return Array.from(byKey.values())
}
