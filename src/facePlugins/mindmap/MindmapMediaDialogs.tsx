import * as React from 'react'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import { Box, Dialog, IconButton, Typography } from '@mui/material'

import type { DownloadsService } from '../../downloads'
import { VideoAssetReader } from '../../ui/assetPreview/VideoAssetReader'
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
  downloads?: DownloadsService
}

/** 思维导图面媒体预览弹窗集合：复用宿主共享图片查看器与统一 Material 3 视频播放器。 */
export function MindmapMediaDialogs(props: MindmapMediaDialogsProps): React.ReactNode {
  const { imageOpen, imageController, imageViewer, video, onCloseVideo, onPlayingChange, downloads } = props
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
        PaperProps={{
          sx: {
            bgcolor: 'var(--hc-surface)',
            color: 'var(--hc-text)',
            borderRadius: 4,
            overflow: 'hidden',
            boxShadow: '0 24px 64px var(--hc-shadow)',
          },
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', px: 2.25, py: 1.25 }}>
          <Typography sx={{ fontSize: 13.5, fontWeight: 700, color: 'var(--hc-text)' }} noWrap>
            {video?.title || '视频预览'}
          </Typography>
          <IconButton size="small" aria-label="关闭视频预览" onClick={handleCloseVideo} sx={{ color: 'var(--hc-text-muted)' }}>
            <CloseRoundedIcon fontSize="small" />
          </IconButton>
        </Box>
        <Box sx={{ px: 2, pb: 2, display: 'flex', justifyContent: 'center' }}>
          {video ? (
            <VideoAssetReader
              blobUrl={video.src}
              title={video.title || '视频预览'}
              onPlayingChange={onPlayingChange}
              downloads={downloads}
              autoPlay
              maxHeight="72vh"
            />
          ) : null}
        </Box>
      </Dialog>
    </>
  )
}
