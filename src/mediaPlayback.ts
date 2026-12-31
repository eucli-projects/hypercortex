export type MediaPlaybackCleanup = () => void

export function bindMediaPlaybackReporter(media: HTMLMediaElement, onPlayingChange: (playing: boolean) => void): MediaPlaybackCleanup {
  const reportCurrent = () => onPlayingChange(!media.paused && !media.ended)
  const reportPlaying = () => onPlayingChange(!media.ended)
  const reportStopped = () => onPlayingChange(false)
  media.addEventListener('play', reportPlaying)
  media.addEventListener('playing', reportPlaying)
  media.addEventListener('pause', reportStopped)
  media.addEventListener('ended', reportStopped)
  media.addEventListener('emptied', reportStopped)
  reportCurrent()

  return () => {
    media.removeEventListener('play', reportPlaying)
    media.removeEventListener('playing', reportPlaying)
    media.removeEventListener('pause', reportStopped)
    media.removeEventListener('ended', reportStopped)
    media.removeEventListener('emptied', reportStopped)
    onPlayingChange(false)
  }
}

export function bindMediaPlaybackReporterInElement(root: HTMLElement, onPlayingChange: (playing: boolean) => void): MediaPlaybackCleanup {
  const playingMedia = new Set<HTMLMediaElement>()
  const report = () => onPlayingChange(playingMedia.size > 0)
  const cleanups = Array.from(root.querySelectorAll<HTMLMediaElement>('audio, video')).map(media => {
    return bindMediaPlaybackReporter(media, playing => {
      if (playing) playingMedia.add(media)
      else playingMedia.delete(media)
      report()
    })
  })

  return () => {
    cleanups.forEach(cleanup => cleanup())
    playingMedia.clear()
    onPlayingChange(false)
  }
}
