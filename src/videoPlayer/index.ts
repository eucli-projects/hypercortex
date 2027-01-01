import {
  mountMaterialVideoPlayer,
  type EnhanceVideoOptions,
  type VideoPlayerCleanup,
  type VideoPlayerDownloads,
} from './playerController'

export type { EnhanceVideoOptions, VideoPlayerCleanup, VideoPlayerDownloads } from './playerController'
export type { VideoSpeedPresetV1 } from './speedPresets'
export {
  DEFAULT_VIDEO_SPEED_PRESETS,
  normalizeVideoSpeedPresets,
} from './speedPresets'
export {
  bindVideoSpeedPresetsWriter,
  getVideoSpeedPresets,
  saveVideoSpeedPresets,
  subscribeVideoSpeedPresets,
  syncVideoSpeedPresetsFromSettings,
} from './speedPresetsStore'

export function createVideoElement(src: string, title?: string): HTMLVideoElement {
  const video = document.createElement('video')
  video.src = src
  video.controls = false
  video.preload = 'metadata'
  video.playsInline = true
  video.setAttribute('playsinline', '')
  video.setAttribute('webkit-playsinline', '')
  if (title) video.setAttribute('aria-label', title)
  return video
}

export function enhanceVideoElement(video: HTMLVideoElement, opts?: EnhanceVideoOptions): VideoPlayerCleanup {
  return mountMaterialVideoPlayer(video, opts)
}

export function buildVideoPlayer(src: string, title: string, width?: number, downloads?: VideoPlayerDownloads): HTMLDivElement {
  const wrap = document.createElement('div')
  wrap.className = 'hc-video-player'
  if (width && width > 0) wrap.style.width = `${width}px`

  const video = createVideoElement(src, title)
  wrap.appendChild(video)
  enhanceVideoElement(video, { title, downloads })
  return wrap
}
