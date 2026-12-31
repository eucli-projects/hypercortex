import type { HyperCortexColorPreset } from '../../ui/colorPresetTypes'

export type MindmapSkinCategory = 'adaptive' | 'light' | 'dark'

export type MindmapSkinLineStyle = 'straight' | 'curve' | 'direct'

export type MindmapSkinNodeShape =
  | 'rectangle'
  | 'roundedRectangle'
  | 'octagonalRectangle'
  | 'parallelogram'
  | 'ellipse'

export type MindmapSkinPatternKind = 'none' | 'dots' | 'grid' | 'notebook'

export type MindmapSkinId =
  | 'default'
  | 'dark'
  | 'editorial-ink'
  | 'botanical-sage'
  | 'swiss-grid'
  | 'blueprint-draft'
  | 'kyoto-matcha'
  | 'sakura-porcelain'
  | 'nordic-fjord'
  | 'terracotta-sun'
  | 'lavender-studio'
  | 'sketch-notebook'
  | 'obsidian-gold'
  | 'midnight-blueprint'
  | 'cyber-neon'
  | 'forest-night'
  | 'aurora-slate'
  | 'espresso-noir'

export type MindmapSkinNodeSpec = {
  shape: MindmapSkinNodeShape
  fillColor: string
  color: string
  borderColor: string
  borderWidth: number
  borderDasharray: string
  borderRadius: number
  fontWeight: string
  fontSize: number
  gradientStyle: boolean
  startColor: string
  endColor: string
  hoverRectColor: string
  hoverRectRadius: number
  fontFamily?: string
}

export type MindmapSkinSurfaceSpec = {
  dark: boolean
  canvasBg: string
  surfaceBg: string
  surfaceSoft: string
  surfaceMuted: string
  text: string
  textMuted: string
  textSubtle: string
  accent: string
  accentSoft: string
  shadow: string
}

export type MindmapSkinPreviewSpec = {
  bg: string
  pattern: MindmapSkinPatternKind
  patternColor: string
  lineColor: string
  lineStyle: MindmapSkinLineStyle
  lineDashed: boolean
  nodeUseLineStyle: boolean
  rootShape: MindmapSkinNodeShape
  rootFill: string
  rootEndFill?: string
  rootText: string
  secondFill: string
  secondBorder: string
  secondText: string
  leafFill: string
  leafText: string
  rainbowPreview?: readonly string[]
}

export type MindmapSkinDefinition = {
  id: MindmapSkinId
  label: string
  tagline: string
  category: MindmapSkinCategory
  dark: boolean
  rainbowColors?: readonly string[]
  surface?: MindmapSkinSurfaceSpec
  preview?: MindmapSkinPreviewSpec
  buildThemeConfig?: () => Record<string, unknown>
}

export const BASE_FONT_SANS = '微软雅黑, Microsoft YaHei, PingFang SC, sans-serif'
export const BASE_FONT_SERIF = 'Georgia, "Noto Serif SC", "Songti SC", "STSong", serif'
export const BASE_FONT_MONO = '"JetBrains Mono", "Cascadia Code", Consolas, "Microsoft YaHei", monospace'

function encodeSvgDataUrl(svg: string): string {
  const bytes = new TextEncoder().encode(svg)
  let binary = ''
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i])
  const base64 = typeof btoa === 'function' ? btoa(binary) : Buffer.from(bytes).toString('base64')
  return `data:image/svg+xml;base64,${base64}`
}

export function buildPatternBackground(kind: MindmapSkinPatternKind, color: string, size = 24): {
  backgroundImage: string
  backgroundRepeat: string
  backgroundPosition: string
  backgroundSize: string
} {
  if (kind === 'none') {
    return {
      backgroundImage: 'none',
      backgroundRepeat: 'no-repeat',
      backgroundPosition: 'center center',
      backgroundSize: 'cover',
    }
  }
  let svg = ''
  if (kind === 'dots') {
    svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="1.15" fill="${color}"/></svg>`
  } else if (kind === 'grid') {
    svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><path d="M ${size} 0 L 0 0 0 ${size}" fill="none" stroke="${color}" stroke-width="1"/></svg>`
  } else {
    svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><path d="M ${size} 0 L 0 0 0 ${size}" fill="none" stroke="${color}" stroke-width="0.9" stroke-dasharray="2,2"/></svg>`
  }
  return {
    backgroundImage: encodeSvgDataUrl(svg),
    backgroundRepeat: 'repeat',
    backgroundPosition: '0 0',
    backgroundSize: `${size}px ${size}px`,
  }
}

export type NodeStylePatch = Partial<MindmapSkinNodeSpec> & {
  fillColor: string
  color: string
  hoverRectColor: string
}

export function makeMindmapNodeSpec(
  defaults: {
    fontSize: number
    fontWeight: string
    borderRadius: number
    fontFamily: string
  },
  patch: NodeStylePatch,
): MindmapSkinNodeSpec {
  const fillColor = patch.fillColor
  return {
    shape: patch.shape ?? 'rectangle',
    fillColor,
    color: patch.color,
    borderColor: patch.borderColor ?? 'transparent',
    borderWidth: patch.borderWidth ?? (patch.borderColor && patch.borderColor !== 'transparent' ? 1 : 0),
    borderDasharray: patch.borderDasharray ?? 'none',
    borderRadius: patch.borderRadius ?? defaults.borderRadius,
    fontWeight: patch.fontWeight ?? defaults.fontWeight,
    fontSize: patch.fontSize ?? defaults.fontSize,
    gradientStyle: patch.gradientStyle ?? false,
    startColor: patch.startColor ?? fillColor,
    endColor: patch.endColor ?? fillColor,
    hoverRectColor: patch.hoverRectColor,
    hoverRectRadius: patch.hoverRectRadius ?? Math.min(12, Math.max(2, patch.borderRadius ?? defaults.borderRadius)),
    fontFamily: patch.fontFamily ?? defaults.fontFamily,
  }
}

export type CuratedSkinBlueprint = {
  id: Exclude<MindmapSkinId, 'default' | 'dark'>
  label: string
  tagline: string
  category: 'light' | 'dark'
  backgroundColor: string
  pattern?: { kind: MindmapSkinPatternKind; color: string; size?: number }
  fontFamily?: string
  paddingX?: number
  paddingY?: number
  lineWidth: number
  lineColor: string
  lineDasharray?: string
  lineStyle: MindmapSkinLineStyle
  lineRadius?: number
  showLineMarker?: boolean
  nodeUseLineStyle?: boolean
  generalizationLineColor?: string
  associativeLineColor?: string
  associativeLineActiveColor: string
  associativeLineTextColor: string
  rainbowColors: readonly string[]
  surface: MindmapSkinSurfaceSpec
  root: NodeStylePatch
  second: NodeStylePatch
  node: NodeStylePatch
  generalization: NodeStylePatch
}

/** 将声明式皮肤蓝图编译为完整显式 themeConfig、微缩预览摘要与协同界面色板。 */
export function defineCuratedMindmapSkin(bp: CuratedSkinBlueprint): MindmapSkinDefinition {
  const fontFamily = bp.fontFamily ?? BASE_FONT_SANS
  const bg = buildPatternBackground(bp.pattern?.kind ?? 'none', bp.pattern?.color ?? 'transparent', bp.pattern?.size ?? 24)
  const rootSpec = makeMindmapNodeSpec({ fontSize: 16, fontWeight: 'bold', borderRadius: 6, fontFamily }, bp.root)
  const secondSpec = makeMindmapNodeSpec({ fontSize: 15, fontWeight: '600', borderRadius: 6, fontFamily }, bp.second)
  const nodeSpec = makeMindmapNodeSpec({ fontSize: 14, fontWeight: 'normal', borderRadius: 5, fontFamily }, bp.node)
  const genSpec = makeMindmapNodeSpec({ fontSize: 14, fontWeight: 'normal', borderRadius: 6, fontFamily }, bp.generalization)

  const themeConfig: Record<string, unknown> = {
    backgroundColor: bp.backgroundColor,
    ...bg,
    paddingX: bp.paddingX ?? 15,
    paddingY: bp.paddingY ?? 6,
    lineWidth: bp.lineWidth,
    lineColor: bp.lineColor,
    lineDasharray: bp.lineDasharray ?? 'none',
    lineStyle: bp.lineStyle,
    lineRadius: bp.lineRadius ?? 5,
    showLineMarker: bp.showLineMarker ?? false,
    nodeUseLineStyle: bp.nodeUseLineStyle ?? false,
    rootLineKeepSameInCurve: true,
    generalizationLineWidth: Math.max(1, bp.lineWidth - 0.5),
    generalizationLineColor: bp.generalizationLineColor ?? bp.lineColor,
    associativeLineColor: bp.associativeLineColor ?? bp.lineColor,
    associativeLineActiveColor: bp.associativeLineActiveColor,
    associativeLineTextColor: bp.associativeLineTextColor,
    root: rootSpec,
    second: secondSpec,
    node: nodeSpec,
    generalization: genSpec,
  }

  return {
    id: bp.id,
    label: bp.label,
    tagline: bp.tagline,
    category: bp.category,
    dark: bp.category === 'dark',
    rainbowColors: bp.rainbowColors,
    surface: bp.surface,
    preview: {
      bg: bp.backgroundColor,
      pattern: bp.pattern?.kind ?? 'none',
      patternColor: bp.pattern?.color ?? 'transparent',
      lineColor: bp.lineColor,
      lineStyle: bp.lineStyle,
      lineDashed: Boolean(bp.lineDasharray && bp.lineDasharray !== 'none'),
      nodeUseLineStyle: Boolean(bp.nodeUseLineStyle),
      rootShape: rootSpec.shape,
      rootFill: rootSpec.gradientStyle ? rootSpec.startColor : rootSpec.fillColor,
      rootEndFill: rootSpec.gradientStyle ? rootSpec.endColor : undefined,
      rootText: rootSpec.color,
      secondFill: secondSpec.fillColor,
      secondBorder: secondSpec.borderColor,
      secondText: secondSpec.color,
      leafFill: nodeSpec.fillColor,
      leafText: nodeSpec.color,
      rainbowPreview: bp.rainbowColors,
    },
    buildThemeConfig: () => ({
      ...themeConfig,
      root: { ...rootSpec },
      second: { ...secondSpec },
      node: { ...nodeSpec },
      generalization: { ...genSpec },
    }),
  }
}

/** 为随应用预设的 default / dark 皮肤构建完整显式 themeConfig，确保切回时清零所有其他皮肤属性。 */
export function buildAdaptiveMindmapThemeConfig(
  mode: 'default' | 'dark',
  preset: HyperCortexColorPreset,
  helpers: { mixHexColor: (a: string, b: string, weightA: number) => string },
): Record<string, unknown> {
  const c = preset.colors
  const baseBg = buildPatternBackground('none', 'transparent')

  if (mode === 'dark') {
    const darkCard = helpers.mixHexColor(c.codeBg, c.codeText, 0.9)
    const darkBorder = helpers.mixHexColor(c.codeBg, c.codeText, 0.72)
    const darkLine = helpers.mixHexColor(c.codeBg, c.codeText, 0.58)
    const darkPrimary = helpers.mixHexColor(c.primary, c.codeText, 0.78)
    return {
      backgroundColor: c.codeBg,
      ...baseBg,
      paddingX: 15,
      paddingY: 5,
      lineWidth: 1,
      lineColor: darkLine,
      lineDasharray: 'none',
      lineStyle: 'straight',
      lineRadius: 5,
      showLineMarker: false,
      nodeUseLineStyle: false,
      rootLineKeepSameInCurve: true,
      generalizationLineWidth: 1,
      generalizationLineColor: darkLine,
      associativeLineColor: darkLine,
      associativeLineActiveColor: darkPrimary,
      associativeLineTextColor: c.codeText,
      root: makeMindmapNodeSpec({ fontSize: 16, fontWeight: 'bold', borderRadius: 5, fontFamily: BASE_FONT_SANS }, {
        fillColor: c.primary,
        color: c.codeText,
        borderColor: 'transparent',
        hoverRectColor: darkPrimary,
      }),
      second: makeMindmapNodeSpec({ fontSize: 16, fontWeight: 'normal', borderRadius: 5, fontFamily: BASE_FONT_SANS }, {
        fillColor: darkCard,
        color: c.codeText,
        borderColor: darkBorder,
        borderWidth: 1,
        hoverRectColor: darkPrimary,
      }),
      node: makeMindmapNodeSpec({ fontSize: 14, fontWeight: 'normal', borderRadius: 5, fontFamily: BASE_FONT_SANS }, {
        fillColor: 'transparent',
        color: c.codeText,
        hoverRectColor: darkPrimary,
      }),
      generalization: makeMindmapNodeSpec({ fontSize: 16, fontWeight: 'normal', borderRadius: 5, fontFamily: BASE_FONT_SANS }, {
        fillColor: darkCard,
        color: c.codeText,
        borderColor: darkBorder,
        borderWidth: 1,
        hoverRectColor: darkPrimary,
      }),
    }
  }

  return {
    backgroundColor: c.appBg,
    ...baseBg,
    paddingX: 15,
    paddingY: 5,
    lineWidth: 1,
    lineColor: c.primary,
    lineDasharray: 'none',
    lineStyle: 'straight',
    lineRadius: 5,
    showLineMarker: false,
    nodeUseLineStyle: false,
    rootLineKeepSameInCurve: true,
    generalizationLineWidth: 1,
    generalizationLineColor: c.textSubtle,
    associativeLineColor: c.textMuted,
    associativeLineActiveColor: c.primary,
    associativeLineTextColor: c.text,
    root: makeMindmapNodeSpec({ fontSize: 16, fontWeight: 'bold', borderRadius: 5, fontFamily: BASE_FONT_SANS }, {
      fillColor: c.primary,
      color: c.surface,
      borderColor: 'transparent',
      hoverRectColor: c.primary,
    }),
    second: makeMindmapNodeSpec({ fontSize: 16, fontWeight: 'normal', borderRadius: 5, fontFamily: BASE_FONT_SANS }, {
      fillColor: c.surface,
      color: c.text,
      borderColor: c.surfaceMuted,
      borderWidth: 1,
      hoverRectColor: c.primary,
    }),
    node: makeMindmapNodeSpec({ fontSize: 14, fontWeight: 'normal', borderRadius: 5, fontFamily: BASE_FONT_SANS }, {
      fillColor: 'transparent',
      color: c.text,
      hoverRectColor: c.primary,
    }),
    generalization: makeMindmapNodeSpec({ fontSize: 16, fontWeight: 'normal', borderRadius: 5, fontFamily: BASE_FONT_SANS }, {
      fillColor: c.surfaceSoft,
      color: c.text,
      borderColor: c.surfaceMuted,
      borderWidth: 1,
      hoverRectColor: c.primary,
    }),
  }
}
