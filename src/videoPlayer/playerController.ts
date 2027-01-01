import { triggerBlobDownload, triggerUrlDownload, type DownloadsService } from '../downloads'
import { isEditableTarget } from '../shortcuts'
import { VP_ICONS } from './playerIcons'
import {
  DEFAULT_SKIP_SEC,
  clampSeekTime,
  clearAbLoop,
  createAbLoopState,
  cycleRotationDeg,
  formatMediaTime,
  formatRemainingTime,
  formatSpeedBadge,
  isAbLoopActive,
  resolvePlayerShortcut,
  setAbLoopPointA,
  setAbLoopPointB,
  shouldWrapAbLoop,
  stepFrameTime,
  toggleAspectFit,
  type AbLoopState,
  type AspectFitMode,
  type RotationDeg,
} from './playerModel'
import { ensureMaterialVideoPlayerStyles } from './playerStyles'
import {
  applySpeedPresetSelection,
  createSpeedPresetPlaybackState,
  findMatchingSpeedPreset,
  syncSpeedPresetAfterManualRate,
  syncSpeedPresetAfterPresetsChanged,
  type SpeedPresetPlaybackState,
  type VideoSpeedPresetV1,
} from './speedPresets'
import {
  getVideoSpeedPresets,
  saveVideoSpeedPresets,
  subscribeVideoSpeedPresets,
} from './speedPresetsStore'
import { createSpeedPopoverController } from './speedPopoverController'

export type VideoPlayerDownloads = Pick<DownloadsService, 'desktopSupported' | 'recordBrowserDownload'>

export type EnhanceVideoOptions = {
  title?: string
  downloads?: VideoPlayerDownloads
}

export type VideoPlayerCleanup = () => void

function buildPlayerMarkup(title: string): string {
  return `
    <div class="hc-vp-stage" data-vp-stage></div>
    <span class="hc-vp-idle-clock" data-vp-idle-clock data-tick="a" aria-hidden="true"></span>
    <span class="hc-vp-hold-clock" data-vp-hold-clock aria-hidden="true"></span>

    <div class="hc-vp-seek-ripple hc-vp-seek-ripple--left" data-vp-ripple="left">
      <span class="hc-vp-seek-ripple-label">« ${DEFAULT_SKIP_SEC} 秒</span>
    </div>
    <div class="hc-vp-seek-ripple hc-vp-seek-ripple--right" data-vp-ripple="right">
      <span class="hc-vp-seek-ripple-label">${DEFAULT_SKIP_SEC} 秒 »</span>
    </div>

    <div class="hc-vp-boost-pill" aria-live="polite">⏩ 2x 倍速播放中</div>
    <div class="hc-vp-hud" data-vp-hud aria-live="polite"></div>

    <button type="button" class="hc-vp-center-play" data-vp-act="center-play" aria-label="播放">
      ${VP_ICONS.play(28)}
    </button>

    <div class="hc-vp-top">
      <div class="hc-vp-top-left">
        <span class="hc-vp-title" data-vp-title></span>
        <button type="button" class="hc-vp-badge-chip hc-vp-badge-chip--ab" data-vp-act="ab-clear" title="点击清除 A-B 区间复读">A–B 复读中 ×</button>
      </div>
      <div class="hc-vp-top-right">
        <button type="button" class="hc-vp-icon-btn" data-vp-act="screenshot" aria-label="截取当前帧" title="截取当前帧 (PNG)">${VP_ICONS.camera(17)}</button>
        <button type="button" class="hc-vp-icon-btn" data-vp-act="pip" aria-label="画中画" title="画中画 (P)">${VP_ICONS.pip(17)}</button>
      </div>
    </div>

    <div class="hc-vp-island" data-vp-island>
      <div class="hc-vp-scrubber" data-vp-scrubber role="slider" tabindex="0" aria-label="播放进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
        <div class="hc-vp-preview" data-vp-preview data-visible="0" data-has-frame="0">
          <canvas class="hc-vp-preview-canvas" data-vp-preview-canvas width="152" height="86"></canvas>
          <span class="hc-vp-preview-time" data-vp-preview-time>00:00</span>
        </div>
        <div class="hc-vp-track">
          <div class="hc-vp-buffered" data-vp-buffered></div>
          <div class="hc-vp-ab-range" data-vp-ab-range></div>
          <div class="hc-vp-played" data-vp-played></div>
          <div class="hc-vp-thumb" data-vp-thumb></div>
        </div>
      </div>

      <div class="hc-vp-row">
        <div class="hc-vp-group">
          <button type="button" class="hc-vp-play-btn" data-vp-act="play" aria-label="播放" title="播放 / 暂停 (空格)">${VP_ICONS.play(19)}</button>
          <button type="button" class="hc-vp-icon-btn hc-vp-skip-btn" data-vp-act="back" aria-label="快退 10 秒" title="快退 10 秒 (J)">${VP_ICONS.replay10(19)}</button>
          <button type="button" class="hc-vp-icon-btn hc-vp-skip-btn" data-vp-act="forward" aria-label="快进 10 秒" title="快进 10 秒 (L)">${VP_ICONS.forward10(19)}</button>
          <button type="button" class="hc-vp-time-btn" data-vp-act="toggle-time" title="点击切换已播 / 剩余时间">
            <span data-vp-cur>00:00</span><span class="hc-vp-time-sep">/</span><span class="hc-vp-time-dur" data-vp-dur>00:00</span>
          </button>
        </div>

        <div class="hc-vp-group">
          <div class="hc-vp-volume">
            <button type="button" class="hc-vp-icon-btn" data-vp-act="mute" aria-label="静音" title="静音 (M)">${VP_ICONS.volumeHigh(19)}</button>
            <div class="hc-vp-volume-wrap">
              <input type="range" class="hc-vp-volume-slider" data-vp-volume min="0" max="1" step="0.02" value="1" aria-label="音量" />
            </div>
          </div>

          <div class="hc-vp-popover-anchor">
            <button type="button" class="hc-vp-pill-btn" data-vp-act="speed-menu" aria-label="播放倍速" title="播放倍速与预设">1x</button>
            <div class="hc-vp-popover" data-vp-popover="speed" data-open="0"></div>
          </div>

          <div class="hc-vp-popover-anchor">
            <button type="button" class="hc-vp-icon-btn" data-vp-act="tools-menu" aria-label="更多播放工具" title="逐帧 · A-B 复读 · 画面工具">${VP_ICONS.tune(18)}</button>
            <div class="hc-vp-popover" data-vp-popover="tools" data-open="0">
              <div class="hc-vp-popover-title">逐帧微调</div>
              <div class="hc-vp-tools-row">
                <button type="button" class="hc-vp-chip" data-vp-act="frame-prev" title="上一帧 (,)">${VP_ICONS.stepBack(14)} 上一帧</button>
                <button type="button" class="hc-vp-chip" data-vp-act="frame-next" title="下一帧 (.)">下一帧 ${VP_ICONS.stepForward(14)}</button>
              </div>
              <div class="hc-vp-popover-title">A–B 区间复读</div>
              <div class="hc-vp-tools-row">
                <button type="button" class="hc-vp-chip" data-vp-act="ab-a">设起点 A</button>
                <button type="button" class="hc-vp-chip" data-vp-act="ab-b">设终点 B</button>
                <button type="button" class="hc-vp-chip" data-vp-act="ab-clear">清除</button>
              </div>
              <div class="hc-vp-popover-title">画面与循环</div>
              <div class="hc-vp-tools-grid">
                <button type="button" class="hc-vp-chip" data-vp-act="loop" data-active="0">${VP_ICONS.loop(13)} 循环</button>
                <button type="button" class="hc-vp-chip" data-vp-act="rotate">${VP_ICONS.rotate(13)} 旋转</button>
                <button type="button" class="hc-vp-chip" data-vp-act="aspect">${VP_ICONS.aspect(13)} 比例</button>
                <button type="button" class="hc-vp-chip" data-vp-act="screenshot">${VP_ICONS.camera(13)} 截帧</button>
              </div>
            </div>
          </div>

          <button type="button" class="hc-vp-icon-btn" data-vp-act="fullscreen" aria-label="全屏" title="全屏 (F)">${VP_ICONS.fullscreenEnter(18)}</button>
        </div>
      </div>
    </div>
  `
    .replace('data-vp-title></span>', `data-vp-title>${escapeHtml(title)}</span>`)
}

function escapeHtml(text: string): string {
  return String(text || '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] || ch))
}

function createThumbPreviewer(src: string, canvas: HTMLCanvasElement, previewEl: HTMLElement) {
  let thumbVideo: HTMLVideoElement | null = null
  let busy = false
  let pendingTime: number | null = null
  let disposed = false

  const drawCurrent = () => {
    if (disposed || !thumbVideo) return
    const ctx = canvas.getContext('2d')
    if (ctx && thumbVideo.videoWidth > 0 && thumbVideo.videoHeight > 0) {
      try {
        ctx.drawImage(thumbVideo, 0, 0, canvas.width, canvas.height)
        previewEl.setAttribute('data-has-frame', '1')
      } catch {
        previewEl.setAttribute('data-has-frame', '0')
      }
    }
    busy = false
    if (pendingTime !== null) {
      const next = pendingTime
      pendingTime = null
      seekTo(next)
    }
  }

  const onReady = () => {
    if (disposed || pendingTime === null) return
    const next = pendingTime
    pendingTime = null
    seekTo(next)
  }

  const ensureVideo = () => {
    if (thumbVideo || disposed || !src) return
    const el = document.createElement('video')
    el.muted = true
    el.preload = 'metadata'
    el.playsInline = true
    el.src = src
    el.addEventListener('loadedmetadata', onReady)
    el.addEventListener('seeked', drawCurrent)
    thumbVideo = el
  }

  const seekTo = (timeSec: number) => {
    if (disposed || !src || !Number.isFinite(timeSec)) return
    ensureVideo()
    if (!thumbVideo || thumbVideo.readyState < 1) {
      pendingTime = timeSec
      return
    }
    if (busy) {
      pendingTime = timeSec
      return
    }
    busy = true
    try {
      thumbVideo.currentTime = timeSec
    } catch {
      busy = false
    }
  }

  const dispose = () => {
    disposed = true
    if (thumbVideo) {
      thumbVideo.removeEventListener('loadedmetadata', onReady)
      thumbVideo.removeEventListener('seeked', drawCurrent)
      thumbVideo.removeAttribute('src')
      thumbVideo.load()
      thumbVideo = null
    }
  }

  return { seekTo, dispose }
}

export function mountMaterialVideoPlayer(video: HTMLVideoElement, opts?: EnhanceVideoOptions): VideoPlayerCleanup {
  ensureMaterialVideoPlayerStyles()

  const parent = video.parentNode
  const nextSibling = video.nextSibling
  const title = String(opts?.title ?? video.getAttribute('aria-label') ?? '').trim()

  const root = document.createElement('div')
  root.className = 'hc-vp-root'
  root.tabIndex = 0
  root.setAttribute('data-playing', video.paused ? '0' : '1')
  root.setAttribute('data-idle', '0')
  root.setAttribute('data-menu-open', '0')
  root.setAttribute('data-scrubbing', '0')
  root.setAttribute('data-holding', '0')
  root.setAttribute('data-boost', '0')
  root.setAttribute('data-ab-active', '0')
  root.setAttribute('data-rotation', '0')
  root.setAttribute('data-fit', 'contain')
  root.innerHTML = buildPlayerMarkup(title)

  const stage = root.querySelector<HTMLElement>('[data-vp-stage]')!
  const idleClock = root.querySelector<HTMLElement>('[data-vp-idle-clock]')!
  const holdClock = root.querySelector<HTMLElement>('[data-vp-hold-clock]')!
  const hud = root.querySelector<HTMLElement>('[data-vp-hud]')!
  const leftRipple = root.querySelector<HTMLElement>('[data-vp-ripple="left"]')!
  const rightRipple = root.querySelector<HTMLElement>('[data-vp-ripple="right"]')!
  const scrubber = root.querySelector<HTMLElement>('[data-vp-scrubber]')!
  const previewEl = root.querySelector<HTMLElement>('[data-vp-preview]')!
  const previewCanvas = root.querySelector<HTMLCanvasElement>('[data-vp-preview-canvas]')!
  const previewTimeEl = root.querySelector<HTMLElement>('[data-vp-preview-time]')!
  const bufferedBar = root.querySelector<HTMLElement>('[data-vp-buffered]')!
  const playedBar = root.querySelector<HTMLElement>('[data-vp-played]')!
  const abRangeBar = root.querySelector<HTMLElement>('[data-vp-ab-range]')!
  const thumb = root.querySelector<HTMLElement>('[data-vp-thumb]')!
  const playBtn = root.querySelector<HTMLButtonElement>('[data-vp-act="play"]')!
  const curEl = root.querySelector<HTMLElement>('[data-vp-cur]')!
  const durEl = root.querySelector<HTMLElement>('[data-vp-dur]')!
  const muteBtn = root.querySelector<HTMLButtonElement>('[data-vp-act="mute"]')!
  const volSlider = root.querySelector<HTMLInputElement>('[data-vp-volume]')!
  const speedTrigger = root.querySelector<HTMLButtonElement>('[data-vp-act="speed-menu"]')!
  const speedPopover = root.querySelector<HTMLElement>('[data-vp-popover="speed"]')!
  const toolsPopover = root.querySelector<HTMLElement>('[data-vp-popover="tools"]')!
  const loopBtn = root.querySelector<HTMLButtonElement>('[data-vp-act="loop"]')!
  const fullscreenBtn = root.querySelector<HTMLButtonElement>('[data-vp-act="fullscreen"]')!

  const originalControls = video.controls
  video.controls = false
  video.classList.add('hc-vp-video')

  if (parent) {
    parent.insertBefore(root, nextSibling)
  }
  stage.appendChild(video)

  let showRemaining = false
  let rotation: RotationDeg = 0
  let fitMode: AspectFitMode = 'contain'
  let abLoop: AbLoopState = createAbLoopState()
  let presetState: SpeedPresetPlaybackState = createSpeedPresetPlaybackState()
  let openPopover: 'none' | 'speed' | 'tools' = 'none'
  let scrubbing = false
  let boostSavedRate: number | null = null
  let suppressNextStageClick = false
  let lastStageClickMs = 0
  let lastStageClickSide: 'left' | 'right' | 'center' = 'center'

  const thumbPreviewer = createThumbPreviewer(video.currentSrc || video.src, previewCanvas, previewEl)

  const focusPlayerRoot = () => {
    if (document.activeElement && root.contains(document.activeElement)) return
    try {
      root.focus({ preventScroll: true })
    } catch {
      root.focus()
    }
  }

  const restartIdleClock = () => {
    root.setAttribute('data-idle', '0')
    idleClock.setAttribute('data-tick', idleClock.getAttribute('data-tick') === 'a' ? 'b' : 'a')
  }

  const showHud = (message: string) => {
    hud.textContent = message
    hud.setAttribute('data-show', hud.getAttribute('data-show') === 'a' ? 'b' : 'a')
  }

  const fireRipple = (side: 'left' | 'right') => {
    const el = side === 'left' ? leftRipple : rightRipple
    el.setAttribute('data-fire', el.getAttribute('data-fire') === 'a' ? 'b' : 'a')
  }

  const triggerSpeedPreset = (preset: VideoSpeedPresetV1) => {
    const result = applySpeedPresetSelection(presetState, video.playbackRate || 1, preset)
    presetState = result.state
    video.playbackRate = result.nextRate
    syncSpeed()
    if (result.action === 'restored') {
      showHud(`恢复原速 · ${formatSpeedBadge(result.nextRate)}`)
    } else {
      const keyHint = preset.shortcut ? ` [${preset.shortcut}]` : ''
      showHud(`倍速预设 · ${formatSpeedBadge(result.nextRate)}${keyHint}`)
    }
  }

  const speedPopoverCtrl = createSpeedPopoverController({
    popoverEl: speedPopover,
    getPresets: getVideoSpeedPresets,
    savePresets: next => {
      saveVideoSpeedPresets(next)
    },
    getCurrentRate: () => (Number.isFinite(video.playbackRate) && video.playbackRate > 0 ? video.playbackRate : 1),
    getActivePresetId: () => presetState.activePresetId,
    onSelectManualRate: rate => {
      presetState = syncSpeedPresetAfterManualRate(presetState)
      video.playbackRate = rate
      setPopover('none')
      showHud(`倍速 ${formatSpeedBadge(rate)}`)
    },
    onSelectPreset: preset => {
      triggerSpeedPreset(preset)
    },
    onNotify: message => showHud(message),
    onInteract: restartIdleClock,
  })

  const setPopover = (next: 'none' | 'speed' | 'tools') => {
    openPopover = next
    if (next !== 'speed') speedPopoverCtrl.resetView()
    else speedPopoverCtrl.render()
    speedPopover.setAttribute('data-open', next === 'speed' ? '1' : '0')
    toolsPopover.setAttribute('data-open', next === 'tools' ? '1' : '0')
    root.setAttribute('data-menu-open', next === 'none' ? '0' : '1')
    restartIdleClock()
  }

  const syncPlayState = () => {
    const playing = !video.paused && !video.ended
    root.setAttribute('data-playing', playing ? '1' : '0')
    playBtn.innerHTML = playing ? VP_ICONS.pause(19) : VP_ICONS.play(19)
    playBtn.setAttribute('aria-label', playing ? '暂停' : '播放')
    if (!playing) root.setAttribute('data-idle', '0')
    else restartIdleClock()
  }

  const syncAbVisual = () => {
    const active = isAbLoopActive(abLoop)
    root.setAttribute('data-ab-active', active ? '1' : '0')
    const dur = video.duration
    if (active && Number.isFinite(dur) && dur > 0) {
      const leftPct = Math.max(0, Math.min(100, ((abLoop.a as number) / dur) * 100))
      const widthPct = Math.max(0.5, Math.min(100 - leftPct, (((abLoop.b as number) - (abLoop.a as number)) / dur) * 100))
      abRangeBar.style.left = `${leftPct}%`
      abRangeBar.style.width = `${widthPct}%`
    } else {
      abRangeBar.style.width = '0%'
    }
  }

  const syncTimeAndProgress = () => {
    const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0
    const cur = Number.isFinite(video.currentTime) && video.currentTime > 0 ? video.currentTime : 0
    curEl.textContent = showRemaining ? formatRemainingTime(cur, dur) : formatMediaTime(cur)
    durEl.textContent = formatMediaTime(dur)
    const ratio = dur > 0 ? Math.max(0, Math.min(1, cur / dur)) : 0
    const pct = `${(ratio * 100).toFixed(3)}%`
    playedBar.style.width = pct
    thumb.style.left = pct
    scrubber.setAttribute('aria-valuenow', String(Math.round(ratio * 100)))
    syncAbVisual()
  }

  const syncBuffered = () => {
    const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0
    if (dur <= 0 || !video.buffered || video.buffered.length === 0) {
      bufferedBar.style.width = '0%'
      return
    }
    const end = video.buffered.end(video.buffered.length - 1)
    bufferedBar.style.width = `${Math.max(0, Math.min(100, (end / dur) * 100)).toFixed(2)}%`
  }

  const syncVolume = () => {
    const muted = video.muted || video.volume === 0
    volSlider.value = muted ? '0' : String(video.volume)
    muteBtn.innerHTML = muted ? VP_ICONS.volumeMute(19) : video.volume < 0.5 ? VP_ICONS.volumeLow(19) : VP_ICONS.volumeHigh(19)
    muteBtn.setAttribute('aria-label', muted ? '取消静音' : '静音')
  }

  const syncSpeed = () => {
    const rate = Number.isFinite(video.playbackRate) && video.playbackRate > 0 ? video.playbackRate : 1
    speedTrigger.textContent = formatSpeedBadge(rate)
    speedTrigger.setAttribute('data-active', presetState.activePresetId || rate !== 1 ? '1' : '0')
    speedPopoverCtrl.render()
  }

  const syncFullscreen = () => {
    if (!root.isConnected) {
      document.removeEventListener('fullscreenchange', syncFullscreen)
      return
    }
    const active = document.fullscreenElement === root
    fullscreenBtn.innerHTML = active ? VP_ICONS.fullscreenExit(18) : VP_ICONS.fullscreenEnter(18)
    fullscreenBtn.setAttribute('aria-label', active ? '退出全屏' : '全屏')
  }

  const togglePlay = () => {
    if (video.paused || video.ended) void Promise.resolve(video.play()).catch(() => undefined)
    else video.pause()
  }

  const seekTo = (nextSec: number, hudText?: string) => {
    const clamped = clampSeekTime(nextSec, video.duration)
    video.currentTime = clamped
    syncTimeAndProgress()
    if (hudText) showHud(hudText)
  }

  const stepFrame = (direction: -1 | 1) => {
    if (!video.paused) video.pause()
    seekTo(stepFrameTime(video.currentTime, direction, video.duration), direction > 0 ? '下一帧 →' : '← 上一帧')
  }

  const captureFrame = () => {
    const width = video.videoWidth
    const height = video.videoHeight
    if (!width || !height) {
      showHud('视频尚未加载首帧')
      return
    }
    const fileName = `${(title || 'video-frame').replace(/[\\/:*?"<>|]/g, '_')}-${formatMediaTime(video.currentTime).replace(/:/g, '-')}.png`
    try {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.drawImage(video, 0, 0, width, height)
      if (typeof canvas.toBlob === 'function') {
        canvas.toBlob(blob => {
          if (!blob) {
            showHud('截取当前帧失败')
            return
          }
          triggerBlobDownload({ blob, fileName, downloads: opts?.downloads })
          showHud('已保存当前帧')
        }, 'image/png')
        return
      }
      const dataUrl = canvas.toDataURL('image/png')
      triggerUrlDownload({ url: dataUrl, fileName, downloads: opts?.downloads })
      showHud('已保存当前帧')
    } catch {
      showHud('当前视频不支持直接截帧')
    }
  }

  const togglePip = () => {
    if (typeof document.pictureInPictureElement !== 'undefined' && document.pictureInPictureElement === video) {
      void document.exitPictureInPicture?.().catch(() => undefined)
      return
    }
    if (typeof video.requestPictureInPicture === 'function') {
      void video.requestPictureInPicture().catch(() => showHud('当前环境暂不支持画中画'))
    }
  }

  const toggleFullscreen = () => {
    if (document.fullscreenElement === root) {
      void document.exitFullscreen?.().catch(() => undefined)
      return
    }
    void root.requestFullscreen?.().catch(() => undefined)
  }

  const ratioFromPointer = (clientX: number): number => {
    const rect = scrubber.getBoundingClientRect()
    if (!rect.width) return 0
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width))
  }

  const updatePreviewAt = (clientX: number) => {
    const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0
    if (dur <= 0) return
    const rect = scrubber.getBoundingClientRect()
    const ratio = ratioFromPointer(clientX)
    const timeSec = ratio * dur
    const clampedPx = Math.max(82, Math.min(rect.width - 82, ratio * rect.width))
    previewEl.style.left = `${clampedPx}px`
    previewTimeEl.textContent = formatMediaTime(timeSec)
    previewEl.setAttribute('data-visible', '1')
    thumbPreviewer.seekTo(timeSec)
  }

  const stopBoostIfActive = () => {
    window.removeEventListener('pointerup', stopBoostIfActive)
    window.removeEventListener('pointercancel', stopBoostIfActive)
    root.setAttribute('data-holding', '0')
    if (boostSavedRate !== null) {
      video.playbackRate = boostSavedRate
      boostSavedRate = null
      root.setAttribute('data-boost', '0')
      suppressNextStageClick = true
    }
  }

  const onIdleClockEnd = () => {
    if (!video.paused && openPopover === 'none' && !scrubbing) {
      root.setAttribute('data-idle', '1')
    }
  }

  const onHoldClockEnd = () => {
    if (root.getAttribute('data-holding') !== '1' || video.paused) return
    if (boostSavedRate === null) {
      boostSavedRate = video.playbackRate || 1
      video.playbackRate = 2
      root.setAttribute('data-boost', '1')
    }
  }

  const onRootClick = (event: MouseEvent) => {
    const target = event.target instanceof Element ? event.target : null
    if (!target) return

    if (!target.closest('input, textarea, select')) {
      focusPlayerRoot()
    }

    const actBtn = target.closest<HTMLButtonElement>('[data-vp-act]')
    if (actBtn) {
      event.stopPropagation()
      const act = actBtn.getAttribute('data-vp-act')
      restartIdleClock()
      switch (act) {
        case 'play':
        case 'center-play':
          setPopover('none')
          togglePlay()
          return
        case 'back':
          fireRipple('left')
          seekTo(video.currentTime - DEFAULT_SKIP_SEC, `快退 ${DEFAULT_SKIP_SEC} 秒`)
          return
        case 'forward':
          fireRipple('right')
          seekTo(video.currentTime + DEFAULT_SKIP_SEC, `快进 ${DEFAULT_SKIP_SEC} 秒`)
          return
        case 'toggle-time':
          showRemaining = !showRemaining
          syncTimeAndProgress()
          return
        case 'mute':
          video.muted = !video.muted
          showHud(video.muted ? '已静音' : `音量 ${Math.round(video.volume * 100)}%`)
          return
        case 'speed-menu':
          setPopover(openPopover === 'speed' ? 'none' : 'speed')
          return
        case 'tools-menu':
          setPopover(openPopover === 'tools' ? 'none' : 'tools')
          return
        case 'frame-prev':
          stepFrame(-1)
          return
        case 'frame-next':
          stepFrame(1)
          return
        case 'ab-a':
          abLoop = setAbLoopPointA(abLoop, video.currentTime)
          syncAbVisual()
          showHud(`A 点已设：${formatMediaTime(abLoop.a ?? 0)}`)
          return
        case 'ab-b':
          abLoop = setAbLoopPointB(abLoop, video.currentTime)
          syncAbVisual()
          showHud(isAbLoopActive(abLoop) ? `A–B 复读：${formatMediaTime(abLoop.a ?? 0)} → ${formatMediaTime(abLoop.b ?? 0)}` : '请先在更靠后的时间点设 B')
          return
        case 'ab-clear':
          abLoop = clearAbLoop()
          syncAbVisual()
          showHud('已清除 A–B 复读')
          return
        case 'loop':
          video.loop = !video.loop
          loopBtn.setAttribute('data-active', video.loop ? '1' : '0')
          showHud(video.loop ? '已开启循环播放' : '已关闭循环播放')
          return
        case 'rotate':
          rotation = cycleRotationDeg(rotation)
          root.setAttribute('data-rotation', String(rotation))
          showHud(rotation === 0 ? '已还原方向' : `画面已旋转 ${rotation}°`)
          return
        case 'aspect':
          fitMode = toggleAspectFit(fitMode)
          root.setAttribute('data-fit', fitMode)
          showHud(fitMode === 'cover' ? '画面：铺满裁剪' : '画面：完整适应')
          return
        case 'screenshot':
          setPopover('none')
          captureFrame()
          return
        case 'pip':
          setPopover('none')
          togglePip()
          return
        case 'fullscreen':
          setPopover('none')
          toggleFullscreen()
          return
      }
    }

    if (openPopover !== 'none' && !target.closest('.hc-vp-popover-anchor')) {
      setPopover('none')
      return
    }

    if (target.closest('[data-vp-stage]')) {
      if (suppressNextStageClick) {
        suppressNextStageClick = false
        return
      }
      const rect = stage.getBoundingClientRect()
      const relX = rect.width > 0 ? (event.clientX - rect.left) / rect.width : 0.5
      const side: 'left' | 'right' | 'center' = relX < 0.34 ? 'left' : relX > 0.66 ? 'right' : 'center'
      const now = Date.now()
      if (side !== 'center' && now - lastStageClickMs < 320 && lastStageClickSide === side) {
        lastStageClickMs = 0
        togglePlay()
        fireRipple(side)
        seekTo(video.currentTime + (side === 'right' ? DEFAULT_SKIP_SEC : -DEFAULT_SKIP_SEC))
        return
      }
      lastStageClickMs = now
      lastStageClickSide = side
      togglePlay()
    }
  }

  const onStagePointerDown = (event: PointerEvent) => {
    if (event.button !== 0 || video.paused) return
    root.setAttribute('data-holding', '1')
    window.addEventListener('pointerup', stopBoostIfActive)
    window.addEventListener('pointercancel', stopBoostIfActive)
  }

  const onVolumeInput = () => {
    const val = Math.max(0, Math.min(1, Number(volSlider.value)))
    video.volume = val
    video.muted = val === 0
    showHud(video.muted ? '已静音' : `音量 ${Math.round(val * 100)}%`)
  }

  const onScrubberPointerDown = (event: PointerEvent) => {
    if (event.button !== 0) return
    event.preventDefault()
    scrubbing = true
    root.setAttribute('data-scrubbing', '1')
    scrubber.setPointerCapture?.(event.pointerId)
    const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0
    if (dur > 0) seekTo(ratioFromPointer(event.clientX) * dur)
    updatePreviewAt(event.clientX)
  }

  const onScrubberPointerMove = (event: PointerEvent) => {
    updatePreviewAt(event.clientX)
    if (!scrubbing) return
    const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0
    if (dur > 0) seekTo(ratioFromPointer(event.clientX) * dur)
  }

  const onScrubberPointerUp = (event: PointerEvent) => {
    if (!scrubbing) return
    scrubbing = false
    root.setAttribute('data-scrubbing', '0')
    scrubber.releasePointerCapture?.(event.pointerId)
    restartIdleClock()
  }

  const onScrubberLeave = () => {
    if (!scrubbing) previewEl.setAttribute('data-visible', '0')
  }

  const onTimeUpdate = () => {
    if (shouldWrapAbLoop(video.currentTime, abLoop)) {
      video.currentTime = abLoop.a as number
    }
    syncTimeAndProgress()
  }

  const handlePlayerKeyDown = (event: KeyboardEvent, allowBuiltin: boolean) => {
    if (speedPopoverCtrl.isRecording()) return
    const target = event.target instanceof Element ? event.target : null
    if (isEditableTarget(target)) return

    const matchedPreset = findMatchingSpeedPreset(getVideoSpeedPresets(), event)
    if (matchedPreset) {
      event.preventDefault()
      event.stopPropagation()
      restartIdleClock()
      triggerSpeedPreset(matchedPreset)
      return
    }

    if (!allowBuiltin) return
    const action = resolvePlayerShortcut(event)
    if (!action) return
    event.preventDefault()
    event.stopPropagation()
    restartIdleClock()
    switch (action.type) {
      case 'toggle-play':
        togglePlay()
        return
      case 'seek-delta':
        fireRipple(action.delta > 0 ? 'right' : 'left')
        seekTo(video.currentTime + action.delta, action.delta > 0 ? `快进 ${action.delta} 秒` : `快退 ${Math.abs(action.delta)} 秒`)
        return
      case 'volume-delta': {
        const nextVol = Math.max(0, Math.min(1, Number((video.volume + action.delta).toFixed(2))))
        video.volume = nextVol
        video.muted = nextVol === 0
        showHud(video.muted ? '已静音' : `音量 ${Math.round(nextVol * 100)}%`)
        return
      }
      case 'toggle-mute':
        video.muted = !video.muted
        showHud(video.muted ? '已静音' : `音量 ${Math.round(video.volume * 100)}%`)
        return
      case 'toggle-fullscreen':
        toggleFullscreen()
        return
      case 'toggle-pip':
        togglePip()
        return
      case 'toggle-loop':
        video.loop = !video.loop
        loopBtn.setAttribute('data-active', video.loop ? '1' : '0')
        showHud(video.loop ? '已开启循环播放' : '已关闭循环播放')
        return
      case 'step-frame':
        stepFrame(action.direction)
        return
      case 'seek-percent':
        if (Number.isFinite(video.duration) && video.duration > 0) {
          seekTo(video.duration * action.ratio, `${Math.round(action.ratio * 100)}%`)
        }
        return
      case 'rotate':
        rotation = cycleRotationDeg(rotation)
        root.setAttribute('data-rotation', String(rotation))
        showHud(rotation === 0 ? '已还原方向' : `画面已旋转 ${rotation}°`)
        return
    }
  }

  const onKeyDown = (event: KeyboardEvent) => {
    handlePlayerKeyDown(event, true)
  }

  const isVisibleActivePlayer = (): boolean => {
    if (!root.isConnected || root.offsetParent === null) return false
    const visiblePlayers = Array.from(document.querySelectorAll<HTMLElement>('.hc-vp-root')).filter(
      el => el.isConnected && el.offsetParent !== null,
    )
    if (!visiblePlayers.length) return false
    const playingTarget = visiblePlayers.find(el => el.getAttribute('data-playing') === '1')
    return (playingTarget ?? visiblePlayers[visiblePlayers.length - 1]) === root
  }

  const onWindowKeyDown = (event: KeyboardEvent) => {
    if (!root.isConnected) {
      window.removeEventListener('keydown', onWindowKeyDown)
      return
    }
    const target = event.target instanceof Element ? event.target : null
    if (target?.closest('.hc-vp-root')) return
    if (target?.closest('[role="dialog"]') && !root.closest('[role="dialog"]')) return
    if (!isVisibleActivePlayer()) return
    handlePlayerKeyDown(event, false)
  }

  const unsubscribePresets = subscribeVideoSpeedPresets(() => {
    presetState = syncSpeedPresetAfterPresetsChanged(presetState, getVideoSpeedPresets())
    syncSpeed()
  })

  const onRootLeave = () => {
    stopBoostIfActive()
    if (openPopover === 'none' && !scrubbing) root.setAttribute('data-idle', '1')
  }

  root.addEventListener('click', onRootClick)
  root.addEventListener('pointerenter', restartIdleClock)
  root.addEventListener('pointermove', restartIdleClock)
  root.addEventListener('pointerleave', onRootLeave)
  root.addEventListener('keydown', onKeyDown)
  window.addEventListener('keydown', onWindowKeyDown)
  stage.addEventListener('pointerdown', onStagePointerDown)
  idleClock.addEventListener('animationend', onIdleClockEnd)
  holdClock.addEventListener('animationend', onHoldClockEnd)
  volSlider.addEventListener('input', onVolumeInput)
  scrubber.addEventListener('pointerdown', onScrubberPointerDown)
  scrubber.addEventListener('pointermove', onScrubberPointerMove)
  scrubber.addEventListener('pointerup', onScrubberPointerUp)
  scrubber.addEventListener('pointercancel', onScrubberPointerUp)
  scrubber.addEventListener('pointerleave', onScrubberLeave)
  document.addEventListener('fullscreenchange', syncFullscreen)

  video.addEventListener('play', syncPlayState)
  video.addEventListener('playing', syncPlayState)
  video.addEventListener('pause', syncPlayState)
  video.addEventListener('ended', syncPlayState)
  video.addEventListener('loadedmetadata', syncTimeAndProgress)
  video.addEventListener('durationchange', syncTimeAndProgress)
  video.addEventListener('timeupdate', onTimeUpdate)
  video.addEventListener('progress', syncBuffered)
  video.addEventListener('volumechange', syncVolume)
  video.addEventListener('ratechange', syncSpeed)

  syncPlayState()
  syncTimeAndProgress()
  syncBuffered()
  syncVolume()
  syncSpeed()
  syncFullscreen()

  return () => {
    unsubscribePresets()
    speedPopoverCtrl.dispose()
    thumbPreviewer.dispose()
    root.removeEventListener('click', onRootClick)
    root.removeEventListener('pointerenter', restartIdleClock)
    root.removeEventListener('pointermove', restartIdleClock)
    root.removeEventListener('pointerleave', onRootLeave)
    root.removeEventListener('keydown', onKeyDown)
    window.removeEventListener('keydown', onWindowKeyDown)
    stage.removeEventListener('pointerdown', onStagePointerDown)
    window.removeEventListener('pointerup', stopBoostIfActive)
    window.removeEventListener('pointercancel', stopBoostIfActive)
    idleClock.removeEventListener('animationend', onIdleClockEnd)
    holdClock.removeEventListener('animationend', onHoldClockEnd)
    volSlider.removeEventListener('input', onVolumeInput)
    scrubber.removeEventListener('pointerdown', onScrubberPointerDown)
    scrubber.removeEventListener('pointermove', onScrubberPointerMove)
    scrubber.removeEventListener('pointerup', onScrubberPointerUp)
    scrubber.removeEventListener('pointercancel', onScrubberPointerUp)
    scrubber.removeEventListener('pointerleave', onScrubberLeave)
    document.removeEventListener('fullscreenchange', syncFullscreen)

    video.removeEventListener('play', syncPlayState)
    video.removeEventListener('playing', syncPlayState)
    video.removeEventListener('pause', syncPlayState)
    video.removeEventListener('ended', syncPlayState)
    video.removeEventListener('loadedmetadata', syncTimeAndProgress)
    video.removeEventListener('durationchange', syncTimeAndProgress)
    video.removeEventListener('timeupdate', onTimeUpdate)
    video.removeEventListener('progress', syncBuffered)
    video.removeEventListener('volumechange', syncVolume)
    video.removeEventListener('ratechange', syncSpeed)

    video.controls = originalControls
    video.classList.remove('hc-vp-video')
    const currentParent = root.parentNode
    if (currentParent) {
      currentParent.insertBefore(video, root)
      root.remove()
    }
  }
}
