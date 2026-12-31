import { chordFromKeyboardEvent, normalizeMainKey } from '../shortcuts'

export type VideoSpeedPresetV1 = {
  id: string
  rate: number
  shortcut: string
}

export const MIN_VIDEO_SPEED_RATE = 0.25
export const MAX_VIDEO_SPEED_RATE = 8
export const MAX_VIDEO_SPEED_PRESETS = 12

export const DEFAULT_VIDEO_SPEED_PRESETS: readonly VideoSpeedPresetV1[] = [
  { id: 'preset-1_5x', rate: 1.5, shortcut: 'Z' },
  { id: 'preset-2x', rate: 2, shortcut: 'X' },
  { id: 'preset-3x', rate: 3, shortcut: 'C' },
]

const CANDIDATE_RATES = [1.25, 1.5, 1.75, 2, 2.5, 3, 0.75, 0.5, 4, 1.1]

export function cloneDefaultVideoSpeedPresets(): VideoSpeedPresetV1[] {
  return DEFAULT_VIDEO_SPEED_PRESETS.map(item => ({ ...item }))
}

export function normalizeVideoSpeedRate(value: unknown, fallback = 1): number {
  const num = Number(value)
  if (!Number.isFinite(num)) return fallback
  const clamped = Math.max(MIN_VIDEO_SPEED_RATE, Math.min(MAX_VIDEO_SPEED_RATE, num))
  return Math.round(clamped * 100) / 100
}

export function normalizeVideoSpeedShortcut(value: unknown): string {
  const raw = String(value ?? '').trim()
  if (!raw) return ''
  const tokens = raw
    .split('+')
    .map(part => part.trim())
    .filter(Boolean)
  if (!tokens.length) return ''

  let ctrl = false
  let alt = false
  let shift = false
  let meta = false
  let main = ''

  for (const token of tokens) {
    const lower = token.toLowerCase()
    if (lower === 'ctrl' || lower === 'control') {
      ctrl = true
    } else if (lower === 'alt' || lower === 'option') {
      alt = true
    } else if (lower === 'shift') {
      shift = true
    } else if (lower === 'meta' || lower === 'cmd' || lower === 'command' || lower === 'super') {
      meta = true
    } else {
      main = normalizeMainKey(token)
    }
  }

  if (!main) return ''
  const parts: string[] = []
  if (ctrl) parts.push('Ctrl')
  if (alt) parts.push('Alt')
  if (shift) parts.push('Shift')
  if (meta) parts.push('Meta')
  parts.push(main)
  return parts.join('+')
}

function nextUniquePresetId(used: Set<string>, preferred?: string): string {
  const clean = String(preferred ?? '').trim()
  if (clean && !used.has(clean)) {
    used.add(clean)
    return clean
  }
  let seq = 1
  while (used.has(`preset-${seq}`)) seq += 1
  const id = `preset-${seq}`
  used.add(id)
  return id
}

/** 归一化倍速预设列表：旧设置缺省时补齐默认预设，显式空数组保留，确保 id/快捷键唯一且幂等。 */
export function normalizeVideoSpeedPresets(input: unknown): VideoSpeedPresetV1[] {
  if (input === undefined || input === null || !Array.isArray(input)) {
    return cloneDefaultVideoSpeedPresets()
  }

  const usedIds = new Set<string>()
  const usedShortcuts = new Set<string>()
  const out: VideoSpeedPresetV1[] = []

  for (const raw of input) {
    if (out.length >= MAX_VIDEO_SPEED_PRESETS) break
    if (!raw || typeof raw !== 'object') continue
    const obj = raw as Record<string, unknown>
    const id = nextUniquePresetId(usedIds, typeof obj.id === 'string' ? obj.id : '')
    const rate = normalizeVideoSpeedRate(obj.rate, 1.5)
    let shortcut = normalizeVideoSpeedShortcut(obj.shortcut)
    if (shortcut) {
      if (usedShortcuts.has(shortcut)) shortcut = ''
      else usedShortcuts.add(shortcut)
    }
    out.push({ id, rate, shortcut })
  }

  return out
}

export function createVideoSpeedPreset(existing: readonly VideoSpeedPresetV1[]): VideoSpeedPresetV1 {
  const usedIds = new Set(existing.map(item => item.id))
  const usedRates = new Set(existing.map(item => item.rate))
  const rate = CANDIDATE_RATES.find(candidate => !usedRates.has(candidate)) ?? 1.5
  return {
    id: nextUniquePresetId(usedIds),
    rate,
    shortcut: '',
  }
}

export function updateVideoSpeedPresetRate(
  presets: readonly VideoSpeedPresetV1[],
  id: string,
  rate: unknown,
): VideoSpeedPresetV1[] {
  const normalized = normalizeVideoSpeedRate(rate, 1.5)
  return presets.map(item => (item.id === id ? { ...item, rate: normalized } : item))
}

export function updateVideoSpeedPresetShortcut(
  presets: readonly VideoSpeedPresetV1[],
  id: string,
  shortcut: unknown,
): VideoSpeedPresetV1[] {
  const normalized = normalizeVideoSpeedShortcut(shortcut)
  return presets.map(item => {
    if (item.id === id) return { ...item, shortcut: normalized }
    if (normalized && item.shortcut === normalized) return { ...item, shortcut: '' }
    return item
  })
}

export function removeVideoSpeedPreset(presets: readonly VideoSpeedPresetV1[], id: string): VideoSpeedPresetV1[] {
  return presets.filter(item => item.id !== id)
}

export type SpeedPresetPlaybackState = {
  activePresetId: string | null
  returnRate: number | null
}

export type SpeedPresetSelectionResult = {
  nextRate: number
  state: SpeedPresetPlaybackState
  action: 'activated' | 'switched' | 'restored'
}

export function createSpeedPresetPlaybackState(): SpeedPresetPlaybackState {
  return { activePresetId: null, returnRate: null }
}

/**
 * 倍速预设往返切换状态机：
 * - 未激活任意预设时按预设 A：记录当前原速并切入 A；若当前手动恰好已是 A 倍速则优雅回落 1x；
 * - 预设 A 生效中按预设 B：直接切入 B，同时保持最初记录的原速不变；
 * - 预设 B 已生效时再按预设 B：取消预设并精准还原到最初记录的原速。
 */
export function applySpeedPresetSelection(
  state: SpeedPresetPlaybackState,
  currentRate: number,
  preset: VideoSpeedPresetV1,
): SpeedPresetSelectionResult {
  const safeCurrent = normalizeVideoSpeedRate(currentRate, 1)

  if (state.activePresetId === preset.id) {
    const restore = normalizeVideoSpeedRate(state.returnRate ?? 1, 1)
    return {
      nextRate: restore,
      state: createSpeedPresetPlaybackState(),
      action: 'restored',
    }
  }

  if (state.activePresetId !== null) {
    return {
      nextRate: preset.rate,
      state: {
        activePresetId: preset.id,
        returnRate: state.returnRate ?? safeCurrent,
      },
      action: 'switched',
    }
  }

  if (Math.abs(safeCurrent - preset.rate) < 0.001) {
    return {
      nextRate: 1,
      state: createSpeedPresetPlaybackState(),
      action: 'restored',
    }
  }

  return {
    nextRate: preset.rate,
    state: {
      activePresetId: preset.id,
      returnRate: safeCurrent,
    },
    action: 'activated',
  }
}

export function syncSpeedPresetAfterManualRate(_state: SpeedPresetPlaybackState): SpeedPresetPlaybackState {
  return createSpeedPresetPlaybackState()
}

export function syncSpeedPresetAfterPresetsChanged(
  state: SpeedPresetPlaybackState,
  presets: readonly VideoSpeedPresetV1[],
): SpeedPresetPlaybackState {
  if (!state.activePresetId) return state
  return presets.some(item => item.id === state.activePresetId) ? state : createSpeedPresetPlaybackState()
}

export function findMatchingSpeedPreset(
  presets: readonly VideoSpeedPresetV1[],
  event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'> & {
    repeat?: boolean
    isComposing?: boolean
  },
): VideoSpeedPresetV1 | null {
  if (event.repeat || event.isComposing) return null
  const chord = chordFromKeyboardEvent(event)
  if (!chord) return null
  return presets.find(item => item.shortcut && item.shortcut === chord) ?? null
}
