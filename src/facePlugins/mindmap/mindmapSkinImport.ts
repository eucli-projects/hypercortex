import {
  defineCuratedMindmapSkin,
  type MindmapSkinDefinition,
  type MindmapSkinLineStyle,
  type MindmapSkinNodeShape,
  type MindmapSkinPatternKind,
  type MindmapSkinSurfaceSpec,
} from './mindmapSkinTypes'
import { MINDMAP_SKIN_CATALOG } from './mindmapSkins'

export const CUSTOM_MINDMAP_SKIN_ID_PREFIX = 'custom:'
export const MAX_CUSTOM_MINDMAP_SKIN_JSON_BYTES = 64 * 1024
export const MAX_CUSTOM_MINDMAP_SKIN_NAME_LENGTH = 24
export const MAX_CUSTOM_MINDMAP_SKIN_TAGLINE_LENGTH = 36

const CUSTOM_SKIN_ID_PATTERN = /^custom:[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/
const HEX_COLOR_PATTERN = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/
const RGB_COLOR_PATTERN = /^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/i
const RGBA_COLOR_PATTERN = /^rgba\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(0|1|0?\.\d+|1\.0+)\s*\)$/i
const DASHARRAY_PATTERN = /^\d+(?:\.\d+)?(?:\s*,\s*\d+(?:\.\d+)?)*$/
const GRADIENT_KEYWORD_PATTERN = /gradient\s*\(/i

const ALLOWED_MODES = new Set(['light', 'dark'])
const ALLOWED_LINE_STYLES = new Set<MindmapSkinLineStyle>(['straight', 'curve', 'direct'])
const ALLOWED_PATTERNS = new Set<MindmapSkinPatternKind>(['none', 'dots', 'grid', 'notebook'])
const ALLOWED_SHAPES = new Set<MindmapSkinNodeShape>([
  'rectangle',
  'roundedRectangle',
  'octagonalRectangle',
  'parallelogram',
  'ellipse',
])
const ALLOWED_FONT_WEIGHTS = new Set(['normal', 'bold', '400', '500', '600', '700', '800'])

const ALLOWED_TOP_KEYS = new Set([
  'name',
  'tagline',
  'mode',
  'backgroundColor',
  'pattern',
  'fontFamily',
  'paddingX',
  'paddingY',
  'lineStyle',
  'lineColor',
  'lineWidth',
  'lineRadius',
  'lineDasharray',
  'showLineMarker',
  'nodeUseLineStyle',
  'generalizationLineColor',
  'associativeLineColor',
  'associativeLineActiveColor',
  'associativeLineTextColor',
  'rainbowColors',
  'root',
  'second',
  'node',
  'generalization',
  'surface',
])

const ALLOWED_PATTERN_KEYS = new Set(['kind', 'color', 'size'])
const ALLOWED_NODE_KEYS = new Set([
  'shape',
  'fillColor',
  'color',
  'borderColor',
  'borderWidth',
  'borderDasharray',
  'borderRadius',
  'fontSize',
  'fontWeight',
  'hoverRectColor',
  'hoverRectRadius',
  'gradientStyle',
  'startColor',
  'endColor',
])
const ALLOWED_SURFACE_KEYS = new Set([
  'surfaceBg',
  'surfaceSoft',
  'surfaceMuted',
  'text',
  'textMuted',
  'textSubtle',
  'accent',
  'accentSoft',
  'shadow',
])

const BUILTIN_SKIN_LABELS = new Set(MINDMAP_SKIN_CATALOG.map(s => s.label.trim().toLowerCase()))

export type CustomMindmapSkinNodeConfig = {
  shape: MindmapSkinNodeShape
  fillColor: string
  color: string
  borderColor: string
  borderWidth: number
  borderDasharray: string
  borderRadius: number
  fontSize: number
  fontWeight: string
  hoverRectColor: string
  hoverRectRadius: number
}

export type CustomMindmapSkinConfigV1 = {
  mode: 'light' | 'dark'
  backgroundColor: string
  pattern?: { kind: MindmapSkinPatternKind; color: string; size: number }
  fontFamily?: string
  paddingX: number
  paddingY: number
  lineStyle: MindmapSkinLineStyle
  lineColor: string
  lineWidth: number
  lineRadius: number
  lineDasharray: string
  showLineMarker: boolean
  nodeUseLineStyle: boolean
  generalizationLineColor: string
  associativeLineColor: string
  associativeLineActiveColor: string
  associativeLineTextColor: string
  rainbowColors: string[]
  root: CustomMindmapSkinNodeConfig
  second: CustomMindmapSkinNodeConfig
  node: CustomMindmapSkinNodeConfig
  generalization: CustomMindmapSkinNodeConfig
  surface: MindmapSkinSurfaceSpec
}

export type CustomMindmapSkinRecordV1 = {
  id: string
  label: string
  tagline: string
  config: CustomMindmapSkinConfigV1
}

export type MindmapSkinValidationError = {
  path: string
  message: string
}

export type MindmapSkinImportResult =
  | { ok: true; record: CustomMindmapSkinRecordV1; previewDefinition: MindmapSkinDefinition }
  | { ok: false; errors: MindmapSkinValidationError[]; duplicateExistingId?: string }

/** 可直接复制或一键填入的合法纯色皮肤 JSON 模板（零渐变）。 */
export const MINDMAP_SKIN_IMPORT_TEMPLATE_JSON = JSON.stringify(
  {
    name: '青瓷雅韵',
    tagline: '青釉纸底 · 曲线圆卡',
    mode: 'light',
    backgroundColor: '#eef5f3',
    pattern: { kind: 'dots', color: '#bfd4ce', size: 22 },
    lineStyle: 'curve',
    lineColor: '#2c6e63',
    lineWidth: 1.8,
    lineRadius: 6,
    lineDasharray: 'none',
    showLineMarker: false,
    nodeUseLineStyle: false,
    rainbowColors: ['#2c6e63', '#3b7496', '#b56d45', '#6b5a8e', '#748a42', '#a8536a'],
    root: {
      shape: 'roundedRectangle',
      fillColor: '#1f5a50',
      color: '#f4faf8',
      borderColor: 'transparent',
      borderWidth: 0,
      borderRadius: 18,
    },
    second: {
      shape: 'rectangle',
      fillColor: '#ffffff',
      color: '#1b3d37',
      borderColor: '#9cc4ba',
      borderWidth: 1.5,
      borderRadius: 10,
    },
    node: {
      fillColor: '#e2f0ec',
      color: '#234a43',
      borderColor: 'transparent',
      borderWidth: 0,
      borderRadius: 8,
    },
  },
  null,
  2,
)

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function parseHexToRgb(color: string): readonly [number, number, number] | null {
  const raw = color.trim().toLowerCase()
  if (!raw.startsWith('#')) return null
  const hex = raw.slice(1)
  if (hex.length === 3) {
    return [
      parseInt(hex[0] + hex[0], 16),
      parseInt(hex[1] + hex[1], 16),
      parseInt(hex[2] + hex[2], 16),
    ]
  }
  if (hex.length === 6) {
    return [
      parseInt(hex.slice(0, 2), 16),
      parseInt(hex.slice(2, 4), 16),
      parseInt(hex.slice(4, 6), 16),
    ]
  }
  return null
}

function toHex2(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')
}

function mixSimpleHex(a: string, b: string, weightA: number): string {
  const rgbA = parseHexToRgb(a)
  const rgbB = parseHexToRgb(b)
  if (!rgbA || !rgbB) return a
  const wA = Math.max(0, Math.min(1, weightA))
  const wB = 1 - wA
  return `#${toHex2(rgbA[0] * wA + rgbB[0] * wB)}${toHex2(rgbA[1] * wA + rgbB[1] * wB)}${toHex2(rgbA[2] * wA + rgbB[2] * wB)}`
}

function validateColorString(
  raw: unknown,
  path: string,
  errors: MindmapSkinValidationError[],
  opts: { required: boolean; allowTransparent?: boolean; fallback?: string },
): string {
  if (raw === undefined) {
    if (opts.required) errors.push({ path, message: `缺少必填颜色字段 ${path}` })
    return opts.fallback ?? '#000000'
  }
  if (typeof raw !== 'string') {
    errors.push({ path, message: `${path} 必须是合法颜色字符串` })
    return opts.fallback ?? '#000000'
  }
  const trimmed = raw.trim()
  if (!trimmed) {
    errors.push({ path, message: `${path} 不能为空字符串` })
    return opts.fallback ?? '#000000'
  }
  if (GRADIENT_KEYWORD_PATTERN.test(trimmed)) {
    errors.push({ path, message: `${path} 严禁使用渐变色（不支持 gradient 语法）` })
    return opts.fallback ?? '#000000'
  }
  if (trimmed.toLowerCase() === 'transparent') {
    if (opts.allowTransparent) return 'transparent'
    errors.push({ path, message: `${path} 不允许使用 transparent，请提供实体纯色` })
    return opts.fallback ?? '#000000'
  }
  if (HEX_COLOR_PATTERN.test(trimmed)) return trimmed
  const rgb = trimmed.match(RGB_COLOR_PATTERN)
  if (rgb) {
    const channels = [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])]
    if (channels.every(c => c >= 0 && c <= 255)) return trimmed
  }
  const rgba = trimmed.match(RGBA_COLOR_PATTERN)
  if (rgba) {
    const channels = [Number(rgba[1]), Number(rgba[2]), Number(rgba[3])]
    const alpha = Number(rgba[4])
    if (channels.every(c => c >= 0 && c <= 255) && alpha >= 0 && alpha <= 1) return trimmed
  }
  errors.push({ path, message: `${path} 颜色格式不合法（支持 #RGB / #RRGGBB / rgb() / rgba()）` })
  return opts.fallback ?? '#000000'
}

function validateNumberInRange(
  raw: unknown,
  path: string,
  min: number,
  max: number,
  fallback: number,
  errors: MindmapSkinValidationError[],
): number {
  if (raw === undefined) return fallback
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    errors.push({ path, message: `${path} 必须是有限数字` })
    return fallback
  }
  if (raw < min || raw > max) {
    errors.push({ path, message: `${path} 超出允许范围 ${min} ~ ${max}` })
    return fallback
  }
  return raw
}

function validateDasharray(raw: unknown, path: string, fallback: string, errors: MindmapSkinValidationError[]): string {
  if (raw === undefined) return fallback
  if (typeof raw !== 'string') {
    errors.push({ path, message: `${path} 必须是字符串（如 "none" 或 "6,4"）` })
    return fallback
  }
  const trimmed = raw.trim()
  if (trimmed === 'none' || DASHARRAY_PATTERN.test(trimmed)) return trimmed
  errors.push({ path, message: `${path} 虚线格式不合法（示例："none" 或 "6,4"）` })
  return fallback
}

function validateNodeSection(
  raw: unknown,
  path: string,
  defaults: {
    required: boolean
    allowTransparentFill: boolean
    defaultFill: string
    defaultColor: string
    defaultBorderColor: string
    defaultBorderWidth: number
    defaultRadius: number
    defaultFontSize: number
    defaultFontWeight: string
    defaultHover: string
  },
  errors: MindmapSkinValidationError[],
): CustomMindmapSkinNodeConfig {
  const fallback: CustomMindmapSkinNodeConfig = {
    shape: 'rectangle',
    fillColor: defaults.defaultFill,
    color: defaults.defaultColor,
    borderColor: defaults.defaultBorderColor,
    borderWidth: defaults.defaultBorderWidth,
    borderDasharray: 'none',
    borderRadius: defaults.defaultRadius,
    fontSize: defaults.defaultFontSize,
    fontWeight: defaults.defaultFontWeight,
    hoverRectColor: defaults.defaultHover,
    hoverRectRadius: Math.min(12, Math.max(2, defaults.defaultRadius)),
  }
  if (raw === undefined) {
    if (defaults.required) errors.push({ path, message: `缺少必填对象 ${path}` })
    return fallback
  }
  if (!isPlainRecord(raw)) {
    errors.push({ path, message: `${path} 必须是 JSON 对象` })
    return fallback
  }
  for (const key of Object.keys(raw)) {
    if (!ALLOWED_NODE_KEYS.has(key)) {
      errors.push({ path: `${path}.${key}`, message: `未知字段 ${path}.${key}，请检查拼写` })
    }
  }
  if (raw.gradientStyle === true) {
    errors.push({ path: `${path}.gradientStyle`, message: '严禁启用渐变色（gradientStyle 不可为 true）' })
  } else if (raw.gradientStyle !== undefined && typeof raw.gradientStyle !== 'boolean') {
    errors.push({ path: `${path}.gradientStyle`, message: `${path}.gradientStyle 必须是布尔值且禁止启用渐变` })
  }
  if ('startColor' in raw) {
    errors.push({ path: `${path}.startColor`, message: '严禁使用渐变色字段 startColor' })
  }
  if ('endColor' in raw) {
    errors.push({ path: `${path}.endColor`, message: '严禁使用渐变色字段 endColor' })
  }

  let shape: MindmapSkinNodeShape = 'rectangle'
  if (raw.shape !== undefined) {
    if (typeof raw.shape === 'string' && ALLOWED_SHAPES.has(raw.shape as MindmapSkinNodeShape)) {
      shape = raw.shape as MindmapSkinNodeShape
    } else {
      errors.push({ path: `${path}.shape`, message: `${path}.shape 取值非法，可选：rectangle / roundedRectangle / octagonalRectangle / parallelogram / ellipse` })
    }
  }

  const fillColor = validateColorString(raw.fillColor, `${path}.fillColor`, errors, {
    required: defaults.required && !defaults.allowTransparentFill,
    allowTransparent: defaults.allowTransparentFill,
    fallback: defaults.defaultFill,
  })
  const color = validateColorString(raw.color, `${path}.color`, errors, {
    required: defaults.required,
    allowTransparent: false,
    fallback: defaults.defaultColor,
  })
  const borderColor = validateColorString(raw.borderColor, `${path}.borderColor`, errors, {
    required: false,
    allowTransparent: true,
    fallback: defaults.defaultBorderColor,
  })
  const defaultBw = borderColor !== 'transparent' ? Math.max(1, defaults.defaultBorderWidth) : 0
  const borderWidth = validateNumberInRange(raw.borderWidth, `${path}.borderWidth`, 0, 6, defaultBw, errors)
  const borderDasharray = validateDasharray(raw.borderDasharray, `${path}.borderDasharray`, 'none', errors)
  const borderRadius = validateNumberInRange(raw.borderRadius, `${path}.borderRadius`, 0, 32, defaults.defaultRadius, errors)
  const fontSize = validateNumberInRange(raw.fontSize, `${path}.fontSize`, 11, 28, defaults.defaultFontSize, errors)

  let fontWeight = defaults.defaultFontWeight
  if (raw.fontWeight !== undefined) {
    const fw = String(raw.fontWeight).trim()
    if (ALLOWED_FONT_WEIGHTS.has(fw)) fontWeight = fw
    else errors.push({ path: `${path}.fontWeight`, message: `${path}.fontWeight 取值非法（可选 normal / bold / 400~800）` })
  }

  const hoverRectColor = validateColorString(raw.hoverRectColor, `${path}.hoverRectColor`, errors, {
    required: false,
    allowTransparent: false,
    fallback: defaults.defaultHover,
  })
  const hoverRectRadius = validateNumberInRange(
    raw.hoverRectRadius,
    `${path}.hoverRectRadius`,
    0,
    24,
    Math.min(12, Math.max(2, borderRadius)),
    errors,
  )

  return {
    shape,
    fillColor,
    color,
    borderColor,
    borderWidth,
    borderDasharray,
    borderRadius,
    fontSize,
    fontWeight,
    hoverRectColor,
    hoverRectRadius,
  }
}

function buildDefaultRainbowPalette(mode: 'light' | 'dark', lineColor: string, accentColor: string): string[] {
  const base = mode === 'dark'
    ? ['#38bdf8', '#34d399', '#fbbf24', '#f472b6', '#a78bfa', '#fb923c']
    : ['#2563eb', '#1f8a5b', '#c07a1c', '#c04b3b', '#7c52b8', '#475569']
  const list = [lineColor, accentColor, ...base]
  const unique: string[] = []
  for (const c of list) {
    const low = c.toLowerCase()
    if (!unique.some(item => item.toLowerCase() === low)) unique.push(c)
    if (unique.length >= 6) break
  }
  return unique
}

function deriveSurfaceSpec(
  mode: 'light' | 'dark',
  backgroundColor: string,
  rootFill: string,
  secondFill: string,
  secondText: string,
  lineColor: string,
  rawSurface: unknown,
  errors: MindmapSkinValidationError[],
): MindmapSkinSurfaceSpec {
  const dark = mode === 'dark'
  const fallbackText = dark ? '#eef2ff' : '#1f2328'
  const textBase = secondText || fallbackText
  const defaultSurfaceBg = dark
    ? mixSimpleHex(backgroundColor, '#ffffff', 0.92)
    : (secondFill !== 'transparent' ? secondFill : mixSimpleHex(backgroundColor, '#ffffff', 0.4))
  const defaultSurfaceSoft = dark
    ? mixSimpleHex(backgroundColor, '#ffffff', 0.84)
    : mixSimpleHex(backgroundColor, textBase, 0.92)
  const defaultSurfaceMuted = dark
    ? mixSimpleHex(backgroundColor, '#ffffff', 0.74)
    : mixSimpleHex(backgroundColor, textBase, 0.84)
  const defaultAccent = lineColor || rootFill
  const derived: MindmapSkinSurfaceSpec = {
    dark,
    canvasBg: backgroundColor,
    surfaceBg: defaultSurfaceBg,
    surfaceSoft: defaultSurfaceSoft,
    surfaceMuted: defaultSurfaceMuted,
    text: textBase,
    textMuted: mixSimpleHex(textBase, backgroundColor, 0.72),
    textSubtle: mixSimpleHex(textBase, backgroundColor, 0.48),
    accent: defaultAccent,
    accentSoft: dark ? 'rgba(255, 255, 255, 0.14)' : mixSimpleHex(backgroundColor, defaultAccent, 0.84),
    shadow: dark ? 'rgba(0, 0, 0, 0.4)' : 'rgba(15, 23, 42, 0.08)',
  }
  if (rawSurface === undefined) return derived
  if (!isPlainRecord(rawSurface)) {
    errors.push({ path: 'surface', message: 'surface 必须是 JSON 对象' })
    return derived
  }
  for (const key of Object.keys(rawSurface)) {
    if (!ALLOWED_SURFACE_KEYS.has(key)) {
      errors.push({ path: `surface.${key}`, message: `未知字段 surface.${key}` })
    }
  }
  return {
    dark,
    canvasBg: backgroundColor,
    surfaceBg: validateColorString(rawSurface.surfaceBg, 'surface.surfaceBg', errors, { required: false, fallback: derived.surfaceBg }),
    surfaceSoft: validateColorString(rawSurface.surfaceSoft, 'surface.surfaceSoft', errors, { required: false, fallback: derived.surfaceSoft }),
    surfaceMuted: validateColorString(rawSurface.surfaceMuted, 'surface.surfaceMuted', errors, { required: false, fallback: derived.surfaceMuted }),
    text: validateColorString(rawSurface.text, 'surface.text', errors, { required: false, fallback: derived.text }),
    textMuted: validateColorString(rawSurface.textMuted, 'surface.textMuted', errors, { required: false, fallback: derived.textMuted }),
    textSubtle: validateColorString(rawSurface.textSubtle, 'surface.textSubtle', errors, { required: false, fallback: derived.textSubtle }),
    accent: validateColorString(rawSurface.accent, 'surface.accent', errors, { required: false, fallback: derived.accent }),
    accentSoft: validateColorString(rawSurface.accentSoft, 'surface.accentSoft', errors, { required: false, fallback: derived.accentSoft }),
    shadow: typeof rawSurface.shadow === 'string' && rawSurface.shadow.trim() && !GRADIENT_KEYWORD_PATTERN.test(rawSurface.shadow)
      ? rawSurface.shadow.trim()
      : derived.shadow,
  }
}

function buildCustomSkinId(label: string, existingIds: ReadonlySet<string>): string {
  const asciiSlug = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24)
  const prefix = asciiSlug || 'skin'
  const stamp = Date.now().toString(36)
  const rand = Math.random().toString(36).slice(2, 6)
  let candidate = `${CUSTOM_MINDMAP_SKIN_ID_PREFIX}${prefix}-${stamp}-${rand}`.slice(0, 68)
  let seq = 1
  while (existingIds.has(candidate) || !CUSTOM_SKIN_ID_PATTERN.test(candidate)) {
    candidate = `${CUSTOM_MINDMAP_SKIN_ID_PREFIX}skin-${stamp}-${seq++}`
  }
  return candidate
}

function buildDefaultTagline(mode: 'light' | 'dark', lineStyle: MindmapSkinLineStyle, nodeUseLineStyle: boolean): string {
  const modeText = mode === 'dark' ? '自定义深色' : '自定义浅色'
  if (nodeUseLineStyle) return `${modeText} · 底线风格`
  if (lineStyle === 'direct') return `${modeText} · 直连矢量`
  if (lineStyle === 'straight') return `${modeText} · 直角折线`
  return `${modeText} · 曲线连线`
}

/**
 * 外部皮肤 JSON 权威解析与严格校验器（校验按钮与导入提交共用同一事实源）：
 * - 一次性收集全部语法/结构/颜色/范围/拼写/命名冲突错误；
 * - 彻底封杀一切渐变色字段与 CSS gradient 语法；
 * - 通过时直接返回持久化记录与可立即预览的皮肤定义。
 */
export function validateAndParseCustomMindmapSkin(input: {
  rawJson: string
  nameOverride?: string
  existingSkins?: readonly CustomMindmapSkinRecordV1[]
  allowOverwrite?: boolean
}): MindmapSkinImportResult {
  const raw = String(input.rawJson ?? '')
  const trimmed = raw.trim()
  if (!trimmed) {
    return { ok: false, errors: [{ path: 'json', message: '请先选择 JSON 文件或粘贴皮肤 JSON 内容' }] }
  }
  const byteSize = new TextEncoder().encode(raw).length
  if (byteSize > MAX_CUSTOM_MINDMAP_SKIN_JSON_BYTES) {
    return {
      ok: false,
      errors: [{ path: 'json', message: `JSON 体积超出 64 KB 上限（当前约 ${Math.ceil(byteSize / 1024)} KB）` }],
    }
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(trimmed)
  } catch (err: any) {
    return {
      ok: false,
      errors: [{ path: 'json', message: `JSON 语法错误：${String(err?.message || '无法解析')}` }],
    }
  }
  if (!isPlainRecord(parsed)) {
    return { ok: false, errors: [{ path: 'json', message: '皮肤 JSON 根节点必须是一个对象 {...}' }] }
  }

  const errors: MindmapSkinValidationError[] = []
  for (const key of Object.keys(parsed)) {
    if (!ALLOWED_TOP_KEYS.has(key)) {
      errors.push({ path: key, message: `未知字段 "${key}"，请检查字段名拼写` })
    }
  }

  // 名称解析与冲突检测
  const overrideName = String(input.nameOverride ?? '').trim()
  const jsonName = typeof parsed.name === 'string' ? parsed.name.trim() : ''
  if (parsed.name !== undefined && typeof parsed.name !== 'string') {
    errors.push({ path: 'name', message: 'name 必须是字符串' })
  }
  const finalLabel = overrideName || jsonName
  let duplicateExistingId: string | undefined
  if (!finalLabel) {
    errors.push({ path: 'name', message: '请填写皮肤名称，或在 JSON 中提供 name 字段' })
  } else if (finalLabel.length > MAX_CUSTOM_MINDMAP_SKIN_NAME_LENGTH) {
    errors.push({ path: 'name', message: `皮肤名称长度不能超过 ${MAX_CUSTOM_MINDMAP_SKIN_NAME_LENGTH} 个字符` })
  } else if (BUILTIN_SKIN_LABELS.has(finalLabel.toLowerCase())) {
    errors.push({ path: 'name', message: `名称「${finalLabel}」与内置皮肤重名，请更换名称` })
  } else {
    const existingList = input.existingSkins ?? []
    const matched = existingList.find(item => item.label.trim().toLowerCase() === finalLabel.toLowerCase())
    if (matched) {
      duplicateExistingId = matched.id
      if (!input.allowOverwrite) {
        errors.push({ path: 'name', message: `已存在同名自定义皮肤「${finalLabel}」，可改名或勾选覆盖` })
      }
    }
  }

  // 明暗模式
  let mode: 'light' | 'dark' = 'light'
  if (typeof parsed.mode === 'string' && ALLOWED_MODES.has(parsed.mode)) {
    mode = parsed.mode as 'light' | 'dark'
  } else {
    errors.push({ path: 'mode', message: 'mode 必填，仅支持 "light" 或 "dark"' })
  }

  const backgroundColor = validateColorString(parsed.backgroundColor, 'backgroundColor', errors, {
    required: true,
    allowTransparent: false,
    fallback: mode === 'dark' ? '#14171f' : '#f5f4ed',
  })
  const lineColor = validateColorString(parsed.lineColor, 'lineColor', errors, {
    required: true,
    allowTransparent: false,
    fallback: mode === 'dark' ? '#38bdf8' : '#2563eb',
  })

  // 连线与基础数值
  let lineStyle: MindmapSkinLineStyle = 'curve'
  if (parsed.lineStyle !== undefined) {
    if (typeof parsed.lineStyle === 'string' && ALLOWED_LINE_STYLES.has(parsed.lineStyle as MindmapSkinLineStyle)) {
      lineStyle = parsed.lineStyle as MindmapSkinLineStyle
    } else {
      errors.push({ path: 'lineStyle', message: 'lineStyle 取值非法，可选：straight / curve / direct' })
    }
  }
  const lineWidth = validateNumberInRange(parsed.lineWidth, 'lineWidth', 0.5, 8, 1.6, errors)
  const lineRadius = validateNumberInRange(parsed.lineRadius, 'lineRadius', 0, 24, 5, errors)
  const lineDasharray = validateDasharray(parsed.lineDasharray, 'lineDasharray', 'none', errors)
  const paddingX = validateNumberInRange(parsed.paddingX, 'paddingX', 6, 40, 16, errors)
  const paddingY = validateNumberInRange(parsed.paddingY, 'paddingY', 2, 24, 6, errors)

  let showLineMarker = false
  if (parsed.showLineMarker !== undefined) {
    if (typeof parsed.showLineMarker === 'boolean') showLineMarker = parsed.showLineMarker
    else errors.push({ path: 'showLineMarker', message: 'showLineMarker 必须是布尔值' })
  }
  let nodeUseLineStyle = false
  if (parsed.nodeUseLineStyle !== undefined) {
    if (typeof parsed.nodeUseLineStyle === 'boolean') nodeUseLineStyle = parsed.nodeUseLineStyle
    else errors.push({ path: 'nodeUseLineStyle', message: 'nodeUseLineStyle 必须是布尔值' })
  }

  // 底纹校验
  let pattern: { kind: MindmapSkinPatternKind; color: string; size: number } | undefined
  if (parsed.pattern !== undefined) {
    if (!isPlainRecord(parsed.pattern)) {
      errors.push({ path: 'pattern', message: 'pattern 必须是 JSON 对象' })
    } else {
      for (const key of Object.keys(parsed.pattern)) {
        if (!ALLOWED_PATTERN_KEYS.has(key)) {
          errors.push({ path: `pattern.${key}`, message: `未知字段 pattern.${key}` })
        }
      }
      const rawKind = parsed.pattern.kind
      if (typeof rawKind !== 'string' || !ALLOWED_PATTERNS.has(rawKind as MindmapSkinPatternKind)) {
        errors.push({ path: 'pattern.kind', message: 'pattern.kind 取值非法，可选：none / dots / grid / notebook' })
      } else if (rawKind !== 'none') {
        const pColor = validateColorString(parsed.pattern.color, 'pattern.color', errors, {
          required: true,
          allowTransparent: false,
          fallback: 'rgba(120,120,120,0.16)',
        })
        const pSize = validateNumberInRange(parsed.pattern.size, 'pattern.size', 8, 64, 24, errors)
        pattern = { kind: rawKind as MindmapSkinPatternKind, color: pColor, size: pSize }
      }
    }
  }

  // 各层级节点配置校验
  const root = validateNodeSection(
    parsed.root,
    'root',
    {
      required: true,
      allowTransparentFill: false,
      defaultFill: lineColor,
      defaultColor: '#ffffff',
      defaultBorderColor: 'transparent',
      defaultBorderWidth: 0,
      defaultRadius: 8,
      defaultFontSize: 16,
      defaultFontWeight: 'bold',
      defaultHover: lineColor,
    },
    errors,
  )
  const second = validateNodeSection(
    parsed.second,
    'second',
    {
      required: true,
      allowTransparentFill: false,
      defaultFill: mode === 'dark' ? '#1c212b' : '#ffffff',
      defaultColor: mode === 'dark' ? '#eef2ff' : '#1f2328',
      defaultBorderColor: lineColor,
      defaultBorderWidth: 1.5,
      defaultRadius: 8,
      defaultFontSize: 15,
      defaultFontWeight: '600',
      defaultHover: lineColor,
    },
    errors,
  )
  const node = validateNodeSection(
    parsed.node,
    'node',
    {
      required: true,
      allowTransparentFill: true,
      defaultFill: 'transparent',
      defaultColor: second.color,
      defaultBorderColor: 'transparent',
      defaultBorderWidth: 0,
      defaultRadius: 6,
      defaultFontSize: 14,
      defaultFontWeight: 'normal',
      defaultHover: lineColor,
    },
    errors,
  )
  const generalization = validateNodeSection(
    parsed.generalization,
    'generalization',
    {
      required: false,
      allowTransparentFill: false,
      defaultFill: second.fillColor,
      defaultColor: second.color,
      defaultBorderColor: second.borderColor === 'transparent' ? lineColor : second.borderColor,
      defaultBorderWidth: 1,
      defaultRadius: second.borderRadius,
      defaultFontSize: 14,
      defaultFontWeight: 'normal',
      defaultHover: lineColor,
    },
    errors,
  )

  // 彩虹色板校验
  let rainbowColors = buildDefaultRainbowPalette(mode, lineColor, root.fillColor)
  if (parsed.rainbowColors !== undefined) {
    if (!Array.isArray(parsed.rainbowColors)) {
      errors.push({ path: 'rainbowColors', message: 'rainbowColors 必须是颜色字符串数组' })
    } else if (parsed.rainbowColors.length < 2 || parsed.rainbowColors.length > 12) {
      errors.push({ path: 'rainbowColors', message: 'rainbowColors 至少需要 2 个颜色，最多 12 个颜色' })
    } else {
      const checked: string[] = []
      parsed.rainbowColors.forEach((item, idx) => {
        checked.push(
          validateColorString(item, `rainbowColors[${idx}]`, errors, {
            required: true,
            allowTransparent: false,
            fallback: lineColor,
          }),
        )
      })
      rainbowColors = checked
    }
  }

  const generalizationLineColor = validateColorString(parsed.generalizationLineColor, 'generalizationLineColor', errors, {
    required: false,
    fallback: lineColor,
  })
  const associativeLineColor = validateColorString(parsed.associativeLineColor, 'associativeLineColor', errors, {
    required: false,
    fallback: lineColor,
  })
  const associativeLineActiveColor = validateColorString(parsed.associativeLineActiveColor, 'associativeLineActiveColor', errors, {
    required: false,
    fallback: root.fillColor,
  })
  const associativeLineTextColor = validateColorString(parsed.associativeLineTextColor, 'associativeLineTextColor', errors, {
    required: false,
    fallback: second.color,
  })

  let fontFamily: string | undefined
  if (parsed.fontFamily !== undefined) {
    if (typeof parsed.fontFamily === 'string' && parsed.fontFamily.trim().length > 0 && parsed.fontFamily.trim().length <= 120) {
      fontFamily = parsed.fontFamily.trim()
    } else {
      errors.push({ path: 'fontFamily', message: 'fontFamily 必须是非空字符串且不超过 120 个字符' })
    }
  }

  let tagline = buildDefaultTagline(mode, lineStyle, nodeUseLineStyle)
  if (parsed.tagline !== undefined) {
    if (typeof parsed.tagline !== 'string') {
      errors.push({ path: 'tagline', message: 'tagline 必须是字符串' })
    } else if (parsed.tagline.trim().length > MAX_CUSTOM_MINDMAP_SKIN_TAGLINE_LENGTH) {
      errors.push({ path: 'tagline', message: `tagline 长度不能超过 ${MAX_CUSTOM_MINDMAP_SKIN_TAGLINE_LENGTH} 个字符` })
    } else if (parsed.tagline.trim()) {
      tagline = parsed.tagline.trim()
    }
  }

  const surface = deriveSurfaceSpec(mode, backgroundColor, root.fillColor, second.fillColor, second.color, lineColor, parsed.surface, errors)

  if (errors.length > 0) {
    return { ok: false, errors, duplicateExistingId }
  }

  const existingIds = new Set((input.existingSkins ?? []).map(item => item.id))
  const id = duplicateExistingId && input.allowOverwrite ? duplicateExistingId : buildCustomSkinId(finalLabel, existingIds)

  const record: CustomMindmapSkinRecordV1 = {
    id,
    label: finalLabel,
    tagline,
    config: {
      mode,
      backgroundColor,
      ...(pattern ? { pattern } : {}),
      ...(fontFamily ? { fontFamily } : {}),
      paddingX,
      paddingY,
      lineStyle,
      lineColor,
      lineWidth,
      lineRadius,
      lineDasharray,
      showLineMarker,
      nodeUseLineStyle,
      generalizationLineColor,
      associativeLineColor,
      associativeLineActiveColor,
      associativeLineTextColor,
      rainbowColors,
      root,
      second,
      node,
      generalization,
      surface,
    },
  }

  return { ok: true, record, previewDefinition: compileCustomMindmapSkin(record) }
}

/** 将已校验持久化的自定义皮肤记录编译为运行时 MindmapSkinDefinition（与内置皮肤同构消费）。 */
export function compileCustomMindmapSkin(record: CustomMindmapSkinRecordV1): MindmapSkinDefinition {
  const c = record.config
  const compiled = defineCuratedMindmapSkin({
    id: record.id,
    label: record.label,
    tagline: record.tagline,
    category: c.mode,
    backgroundColor: c.backgroundColor,
    pattern: c.pattern,
    fontFamily: c.fontFamily,
    paddingX: c.paddingX,
    paddingY: c.paddingY,
    lineWidth: c.lineWidth,
    lineColor: c.lineColor,
    lineDasharray: c.lineDasharray,
    lineStyle: c.lineStyle,
    lineRadius: c.lineRadius,
    showLineMarker: c.showLineMarker,
    nodeUseLineStyle: c.nodeUseLineStyle,
    generalizationLineColor: c.generalizationLineColor,
    associativeLineColor: c.associativeLineColor,
    associativeLineActiveColor: c.associativeLineActiveColor,
    associativeLineTextColor: c.associativeLineTextColor,
    rainbowColors: c.rainbowColors,
    surface: c.surface,
    root: c.root,
    second: c.second,
    node: c.node,
    generalization: c.generalization,
  })
  return { ...compiled, isCustom: true }
}

/** 应用设置读取/写回归一化：过滤非法或损坏的旧数据项，保持唯一合法自定义皮肤数组。 */
export function normalizeCustomMindmapSkins(raw: unknown): CustomMindmapSkinRecordV1[] {
  if (!Array.isArray(raw)) return []
  const out: CustomMindmapSkinRecordV1[] = []
  const seenIds = new Set<string>()
  const seenLabels = new Set<string>()
  for (const item of raw) {
    if (!isPlainRecord(item)) continue
    const id = typeof item.id === 'string' ? item.id.trim() : ''
    const label = typeof item.label === 'string' ? item.label.trim() : ''
    if (!CUSTOM_SKIN_ID_PATTERN.test(id) || seenIds.has(id)) continue
    if (!label || seenLabels.has(label.toLowerCase())) continue
    if (!isPlainRecord(item.config)) continue
    const cfg = item.config
    const rawSurface = isPlainRecord(cfg.surface)
      ? {
          surfaceBg: cfg.surface.surfaceBg,
          surfaceSoft: cfg.surface.surfaceSoft,
          surfaceMuted: cfg.surface.surfaceMuted,
          text: cfg.surface.text,
          textMuted: cfg.surface.textMuted,
          textSubtle: cfg.surface.textSubtle,
          accent: cfg.surface.accent,
          accentSoft: cfg.surface.accentSoft,
          shadow: cfg.surface.shadow,
        }
      : undefined
    const candidateJson = JSON.stringify({
      name: label,
      tagline: typeof item.tagline === 'string' ? item.tagline : undefined,
      mode: cfg.mode,
      backgroundColor: cfg.backgroundColor,
      pattern: cfg.pattern,
      fontFamily: cfg.fontFamily,
      paddingX: cfg.paddingX,
      paddingY: cfg.paddingY,
      lineStyle: cfg.lineStyle,
      lineColor: cfg.lineColor,
      lineWidth: cfg.lineWidth,
      lineRadius: cfg.lineRadius,
      lineDasharray: cfg.lineDasharray,
      showLineMarker: cfg.showLineMarker,
      nodeUseLineStyle: cfg.nodeUseLineStyle,
      generalizationLineColor: cfg.generalizationLineColor,
      associativeLineColor: cfg.associativeLineColor,
      associativeLineActiveColor: cfg.associativeLineActiveColor,
      associativeLineTextColor: cfg.associativeLineTextColor,
      rainbowColors: cfg.rainbowColors,
      root: cfg.root,
      second: cfg.second,
      node: cfg.node,
      generalization: cfg.generalization,
      surface: rawSurface,
    })
    const rechecked = validateAndParseCustomMindmapSkin({ rawJson: candidateJson, nameOverride: label })
    if (!rechecked.ok) continue
    seenIds.add(id)
    seenLabels.add(label.toLowerCase())
    out.push({ ...rechecked.record, id })
  }
  return out
}
