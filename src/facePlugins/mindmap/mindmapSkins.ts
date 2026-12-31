import { DEFAULT_COLOR_PRESET_ID, getColorPreset } from '../../ui/colorPresets'
import type { HyperCortexColorPreset } from '../../ui/colorPresetTypes'
import { CURATED_DARK_MINDMAP_SKINS } from './mindmapDarkSkins'
import { CURATED_LIGHT_MINDMAP_SKINS } from './mindmapLightSkins'
import {
  buildAdaptiveMindmapThemeConfig,
  type MindmapSkinCategory,
  type MindmapSkinDefinition,
  type MindmapSkinId,
  type MindmapSkinLineStyle,
  type MindmapSkinNodeShape,
  type MindmapSkinNodeSpec,
  type MindmapSkinPatternKind,
  type MindmapSkinPreviewSpec,
  type MindmapSkinSurfaceSpec,
} from './mindmapSkinTypes'

export {
  buildAdaptiveMindmapThemeConfig,
  type MindmapSkinCategory,
  type MindmapSkinDefinition,
  type MindmapSkinId,
  type MindmapSkinLineStyle,
  type MindmapSkinNodeShape,
  type MindmapSkinNodeSpec,
  type MindmapSkinPatternKind,
  type MindmapSkinPreviewSpec,
  type MindmapSkinSurfaceSpec,
}

/** 思维导图外观皮肤全量权威清单（前后端 1:1 唯一事实源）。 */
export const MINDMAP_SKIN_CATALOG: readonly MindmapSkinDefinition[] = [
  {
    id: 'default',
    label: '默认',
    tagline: '随应用浅色 · 暖纸经典',
    category: 'adaptive',
    dark: false,
  },
  {
    id: 'dark',
    label: '暗色',
    tagline: '随应用暗色 · 深阶夜览',
    category: 'adaptive',
    dark: true,
  },
  ...CURATED_LIGHT_MINDMAP_SKINS,
  ...CURATED_DARK_MINDMAP_SKINS,
]

export const MINDMAP_SKIN_IDS: readonly MindmapSkinId[] = MINDMAP_SKIN_CATALOG.map(skin => skin.id as MindmapSkinId)

const SKIN_BY_ID = new Map<string, MindmapSkinDefinition>(MINDMAP_SKIN_CATALOG.map(skin => [skin.id, skin]))

/** 按皮肤标识查找权威定义（优先匹配自定义皮肤，再查内置清单）；未知或已删除安全回退到 default。 */
export function resolveMindmapSkin(
  themeId: string | null | undefined,
  customSkins?: readonly MindmapSkinDefinition[],
): MindmapSkinDefinition {
  const key = String(themeId || '').trim()
  if (key && Array.isArray(customSkins) && customSkins.length > 0) {
    const customMatch = customSkins.find(skin => skin.id === key)
    if (customMatch) return customMatch
  }
  return SKIN_BY_ID.get(key) ?? MINDMAP_SKIN_CATALOG[0]
}

/** 判断指定导图皮肤是否属于深色外观。 */
export function isMindmapDarkSkin(
  themeId: string | null | undefined,
  customSkins?: readonly MindmapSkinDefinition[],
): boolean {
  return resolveMindmapSkin(themeId, customSkins).dark
}

/** 读取指定皮肤专属彩虹分支色板；随应用预设的两款返回 undefined 以保持原生默认彩虹色。 */
export function mindmapSkinRainbowColors(
  themeId: string | null | undefined,
  customSkins?: readonly MindmapSkinDefinition[],
): readonly string[] | undefined {
  return resolveMindmapSkin(themeId, customSkins).rainbowColors
}

/** 获取指定皮肤用于微缩预览卡片的实时配色与结构摘要（随应用预设皮肤实时跟踪当前颜色预设）。 */
export function getMindmapSkinPreview(
  skin: MindmapSkinDefinition,
  preset: HyperCortexColorPreset = getColorPreset(DEFAULT_COLOR_PRESET_ID),
): MindmapSkinPreviewSpec {
  if (skin.preview) return skin.preview
  const c = preset.colors
  if (skin.id === 'dark') {
    return {
      bg: c.codeBg,
      pattern: 'none',
      patternColor: 'transparent',
      lineColor: c.codeMuted,
      lineStyle: 'straight',
      lineDashed: false,
      nodeUseLineStyle: false,
      rootShape: 'rectangle',
      rootFill: c.primary,
      rootText: c.codeText,
      secondFill: c.codeControlBg,
      secondBorder: c.codeMuted,
      secondText: c.codeText,
      leafFill: 'transparent',
      leafText: c.codeText,
    }
  }
  return {
    bg: c.appBg,
    pattern: 'none',
    patternColor: 'transparent',
    lineColor: c.primary,
    lineStyle: 'straight',
    lineDashed: false,
    nodeUseLineStyle: false,
    rootShape: 'rectangle',
    rootFill: c.primary,
    rootText: c.surface,
    secondFill: c.surface,
    secondBorder: c.surfaceMuted,
    secondText: c.text,
    leafFill: 'transparent',
    leafText: c.text,
  }
}
