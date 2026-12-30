import { describe, expect, it } from 'vitest'

import { HYPERCORTEX_COLOR_PRESETS, getColorPreset } from '../../ui/colorPresets'
import { buildMindmapSurfacePalette, mindmapThemeConfig } from './mindmapTheme'

describe('mindmapTheme 与应用颜色预设联动派生', () => {
  it('默认浅色模式下，全部预设均将画布背景、根节点、二级卡片与节点文字对齐到当前颜色预设', () => {
    for (const preset of HYPERCORTEX_COLOR_PRESETS) {
      const cfg = mindmapThemeConfig('default', preset) as Record<string, any>
      expect(cfg.backgroundColor).toBe(preset.colors.appBg)
      expect(cfg.lineColor).toBe(preset.colors.primary)
      expect(cfg.root.fillColor).toBe(preset.colors.primary)
      expect(cfg.root.color).toBe(preset.colors.surface)
      expect(cfg.second.fillColor).toBe(preset.colors.surface)
      expect(cfg.second.color).toBe(preset.colors.text)
      expect(cfg.second.borderColor).toBe(preset.colors.surfaceMuted)
      expect(cfg.node.color).toBe(preset.colors.text)
    }

    // 默认 Claude 纸页预设不再落回导图库写死的 #fafafa 惨白底
    const claude = mindmapThemeConfig('default', getColorPreset('claude-paper'))
    expect(claude.backgroundColor).toBe('#f5f4ed')
    expect(claude.backgroundColor).not.toBe('#fafafa')
  })

  it('暗色模式下，按当前预设的深色代码区色阶衍生各自协调的暗色画布与节点配色', () => {
    for (const preset of HYPERCORTEX_COLOR_PRESETS) {
      const cfg = mindmapThemeConfig('dark', preset) as Record<string, any>
      expect(cfg.backgroundColor).toBe(preset.colors.codeBg)
      expect(cfg.root.fillColor).toBe(preset.colors.primary)
      expect(cfg.root.color).toBe(preset.colors.codeText)
      expect(cfg.second.color).toBe(preset.colors.codeText)
      expect(cfg.second.fillColor).not.toBe(preset.colors.codeBg)
      expect(cfg.node.color).toBe(preset.colors.codeText)
    }

    const claudeDark = mindmapThemeConfig('dark', getColorPreset('claude-paper'))
    const tokyoDark = mindmapThemeConfig('dark', getColorPreset('tokyo-day'))
    const solarizedDark = mindmapThemeConfig('dark', getColorPreset('solarized-linen'))
    expect(claudeDark.backgroundColor).toBe('#30302e')
    expect(tokyoDark.backgroundColor).toBe('#1a1b26')
    expect(solarizedDark.backgroundColor).toBe('#073642')
  })

  it('顶栏与悬浮工具条表面色板随预设明暗双态变化，彻底消除写死纯白与写死紫蓝高亮', () => {
    const claudeLight = buildMindmapSurfacePalette('default', getColorPreset('claude-paper'))
    const gruvboxLight = buildMindmapSurfacePalette('default', getColorPreset('gruvbox-walnut'))
    expect(claudeLight.canvasBg).toBe('#f5f4ed')
    expect(gruvboxLight.canvasBg).toBe('#f2e5bc')
    expect(claudeLight.headerBg).not.toBe('rgba(255, 255, 255, 0.92)')
    expect(claudeLight.headerBg).not.toBe(gruvboxLight.headerBg)
    expect(claudeLight.toolbarBg).not.toBe('rgba(255, 255, 255, 0.92)')
    expect(claudeLight.activeColor).toBe('#c96442')
    expect(gruvboxLight.activeColor).toBe('#af3a03')

    const claudeDark = buildMindmapSurfacePalette('dark', getColorPreset('claude-paper'))
    const tokyoDark = buildMindmapSurfacePalette('dark', getColorPreset('tokyo-day'))
    expect(claudeDark.canvasBg).toBe('#30302e')
    expect(tokyoDark.canvasBg).toBe('#1a1b26')
    expect(claudeDark.headerBg).not.toBe(tokyoDark.headerBg)
  })
})
