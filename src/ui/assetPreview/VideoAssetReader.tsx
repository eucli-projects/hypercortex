import * as React from 'react'
import { Box } from '@mui/material'
import { bindMediaPlaybackReporter } from '../../mediaPlayback'
import { enhanceVideoElement } from '../../videoPlayer'
import type { AssetPreviewContext } from './registry'

export type VideoAssetReaderProps = Pick<AssetPreviewContext, 'blobUrl' | 'title' | 'onPlayingChange' | 'downloads'> & {
  autoPlay?: boolean
  maxHeight?: string | number
}

export function VideoAssetReader({ blobUrl, title, onPlayingChange, downloads, autoPlay, maxHeight }: VideoAssetReaderProps) {
  const videoRef = React.useRef<HTMLVideoElement | null>(null)
  const onPlayingChangeRef = React.useRef<typeof onPlayingChange>(onPlayingChange)

  React.useEffect(() => {
    onPlayingChangeRef.current = onPlayingChange
  }, [onPlayingChange])

  React.useEffect(() => {
    const video = videoRef.current
    if (!video || !blobUrl) return
    const cleanupPlayer = enhanceVideoElement(video, { title, downloads })
    const cleanupReporter = bindMediaPlaybackReporter(video, playing => onPlayingChangeRef.current?.(playing))
    return () => {
      cleanupReporter()
      cleanupPlayer()
    }
  }, [blobUrl, title, downloads])

  return (
    <Box
      className="hc-video-player"
      sx={{
        width: '100%',
        maxWidth: 1100,
        ...(maxHeight ? { '--hc-vp-max-height': typeof maxHeight === 'number' ? `${maxHeight}px` : maxHeight } : {}),
      }}
    >
      <video
        key={blobUrl}
        ref={videoRef}
        src={blobUrl}
        autoPlay={autoPlay}
        preload="metadata"
        playsInline
        aria-label={title}
      />
    </Box>
  )
}
