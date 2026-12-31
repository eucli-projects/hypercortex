import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

import { getColorPreset } from '../../ui/colorPresets'
import {
  MINDMAP_SKIN_CATALOG,
  MINDMAP_SKIN_IDS,
  isMindmapDarkSkin,
  mindmapSkinRainbowColors,
  resolveMindmapSkin,
} from './mindmapSkins'
import { buildMindmapSurfacePalette, mindmapThemeConfig } from './mindmapTheme'

const REQUIRED_TOP_KEYS = [
  'backgroundColor',
  'backgroundImage',
  'backgroundRepeat',
  'backgroundPosition',
  'backgroundSize',
  'lineWidth',
  'lineColor',
  'lineDasharray',
  'lineStyle',
  'lineRadius',
  'showLineMarker',
  'nodeUseLineStyle',
  'paddingX',
  'paddingY',
  'generalizationLineWidth',
  'generalizationLineColor',
  'associativeLineColor',
  'associativeLineActiveColor',
  'associativeLineTextColor',
] as const

const REQUIRED_NODE_KEYS = [
  'shape',
  'fillColor',
  'color',
  'borderColor',
  'borderWidth',
  'borderDasharray',
  'borderRadius',
  'fontWeight',
  'fontSize',
  'gradientStyle',
  'startColor',
  'endColor',
  'hoverRectColor',
  'hoverRectRadius',
] as const

describe('mindmapSkins 多套导图皮肤单一事实源与防串扰契约', () => {
  it('提供至少 16 套唯一标识、清晰分类且视觉差异鲜明的导图皮肤', () => {
    expect(MINDMAP_SKIN_CATALOG.length).toBeGreaterThanOrEqual(16)
    expect(new Set(MINDMAP_SKIN_IDS).size).toBe(MINDMAP_SKIN_CATALOG.length)

    const adaptive = MINDMAP_SKIN_CATALOG.filter(item => item.category === 'adaptive')
    const light = MINDMAP_SKIN_CATALOG.filter(item => item.category === 'light')
    const dark = MINDMAP_SKIN_CATALOG.filter(item => item.category === 'dark')
    expect(adaptive.map(item => item.id)).toEqual(['default', 'dark'])
    expect(light.length).toBeGreaterThanOrEqual(8)
    expect(dark.length).toBeGreaterThanOrEqual(6)

    const preset = getColorPreset('claude-paper')
    const lineStyles = new Set<string>()
    const rootShapes = new Set<string>()
    let texturedCount = 0
    let underlineCount = 0

    for (const skin of MINDMAP_SKIN_CATALOG) {
      const cfg = mindmapThemeConfig(skin.id, preset) as Record<string, any>
      lineStyles.add(cfg.lineStyle)
      rootShapes.add(cfg.root.shape)
      if (cfg.backgroundImage && cfg.backgroundImage !== 'none') texturedCount += 1
      if (cfg.nodeUseLineStyle) underlineCount += 1
      // 全量皮肤禁止使用任何渐变色填充
      for (const section of ['root', 'second', 'node', 'generalization'] as const) {
        expect(cfg[section].gradientStyle, `${skin.id}.${section} 严禁启用渐变色`).toBe(false)
      }
    }

    expect(lineStyles.has('straight')).toBe(true)
    expect(lineStyles.has('curve')).toBe(true)
    expect(lineStyles.has('direct')).toBe(true)
    expect(rootShapes.size).toBeGreaterThanOrEqual(4)
    expect(texturedCount).toBeGreaterThanOrEqual(3)
    expect(underlineCount).toBeGreaterThanOrEqual(2)
  })

  it('每套皮肤都输出完整显式 themeConfig 键集合，确保任意皮肤互切零属性残留', () => {
    const preset = getColorPreset('claude-paper')
    for (const skin of MINDMAP_SKIN_CATALOG) {
      const cfg = mindmapThemeConfig(skin.id, preset) as Record<string, any>
      for (const key of REQUIRED_TOP_KEYS) {
        expect(cfg[key], `${skin.id} 缺少顶层属性 ${key}`).not.toBeUndefined()
      }
      for (const section of ['root', 'second', 'node', 'generalization'] as const) {
        expect(cfg[section], `${skin.id} 缺少 ${section} 配置`).toBeTruthy()
        for (const key of REQUIRED_NODE_KEYS) {
          expect(cfg[section][key], `${skin.id}.${section} 缺少属性 ${key}`).not.toBeUndefined()
        }
      }
      if (cfg.backgroundImage !== 'none') {
        expect(String(cfg.backgroundImage)).toMatch(/^data:image\/svg\+xml;base64,/)
      }
    }
  })

  it('表面色板明暗极性、彩虹色板与未知旧值回退行为严格一致', () => {
    const preset = getColorPreset('claude-paper')
    for (const skin of MINDMAP_SKIN_CATALOG) {
      const palette = buildMindmapSurfacePalette(skin.id, preset)
      const cfg = mindmapThemeConfig(skin.id, preset) as Record<string, any>
      expect(palette.dark).toBe(skin.dark)
      expect(isMindmapDarkSkin(skin.id)).toBe(skin.dark)
      expect(palette.canvasBg).toBe(cfg.backgroundColor)

      const rainbow = mindmapSkinRainbowColors(skin.id)
      if (skin.category === 'adaptive') {
        expect(rainbow).toBeUndefined()
      } else {
        expect(Array.isArray(rainbow)).toBe(true)
        expect((rainbow ?? []).length).toBeGreaterThanOrEqual(6)
      }
    }

    expect(resolveMindmapSkin('unknown-legacy-skin').id).toBe('default')
    expect(isMindmapDarkSkin('unknown-legacy-skin')).toBe(false)
    expect(mindmapThemeConfig('unknown-legacy-skin', preset)).toEqual(mindmapThemeConfig('default', preset))
  })

  it('前后端皮肤声明清单保持逐项 1:1 对齐，避免后端校验拦截新增皮肤', () => {
    const goSettingsPath = resolve(process.cwd(), 'backend-go/faceplugins/mindmap/settings.go')
    const source = readFileSync(goSettingsPath, 'utf8')
    const themeBlockMatch = source.match(/Key:\s*"theme"[\s\S]*?Options:\s*\[\]faceplugin\.SettingOption\{([\s\S]*?)\n\s*\},/)
    expect(themeBlockMatch).not.toBeNull()
    const optionMatches = Array.from(
      themeBlockMatch![1].matchAll(/\{\s*Value:\s*"([^"]+)"\s*,\s*Label:\s*"([^"]+)"\s*\}/g),
    )
    const backendEntries = optionMatches.map(m => ({ id: m[1], label: m[2] }))
    const frontendEntries = MINDMAP_SKIN_CATALOG.map(s => ({ id: s.id, label: s.label }))
    expect(backendEntries).toEqual(frontendEntries)
  })
})
