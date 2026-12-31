import { DEFAULT_COLOR_PRESET_ID, getColorPreset } from '../../ui/colorPresets'
import type { HyperCortexColorPreset } from '../../ui/colorPresetTypes'
import {
  buildAdaptiveMindmapThemeConfig,
  isMindmapDarkSkin,
  mindmapSkinRainbowColors,
  resolveMindmapSkin,
  type MindmapSkinDefinition,
  type MindmapSkinSurfaceSpec,
} from './mindmapSkins'

export { isMindmapDarkSkin as isMindmapDarkTheme, mindmapSkinRainbowColors as mindmapRainbowColors, resolveMindmapSkin }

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
  skinId: string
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

function buildSurfacePaletteFromSpec(
  skinId: string,
  presetId: string,
  spec: MindmapSkinSurfaceSpec,
): MindmapSurfacePalette {
  if (spec.dark) {
    const hoverAccent = hexToRgba(spec.accent, 0.32)
    return {
      dark: true,
      skinId,
      presetId,
      canvasBg: spec.canvasBg,
      headerBg: hexToRgba(spec.surfaceBg, 0.94),
      headerShadow: `0 8px 22px ${spec.shadow}`,
      titleColor: spec.text,
      titleBg: spec.surfaceSoft,
      titleHoverBg: spec.surfaceMuted,
      chipBg: spec.surfaceSoft,
      chipColor: spec.text,
      chipRemoveColor: spec.textMuted,
      chipRemoveHover: spec.text,
      inputBg: spec.surfaceSoft,
      toolbarBg: hexToRgba(spec.surfaceBg, 0.93),
      toolbarShadow: `0 8px 24px ${spec.shadow}`,
      toolbarTextColor: spec.textMuted,
      toolbarDividerColor: hexToRgba(spec.text, 0.14),
      iconColor: spec.textMuted,
      iconHoverBg: spec.surfaceSoft,
      iconHoverColor: spec.text,
      iconDisabledColor: hexToRgba(spec.textSubtle, 0.45),
      activeColor: spec.accent,
      activeBg: spec.accentSoft,
      activeHoverBg: hoverAccent,
      activeHoverColor: spec.text,
      linkColor: spec.accent,
      linkOnDarkColor: spec.accent,
      chipAccentBg: spec.accentSoft,
      chipAccentColor: spec.text,
      chipAccentStrongBg: hoverAccent,
      chipAccentStrongColor: spec.text,
      nodeTextColor: spec.text,
      nodeMutedColor: spec.textMuted,
    }
  }

  const linkOnDark = mixHexColor(spec.surfaceBg, spec.accent, 0.72)
  const accentHover = mixHexColor(spec.accentSoft, spec.accent, 0.78)
  return {
    dark: false,
    skinId,
    presetId,
    canvasBg: spec.canvasBg,
    headerBg: hexToRgba(spec.surfaceBg, 0.94),
    headerShadow: `0 6px 18px ${spec.shadow}`,
    titleColor: spec.text,
    titleBg: spec.surfaceSoft,
    titleHoverBg: spec.surfaceMuted,
    chipBg: spec.surfaceSoft,
    chipColor: spec.textMuted,
    chipRemoveColor: spec.textSubtle,
    chipRemoveHover: spec.text,
    inputBg: spec.surfaceSoft,
    toolbarBg: hexToRgba(spec.surfaceBg, 0.94),
    toolbarShadow: `0 8px 24px ${spec.shadow}`,
    toolbarTextColor: spec.textMuted,
    toolbarDividerColor: spec.surfaceMuted,
    iconColor: spec.textMuted,
    iconHoverBg: spec.surfaceSoft,
    iconHoverColor: spec.text,
    iconDisabledColor: hexToRgba(spec.textSubtle, 0.45),
    activeColor: spec.accent,
    activeBg: spec.accentSoft,
    activeHoverBg: accentHover,
    activeHoverColor: spec.accent,
    linkColor: spec.accent,
    linkOnDarkColor: linkOnDark,
    chipAccentBg: spec.accentSoft,
    chipAccentColor: spec.accent,
    chipAccentStrongBg: accentHover,
    chipAccentStrongColor: spec.text,
    nodeTextColor: spec.text,
    nodeMutedColor: spec.textMuted,
  }
}

/**
 * 思维导图全界面统一色板（单一事实源）：
 * - default / dark 实时取自应用当前颜色预设（浅色取 appBg/surface/primary，暗色由 codeBg/codeText 衍生）；
 * - 其余精调皮肤各自携带成套画布、顶栏、工具条与强调色板，切皮时整幅界面无缝协同换装。
 */
export function buildMindmapSurfacePalette(
  theme: string,
  preset: HyperCortexColorPreset = DEFAULT_PRESET,
  customSkins?: readonly MindmapSkinDefinition[],
): MindmapSurfacePalette {
  const skin = resolveMindmapSkin(theme, customSkins)
  if (skin.surface) {
    return buildSurfacePaletteFromSpec(skin.id, preset.id, skin.surface)
  }

  const dark = skin.id === 'dark'
  const c = preset.colors

  if (dark) {
    const darkSurface = mixHexColor(c.codeBg, c.codeText, 0.94)
    const darkToolbarSurface = mixHexColor(c.codeBg, c.codeText, 0.91)
    const darkPrimary = mixHexColor(c.primary, c.codeText, 0.72)
    return {
      dark: true,
      skinId: skin.id,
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
    skinId: skin.id,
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
 * 按导图皮肤标识与应用当前颜色预设生成 simple-mind-map 完整显式主题覆盖配置：
 * 每套皮肤均显式声明全部结构与外观字段，保证任意皮肤互切零属性残留，且画布渲染与 PNG/SVG 导出严格一致。
 */
export function mindmapThemeConfig(
  theme: string,
  preset: HyperCortexColorPreset = DEFAULT_PRESET,
  customSkins?: readonly MindmapSkinDefinition[],
): Record<string, unknown> {
  const skin = resolveMindmapSkin(theme, customSkins)
  if (skin.buildThemeConfig) {
    return skin.buildThemeConfig()
  }
  return buildAdaptiveMindmapThemeConfig(skin.id === 'dark' ? 'dark' : 'default', preset, { mixHexColor })
}
