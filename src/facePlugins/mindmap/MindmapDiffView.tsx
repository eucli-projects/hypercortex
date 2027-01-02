import * as React from 'react'
import { Box, Typography } from '@mui/material'

import { useColorPreset } from '../../ui/colorPresetContext'
import {
  DIFF_ADD_ACCENT,
  DIFF_ADD_PILL_BG,
  DIFF_DEL_ACCENT,
  DIFF_DEL_PILL_BG,
  DIFF_MOD_ACCENT,
  DIFF_MOD_PILL_BG,
  TextDiffView,
} from '../diff/TextDiffView'
import type { FaceDiffViewProps } from '../protocol'
import { MindmapCanvas } from './MindmapCanvas'
import { computeMindmapDiff } from './mindmapDiff'
import { isPerceivedLightColor } from './mindmapTheme'

/**
 * 思维导图面插件专属 Diff 视图：
 * - 顶栏提供增（绿）/删（红）/改（暖黄）图例与节点统计胶囊；
 * - 下方通过只读可缩放拖拽的 MindmapCanvas 完整渲染合并染色后的导图，
 *   新增节点标绿、删除节点标红带删除线、文案修改节点呈暖黄「旧文 → 新文」单节点。
 */
export function MindmapDiffView({
  beforeContent,
  afterContent,
  caption,
  unchangedLabel = '无改动',
  compact = false,
}: FaceDiffViewProps): React.ReactNode {
  const colorPreset = useColorPreset()
  const isDarkSurface = !isPerceivedLightColor(colorPreset.colors.appBg)

  const diff = React.useMemo(
    () => computeMindmapDiff(beforeContent, afterContent, { dark: isDarkSurface }),
    [afterContent, beforeContent, isDarkSurface],
  )

  if (!diff.valid) {
    return (
      <TextDiffView
        beforeContent={beforeContent}
        afterContent={afterContent}
        caption={caption || '导图原始数据差异'}
        unchangedLabel={unchangedLabel}
        compact={compact}
      />
    )
  }

  return (
    <Box
      data-face-diff-view="mindmap"
      data-version-diff-view="1"
      sx={{
        display: 'flex',
        flexDirection: 'column',
        gap: compact ? 1 : 1.25,
        width: '100%',
        height: '100%',
        minHeight: compact ? 340 : 440,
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
          gap: 1.25,
          flexWrap: 'wrap',
          flex: '0 0 auto',
        }}
      >
        <Typography sx={{ fontSize: 12.5, fontWeight: 700, color: 'var(--hc-text-muted)' }}>
          {caption || '导图差异对照'}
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

      {diff.mergedJson ? (
        <Box
          sx={{
            flex: 1,
            minHeight: compact ? 290 : 380,
            borderRadius: '16px',
            overflow: 'hidden',
            bgcolor: 'var(--hc-app-bg)',
            display: 'flex',
            flexDirection: 'column',
            '& > *': { flex: 1, minHeight: 0 },
          }}
        >
          <MindmapCanvas
            content={diff.mergedJson}
            readonly
            layout="logicalStructure"
            theme="default"
            rainbowLines={false}
            scale={1}
            minHeight={compact ? 290 : 380}
            hideExport
          />
        </Box>
      ) : (
        <Box
          sx={{
            flex: 1,
            py: 5,
            px: 3,
            borderRadius: '16px',
            bgcolor: 'var(--hc-surface-soft)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 13,
            color: 'var(--hc-text-subtle)',
          }}
        >
          空白思维导图
        </Box>
      )}
    </Box>
  )
}
