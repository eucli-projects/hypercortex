import * as React from 'react'
import { Box, Typography } from '@mui/material'

import {
  DIFF_ADD_ACCENT,
  DIFF_ADD_PILL_BG,
  DIFF_ADD_ROW_BG,
  DIFF_DEL_ACCENT,
  DIFF_DEL_PILL_BG,
  DIFF_DEL_ROW_BG,
  DIFF_MOD_ACCENT,
  DIFF_MOD_PILL_BG,
  DIFF_MOD_ROW_BG,
  TextDiffView,
} from '../diff/TextDiffView'
import type { FaceDiffViewProps } from '../protocol'
import {
  computeListDiff,
  getListToneLabel,
  type ListDiffChildEntry,
  type ListDiffStatus,
} from './listDiff'

type StatusVisuals = {
  bg: string
  accent: string
  badgeBg: string
  sign: string
}

function resolveStatusVisuals(status: ListDiffStatus, isChild: boolean): StatusVisuals {
  if (status === 'added') {
    return {
      bg: DIFF_ADD_ROW_BG,
      accent: DIFF_ADD_ACCENT,
      badgeBg: DIFF_ADD_PILL_BG,
      sign: '+',
    }
  }
  if (status === 'removed') {
    return {
      bg: DIFF_DEL_ROW_BG,
      accent: DIFF_DEL_ACCENT,
      badgeBg: DIFF_DEL_PILL_BG,
      sign: '-',
    }
  }
  if (status === 'modified') {
    return {
      bg: DIFF_MOD_ROW_BG,
      accent: DIFF_MOD_ACCENT,
      badgeBg: DIFF_MOD_PILL_BG,
      sign: '~',
    }
  }
  return {
    bg: isChild ? 'color-mix(in srgb, var(--hc-text) 5%, transparent)' : 'var(--hc-surface-soft)',
    accent: 'transparent',
    badgeBg: 'color-mix(in srgb, var(--hc-text) 7%, transparent)',
    sign: '',
  }
}

function MetadataChips({
  toneChanged,
  beforeToneLabel,
  afterToneLabel,
  moved,
  childChangedOnly,
}: {
  toneChanged: boolean
  beforeToneLabel: string
  afterToneLabel: string
  moved: boolean
  childChangedOnly?: boolean
}) {
  if (!toneChanged && !moved && !childChangedOnly) return null
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.6, flexWrap: 'wrap', mt: 0.55 }}>
      {toneChanged ? (
        <Box
          component="span"
          sx={{
            px: 0.9,
            py: 0.2,
            borderRadius: 999,
            bgcolor: DIFF_MOD_PILL_BG,
            color: DIFF_MOD_ACCENT,
            fontSize: 11,
            fontWeight: 700,
          }}
        >
          色标：{beforeToneLabel} → {afterToneLabel}
        </Box>
      ) : null}
      {moved ? (
        <Box
          component="span"
          sx={{
            px: 0.9,
            py: 0.2,
            borderRadius: 999,
            bgcolor: DIFF_MOD_PILL_BG,
            color: DIFF_MOD_ACCENT,
            fontSize: 11,
            fontWeight: 700,
          }}
        >
          顺序调整
        </Box>
      ) : null}
      {childChangedOnly ? (
        <Box
          component="span"
          sx={{
            px: 0.9,
            py: 0.2,
            borderRadius: 999,
            bgcolor: 'var(--hc-surface)',
            color: 'var(--hc-text-muted)',
            fontSize: 11,
            fontWeight: 700,
          }}
        >
          子项有改动
        </Box>
      ) : null}
    </Box>
  )
}

function ListDiffChildRow({ child, index }: { child: ListDiffChildEntry; index: number }) {
  const visuals = resolveStatusVisuals(child.status, true)
  const isRemoved = child.status === 'removed'
  const displayText = isRemoved ? child.beforeText : child.afterText

  return (
    <Box
      data-list-diff-child={child.status}
      sx={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: 1.1,
        px: 1.4,
        py: 1,
        borderRadius: '12px',
        bgcolor: visuals.bg,
        boxShadow: visuals.accent !== 'transparent' ? `inset 3px 0 0 ${visuals.accent}` : 'none',
      }}
    >
      <Box
        component="span"
        sx={{
          minWidth: 22,
          height: 22,
          borderRadius: '7px',
          bgcolor: visuals.badgeBg,
          color: visuals.accent !== 'transparent' ? visuals.accent : 'var(--hc-text-subtle)',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 11.5,
          fontWeight: 800,
          fontVariantNumeric: 'tabular-nums',
          flex: '0 0 auto',
          mt: '1px',
        }}
      >
        {visuals.sign || index + 1}
      </Box>

      <Box sx={{ flex: 1, minWidth: 0 }}>
        {child.textChanged ? (
          <TextDiffView beforeContent={child.beforeText} afterContent={child.afterText} compact />
        ) : (
          <Typography
            sx={{
              fontSize: 13.5,
              lineHeight: 1.55,
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
              color: displayText
                ? isRemoved
                  ? 'var(--hc-text-muted)'
                  : 'var(--hc-text)'
                : 'var(--hc-text-subtle)',
              fontStyle: displayText ? 'normal' : 'italic',
              textDecoration: isRemoved ? 'line-through' : 'none',
            }}
          >
            {displayText || '（空子项）'}
          </Typography>
        )}

        <MetadataChips
          toneChanged={child.toneChanged}
          beforeToneLabel={getListToneLabel(child.beforeTone)}
          afterToneLabel={getListToneLabel(child.afterTone)}
          moved={child.moved}
        />
      </Box>
    </Box>
  )
}

/**
 * 列表面插件专属结构化 Diff 视图：
 * - 逐条呈现一级与二级条目的新增（绿）、删除（红+删除线）与未变状态；
 * - 当条目内部文案发生修改时，在条目卡片内部直接嵌入平台通用 TextDiffView（compact 模式）展示精细代码级差异。
 */
export function ListDiffView({
  beforeContent,
  afterContent,
  caption,
  unchangedLabel = '无改动',
  compact = false,
}: FaceDiffViewProps): React.ReactNode {
  const diff = React.useMemo(
    () => computeListDiff(beforeContent, afterContent),
    [afterContent, beforeContent],
  )

  if (!diff.valid) {
    return (
      <TextDiffView
        beforeContent={beforeContent}
        afterContent={afterContent}
        caption={caption || '列表原始数据差异'}
        unchangedLabel={unchangedLabel}
        compact={compact}
      />
    )
  }

  return (
    <Box
      data-face-diff-view="list"
      data-version-diff-view="1"
      sx={{
        display: 'flex',
        flexDirection: 'column',
        gap: compact ? 1 : 1.5,
        width: '100%',
      }}
    >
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
          {caption || '列表差异对照'}
        </Typography>

        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, fontVariantNumeric: 'tabular-nums', flexWrap: 'wrap' }}>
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
                  +{diff.addedCount} 新增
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
                  -{diff.removedCount} 删除
                </Box>
              ) : null}
              {diff.modifiedCount > 0 ? (
                <Box
                  component="span"
                  data-diff-stat-modified
                  sx={{
                    px: 1,
                    py: 0.25,
                    borderRadius: 999,
                    bgcolor: DIFF_MOD_PILL_BG,
                    color: DIFF_MOD_ACCENT,
                    fontSize: 11.5,
                    fontWeight: 800,
                  }}
                >
                  ~{diff.modifiedCount} 修改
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

      {diff.items.length === 0 ? (
        <Box
          sx={{
            py: 4.5,
            px: 3,
            borderRadius: '16px',
            bgcolor: 'var(--hc-surface-soft)',
            textAlign: 'center',
            fontSize: 13,
            color: 'var(--hc-text-subtle)',
          }}
        >
          空列表
        </Box>
      ) : (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.1 }}>
          {diff.items.map((item, idx) => {
            const visuals = resolveStatusVisuals(item.status, false)
            const isRemoved = item.status === 'removed'
            const displayText = isRemoved ? item.beforeText : item.afterText
            const isQuiet = item.status === 'unchanged' && !item.hasChildChanges

            return (
              <Box
                key={item.key}
                data-list-diff-item={item.status}
                sx={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 0.85,
                  p: 1.5,
                  borderRadius: '16px',
                  bgcolor: visuals.bg,
                  boxShadow: visuals.accent !== 'transparent' ? `inset 3.5px 0 0 ${visuals.accent}` : 'none',
                  opacity: isQuiet ? 0.78 : 1,
                }}
              >
                <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.25 }}>
                  <Box
                    component="span"
                    sx={{
                      minWidth: 26,
                      height: 26,
                      borderRadius: '8px',
                      bgcolor: visuals.badgeBg,
                      color: visuals.accent !== 'transparent' ? visuals.accent : 'var(--hc-text-subtle)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 12.5,
                      fontWeight: 800,
                      fontVariantNumeric: 'tabular-nums',
                      flex: '0 0 auto',
                    }}
                  >
                    {visuals.sign || idx + 1}
                  </Box>

                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    {item.textChanged ? (
                      <TextDiffView beforeContent={item.beforeText} afterContent={item.afterText} compact />
                    ) : (
                      <Typography
                        sx={{
                          fontSize: 14.5,
                          lineHeight: 1.6,
                          fontWeight: 600,
                          whiteSpace: 'pre-wrap',
                          wordBreak: 'break-word',
                          color: displayText
                            ? isRemoved
                              ? 'var(--hc-text-muted)'
                              : 'var(--hc-text)'
                            : 'var(--hc-text-subtle)',
                          fontStyle: displayText ? 'normal' : 'italic',
                          textDecoration: isRemoved ? 'line-through' : 'none',
                        }}
                      >
                        {displayText || '（空条目）'}
                      </Typography>
                    )}

                    <MetadataChips
                      toneChanged={item.toneChanged}
                      beforeToneLabel={getListToneLabel(item.beforeTone)}
                      afterToneLabel={getListToneLabel(item.afterTone)}
                      moved={item.moved}
                      childChangedOnly={item.status === 'unchanged' && item.hasChildChanges}
                    />
                  </Box>
                </Box>

                {item.children.length > 0 ? (
                  <Box sx={{ pl: 4.25, display: 'flex', flexDirection: 'column', gap: 0.7 }}>
                    {item.children.map((child, childIdx) => (
                      <ListDiffChildRow key={child.key} child={child} index={childIdx} />
                    ))}
                  </Box>
                ) : null}
              </Box>
            )
          })}
        </Box>
      )}
    </Box>
  )
}
