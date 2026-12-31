import { describe, expect, it } from 'vitest'

import { sanitizeAppSettingsForSave } from '../../appSettingsModel'
import { getColorPreset } from '../../ui/colorPresets'
import {
  CUSTOM_MINDMAP_SKIN_ID_PREFIX,
  MAX_CUSTOM_MINDMAP_SKIN_JSON_BYTES,
  MINDMAP_SKIN_IMPORT_TEMPLATE_JSON,
  compileCustomMindmapSkin,
  normalizeCustomMindmapSkins,
  validateAndParseCustomMindmapSkin,
  type CustomMindmapSkinRecordV1,
} from './mindmapSkinImport'
import { isMindmapDarkSkin, mindmapSkinRainbowColors, resolveMindmapSkin } from './mindmapSkins'
import { buildMindmapSurfacePalette, mindmapThemeConfig } from './mindmapTheme'

const VALID_MINIMAL_LIGHT_JSON = JSON.stringify({
  name: '海盐青瓷',
  mode: 'light',
  backgroundColor: '#eef5f3',
  lineColor: '#2c6e63',
  root: { fillColor: '#1f5a50', color: '#f4faf8' },
  second: { fillColor: '#ffffff', color: '#1b3d37' },
  node: { color: '#234a43' },
})

const VALID_FULL_DARK_JSON = JSON.stringify({
  name: '深海潜航',
  tagline: '深靛底格 · 冰青直折',
  mode: 'dark',
  backgroundColor: '#0c1624',
  pattern: { kind: 'grid', color: 'rgba(56, 189, 248, 0.12)', size: 24 },
  lineStyle: 'straight',
  lineColor: '#38bdf8',
  lineWidth: 2,
  lineRadius: 2,
  lineDasharray: '6,4',
  showLineMarker: true,
  nodeUseLineStyle: true,
  rainbowColors: ['#38bdf8', '#34d399', '#a78bfa', '#fbbf24', '#f472b6', '#60a5fa'],
  root: {
    shape: 'octagonalRectangle',
    fillColor: '#0284c7',
    color: '#f0f9ff',
    borderColor: '#7dd3fc',
    borderWidth: 1.5,
    borderRadius: 4,
    fontSize: 17,
    fontWeight: 'bold',
  },
  second: {
    shape: 'rectangle',
    fillColor: '#13243b',
    color: '#e0f2fe',
    borderColor: '#38bdf8',
    borderWidth: 1,
    borderRadius: 6,
  },
  node: {
    fillColor: 'transparent',
    color: '#bae6fd',
    borderColor: 'transparent',
    borderWidth: 0,
    borderRadius: 4,
  },
  generalization: {
    fillColor: '#172c47',
    color: '#e0f2fe',
    borderColor: '#38bdf8',
    borderWidth: 1,
    borderDasharray: '4,3',
    borderRadius: 4,
  },
})

describe('mindmapSkinImport 外部 JSON 皮肤校验、解析与持久化契约', () => {
  it('内置示例模板自身必须 100% 通过校验，且生成纯色无渐变的完整皮肤定义', () => {
    const res = validateAndParseCustomMindmapSkin({ rawJson: MINDMAP_SKIN_IMPORT_TEMPLATE_JSON })
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.record.id.startsWith(CUSTOM_MINDMAP_SKIN_ID_PREFIX)).toBe(true)
    expect(res.record.id).toMatch(/^custom:[a-z0-9][a-z0-9_-]{0,63}$/)

    const def = compileCustomMindmapSkin(res.record)
    const preset = getColorPreset('claude-paper')
    const cfg = mindmapThemeConfig(def.id, preset, [def]) as Record<string, any>
    expect(cfg.backgroundColor).toBe(res.record.config.backgroundColor)
    for (const section of ['root', 'second', 'node', 'generalization'] as const) {
      expect(cfg[section].gradientStyle).toBe(false)
    }
  })

  it('最小合法浅色 JSON 自动补齐缺省字段并推导出协调的浅色表面与彩虹色板', () => {
    const res = validateAndParseCustomMindmapSkin({ rawJson: VALID_MINIMAL_LIGHT_JSON })
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.record.label).toBe('海盐青瓷')
    expect(res.record.config.mode).toBe('light')
    expect(res.record.config.rainbowColors.length).toBeGreaterThanOrEqual(6)

    const def = compileCustomMindmapSkin(res.record)
    expect(def.dark).toBe(false)
    expect(def.category).toBe('light')

    const preset = getColorPreset('claude-paper')
    const palette = buildMindmapSurfacePalette(def.id, preset, [def])
    expect(palette.dark).toBe(false)
    expect(palette.canvasBg).toBe('#eef5f3')
    expect(isMindmapDarkSkin(def.id, [def])).toBe(false)
    expect(mindmapSkinRainbowColors(def.id, [def])?.length).toBeGreaterThanOrEqual(6)
  })

  it('完整深色 JSON 准确保留底纹、连线、箭头、底线叶与深色协同表面', () => {
    const res = validateAndParseCustomMindmapSkin({ rawJson: VALID_FULL_DARK_JSON })
    expect(res.ok).toBe(true)
    if (!res.ok) return

    const def = compileCustomMindmapSkin(res.record)
    const preset = getColorPreset('claude-paper')
    const cfg = mindmapThemeConfig(def.id, preset, [def]) as Record<string, any>
    expect(cfg.backgroundColor).toBe('#0c1624')
    expect(String(cfg.backgroundImage)).toMatch(/^data:image\/svg\+xml;base64,/)
    expect(cfg.lineStyle).toBe('straight')
    expect(cfg.lineDasharray).toBe('6,4')
    expect(cfg.showLineMarker).toBe(true)
    expect(cfg.nodeUseLineStyle).toBe(true)
    expect(cfg.root.shape).toBe('octagonalRectangle')
    expect(cfg.root.gradientStyle).toBe(false)

    const palette = buildMindmapSurfacePalette(def.id, preset, [def])
    expect(palette.dark).toBe(true)
    expect(palette.canvasBg).toBe('#0c1624')
    expect(resolveMindmapSkin(def.id, [def]).id).toBe(def.id)
  })

  it('名称优先级、长度限制、内置名冲突与同名覆盖语义严格准确', () => {
    // 1. 外层手填名称优先覆盖 JSON 内 name
    const renamed = validateAndParseCustomMindmapSkin({
      rawJson: VALID_MINIMAL_LIGHT_JSON,
      nameOverride: '  松烟墨纸  ',
    })
    expect(renamed.ok).toBe(true)
    if (renamed.ok) expect(renamed.record.label).toBe('松烟墨纸')

    // 2. JSON 无 name 且未填名称 -> 报错
    const noNameObj = JSON.parse(VALID_MINIMAL_LIGHT_JSON)
    delete noNameObj.name
    const missingName = validateAndParseCustomMindmapSkin({ rawJson: JSON.stringify(noNameObj), nameOverride: '   ' })
    expect(missingName.ok).toBe(false)
    if (!missingName.ok) expect(missingName.errors.some(e => e.path === 'name')).toBe(true)

    // 3. 名称超长（>24 字符） -> 报错
    const tooLong = validateAndParseCustomMindmapSkin({
      rawJson: VALID_MINIMAL_LIGHT_JSON,
      nameOverride: '这是一段超过二十四个字符上限的超级无敌冗长皮肤名字测试',
    })
    expect(tooLong.ok).toBe(false)
    if (!tooLong.ok) expect(tooLong.errors.some(e => e.path === 'name')).toBe(true)

    // 4. 与内置皮肤重名（如「默认」「黑曜鎏金」） -> 拒绝
    const builtInCollision = validateAndParseCustomMindmapSkin({
      rawJson: VALID_MINIMAL_LIGHT_JSON,
      nameOverride: '黑曜鎏金',
    })
    expect(builtInCollision.ok).toBe(false)
    if (!builtInCollision.ok) expect(builtInCollision.errors.some(e => e.message.includes('内置'))).toBe(true)

    // 5. 与已有自定义皮肤重名：默认拒绝并返回 duplicateExistingId；允许覆盖时复用原 id
    const existing: CustomMindmapSkinRecordV1 = {
      ...(renamed.ok ? renamed.record : ({} as CustomMindmapSkinRecordV1)),
      id: 'custom:existing-keep-id',
      label: '海盐青瓷',
    }
    const dupBlocked = validateAndParseCustomMindmapSkin({
      rawJson: VALID_MINIMAL_LIGHT_JSON,
      existingSkins: [existing],
      allowOverwrite: false,
    })
    expect(dupBlocked.ok).toBe(false)
    if (!dupBlocked.ok) {
      expect(dupBlocked.duplicateExistingId).toBe('custom:existing-keep-id')
      expect(dupBlocked.errors.some(e => e.path === 'name')).toBe(true)
    }

    const dupOverwritten = validateAndParseCustomMindmapSkin({
      rawJson: VALID_MINIMAL_LIGHT_JSON,
      existingSkins: [existing],
      allowOverwrite: true,
    })
    expect(dupOverwritten.ok).toBe(true)
    if (dupOverwritten.ok) {
      expect(dupOverwritten.record.id).toBe('custom:existing-keep-id')
      expect(dupOverwritten.record.label).toBe('海盐青瓷')
    }
  })

  it('严格拦截空输入、超大体积、畸形 JSON、非对象根与未知拼写错误字段', () => {
    expect(validateAndParseCustomMindmapSkin({ rawJson: '   ' }).ok).toBe(false)
    expect(validateAndParseCustomMindmapSkin({ rawJson: '{ invalid json' }).ok).toBe(false)
    expect(validateAndParseCustomMindmapSkin({ rawJson: '[]' }).ok).toBe(false)
    expect(validateAndParseCustomMindmapSkin({ rawJson: 'null' }).ok).toBe(false)
    expect(validateAndParseCustomMindmapSkin({ rawJson: '"text"' }).ok).toBe(false)

    // 超出体量上限（64 KB）直接拒绝
    const huge = `{"name":"x","padding":"${'a'.repeat(MAX_CUSTOM_MINDMAP_SKIN_JSON_BYTES + 128)}"}`
    const hugeRes = validateAndParseCustomMindmapSkin({ rawJson: huge })
    expect(hugeRes.ok).toBe(false)
    if (!hugeRes.ok) expect(hugeRes.errors[0].message).toMatch(/大小|上限|KB/i)

    // 顶层与嵌套拼写错误字段明确指出路径
    const typoObj = JSON.parse(VALID_MINIMAL_LIGHT_JSON)
    typoObj.backgroudColor = '#ffffff'
    typoObj.root.shapee = 'rectangle'
    const typoRes = validateAndParseCustomMindmapSkin({ rawJson: JSON.stringify(typoObj) })
    expect(typoRes.ok).toBe(false)
    if (!typoRes.ok) {
      expect(typoRes.errors.some(e => e.path === 'backgroudColor')).toBe(true)
      expect(typoRes.errors.some(e => e.path === 'root.shapee')).toBe(true)
    }
  })

  it('铁律零渐变拦截：任何 gradientStyle / startColor / endColor / CSS gradient 字符串均直接判非法', () => {
    // 1. gradientStyle: true
    const withGradFlag = JSON.parse(VALID_MINIMAL_LIGHT_JSON)
    withGradFlag.root.gradientStyle = true
    const r1 = validateAndParseCustomMindmapSkin({ rawJson: JSON.stringify(withGradFlag) })
    expect(r1.ok).toBe(false)
    if (!r1.ok) expect(r1.errors.some(e => e.path === 'root.gradientStyle' && e.message.includes('渐变'))).toBe(true)

    // 2. startColor / endColor 字段
    const withStops = JSON.parse(VALID_MINIMAL_LIGHT_JSON)
    withStops.second.startColor = '#ff0000'
    withStops.second.endColor = '#0000ff'
    const r2 = validateAndParseCustomMindmapSkin({ rawJson: JSON.stringify(withStops) })
    expect(r2.ok).toBe(false)
    if (!r2.ok) {
      expect(r2.errors.some(e => e.path === 'second.startColor')).toBe(true)
      expect(r2.errors.some(e => e.path === 'second.endColor')).toBe(true)
    }

    // 3. CSS linear-gradient / radial-gradient / conic-gradient 色值
    const withCssGrad = JSON.parse(VALID_MINIMAL_LIGHT_JSON)
    withCssGrad.backgroundColor = 'linear-gradient(90deg, #fff, #000)'
    withCssGrad.root.fillColor = 'RADIAL-GRADIENT(circle, #111, #222)'
    withCssGrad.lineColor = 'conic-gradient(#111, #222)'
    const r3 = validateAndParseCustomMindmapSkin({ rawJson: JSON.stringify(withCssGrad) })
    expect(r3.ok).toBe(false)
    if (!r3.ok) {
      expect(r3.errors.some(e => e.path === 'backgroundColor' && e.message.includes('渐变'))).toBe(true)
      expect(r3.errors.some(e => e.path === 'root.fillColor' && e.message.includes('渐变'))).toBe(true)
      expect(r3.errors.some(e => e.path === 'lineColor' && e.message.includes('渐变'))).toBe(true)
    }
  })

  it('字段级枚举、颜色、数值范围与多错一次性全量收集校验', () => {
    const broken = {
      name: '坏皮肤',
      mode: 'sepia', // 非法 mode
      backgroundColor: 'transparent', // 画布背景不允许 transparent
      lineColor: '#12345', // 非法十六进制
      lineStyle: 'zigzag', // 非法连线风格
      lineWidth: 99, // 越界
      lineDasharray: 'abc,-2', // 非法虚线
      pattern: { kind: 'dots', color: 'bad', size: 200 }, // 非法底纹色与尺寸
      rainbowColors: ['#111111'], // 少于 2 色
      root: { shape: 'star', fillColor: 'rgb(999, 0, 0)', color: '#ffffff', borderRadius: -5 },
      second: { fillColor: '#ffffff', color: 'not-color', borderWidth: 20 },
      node: { fillColor: 'transparent', color: '#222222', fontSize: 60 },
    }
    const res = validateAndParseCustomMindmapSkin({ rawJson: JSON.stringify(broken) })
    expect(res.ok).toBe(false)
    if (res.ok) return

    const paths = new Set(res.errors.map(e => e.path))
    expect(paths.has('mode')).toBe(true)
    expect(paths.has('backgroundColor')).toBe(true)
    expect(paths.has('lineColor')).toBe(true)
    expect(paths.has('lineStyle')).toBe(true)
    expect(paths.has('lineWidth')).toBe(true)
    expect(paths.has('lineDasharray')).toBe(true)
    expect(paths.has('pattern.color')).toBe(true)
    expect(paths.has('pattern.size')).toBe(true)
    expect(paths.has('rainbowColors')).toBe(true)
    expect(paths.has('root.shape')).toBe(true)
    expect(paths.has('root.fillColor')).toBe(true)
    expect(paths.has('root.borderRadius')).toBe(true)
    expect(paths.has('second.color')).toBe(true)
    expect(paths.has('second.borderWidth')).toBe(true)
    expect(paths.has('node.fontSize')).toBe(true)
  })

  it('持久化归一化兼容旧配置、过滤损坏条目、去重 id，删除后安全回退默认皮肤', () => {
    const parsed = validateAndParseCustomMindmapSkin({ rawJson: VALID_MINIMAL_LIGHT_JSON })
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return

    // 旧版无 mindmapCustomSkins 字段的应用设置安全收敛
    const legacySanitized = sanitizeAppSettingsForSave({ version: 1 })
    expect(legacySanitized.mindmapCustomSkins).toEqual([])

    // 混合有效项、重复 id 项与损坏项 -> 只保留有效唯一项
    const normalized = normalizeCustomMindmapSkins([
      parsed.record,
      { ...parsed.record }, // 重复 id
      null,
      'corrupt',
      { id: 'bad-prefix', label: '非法前缀', config: parsed.record.config },
      { id: 'custom:broken', label: '缺字段', config: { mode: 'light' } },
    ])
    expect(normalized).toHaveLength(1)
    expect(normalized[0].id).toBe(parsed.record.id)

    const saved = sanitizeAppSettingsForSave({ version: 1, mindmapCustomSkins: [parsed.record] })
    expect(saved.mindmapCustomSkins).toHaveLength(1)

    // 删除该自定义皮肤后，引用它的笔记安全回退到 default
    expect(resolveMindmapSkin(parsed.record.id, []).id).toBe('default')
  })
})
