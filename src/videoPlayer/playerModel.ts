export const PLAYBACK_SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3] as const
export const DEFAULT_SKIP_SEC = 10
export const DEFAULT_FRAME_STEP_SEC = 1 / 30

export type RotationDeg = 0 | 90 | 180 | 270
export type AspectFitMode = 'contain' | 'cover'

export type AbLoopState = {
  a: number | null
  b: number | null
}

export type PlayerShortcutAction =
  | { type: 'toggle-play' }
  | { type: 'seek-delta'; delta: number }
  | { type: 'volume-delta'; delta: number }
  | { type: 'toggle-mute' }
  | { type: 'toggle-fullscreen' }
  | { type: 'toggle-pip' }
  | { type: 'toggle-loop' }
  | { type: 'step-frame'; direction: -1 | 1 }
  | { type: 'seek-percent'; ratio: number }
  | { type: 'rotate' }

export function formatMediaTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '00:00'
  const total = Math.floor(seconds)
  const hrs = Math.floor(total / 3600)
  const mins = Math.floor((total % 3600) / 60)
  const secs = total % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`
}

export function formatRemainingTime(currentTime: number, duration: number): string {
  if (!Number.isFinite(duration) || duration <= 0) return '-00:00'
  const safeCurrent = Number.isFinite(currentTime) && currentTime > 0 ? currentTime : 0
  const left = Math.max(0, duration - safeCurrent)
  return `-${formatMediaTime(left)}`
}

export function clampSeekTime(targetSec: number, duration: number): number {
  if (!Number.isFinite(targetSec) || targetSec <= 0) return 0
  if (!Number.isFinite(duration) || duration <= 0) return targetSec
  return Math.min(duration, targetSec)
}

export function stepFrameTime(currentTime: number, direction: -1 | 1, duration: number): number {
  const safeCurrent = Number.isFinite(currentTime) && currentTime >= 0 ? currentTime : 0
  return clampSeekTime(safeCurrent + direction * DEFAULT_FRAME_STEP_SEC, duration)
}

export function createAbLoopState(): AbLoopState {
  return { a: null, b: null }
}

export function setAbLoopPointA(state: AbLoopState, timeSec: number): AbLoopState {
  const a = Number.isFinite(timeSec) && timeSec >= 0 ? timeSec : 0
  if (state.b !== null && state.b < a) {
    return { a: state.b, b: a }
  }
  return { a, b: state.b }
}

export function setAbLoopPointB(state: AbLoopState, timeSec: number): AbLoopState {
  const b = Number.isFinite(timeSec) && timeSec >= 0 ? timeSec : 0
  if (state.a === null) return { a: 0, b }
  if (b < state.a) return { a: b, b: state.a }
  if (Math.abs(b - state.a) < 0.05) return state
  return { a: state.a, b }
}

export function clearAbLoop(): AbLoopState {
  return createAbLoopState()
}

export function isAbLoopActive(state: AbLoopState): boolean {
  return state.a !== null && state.b !== null && state.b > state.a
}

export function shouldWrapAbLoop(currentTime: number, state: AbLoopState): boolean {
  if (!isAbLoopActive(state)) return false
  return Number.isFinite(currentTime) && currentTime >= (state.b as number)
}

export function cycleRotationDeg(current: RotationDeg): RotationDeg {
  if (current === 0) return 90
  if (current === 90) return 180
  if (current === 180) return 270
  return 0
}

export function toggleAspectFit(mode: AspectFitMode): AspectFitMode {
  return mode === 'contain' ? 'cover' : 'contain'
}

export function formatSpeedBadge(rate: number): string {
  const normalized = Number.isFinite(rate) && rate > 0 ? rate : 1
  const text = Number.isInteger(normalized) ? `${normalized}` : String(Number(normalized.toFixed(2)))
  return `${text}x`
}

export function resolvePlayerShortcut(event: {
  key: string
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
}): PlayerShortcutAction | null {
  if (event.ctrlKey || event.metaKey || event.altKey) return null
  const key = event.key
  const lower = key.toLowerCase()
  if (key === ' ' || lower === 'k') return { type: 'toggle-play' }
  if (key === 'ArrowLeft') return { type: 'seek-delta', delta: -5 }
  if (key === 'ArrowRight') return { type: 'seek-delta', delta: 5 }
  if (lower === 'j') return { type: 'seek-delta', delta: -DEFAULT_SKIP_SEC }
  if (lower === 'l') return { type: 'seek-delta', delta: DEFAULT_SKIP_SEC }
  if (key === 'ArrowUp') return { type: 'volume-delta', delta: 0.1 }
  if (key === 'ArrowDown') return { type: 'volume-delta', delta: -0.1 }
  if (lower === 'm') return { type: 'toggle-mute' }
  if (lower === 'f') return { type: 'toggle-fullscreen' }
  if (lower === 'p') return { type: 'toggle-pip' }
  if (key === ',') return { type: 'step-frame', direction: -1 }
  if (key === '.') return { type: 'step-frame', direction: 1 }
  if (lower === 'r') return { type: 'rotate' }
  if (/^[0-9]$/.test(key)) return { type: 'seek-percent', ratio: Number(key) / 10 }
  return null
}
