import { ASSET_MARKER_PATTERN, parseAssetMarkerBody, type ParsedAssetMarker } from '../../assetMarker'
import { parseNotePlaceholderBody } from '../../notePlaceholder'
import type { HyperCortexColorPreset } from '../../ui/colorPresetTypes'
import { computeMindmapImageSize, inferMindmapAssetKind, type MindmapAssetEntry } from './mindmapNodeAssets'
import type { MindmapSkinDefinition } from './mindmapSkins'
import { buildMindmapSurfacePalette, isPerceivedLightColor, type MindmapSurfacePalette } from './mindmapTheme'

const TOKEN_PATTERN = /(\[\[[^\]\n]+?\]\]|\{\{asset:[^}\n]+?\}\})/g
const HAS_TOKEN_PATTERN = /\[\[[^\]\n]+?\]\]|\{\{asset:[^}\n]+?\}\}/

export type MindmapNodeContentOptions = {
  theme?: string
  colorPreset?: HyperCortexColorPreset
  customSkins?: readonly MindmapSkinDefinition[]
  interactiveMode?: 'read' | 'edit'
  textColor?: string
  resolveAsset?: (ref: string, parsed: ParsedAssetMarker) => MindmapAssetEntry
}

/** 节点文本是否含系统引用或附件占位符。 */
export function nodeTextHasRef(text: string): boolean {
  return HAS_TOKEN_PATTERN.test(String(text || ''))
}

function createChipElement(text: string, dark: boolean, palette: MindmapSurfacePalette, variant: 'normal' | 'error' = 'normal'): HTMLElement {
  const chip = document.createElement('span')
  chip.textContent = text
  chip.style.display = 'inline-flex'
  chip.style.alignItems = 'center'
  chip.style.padding = '2px 8px'
  chip.style.margin = '2px 2px'
  chip.style.borderRadius = '6px'
  chip.style.fontSize = '12px'
  chip.style.lineHeight = '1.4'
  if (variant === 'error') {
    chip.style.background = dark ? 'rgba(239,68,68,.2)' : 'rgba(239,68,68,.1)'
    chip.style.color = dark ? '#fca5a5' : '#b91c1c'
  } else {
    chip.style.background = palette.chipBg
    chip.style.color = palette.chipColor
  }
  return chip
}

function createAssetElement(
  parsed: ParsedAssetMarker,
  entry: MindmapAssetEntry,
  dark: boolean,
  isEditMode: boolean,
  palette: MindmapSurfacePalette,
): HTMLElement {
  const label = parsed.nameIsDefault ? entry.displayName : parsed.displayName
  if (entry.status === 'loading') {
    return createChipElement(`📎 ${label}（加载中…）`, dark, palette)
  }
  if (entry.status === 'error') {
    return createChipElement(`⚠️ ${label}（加载失败）`, dark, palette, 'error')
  }
  if (entry.kind === 'image' && entry.blobUrl) {
    const wrap = document.createElement('div')
    wrap.style.marginTop = '4px'
    const size = computeMindmapImageSize(parsed.width, entry.naturalWidth, entry.naturalHeight)
    const img = document.createElement('img')
    img.setAttribute('data-mindmap-asset-image', '1')
    img.setAttribute('src', entry.blobUrl)
    img.setAttribute('alt', label)
    img.setAttribute('width', String(size.width))
    img.setAttribute('height', String(size.height))
    img.draggable = false
    img.style.display = 'block'
    img.style.width = `${size.width}px`
    img.style.height = `${size.height}px`
    img.style.objectFit = 'contain'
    img.style.borderRadius = '6px'
    img.style.userSelect = 'none'
    img.style.cursor = isEditMode ? 'default' : 'zoom-in'
    if (isEditMode) img.title = '按住 Ctrl 点击放大预览 · 双击编辑节点'
    wrap.appendChild(img)
    return wrap
  }
  if (entry.kind === 'video' && entry.blobUrl) {
    if (isEditMode) {
      const card = document.createElement('div')
      card.setAttribute('data-mindmap-asset-video', entry.blobUrl)
      card.setAttribute('data-mindmap-asset-title', label)
      card.title = '双击编辑节点 · 点击右侧按钮或按住 Ctrl 点击播放'
      card.style.display = 'inline-flex'
      card.style.alignItems = 'center'
      card.style.gap = '6px'
      card.style.marginTop = '4px'
      card.style.padding = '3px 6px 3px 10px'
      card.style.borderRadius = '8px'
      card.style.fontSize = '12px'
      card.style.fontWeight = '600'
      card.style.background = palette.chipAccentBg
      card.style.color = palette.chipAccentColor

      const nameSpan = document.createElement('span')
      nameSpan.textContent = `🎬 ${label}`
      const playBtn = document.createElement('button')
      playBtn.type = 'button'
      playBtn.tabIndex = -1
      playBtn.setAttribute('data-mindmap-asset-video-play', '1')
      playBtn.title = '播放视频'
      playBtn.textContent = '▶'
      playBtn.style.display = 'inline-flex'
      playBtn.style.alignItems = 'center'
      playBtn.style.justifyContent = 'center'
      playBtn.style.width = '22px'
      playBtn.style.height = '22px'
      playBtn.style.padding = '0'
      playBtn.style.border = 'none'
      playBtn.style.borderRadius = '6px'
      playBtn.style.fontSize = '11px'
      playBtn.style.cursor = 'pointer'
      playBtn.style.background = palette.chipAccentStrongBg
      playBtn.style.color = palette.chipAccentStrongColor

      card.append(nameSpan, playBtn)
      return card
    }
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.setAttribute('data-mindmap-asset-video', entry.blobUrl)
    btn.setAttribute('data-mindmap-asset-title', label)
    btn.textContent = `🎬 ${label} · 点击播放`
    btn.style.display = 'inline-flex'
    btn.style.alignItems = 'center'
    btn.style.gap = '4px'
    btn.style.marginTop = '4px'
    btn.style.padding = '4px 10px'
    btn.style.border = 'none'
    btn.style.borderRadius = '8px'
    btn.style.fontSize = '12px'
    btn.style.fontWeight = '600'
    btn.style.cursor = 'pointer'
    btn.style.background = palette.chipAccentBg
    btn.style.color = palette.chipAccentColor
    return btn
  }
  if (entry.kind === 'audio' && entry.blobUrl) {
    const wrap = document.createElement('div')
    wrap.style.display = 'flex'
    wrap.style.flexDirection = 'column'
    wrap.style.gap = '2px'
    wrap.style.marginTop = '4px'
    const title = document.createElement('span')
    title.textContent = `🎵 ${label}`
    title.style.fontSize = '11px'
    title.style.color = palette.nodeMutedColor
    const audio = document.createElement('audio')
    audio.setAttribute('data-mindmap-asset-audio', '1')
    audio.setAttribute('src', entry.blobUrl)
    audio.controls = true
    audio.preload = 'metadata'
    audio.style.width = '220px'
    audio.style.height = '32px'
    wrap.appendChild(title)
    wrap.appendChild(audio)
    return wrap
  }
  return createChipElement(`📄 ${label}`, dark, palette)
}

/**
 * 为含笔记引用或附件占位符的节点构建自定义 HTML 内容（阅读态与编辑态非编辑中节点共用）：
 * - [[note_id=...]] 渲染为链接（优先自定义 title，其次实时标题，适配明暗主题、颜色预设与根节点配色）；
 * - {{asset:...}} 按附件类型渲染为图片（禁用原生拖拽避免干扰节点拖移）、视频卡片、音频控件或文档徽标；
 * 无特殊占位符时返回 null，交由导图库走内置文本渲染。
 */
export function buildMindmapNodeContent(
  text: string,
  resolveTitle: (noteId: string) => string,
  options?: MindmapNodeContentOptions,
): HTMLElement | null {
  const source = String(text || '')
  if (!nodeTextHasRef(source)) return null
  const basePalette = buildMindmapSurfacePalette(options?.theme || 'default', options?.colorPreset, options?.customSkins)
  const isEditMode = options?.interactiveMode === 'edit'
  const useLightPalette = basePalette.dark || isPerceivedLightColor(options?.textColor)
  const palette = useLightPalette && !basePalette.dark
    ? buildMindmapSurfacePalette('dark', options?.colorPreset)
    : basePalette
  const linkColor = useLightPalette ? palette.linkOnDarkColor : palette.linkColor
  const container = document.createElement('div')
  container.style.whiteSpace = 'pre-wrap'
  container.style.boxSizing = 'border-box'
  container.style.padding = '8px 12px'
  container.style.maxWidth = '380px'
  container.style.color = options?.textColor || palette.nodeTextColor
  container.style.fontSize = '14px'
  container.style.lineHeight = '1.45'

  let lastIndex = 0
  for (const match of source.matchAll(TOKEN_PATTERN)) {
    const token = match[0]
    const start = match.index ?? 0
    if (start > lastIndex) container.appendChild(document.createTextNode(source.slice(lastIndex, start)))

    if (token.startsWith('[[')) {
      const parsed = parseNotePlaceholderBody(token.slice(2, -2))
      const noteId = String(parsed?.noteId || '').trim()
      if (noteId) {
        const anchor = document.createElement('a')
        anchor.draggable = false
        anchor.setAttribute('data-mindmap-ref-note', noteId)
        const faceId = String(parsed?.face || '').trim()
        if (faceId) anchor.setAttribute('data-mindmap-ref-face', faceId)
        const customTitle = String(parsed?.title || '').trim()
        anchor.textContent = customTitle || resolveTitle(noteId) || noteId
        anchor.style.color = linkColor
        anchor.style.textDecoration = 'underline'
        anchor.style.cursor = 'pointer'
        if (isEditMode) anchor.title = '按住 Ctrl 点击跳转笔记 · 双击编辑节点'
        container.appendChild(anchor)
      } else {
        container.appendChild(document.createTextNode(token))
      }
    } else if (token.startsWith('{{asset:')) {
      ASSET_MARKER_PATTERN.lastIndex = 0
      const parsed = parseAssetMarkerBody(token.slice('{{asset:'.length, -2))
      if (parsed) {
        const entry = options?.resolveAsset
          ? options.resolveAsset(parsed.ref, parsed)
          : { status: 'ready' as const, kind: inferMindmapAssetKind(parsed.ext), displayName: parsed.displayName }
        container.appendChild(createAssetElement(parsed, entry, useLightPalette, isEditMode, palette))
      } else {
        container.appendChild(document.createTextNode(token))
      }
    }

    lastIndex = start + token.length
  }
  if (lastIndex < source.length) container.appendChild(document.createTextNode(source.slice(lastIndex)))
  return container
}
