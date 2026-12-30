import { DEFAULT_COLOR_PRESET_ID, getColorPreset } from '../../ui/colorPresets'
import type { HyperCortexColorPreset } from '../../ui/colorPresetTypes'

type Rgb = readonly [number, number, number]

const DEFAULT_PRESET = getColorPreset(DEFAULT_COLOR_PRESET_ID)

function parseHexRgb(color: string): Rgb | null {
  const raw = String(color || '').trim().toLowerCase()
  if (!raw.startsWith('#')) return null
  const hex = raw.slice(1)
  if (hex.length === 3) {
    const r = parseInt(hex[0] + hex[0], 16)
    const g = parseInt(hex[1] + hex[1], 16)
    const b = parseInt(hex[2] + hex[2], 16)
    return Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b) ? null : [r, g, b]
  }
  if (hex.length === 6) {
    const r = parseInt(hex.slice(0, 2), 16)
    const g = parseInt(hex.slice(2, 4), 16)
    const b = parseInt(hex.slice(4, 6), 16)
    return Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b) ? null : [r, g, b]
  }
  return null
}

function parseRgbFunction(color: string): Rgb | null {
  const match = String(color || '').trim().match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/i)
  if (!match) return null
  return [Number(match[1]), Number(match[2]), Number(match[3])]
}

function toHexByte(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')
}

/** 按比例混合两个十六进制色值（weightA ∈ [0,1]）；解析失败时安全回退 colorA。 */
export function mixHexColor(colorA: string, colorB: string, weightA: number): string {
  const rgbA = parseHexRgb(colorA)
  const rgbB = parseHexRgb(colorB)
  if (!rgbA || !rgbB) return colorA
  const wA = Math.max(0, Math.min(1, weightA))
  const wB = 1 - wA
  return `#${toHexByte(rgbA[0] * wA + rgbB[0] * wB)}${toHexByte(rgbA[1] * wA + rgbB[1] * wB)}${toHexByte(rgbA[2] * wA + rgbB[2] * wB)}`
}

/** 将十六进制色转为带透明度的 rgba(...) 字符串；非十六进制原样返回。 */
export function hexToRgba(color: string, alpha: number): string {
  const rgb = parseHexRgb(color)
  if (!rgb) return color
  const clamped = Math.max(0, Math.min(1, alpha))
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${clamped})`
}

/** 按人眼感知亮度判断颜色是否偏浅（用于识别浅色根节点文字，自动切换高对比引用链接色）。 */
export function isPerceivedLightColor(color: string | undefined): boolean {
  const raw = String(color || '').trim().toLowerCase()
  if (!raw) return false
  if (raw === 'white') return true
  const rgb = parseHexRgb(raw) ?? parseRgbFunction(raw)
  if (!rgb) return false
  const luma = (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255
  return luma >= 0.65
}

export type MindmapSurfacePalette = {
  dark: boolean
  presetId: string
  canvasBg: string
  headerBg: string
  headerShadow: string
  titleColor: string
  titleBg: string
  titleHoverBg: string
  chipBg: string
  chipColor: string
  chipRemoveColor: string
  chipRemoveHover: string
  inputBg: string
  toolbarBg: string
  toolbarShadow: string
  toolbarTextColor: string
  toolbarDividerColor: string
  iconColor: string
  iconHoverBg: string
  iconHoverColor: string
  iconDisabledColor: string
  activeColor: string
  activeBg: string
  activeHoverBg: string
  activeHoverColor: string
  linkColor: string
  linkOnDarkColor: string
  chipAccentBg: string
  chipAccentColor: string
  chipAccentStrongBg: string
  chipAccentStrongColor: string
  nodeTextColor: string
  nodeMutedColor: string
}

/**
 * 思维导图全界面统一色板（单一事实源）：
 * - 默认浅色态直接取自应用当前颜色预设（画布=appBg、顶栏/工具条=surface、强调=primary）；
 * - 暗色态从当前颜色预设自带的深色代码区色阶（codeBg / codeText / primary）衍生，与整套预设保持同一气质。
 */
export function buildMindmapSurfacePalette(
  theme: string,
  preset: HyperCortexColorPreset = DEFAULT_PRESET,
): MindmapSurfacePalette {
  const dark = theme === 'dark'
  const c = preset.colors

  if (dark) {
    const darkSurface = mixHexColor(c.codeBg, c.codeText, 0.94)
    const darkToolbarSurface = mixHexColor(c.codeBg, c.codeText, 0.91)
    const darkPrimary = mixHexColor(c.primary, c.codeText, 0.72)
    return {
      dark: true,
      presetId: preset.id,
      canvasBg: c.codeBg,
      headerBg: hexToRgba(darkSurface, 0.95),
      headerShadow: '0 8px 22px rgba(0, 0, 0, 0.28)',
      titleColor: c.codeText,
      titleBg: c.codeControlBg,
      titleHoverBg: hexToRgba(c.codeText, 0.14),
      chipBg: c.codeControlBg,
      chipColor: c.codeText,
      chipRemoveColor: hexToRgba(c.codeText, 0.62),
      chipRemoveHover: c.codeText,
      inputBg: c.codeControlBg,
      toolbarBg: hexToRgba(darkToolbarSurface, 0.94),
      toolbarShadow: '0 8px 24px rgba(0, 0, 0, 0.34)',
      toolbarTextColor: hexToRgba(c.codeText, 0.84),
      toolbarDividerColor: hexToRgba(c.codeText, 0.14),
      iconColor: hexToRgba(c.codeText, 0.82),
      iconHoverBg: c.codeControlBg,
      iconHoverColor: c.codeText,
      iconDisabledColor: hexToRgba(c.codeText, 0.28),
      activeColor: darkPrimary,
      activeBg: hexToRgba(c.primary, 0.24),
      activeHoverBg: hexToRgba(c.primary, 0.34),
      activeHoverColor: c.codeText,
      linkColor: darkPrimary,
      linkOnDarkColor: darkPrimary,
      chipAccentBg: hexToRgba(c.primary, 0.24),
      chipAccentColor: c.codeText,
      chipAccentStrongBg: hexToRgba(c.primary, 0.34),
      chipAccentStrongColor: c.codeText,
      nodeTextColor: c.codeText,
      nodeMutedColor: c.codeMuted,
    }
  }

  const linkOnDark = mixHexColor(c.surface, c.primarySoft, 0.65)
  return {
    dark: false,
    presetId: preset.id,
    canvasBg: c.appBg,
    headerBg: hexToRgba(c.surface, 0.94),
    headerShadow: `0 6px 18px ${c.shadow}`,
    titleColor: c.text,
    titleBg: c.surfaceSoft,
    titleHoverBg: c.surfaceMuted,
    chipBg: c.surfaceSoft,
    chipColor: c.textMuted,
    chipRemoveColor: c.textSubtle,
    chipRemoveHover: c.text,
    inputBg: c.surfaceSoft,
    toolbarBg: hexToRgba(c.surface, 0.94),
    toolbarShadow: `0 8px 24px ${c.shadow}`,
    toolbarTextColor: c.textMuted,
    toolbarDividerColor: c.surfaceMuted,
    iconColor: c.textMuted,
    iconHoverBg: c.surfaceSoft,
    iconHoverColor: c.text,
    iconDisabledColor: hexToRgba(c.textSubtle, 0.45),
    activeColor: c.primary,
    activeBg: c.primarySoft,
    activeHoverBg: c.primaryHover,
    activeHoverColor: c.primary,
    linkColor: c.primary,
    linkOnDarkColor: linkOnDark,
    chipAccentBg: c.primarySoft,
    chipAccentColor: c.primary,
    chipAccentStrongBg: c.primaryHover,
    chipAccentStrongColor: c.text,
    nodeTextColor: c.text,
    nodeMutedColor: c.textMuted,
  }
}

/**
 * 按导图主题（default / dark）与应用当前颜色预设生成 simple-mind-map 深度覆盖配置：
 * 全量使用解析后的真实十六进制色值，保证画布渲染与 PNG/SVG 导出均严格还原当前预设配色。
 */
export function mindmapThemeConfig(
  theme: string,
  preset: HyperCortexColorPreset = DEFAULT_PRESET,
): Record<string, unknown> {
  const c = preset.colors

  if (theme === 'dark') {
    const darkCard = mixHexColor(c.codeBg, c.codeText, 0.9)
    const darkBorder = mixHexColor(c.codeBg, c.codeText, 0.72)
    const darkLine = mixHexColor(c.codeBg, c.codeText, 0.58)
    const darkPrimary = mixHexColor(c.primary, c.codeText, 0.78)
    return {
      backgroundColor: c.codeBg,
      lineColor: darkLine,
      generalizationLineColor: darkLine,
      associativeLineColor: darkLine,
      associativeLineActiveColor: darkPrimary,
      associativeLineTextColor: c.codeText,
      root: {
        fillColor: c.primary,
        color: c.codeText,
        borderColor: 'transparent',
        hoverRectColor: darkPrimary,
      },
      second: {
        fillColor: darkCard,
        color: c.codeText,
        borderColor: darkBorder,
        hoverRectColor: darkPrimary,
      },
      node: {
        color: c.codeText,
        hoverRectColor: darkPrimary,
      },
      generalization: {
        fillColor: darkCard,
        color: c.codeText,
        borderColor: darkBorder,
        hoverRectColor: darkPrimary,
      },
    }
  }

  return {
    backgroundColor: c.appBg,
    lineColor: c.primary,
    generalizationLineColor: c.textSubtle,
    associativeLineColor: c.textMuted,
    associativeLineActiveColor: c.primary,
    associativeLineTextColor: c.text,
    root: {
      fillColor: c.primary,
      color: c.surface,
      borderColor: 'transparent',
      hoverRectColor: c.primary,
    },
    second: {
      fillColor: c.surface,
      color: c.text,
      borderColor: c.surfaceMuted,
      hoverRectColor: c.primary,
    },
    node: {
      color: c.text,
      hoverRectColor: c.primary,
    },
    generalization: {
      fillColor: c.surfaceSoft,
      color: c.text,
      borderColor: c.surfaceMuted,
      hoverRectColor: c.primary,
    },
  }
}
