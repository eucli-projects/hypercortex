import * as React from 'react'
import { Box, Typography } from '@mui/material'

import { computeUnifiedTextDiff } from './textDiff'
import type { VersionDiffBaseline } from './versionHistoryModel'

type VersionTextDiffViewProps = {
  baseline: VersionDiffBaseline
  afterContent: string
  loadingBaseline: boolean
}

const DIFF_ADD_ROW_BG = 'color-mix(in srgb, #16a34a 11%, transparent)'
const DIFF_ADD_INLINE_BG = 'color-mix(in srgb, #16a34a 24%, transparent)'
const DIFF_ADD_ACCENT = '#15803d'
const DIFF_ADD_PILL_BG = 'color-mix(in srgb, #16a34a 14%, transparent)'

const DIFF_DEL_ROW_BG = 'color-mix(in srgb, var(--hc-danger) 11%, transparent)'
const DIFF_DEL_INLINE_BG = 'color-mix(in srgb, var(--hc-danger) 24%, transparent)'
const DIFF_DEL_ACCENT = 'var(--hc-danger)'
const DIFF_DEL_PILL_BG = 'var(--hc-danger-soft)'

/**
 * 无线条统一源码 Diff 视图：
 * - 上下混排 + 双行号（旧/新）+ 增删左侧柔光色带 + 中英文友好的行内字词级高亮；
 * - 零分割线、零硬描边、零渐变，纯底色层级自然融入当前配色预设。
 */
export function VersionTextDiffView({
  baseline,
  afterContent,
  loadingBaseline,
}: VersionTextDiffViewProps): React.ReactNode {
  const diff = React.useMemo(
    () => (loadingBaseline ? null : computeUnifiedTextDiff(baseline.beforeContent, afterContent)),
    [afterContent, baseline.beforeContent, loadingBaseline],
  )

  if (loadingBaseline || !diff) {
    return (
      <Box data-version-diff-view="loading" sx={{ display: 'flex', flexDirection: 'column', gap: 1.25 }}>
        <Box sx={{ height: 38, borderRadius: '14px', bgcolor: 'var(--hc-surface-soft)' }} />
        <Box sx={{ height: 220, borderRadius: '16px', bgcolor: 'var(--hc-surface-soft)' }} />
      </Box>
    )
  }

  return (
    <Box data-version-diff-view="1" sx={{ display: 'flex', flexDirection: 'column', gap: 1.5, width: '100%' }}>
      {/* 顶部柔和对比摘要胶囊条 */}
      <Box
        sx={{
          px: 1.75,
          py: 1,
          borderRadius: '14px',
          bgcolor: 'var(--hc-surface-soft)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1.5,
          flexWrap: 'wrap',
        }}
      >
        <Typography sx={{ fontSize: 12.5, fontWeight: 700, color: 'var(--hc-text-muted)' }}>
          {baseline.caption}
        </Typography>

        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, fontVariantNumeric: 'tabular-nums' }}>
          {diff.hasChanges ? (
            <>
              {diff.addedCount > 0 ? (
                <Box
                  component="span"
                  data-diff-stat-added
                  sx={{
                    px: 1,
                    py: 0.25,
                    borderRadius: 999,
                    bgcolor: DIFF_ADD_PILL_BG,
                    color: DIFF_ADD_ACCENT,
                    fontSize: 11.5,
                    fontWeight: 800,
                  }}
                >
                  +{diff.addedCount}
                </Box>
              ) : null}
              {diff.removedCount > 0 ? (
                <Box
                  component="span"
                  data-diff-stat-removed
                  sx={{
                    px: 1,
                    py: 0.25,
                    borderRadius: 999,
                    bgcolor: DIFF_DEL_PILL_BG,
                    color: DIFF_DEL_ACCENT,
                    fontSize: 11.5,
                    fontWeight: 800,
                  }}
                >
                  -{diff.removedCount}
                </Box>
              ) : null}
            </>
          ) : (
            <Box
              component="span"
              sx={{
                px: 1.1,
                py: 0.25,
                borderRadius: 999,
                bgcolor: 'var(--hc-surface)',
                color: 'var(--hc-text-subtle)',
                fontSize: 11.5,
                fontWeight: 700,
              }}
            >
              较上一版本无改动
            </Box>
          )}
        </Box>
      </Box>

      {/* 源码统一对比主体 */}
      {diff.lines.length === 0 ? (
        <Box
          sx={{
            py: 5,
            px: 3,
            borderRadius: '16px',
            bgcolor: 'var(--hc-app-bg)',
            textAlign: 'center',
            fontSize: 13,
            color: 'var(--hc-text-subtle)',
          }}
        >
          该版本此面暂无源码内容
        </Box>
      ) : (
        <Box
          role="region"
          aria-label="源码差异内容"
          sx={{
            borderRadius: '16px',
            bgcolor: 'var(--hc-app-bg)',
            overflow: 'hidden',
            fontFamily: 'var(--hc-md-code-font, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace)',
            fontSize: 13,
            lineHeight: 1.72,
          }}
        >
          <Box sx={{ overflowX: 'auto' }}>
            {diff.lines.map((line, index) => {
              const isAdded = line.kind === 'added'
              const isRemoved = line.kind === 'removed'
              const rowBg = isAdded ? DIFF_ADD_ROW_BG : isRemoved ? DIFF_DEL_ROW_BG : 'transparent'
              const accentColor = isAdded ? DIFF_ADD_ACCENT : isRemoved ? DIFF_DEL_ACCENT : 'transparent'
              const inlineBg = isAdded ? DIFF_ADD_INLINE_BG : DIFF_DEL_INLINE_BG
              const sign = isAdded ? '+' : isRemoved ? '-' : ' '
              const isFirst = index === 0
              const isLast = index === diff.lines.length - 1

              return (
                <Box
                  key={index}
                  data-diff-line-kind={line.kind}
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: '44px 40px 22px minmax(0, 1fr)',
                    alignItems: 'stretch',
                    bgcolor: rowBg,
                    boxShadow: isAdded || isRemoved ? `inset 3px 0 0 ${accentColor}` : 'none',
                    minHeight: '24px',
                    pt: isFirst ? 0.85 : 0.1,
                    pb: isLast ? 0.85 : 0.1,
                    pr: 2,
                  }}
                >
                <Box
                  component="span"
                  aria-hidden="true"
                  sx={{
                    userSelect: 'none',
                    textAlign: 'right',
                    pl: 0.75,
                    pr: 1,
                    fontSize: 11.5,
                    fontVariantNumeric: 'tabular-nums',
                    color: isRemoved ? DIFF_DEL_ACCENT : 'var(--hc-text-subtle)',
                    opacity: isRemoved ? 0.85 : 0.65,
                  }}
                >
                  {line.oldLineNumber ?? ''}
                </Box>
                <Box
                  component="span"
                  aria-hidden="true"
                  sx={{
                    userSelect: 'none',
                    textAlign: 'right',
                    pr: 1,
                    fontSize: 11.5,
                    fontVariantNumeric: 'tabular-nums',
                    color: isAdded ? DIFF_ADD_ACCENT : 'var(--hc-text-subtle)',
                    opacity: isAdded ? 0.85 : 0.65,
                  }}
                >
                  {line.newLineNumber ?? ''}
                </Box>
                <Box
                  component="span"
                  aria-hidden="true"
                  sx={{
                    userSelect: 'none',
                    textAlign: 'center',
                    fontWeight: 800,
                    color: isAdded ? DIFF_ADD_ACCENT : isRemoved ? DIFF_DEL_ACCENT : 'transparent',
                  }}
                >
                  {sign}
                </Box>
                <Box
                  component="span"
                  sx={{
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                    color: 'var(--hc-text)',
                  }}
                >
                  {line.segments.length > 0
                    ? line.segments.map((seg, segIdx) =>
                        seg.changed ? (
                          <Box
                            key={segIdx}
                            component="mark"
                            data-diff-inline-changed="1"
                            sx={{
                              bgcolor: inlineBg,
                              color: 'inherit',
                              borderRadius: '4px',
                              px: '1px',
                            }}
                          >
                            {seg.text}
                          </Box>
                        ) : (
                          <React.Fragment key={segIdx}>{seg.text}</React.Fragment>
                        ),
                      )
                    : '\u00A0'}
                </Box>
                </Box>
              )
            })}
          </Box>
        </Box>
      )}
    </Box>
  )
}
