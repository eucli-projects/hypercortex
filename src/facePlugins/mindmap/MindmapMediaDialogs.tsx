import * as React from 'react'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import { Box, Dialog, IconButton, Typography } from '@mui/material'

import { ImageDialog } from '../../ui/preview/ImageDialog'
import type { ImageViewController, ImageViewerState } from '../../ui/preview/useImageViewerController'
import { useWorkspaceVisible } from '../../ui/workspaceVisibility'

export type MindmapVideoPreview = {
  src: string
  title: string
}

export type MindmapMediaDialogsProps = {
  imageOpen: boolean
  imageController: ImageViewController
  imageViewer: ImageViewerState
  video: MindmapVideoPreview | null
  onCloseVideo: () => void
  onPlayingChange?: (playing: boolean) => void
}

/** 思维导图面媒体预览弹窗集合：复用宿主共享图片查看器，并内置轻量视频播放弹窗。 */
export function MindmapMediaDialogs(props: MindmapMediaDialogsProps): React.ReactNode {
  const { imageOpen, imageController, imageViewer, video, onCloseVideo, onPlayingChange } = props
  const workspaceVisible = useWorkspaceVisible()

  const handleCloseVideo = () => {
    onPlayingChange?.(false)
    onCloseVideo()
  }

  return (
    <>
      <ImageDialog open={imageOpen} controller={imageController} viewer={imageViewer} />
      <Dialog
        open={workspaceVisible && Boolean(video)}
        onClose={handleCloseVideo}
        maxWidth="md"
        fullWidth
        PaperProps={{ sx: { bgcolor: '#111827', color: '#f9fafb', borderRadius: 2.5, overflow: 'hidden' } }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', px: 2, py: 1 }}>
          <Typography sx={{ fontSize: 13, fontWeight: 700, color: '#f9fafb' }} noWrap>
            {video?.title || '视频预览'}
          </Typography>
          <IconButton size="small" aria-label="关闭视频预览" onClick={handleCloseVideo} sx={{ color: 'rgba(255,255,255,.78)' }}>
            <CloseRoundedIcon fontSize="small" />
          </IconButton>
        </Box>
        <Box sx={{ px: 2, pb: 2, display: 'flex', justifyContent: 'center', bgcolor: '#000' }}>
          {video ? (
            <video
              src={video.src}
              controls
              autoPlay
              playsInline
              style={{ width: '100%', maxHeight: '72vh', display: 'block', outline: 'none' }}
              onPlay={() => onPlayingChange?.(true)}
              onPause={() => onPlayingChange?.(false)}
              onEnded={() => onPlayingChange?.(false)}
            />
          ) : null}
        </Box>
      </Dialog>
    </>
  )
}
