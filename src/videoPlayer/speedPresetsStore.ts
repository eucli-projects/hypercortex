import {
  cloneDefaultVideoSpeedPresets,
  normalizeVideoSpeedPresets,
  type VideoSpeedPresetV1,
} from './speedPresets'

type SpeedPresetsListener = () => void
type SpeedPresetsWriter = (next: VideoSpeedPresetV1[]) => void

let currentPresets: VideoSpeedPresetV1[] = cloneDefaultVideoSpeedPresets()
let persistWriter: SpeedPresetsWriter | null = null
const listeners = new Set<SpeedPresetsListener>()

function arePresetsEqual(a: readonly VideoSpeedPresetV1[], b: readonly VideoSpeedPresetV1[]): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i += 1) {
    if (a[i].id !== b[i].id || a[i].rate !== b[i].rate || a[i].shortcut !== b[i].shortcut) return false
  }
  return true
}

function emitChange(): void {
  listeners.forEach(listener => listener())
}

export function getVideoSpeedPresets(): readonly VideoSpeedPresetV1[] {
  return currentPresets
}

export function subscribeVideoSpeedPresets(listener: SpeedPresetsListener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** 绑定应用设置持久化写回器（由外壳初始化接线，保持播放器与设置单一事实源）。 */
export function bindVideoSpeedPresetsWriter(writer: SpeedPresetsWriter | null): void {
  persistWriter = writer
}

/** 从应用设置同步最新预设（不反向触发写入，避免循环写回）。 */
export function syncVideoSpeedPresetsFromSettings(raw: unknown): void {
  const normalized = normalizeVideoSpeedPresets(raw)
  if (arePresetsEqual(currentPresets, normalized)) return
  currentPresets = normalized
  emitChange()
}

/** 保存并广播最新倍速预设列表（播放器内联管理与设置页共用同一写入入口）。 */
export function saveVideoSpeedPresets(next: readonly VideoSpeedPresetV1[]): VideoSpeedPresetV1[] {
  const normalized = normalizeVideoSpeedPresets(next)
  const changed = !arePresetsEqual(currentPresets, normalized)
  currentPresets = normalized
  persistWriter?.(normalized)
  if (changed) emitChange()
  return normalized
}

export function resetVideoSpeedPresetsStoreForTest(): void {
  currentPresets = cloneDefaultVideoSpeedPresets()
  persistWriter = null
  listeners.clear()
}
