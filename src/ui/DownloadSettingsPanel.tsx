import * as React from 'react'
import { Box, Button, Chip, Typography } from '@mui/material'
import type { DownloadsService } from '../downloads'
import { softButtonSx } from './pluginUiStyles'

export function DownloadSettingsPanel(props: {
  downloads: DownloadsService
  onToast?: (message: string) => void
}) {
  const { downloads, onToast } = props
  const [busy, setBusy] = React.useState(false)
  const snapshot = React.useSyncExternalStore(
    downloads.subscribe,
    downloads.getSnapshot,
    downloads.getSnapshot,
  )
  const settings = snapshot.settings
  const isCustom = Boolean(settings?.isCustom)

  const run = React.useCallback(
    async (task: () => Promise<unknown>, successMessage?: string) => {
      if (busy) return
      setBusy(true)
      try {
        const result = await task()
        if (successMessage && result !== null) onToast?.(successMessage)
      } catch (e: any) {
        onToast?.(String(e?.message || e || '操作失败'))
      } finally {
        setBusy(false)
      }
    },
    [busy, onToast],
  )

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.25, p: 1.5, borderRadius: 2, bgcolor: 'var(--hc-surface-soft)' }}>
      <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 1 }}>
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5, minWidth: 0 }}>
          <Typography sx={{ fontSize: 18, lineHeight: 1.25, fontWeight: 900, color: 'var(--hc-text)' }}>下载目录</Typography>
          <Typography sx={{ fontSize: 13, lineHeight: 1.6, color: 'var(--hc-text-muted)' }}>
            思维导图导出与附件下载会自动保存到该目录，并在顶部栏下载记录中保留历史；默认位于当前数据目录下的 downloads 文件夹。
          </Typography>
        </Box>
        {snapshot.desktopSupported ? (
          <Chip
            size="small"
            color={isCustom ? 'primary' : 'default'}
            label={isCustom ? '自定义目录' : '默认目录'}
            sx={{ flexShrink: 0, fontWeight: 700 }}
          />
        ) : null}
      </Box>

      {snapshot.desktopSupported ? (
        <>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5, pt: 0.25 }}>
            <Typography sx={{ fontSize: 12, color: 'var(--hc-text-subtle)', lineHeight: 1.6, overflowWrap: 'anywhere' }}>
              当前目录：{settings?.downloadDir || '读取中…'}
            </Typography>
            {isCustom && settings?.defaultDownloadDir ? (
              <Typography sx={{ fontSize: 12, color: 'var(--hc-text-subtle)', lineHeight: 1.6, overflowWrap: 'anywhere' }}>
                默认目录：{settings.defaultDownloadDir}
              </Typography>
            ) : null}
          </Box>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
            <Button variant="text" onClick={() => void run(() => downloads.openDir())} disabled={busy || !settings} sx={softButtonSx}>
              打开下载目录
            </Button>
            <Button
              variant="text"
              onClick={() => void run(() => downloads.pickDir(), '下载目录已更新')}
              disabled={busy}
              sx={softButtonSx}
            >
              更改下载目录
            </Button>
            <Button
              variant="text"
              onClick={() => void run(() => downloads.resetDir(), '已恢复默认下载目录')}
              disabled={busy || !isCustom}
              sx={softButtonSx}
            >
              恢复默认
            </Button>
          </Box>
        </>
      ) : (
        <Typography sx={{ fontSize: 12, color: 'var(--hc-text-subtle)', lineHeight: 1.6 }}>
          当前为浏览器预览模式，文件保存位置由浏览器接管；在桌面客户端中可自定义本地下载目录并一键打开或定位文件。
        </Typography>
      )}
    </Box>
  )
}
