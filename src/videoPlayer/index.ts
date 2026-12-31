import { mountMaterialVideoPlayer, type EnhanceVideoOptions, type VideoPlayerCleanup } from './playerController'

export type { EnhanceVideoOptions, VideoPlayerCleanup } from './playerController'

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

export function buildVideoPlayer(src: string, title: string, width?: number): HTMLDivElement {
  const wrap = document.createElement('div')
  wrap.className = 'hc-video-player'
  if (width && width > 0) wrap.style.width = `${width}px`

  const video = createVideoElement(src, title)
  wrap.appendChild(video)
  enhanceVideoElement(video, { title })
  return wrap
}
