import { buildAssetMarkerBlock } from '../../assetMarker'
import type { ClipboardGateway } from '../../gateway/types'
import type { HyperCortexNoteResourceRef } from '../../noteSchema'
import { filesFromClipboardData } from '../../services/pastedAssetUpload'
import { isEditableTarget } from '../../shortcuts'
import type { SimpleMindMapNode } from 'simple-mind-map'
import type { MindMap } from './mindmapEngine'
import { appendAssetMarkersToNodeText } from './mindmapPasteUpload'

/** 思维导图剪贴板子树结构（与 simple-mind-map 节点树结构一致）。 */
export type MindmapCopiedSubtree = {
  data: Record<string, unknown>
  children: MindmapCopiedSubtree[]
}

export type MindmapClipboardEntry = {
  nodes: MindmapCopiedSubtree[]
  plainText: string
}

export type MindmapPastePayload =
  | { kind: 'subtrees'; nodes: MindmapCopiedSubtree[] }
  | { kind: 'textLines'; lines: string[] }

export type MindmapClipboardController = {
  copy: () => void
  cut: () => void
  pasteFromMenu: (target?: SimpleMindMapNode | null) => Promise<void>
  detach: () => void
}

export type AttachMindmapClipboardOptions = {
  isActive: () => boolean
  clipboard?: ClipboardGateway
  onUploadFiles?: (files: File[]) => Promise<HyperCortexNoteResourceRef[]>
  onResourcesAdded?: (resources: HyperCortexNoteResourceRef[]) => void
  onToast?: (message: string) => Promise<void> | void
  resolvePasteTarget: () => SimpleMindMapNode | null
}

// 应用级跨笔记导图剪贴板缓存：使不同笔记的思维导图面之间也能无弹窗直接复制粘贴完整分支。
let sharedMindmapClipboard: MindmapClipboardEntry | null = null

/** 清空应用级导图剪贴板缓存（供测试隔离使用）。 */
export function clearSharedMindmapClipboard(): void {
  sharedMindmapClipboard = null
}

function normalizeNewlines(value: string): string {
  return value.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
}

function stripNodeHtmlToText(raw: unknown): string {
  const str = String(raw ?? '')
  if (!str) return ''
  return str.replace(/<[^>]+>/g, '').trim()
}

function isCopiedSubtree(value: unknown): value is MindmapCopiedSubtree {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  return typeof record.data === 'object' && record.data !== null
}

function normalizeCopiedSubtreeList(raw: unknown): MindmapCopiedSubtree[] {
  if (!raw) return []
  const list = Array.isArray(raw) ? raw : [raw]
  return list.filter(isCopiedSubtree)
}

function clonePlainValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(clonePlainValue)
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = clonePlainValue(v)
    }
    return out
  }
  return value
}

/** 深拷贝子树列表并剥离所有层级 uid，确保重复粘贴与跨笔记粘贴不会撞 ID 或污染缓存。 */
export function cloneSubtreesForPaste(nodes: readonly MindmapCopiedSubtree[]): MindmapCopiedSubtree[] {
  return nodes.map(node => {
    const nextData = clonePlainValue(node.data) as Record<string, unknown>
    delete nextData.uid
    const rawChildren = Array.isArray(node.children) ? node.children.filter(isCopiedSubtree) : []
    return {
      data: nextData,
      children: cloneSubtreesForPaste(rawChildren),
    }
  })
}

/** 将导图子树序列化为带缩进的可读纯文本（复制到外部应用时直接可读，同时作为系统剪贴板同步指纹）。 */
export function serializeMindmapSubtreesToText(nodes: readonly MindmapCopiedSubtree[]): string {
  const lines: string[] = []
  const walk = (list: readonly MindmapCopiedSubtree[], depth: number) => {
    for (const node of list) {
      const label = stripNodeHtmlToText(node.data?.text)
      if (label) {
        lines.push(`${'  '.repeat(depth)}${label}`)
      }
      if (Array.isArray(node.children) && node.children.length > 0) {
        walk(node.children, depth + 1)
      }
    }
  }
  walk(nodes, 0)
  return lines.join('\n')
}

function tryParseSmmClipboardData(text: string): MindmapCopiedSubtree[] | null {
  const trimmed = text.trim()
  if (!trimmed.startsWith('{')) return null
  try {
    const parsed = JSON.parse(trimmed) as { simpleMindMap?: unknown; data?: unknown } | null
    if (!parsed || parsed.simpleMindMap !== true) return null
    const list = normalizeCopiedSubtreeList(parsed.data)
    return list.length > 0 ? cloneSubtreesForPaste(list) : null
  } catch {
    return null
  }
}

/**
 * 统一粘贴载荷判定：
 * 1. 若剪贴板文本与刚复制的导图分支一致（或为空/无系统读取权限），优先粘贴完整分支子树；
 * 2. 若系统剪贴板已有新的外部文本（含跨窗口 SMM JSON 或普通多行文本），按外部内容粘贴；
 * 3. 均为空时返回 null。
 */
export function resolveMindmapPastePayload(input: {
  clipboardText: string | null
  buffered: MindmapClipboardEntry | null
  localBeingCopyData: unknown
}): MindmapPastePayload | null {
  const { clipboardText, buffered, localBeingCopyData } = input
  const normalizedClip = clipboardText === null ? null : normalizeNewlines(clipboardText)
  const fallbackSubtrees =
    buffered && buffered.nodes.length > 0
      ? buffered.nodes
      : normalizeCopiedSubtreeList(localBeingCopyData)

  if (normalizedClip === null || normalizedClip.trim().length === 0) {
    return fallbackSubtrees.length > 0 ? { kind: 'subtrees', nodes: cloneSubtreesForPaste(fallbackSubtrees) } : null
  }

  if (buffered && buffered.nodes.length > 0 && normalizedClip === normalizeNewlines(buffered.plainText)) {
    return { kind: 'subtrees', nodes: cloneSubtreesForPaste(buffered.nodes) }
  }

  const smmSubtrees = tryParseSmmClipboardData(normalizedClip)
  if (smmSubtrees && smmSubtrees.length > 0) {
    return { kind: 'subtrees', nodes: smmSubtrees }
  }

  const lines = normalizedClip
    .split('\n')
    .map(line => line.trimEnd())
    .filter(line => line.trim().length > 0)
  if (lines.length === 0) return null
  return { kind: 'textLines', lines }
}

function isMindmapInlineEditTarget(target: EventTarget | null, editNodeClassList: readonly string[] | undefined): boolean {
  if (!(target instanceof Element) || !editNodeClassList?.length) return false
  return editNodeClassList.some(cls => target.classList.contains(cls))
}

function hasVisibleBlockingOverlay(): boolean {
  if (typeof document === 'undefined') return false
  const overlays = document.querySelectorAll('[role="dialog"], [role="alertdialog"], [role="menu"]')
  for (const overlay of Array.from(overlays)) {
    if (overlay.closest('[aria-hidden="true"], [hidden], .MuiModal-hidden')) continue
    if (overlay instanceof HTMLElement && (overlay.style.display === 'none' || overlay.style.visibility === 'hidden')) continue
    return true
  }
  return false
}

function applyPastePayload(mind: MindMap, payload: MindmapPastePayload, targetNodes: SimpleMindMapNode[]): void {
  if (payload.kind === 'subtrees') {
    mind.execCommand('INSERT_MULTI_CHILD_NODE', targetNodes, payload.nodes)
    return
  }
  if (payload.lines.length === 1) {
    mind.execCommand('INSERT_CHILD_NODE', false, targetNodes, { text: payload.lines[0] })
    return
  }
  mind.execCommand(
    'INSERT_MULTI_CHILD_NODE',
    targetNodes,
    payload.lines.map(text => ({ data: { text }, children: [] })),
  )
}

/**
 * 接管导图编辑态的复制、剪切与粘贴（彻底消除 simple-mind-map 触发的 WebView2 剪贴板权限弹窗）：
 * - 移除库内置 Control+v，Ctrl+V 统一由标准 paste 事件承载（零弹窗、同步读取 clipboardData）；
 * - 右键菜单「粘贴节点」通过桌面端原生 clipboard.readText 或应用级子树缓存完成；
 * - 复制/剪切同步维护应用级子树缓存与系统剪贴板可读文本，实现同导图、跨笔记及跨应用无缝协作。
 */
export function attachMindmapClipboard(mind: MindMap, opts: AttachMindmapClipboardOptions): MindmapClipboardController {
  let disposed = false

  const syncCopiedNodesToClipboard = () => {
    const copied = normalizeCopiedSubtreeList(mind.renderer?.beingCopyData)
    if (copied.length === 0) return
    const nodes = cloneSubtreesForPaste(copied)
    const plainText = serializeMindmapSubtreesToText(nodes)
    sharedMindmapClipboard = { nodes, plainText }
    if (plainText && opts.clipboard?.writeText) {
      void opts.clipboard.writeText(plainText).catch(() => {
        /* 剪贴板写入受限时保留内存子树缓存，不打断导图内复制粘贴 */
      })
    }
  }

  const copy = () => {
    mind.renderer?.copy?.()
    syncCopiedNodesToClipboard()
  }

  const cut = () => {
    mind.renderer?.cut?.()
    syncCopiedNodesToClipboard()
  }

  const pasteFromMenu = async (target?: SimpleMindMapNode | null) => {
    let clipboardText: string | null = null
    if (opts.clipboard?.readText) {
      try {
        clipboardText = await opts.clipboard.readText()
      } catch {
        clipboardText = null
      }
    }
    if (disposed) return
    const payload = resolveMindmapPastePayload({
      clipboardText,
      buffered: sharedMindmapClipboard,
      localBeingCopyData: mind.renderer?.beingCopyData,
    })
    if (!payload) return
    applyPastePayload(mind, payload, target ? [target] : [])
  }

  const handlePaste = (event: ClipboardEvent) => {
    if (disposed || !opts.isActive() || hasVisibleBlockingOverlay()) return

    const inMindmapTextEdit = isMindmapInlineEditTarget(event.target, mind.editNodeClassList)
    if (isEditableTarget(event.target) && !inMindmapTextEdit) return

    const files = filesFromClipboardData(event.clipboardData)
    if (files.length > 0 && opts.onUploadFiles) {
      event.preventDefault()
      event.stopPropagation()
      const target = opts.resolvePasteTarget()
      if (!target) return
      void opts
        .onUploadFiles(files)
        .then(uploaded => {
          if (disposed || !uploaded?.length) return
          opts.onResourcesAdded?.(uploaded)
          const markerBlock = buildAssetMarkerBlock(uploaded)
          if (!markerBlock) return
          const existingText = String(target.getData('text') ?? '')
          mind.execCommand('SET_NODE_TEXT', target, appendAssetMarkersToNodeText(existingText, markerBlock))
        })
        .catch(err => {
          void opts.onToast?.(`粘贴附件上传失败：${String(err?.message || err || '未知错误')}`)
        })
      return
    }

    // 节点行内文本编辑中粘贴纯文本：交给浏览器原生编辑框，不误建子节点。
    if (inMindmapTextEdit || mind.renderer?.textEdit?.isShowTextEdit?.()) return

    const pastedText = String(event.clipboardData?.getData?.('text/plain') ?? '')
    const payload = resolveMindmapPastePayload({
      clipboardText: pastedText,
      buffered: sharedMindmapClipboard,
      localBeingCopyData: mind.renderer?.beingCopyData,
    })
    if (!payload) return
    event.preventDefault()
    event.stopPropagation()
    applyPastePayload(mind, payload, [])
  }

  // 移除导图库自带 Control+c / Control+x / Control+v，统一走零弹窗通道。
  mind.keyCommand?.removeShortcut?.('Control+v')
  mind.keyCommand?.removeShortcut?.('Control+c')
  mind.keyCommand?.removeShortcut?.('Control+x')
  mind.keyCommand?.addShortcut?.('Control+c', copy)
  mind.keyCommand?.addShortcut?.('Control+x', cut)
  window.addEventListener('paste', handlePaste, true)

  return {
    copy,
    cut,
    pasteFromMenu,
    detach: () => {
      disposed = true
      window.removeEventListener('paste', handlePaste, true)
    },
  }
}
