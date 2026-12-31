import * as React from 'react'
import HistoryRoundedIcon from '@mui/icons-material/HistoryRounded'
import { Box, Typography } from '@mui/material'

import type { VersionTimelineItemView } from './versionHistoryModel'

type VersionTimelineListProps = {
  items: readonly VersionTimelineItemView[]
  loading: boolean
  onSelect: (versionId: string) => void
}

/** 左侧无线条历史时间线栏：以柔和底色差与悬浮卡片建立空气感层级，零分割线、零描边。 */
export function VersionTimelineList({ items, loading, onSelect }: VersionTimelineListProps): React.ReactNode {
  return (
    <Box
      component="aside"
      aria-label="版本时间线"
      sx={{
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        borderRadius: '20px',
        bgcolor: 'var(--hc-surface-soft)',
        p: 1.25,
        overflow: 'hidden',
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', px: 1.25, pt: 0.5, pb: 1 }}>
        <Typography sx={{ fontSize: 11.5, fontWeight: 800, letterSpacing: '0.04em', color: 'var(--hc-text-subtle)' }}>
          历史时间线
        </Typography>
        <Typography
          sx={{
            fontSize: 11,
            fontWeight: 700,
            fontVariantNumeric: 'tabular-nums',
            color: 'var(--hc-text-subtle)',
          }}
        >
          {items.length} 条
        </Typography>
      </Box>

      <Box
        sx={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          overscrollBehavior: 'contain',
          display: 'flex',
          flexDirection: 'column',
          gap: 0.75,
          px: 0.25,
          pb: 0.5,
        }}
      >
        {loading ? (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75, px: 0.25 }}>
            {[0, 1, 2].map(idx => (
              <Box
                key={idx}
                sx={{
                  height: 68,
                  borderRadius: '14px',
                  bgcolor: 'var(--hc-surface)',
                  opacity: 0.55 - idx * 0.12,
                }}
              />
            ))}
          </Box>
        ) : items.length === 0 ? (
          <Box
            sx={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              textAlign: 'center',
              px: 2.25,
              py: 4,
              gap: 1.25,
            }}
          >
            <Box
              sx={{
                width: 44,
                height: 44,
                borderRadius: '14px',
                bgcolor: 'var(--hc-surface)',
                color: 'var(--hc-text-subtle)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 6px 18px var(--hc-shadow)',
              }}
            >
              <HistoryRoundedIcon fontSize="small" />
            </Box>
            <Typography sx={{ fontSize: 13.5, fontWeight: 800, color: 'var(--hc-text)' }}>
              还没有历史快照
            </Typography>
            <Typography sx={{ fontSize: 12, lineHeight: 1.65, color: 'var(--hc-text-muted)' }}>
              在顶部输入版本名并发布，即可为当前笔记留下一份可随时回溯的快照。
            </Typography>
          </Box>
        ) : (
          items.map(item => (
            <Box
              key={item.versionId}
              data-version-card={item.versionId}
              data-selected={item.isSelected ? '1' : '0'}
              role="button"
              tabIndex={0}
              onClick={() => onSelect(item.versionId)}
              onKeyDown={event => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  onSelect(item.versionId)
                }
              }}
              sx={{
                position: 'relative',
                overflow: 'hidden',
                px: 1.75,
                py: 1.35,
                borderRadius: '14px',
                cursor: 'pointer',
                bgcolor: item.isSelected ? 'var(--hc-surface)' : 'transparent',
                boxShadow: item.isSelected ? '0 8px 24px var(--hc-shadow)' : 'none',
                transition:
                  'background-color 180ms cubic-bezier(0.32, 0.72, 0, 1), box-shadow 220ms cubic-bezier(0.32, 0.72, 0, 1), transform 160ms cubic-bezier(0.32, 0.72, 0, 1)',
                '&:hover': {
                  bgcolor: item.isSelected ? 'var(--hc-surface)' : 'var(--hc-surface-muted)',
                },
                '&:active': {
                  transform: 'scale(0.985)',
                },
                '&:focus-visible': {
                  outline: 'none',
                  boxShadow: '0 0 0 2px var(--hc-primary)',
                },
                '&::before': item.isSelected
                  ? {
                      content: '""',
                      position: 'absolute',
                      left: 0,
                      top: 10,
                      bottom: 10,
                      width: 3.5,
                      borderRadius: 999,
                      bgcolor: 'var(--hc-primary)',
                    }
                  : undefined,
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
                <Typography
                  sx={{
                    fontSize: 13.5,
                    fontWeight: item.isSelected ? 800 : 700,
                    color: 'var(--hc-text)',
                    minWidth: 0,
                  }}
                  noWrap
                >
                  {item.commitName}
                </Typography>
                {item.isLatest ? (
                  <Box
                    component="span"
                    sx={{
                      flexShrink: 0,
                      px: 0.85,
                      py: 0.15,
                      borderRadius: 999,
                      bgcolor: 'var(--hc-primary-soft)',
                      color: 'var(--hc-primary)',
                      fontSize: 10.5,
                      fontWeight: 800,
                      lineHeight: 1.5,
                    }}
                  >
                    最新
                  </Box>
                ) : null}
              </Box>
              <Typography
                sx={{
                  mt: 0.45,
                  fontSize: 11.5,
                  fontVariantNumeric: 'tabular-nums',
                  color: 'var(--hc-text-subtle)',
                }}
              >
                {item.timeLabel}
              </Typography>
              {item.title ? (
                <Typography
                  sx={{
                    mt: 0.35,
                    fontSize: 12,
                    color: 'var(--hc-text-muted)',
                  }}
                  noWrap
                >
                  {item.title}
                </Typography>
              ) : null}
            </Box>
          ))
        )}
      </Box>
    </Box>
  )
}
