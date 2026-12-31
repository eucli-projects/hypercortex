import * as React from 'react'
import { Box, Button, ClickAwayListener, IconButton, Paper, Popper, Tooltip, Typography } from '@mui/material'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded'
import FolderRoundedIcon from '@mui/icons-material/FolderRounded'
import {
  canCancelDownload,
  canOpenDownloadFile,
  canPauseDownload,
  canRemoveDownloadRecord,
  canResumeDownload,
  canRevealDownloadFile,
  computeAggregateProgress,
  computeDownloadPercent,
  describeDownloadMeta,
  hasClearableDownloads,
  isDeletedDownload,
  type AppDownloadItem,
  type DownloadsService,
} from '../downloads'

const INDETERMINATE_KEYFRAMES = {
  '@keyframes hcDownloadSlide': {
    '0%': { transform: 'translateX(-110%)' },
    '100%': { transform: 'translateX(280%)' },
  },
}

const ACTION_PILL_SX = {
  minWidth: 0,
  height: 26,
  px: 1.15,
  borderRadius: '7px',
  fontSize: 11.5,
  fontWeight: 700,
  lineHeight: 1,
  textTransform: 'none',
  whiteSpace: 'nowrap',
  boxShadow: 'none',
} as const

const NEUTRAL_PILL_SX = {
  ...ACTION_PILL_SX,
  bgcolor: 'rgba(23, 32, 51, 0.075)',
  color: 'var(--hc-text)',
  '&:hover': { bgcolor: 'rgba(23, 32, 51, 0.14)' },
} as const

const PRIMARY_PILL_SX = {
  ...ACTION_PILL_SX,
  bgcolor: 'var(--hc-primary-soft)',
  color: 'var(--hc-primary)',
  '&:hover': { bgcolor: 'var(--hc-primary-hover)' },
} as const

const DANGER_PILL_SX = {
  ...ACTION_PILL_SX,
  bgcolor: 'var(--hc-danger-soft)',
  color: 'var(--hc-danger)',
  '&:hover': { bgcolor: 'var(--hc-danger-soft)', opacity: 0.88 },
} as const

function errorText(err: unknown, fallback: string): string {
  return String((err as any)?.message || err || fallback)
}

function DownloadItemRow(props: {
  item: AppDownloadItem
  onPause: (id: string) => void
  onResume: (id: string) => void
  onCancel: (id: string) => void
  onOpenFile: (id: string) => void
  onRevealFile: (id: string) => void
  onRemove: (id: string) => void
}) {
  const { item, onPause, onResume, onCancel, onOpenFile, onRevealFile, onRemove } = props
  const deleted = isDeletedDownload(item)
  const percent = computeDownloadPercent(item)
  const metaText = describeDownloadMeta(item)
  const showProgress = item.status === 'inProgress' || item.status === 'paused'

  return (
    <Box
      data-download-item-id={item.id}
      data-download-deleted={deleted ? '1' : '0'}
      sx={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 1.25,
        minHeight: 54,
        px: 1.25,
        py: 0.9,
        borderRadius: '10px',
        bgcolor: deleted ? 'rgba(23, 32, 51, 0.025)' : 'var(--hc-surface-soft)',
        transition: 'background-color .14s ease',
        '&:hover': {
          bgcolor: deleted ? 'rgba(23, 32, 51, 0.045)' : 'var(--hc-surface-muted)',
        },
      }}
    >
      <Box sx={{ flex: '1 1 auto', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.5 }}>
        <Typography
          noWrap
          title={item.filePath || item.fileName}
          sx={{
            fontSize: 13,
            fontWeight: deleted ? 500 : 700,
            lineHeight: 1.25,
            color: deleted ? 'var(--hc-text-subtle)' : 'var(--hc-text)',
            textDecoration: deleted ? 'line-through' : 'none',
          }}
        >
          {item.fileName}
        </Typography>

        {showProgress ? (
          <Box
            aria-label="下载进度"
            sx={{
              position: 'relative',
              width: '100%',
              height: 4,
              borderRadius: 999,
              overflow: 'hidden',
              bgcolor: 'var(--hc-primary-soft)',
              ...INDETERMINATE_KEYFRAMES,
            }}
          >
            <Box
              sx={{
                height: '100%',
                borderRadius: 999,
                bgcolor: item.status === 'paused' ? 'var(--hc-text-subtle)' : 'var(--hc-primary)',
                width: percent !== null ? `${percent}%` : '38%',
                transition: percent !== null ? 'width 140ms linear' : undefined,
                animation:
                  item.status === 'inProgress' && percent === null
                    ? 'hcDownloadSlide 1.15s ease-in-out infinite'
                    : undefined,
              }}
            />
          </Box>
        ) : null}

        <Typography
          noWrap
          title={metaText}
          sx={{
            fontSize: 11.5,
            lineHeight: 1.2,
            color: deleted
              ? 'var(--hc-text-subtle)'
              : item.status === 'failed'
                ? 'var(--hc-danger)'
                : 'var(--hc-text-muted)',
          }}
        >
          {metaText}
        </Typography>
      </Box>

      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.65, flex: '0 0 auto' }}>
        {canPauseDownload(item) ? (
          <Button size="small" variant="text" title="暂停下载" onClick={() => onPause(item.id)} sx={NEUTRAL_PILL_SX}>
            暂停
          </Button>
        ) : null}

        {canResumeDownload(item) ? (
          <Button size="small" variant="text" title="继续下载" onClick={() => onResume(item.id)} sx={PRIMARY_PILL_SX}>
            继续
          </Button>
        ) : null}

        {canCancelDownload(item) ? (
          <Button size="small" variant="text" title="取消本次下载" onClick={() => onCancel(item.id)} sx={DANGER_PILL_SX}>
            取消
          </Button>
        ) : null}

        {canOpenDownloadFile(item) ? (
          <Button size="small" variant="text" title="打开文件" onClick={() => onOpenFile(item.id)} sx={PRIMARY_PILL_SX}>
            打开
          </Button>
        ) : null}

        {canRevealDownloadFile(item) ? (
          <Button
            size="small"
            variant="text"
            title="在资源管理器中打开并定位文件"
            onClick={() => onRevealFile(item.id)}
            sx={NEUTRAL_PILL_SX}
          >
            资源管理器
          </Button>
        ) : null}

        {canRemoveDownloadRecord(item) ? (
          <IconButton
            size="small"
            aria-label={`移除 ${item.fileName}`}
            title="从列表移除（不删除文件）"
            onClick={() => onRemove(item.id)}
            sx={{
              width: 24,
              height: 24,
              borderRadius: 999,
              color: 'var(--hc-text-subtle)',
              '&:hover': { bgcolor: 'rgba(23, 32, 51, 0.09)', color: 'var(--hc-text)' },
            }}
          >
            <CloseRoundedIcon sx={{ fontSize: 15 }} />
          </IconButton>
        ) : null}
      </Box>
    </Box>
  )
}

export function DownloadsMenuButton(props: { downloads: DownloadsService }) {
  const { downloads } = props
  const anchorRef = React.useRef<HTMLButtonElement | null>(null)
  const [open, setOpen] = React.useState(false)
  const [notice, setNotice] = React.useState<string | null>(null)

  const snapshot = React.useSyncExternalStore(
    downloads.subscribe,
    downloads.getSnapshot,
    downloads.getSnapshot,
  )
  const items = snapshot.payload.items
  const activeCount = snapshot.payload.activeCount
  const pausedCount = items.filter(item => item.status === 'paused').length
  const aggregatePercent = computeAggregateProgress(items)
  const hasProgressIndicator = activeCount > 0 || pausedCount > 0
  const showUnreadDot = snapshot.hasUnread && !open

  const runAction = React.useCallback(
    (
      action: () => Promise<unknown>,
      fallback: string,
      options?: { closeOnSuccess?: boolean; refreshOnError?: boolean },
    ) => {
      setNotice(null)
      void action().then(
        () => {
          if (options?.closeOnSuccess) setOpen(false)
        },
        err => {
          setNotice(errorText(err, fallback))
          if (options?.refreshOnError) void downloads.refresh().catch(() => {})
        },
      )
    },
    [downloads],
  )

  const handleToggle = React.useCallback(() => {
    setOpen(prev => {
      const next = !prev
      if (next) {
        setNotice(null)
        downloads.markAllRead()
        void downloads.refresh().catch(() => {})
      }
      return next
    })
  }, [downloads])

  const tooltipText =
    activeCount > 0
      ? aggregatePercent !== null
        ? `下载中 ${aggregatePercent}%`
        : `正在下载 ${activeCount} 项`
      : pausedCount > 0
        ? `已暂停 ${pausedCount} 项下载`
        : '下载记录'

  return (
    <>
      <Tooltip title={tooltipText} placement="bottom">
        <IconButton
          ref={anchorRef}
          size="small"
          aria-label="下载记录"
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={handleToggle}
          sx={{
            position: 'relative',
            borderRadius: 2,
            color: open || activeCount > 0 || pausedCount > 0 ? 'var(--hc-primary)' : 'var(--hc-text-muted)',
            bgcolor: open || activeCount > 0 || pausedCount > 0 ? 'var(--hc-primary-soft)' : 'transparent',
            '&:hover': {
              bgcolor:
                open || activeCount > 0 || pausedCount > 0
                  ? 'var(--hc-primary-hover)'
                  : 'var(--hc-surface-soft)',
            },
          }}
        >
          <DownloadRoundedIcon fontSize="small" />
          {showUnreadDot ? (
            <Box
              data-download-unread-dot="1"
              aria-hidden="true"
              sx={{
                position: 'absolute',
                top: 4,
                right: 4,
                width: 6,
                height: 6,
                borderRadius: 999,
                bgcolor: 'var(--hc-primary)',
              }}
            />
          ) : null}
          {hasProgressIndicator ? (
            <Box
              sx={{
                position: 'absolute',
                left: 5,
                right: 5,
                bottom: 3,
                height: 2.5,
                borderRadius: 999,
                overflow: 'hidden',
                bgcolor: 'var(--hc-primary-soft)',
              }}
            >
              <Box
                sx={{
                  height: '100%',
                  width: aggregatePercent !== null ? `${aggregatePercent}%` : '60%',
                  bgcolor: activeCount > 0 ? 'var(--hc-primary)' : 'var(--hc-text-subtle)',
                  transition: 'width 140ms linear',
                }}
              />
            </Box>
          ) : null}
        </IconButton>
      </Tooltip>

      <Popper
        open={open}
        anchorEl={anchorRef.current}
        placement="bottom-end"
        disablePortal={false}
        sx={{ zIndex: 2000 }}
      >
        <Box sx={{ pt: 0.75 }}>
          <ClickAwayListener
            onClickAway={(e: any) => {
              const anchor = anchorRef.current
              if (anchor && e?.target && (anchor === e.target || anchor.contains(e.target))) return
              setOpen(false)
            }}
          >
            <Paper
              elevation={10}
              role="menu"
              aria-label="下载记录"
              onKeyDown={e => {
                if (e.key === 'Escape') {
                  e.preventDefault()
                  setOpen(false)
                  anchorRef.current?.focus()
                }
              }}
              sx={{
                width: 460,
                maxWidth: 'calc(100vw - 24px)',
                borderRadius: '14px',
                p: 1.25,
                bgcolor: 'var(--hc-surface)',
                color: 'var(--hc-text)',
                boxShadow: '0 18px 48px var(--hc-shadow-strong)',
                display: 'flex',
                flexDirection: 'column',
                gap: 0.9,
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, px: 0.5 }}>
                <Typography sx={{ fontSize: 13.5, fontWeight: 900, color: 'var(--hc-text)', lineHeight: 1.2 }}>
                  下载记录{items.length ? `（${items.length}）` : ''}
                </Typography>

                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                  <Button
                    size="small"
                    variant="text"
                    title="打开下载文件夹"
                    startIcon={<FolderRoundedIcon sx={{ fontSize: '15px !important' }} />}
                    onClick={() =>
                      runAction(() => downloads.openDir(), '打开下载目录失败', { closeOnSuccess: true })
                    }
                    sx={{
                      ...NEUTRAL_PILL_SX,
                      height: 26,
                      '& .MuiButton-startIcon': { mr: 0.45 },
                    }}
                  >
                    打开目录
                  </Button>
                  <Button
                    size="small"
                    variant="text"
                    disabled={!hasClearableDownloads(items)}
                    title="清空已结束的下载记录（不删除文件）"
                    onClick={() => runAction(() => downloads.clear(), '清空下载记录失败')}
                    sx={{
                      ...NEUTRAL_PILL_SX,
                      height: 26,
                      '&.Mui-disabled': { opacity: 0.4 },
                    }}
                  >
                    清空
                  </Button>
                </Box>
              </Box>

              {notice ? (
                <Box
                  role="status"
                  sx={{
                    px: 1,
                    py: 0.75,
                    borderRadius: 2,
                    bgcolor: 'var(--hc-danger-soft)',
                    color: 'var(--hc-danger)',
                    fontSize: 11.5,
                    lineHeight: 1.4,
                  }}
                >
                  {notice}
                </Box>
              ) : null}

              {items.length === 0 ? (
                <Box
                  sx={{
                    py: 2.5,
                    px: 1.5,
                    borderRadius: '10px',
                    bgcolor: 'var(--hc-surface-soft)',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 0.45,
                    textAlign: 'center',
                  }}
                >
                  <Typography sx={{ fontSize: 12.5, fontWeight: 700, color: 'var(--hc-text)' }}>
                    暂无下载记录
                  </Typography>
                  <Typography sx={{ fontSize: 11.5, color: 'var(--hc-text-subtle)' }}>
                    导图导出与附件下载的文件会自动保存在当前下载目录
                  </Typography>
                </Box>
              ) : (
                <Box
                  sx={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 0.75,
                    maxHeight: 420,
                    overflowY: 'auto',
                    pr: 0.25,
                  }}
                >
                  {items.map(item => (
                    <DownloadItemRow
                      key={item.id}
                      item={item}
                      onPause={id => runAction(() => downloads.pause(id), '暂停下载失败')}
                      onResume={id => runAction(() => downloads.resume(id), '继续下载失败')}
                      onCancel={id => runAction(() => downloads.cancel(id), '取消下载失败')}
                      onOpenFile={id =>
                        runAction(() => downloads.openFile(id), '打开文件失败', {
                          closeOnSuccess: true,
                          refreshOnError: true,
                        })
                      }
                      onRevealFile={id =>
                        runAction(() => downloads.revealFile(id), '打开资源管理器失败', {
                          closeOnSuccess: true,
                          refreshOnError: true,
                        })
                      }
                      onRemove={id => runAction(() => downloads.remove(id), '移除记录失败')}
                    />
                  ))}
                </Box>
              )}
            </Paper>
          </ClickAwayListener>
        </Box>
      </Popper>
    </>
  )
}
