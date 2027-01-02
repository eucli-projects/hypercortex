import * as React from 'react'
import { Box, Typography } from '@mui/material'

import type { FaceDiffViewProps } from '../protocol'
import { computeUnifiedTextDiff } from './textDiff'

export const DIFF_ADD_ROW_BG = 'color-mix(in srgb, #16a34a 11%, transparent)'
export const DIFF_ADD_INLINE_BG = 'color-mix(in srgb, #16a34a 24%, transparent)'
export const DIFF_ADD_ACCENT = '#15803d'
export const DIFF_ADD_PILL_BG = 'color-mix(in srgb, #16a34a 14%, transparent)'

export const DIFF_DEL_ROW_BG = 'color-mix(in srgb, var(--hc-danger) 11%, transparent)'
export const DIFF_DEL_INLINE_BG = 'color-mix(in srgb, var(--hc-danger) 24%, transparent)'
export const DIFF_DEL_ACCENT = 'var(--hc-danger)'
export const DIFF_DEL_PILL_BG = 'var(--hc-danger-soft)'

export const DIFF_MOD_ROW_BG = 'color-mix(in srgb, #d97706 11%, transparent)'
export const DIFF_MOD_ACCENT = '#b45309'
export const DIFF_MOD_PILL_BG = 'color-mix(in srgb, #d97706 15%, transparent)'

export type TextDiffViewProps = FaceDiffViewProps & {
  /** 无内容时展示的空态文案。 */
  emptyLabel?: string
  /** 隐藏行号列（用于紧凑内嵌条目 Diff）。 */
  hideLineNumbers?: boolean
}

/**
 * 平台通用无线条文本/源码 Diff 视图（所有源码类面插件与列表条目内部修改 Diff 的唯一共享底座）：
 * - 上下混排 + 双行号（旧/新）+ 增删左侧柔光色带 + 中英文友好的行内字词级高亮；
 * - 零分割线、零硬描边、零渐变，纯底色层级自然融入当前配色预设；
 * - 支持 compact 内嵌模式，可直接嵌入列表条目卡片内呈现内部文案改动。
 */
export function TextDiffView({
  beforeContent,
  afterContent,
  caption,
  unchangedLabel = '无改动',
  compact = false,
  emptyLabel = '暂无内容',
  hideLineNumbers = false,
}: TextDiffViewProps): React.ReactNode {
  const diff = React.useMemo(
    () => computeUnifiedTextDiff(beforeContent, afterContent),
    [afterContent, beforeContent],
  )

  const showLineNumbers = !hideLineNumbers && !compact
  const gridTemplateColumns = showLineNumbers
    ? '44px 40px 22px minmax(0, 1fr)'
    : '22px minmax(0, 1fr)'

  return (
    <Box
      data-face-diff-view="text"
      data-version-diff-view="1"
      sx={{
        display: 'flex',
        flexDirection: 'column',
        gap: compact ? 0.75 : 1.5,
        width: '100%',
      }}
    >
      {!compact ? (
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
            {caption || '源码差异对照'}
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
                {unchangedLabel}
              </Box>
            )}
          </Box>
        </Box>
      ) : null}

      {diff.lines.length === 0 ? (
        <Box
          sx={{
            py: compact ? 1.5 : 5,
            px: compact ? 1.5 : 3,
            borderRadius: compact ? '10px' : '16px',
            bgcolor: compact ? 'var(--hc-surface)' : 'var(--hc-app-bg)',
            textAlign: 'center',
            fontSize: compact ? 12 : 13,
            color: 'var(--hc-text-subtle)',
          }}
        >
          {emptyLabel}
        </Box>
      ) : (
        <Box
          role="region"
          aria-label="源码差异内容"
          sx={{
            borderRadius: compact ? '11px' : '16px',
            bgcolor: compact ? 'var(--hc-surface)' : 'var(--hc-app-bg)',
            overflow: 'hidden',
            fontFamily: 'var(--hc-md-code-font, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace)',
            fontSize: compact ? 12.5 : 13,
            lineHeight: compact ? 1.6 : 1.72,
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
                    gridTemplateColumns,
                    alignItems: 'stretch',
                    bgcolor: rowBg,
                    boxShadow: isAdded || isRemoved ? `inset 3px 0 0 ${accentColor}` : 'none',
                    minHeight: compact ? '22px' : '24px',
                    pt: isFirst ? (compact ? 0.5 : 0.85) : 0.1,
                    pb: isLast ? (compact ? 0.5 : 0.85) : 0.1,
                    pr: compact ? 1.25 : 2,
                  }}
                >
                  {showLineNumbers ? (
                    <>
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
                    </>
                  ) : null}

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
