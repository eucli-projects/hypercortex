import * as React from 'react'
import { Box, IconButton, InputBase, Typography } from '@mui/material'
import AddRoundedIcon from '@mui/icons-material/AddRounded'

import { useColorPreset } from '../../ui/colorPresetContext'
import { NotePrimaryActions, NoteUtilityActions } from '../chrome/NoteActionButtons'
import type { FaceNoteChrome } from '../protocol'
import { useCustomMindmapSkins } from './customMindmapSkinsContext'
import { buildMindmapSurfacePalette } from './mindmapTheme'

/**
 * 思维导图全幅面壳：自主接管笔记主舞台，顶部以紧凑内部顶栏承载笔记操作与标题：
 * - 阅读态始终保持紧凑单排顶栏，若存在标签则以半透明磨砂胶囊悬浮于画布左上角（透传指针，不拦截画布拖拽）；
 * - 仅编辑态展开双行顶部栏，在第二排提供标签增删与输入；
 * 顶栏、悬浮标签与画布容器均实时跟随应用当前颜色预设（浅色取预设表层/纸底，暗色由预设深色代码区色阶衍生）。
 * 预览场景未传入 note 契约时直接渲染纯画布。
 */
export function MindmapFaceShell(props: {
  note?: FaceNoteChrome
  theme?: string
  children?: React.ReactNode
}): React.ReactNode {
  const { note, theme, children } = props
  const colorPreset = useColorPreset()
  const { customSkins } = useCustomMindmapSkins()

  if (!note) {
    return <>{children}</>
  }

  const palette = buildMindmapSurfacePalette(theme || 'default', colorPreset, customSkins)
  const dark = palette.dark
  const showHeaderTagsRow = note.editing
  const showFloatingTags = !note.editing && note.tags.length > 0
  const displayTitle = note.title || note.fallbackTitle || '未命名'

  return (
    <Box
      sx={{
        width: '100%',
        height: '100%',
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        bgcolor: palette.canvasBg,
      }}
    >
      <Box
        data-mindmap-note-header="1"
        data-theme={dark ? 'dark' : 'default'}
        data-skin={palette.skinId}
        data-color-preset={palette.presetId}
        sx={{
          flex: '0 0 auto',
          bgcolor: palette.headerBg,
          boxShadow: palette.headerShadow,
          backdropFilter: 'blur(8px)',
          px: 1.5,
          py: 0.5,
          display: 'flex',
          flexDirection: 'column',
          gap: 0.5,
          zIndex: 4,
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', columnGap: 1, rowGap: 0.5, minHeight: 32, minWidth: 0 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25, flex: '0 0 auto' }}>
            <NotePrimaryActions note={note} dark={dark} />
          </Box>

          <Box sx={{ flex: '1 1 120px', minWidth: 80, display: 'flex', alignItems: 'center' }}>
            {note.editing ? (
              <InputBase
                value={note.title}
                onChange={e => note.onTitleChange(e.target.value)}
                placeholder="输入标题"
                fullWidth
                inputProps={{ 'aria-label': '编辑笔记标题' }}
                sx={{
                  px: 1,
                  py: 0.25,
                  borderRadius: 1.5,
                  bgcolor: palette.titleBg,
                  fontSize: 15,
                  lineHeight: 1.3,
                  fontWeight: 800,
                  color: palette.titleColor,
                  '&:hover': { bgcolor: palette.titleHoverBg },
                  '& input': { p: 0 },
                }}
              />
            ) : (
              <Typography
                noWrap
                title={displayTitle}
                sx={{
                  minWidth: 0,
                  px: 0.5,
                  fontSize: 15,
                  lineHeight: 1.3,
                  fontWeight: 800,
                  color: palette.titleColor,
                }}
              >
                {displayTitle}
              </Typography>
            )}
          </Box>

          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25, flex: '0 0 auto' }}>
            <NoteUtilityActions note={note} dark={dark} />
          </Box>
        </Box>

        {showHeaderTagsRow ? (
          <Box
            data-mindmap-tags-row="1"
            sx={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: 0.75,
              pb: 0.25,
            }}
          >
            {note.tags.map(tag => (
              <Box
                key={tag}
                sx={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  minHeight: 24,
                  pl: 1,
                  pr: 0.35,
                  borderRadius: 999,
                  bgcolor: palette.chipBg,
                  color: palette.chipColor,
                  fontSize: 11.5,
                  lineHeight: 1,
                  fontWeight: 600,
                  gap: 0.25,
                }}
              >
                <Box component="span">{tag}</Box>
                <IconButton
                  size="small"
                  aria-label={`删除标签 ${tag}`}
                  onClick={() => note.onRemoveTag(tag)}
                  sx={{
                    color: palette.chipRemoveColor,
                    p: 0.2,
                    fontSize: 13,
                    lineHeight: 1,
                    '&:hover': { bgcolor: palette.titleHoverBg, color: palette.chipRemoveHover },
                  }}
                >
                  ×
                </IconButton>
              </Box>
            ))}

            <Box
              sx={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: 24,
                pl: 1,
                pr: 0.35,
                borderRadius: 999,
                bgcolor: palette.inputBg,
                gap: 0.25,
              }}
            >
              <InputBase
                value={note.tagInput}
                onChange={e => note.onTagInputChange(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    note.onAddTag()
                  }
                }}
                placeholder="输入标签"
                inputProps={{ 'aria-label': '输入标签' }}
                sx={{
                  minWidth: 76,
                  fontSize: 11.5,
                  lineHeight: 1,
                  color: palette.chipColor,
                  '& input': { p: 0 },
                }}
              />
              <IconButton
                size="small"
                aria-label="添加标签"
                onClick={note.onAddTag}
                sx={{
                  color: palette.chipRemoveColor,
                  p: 0.2,
                  '&:hover': { bgcolor: palette.titleHoverBg, color: palette.chipRemoveHover },
                }}
              >
                <AddRoundedIcon sx={{ fontSize: 14 }} />
              </IconButton>
            </Box>
          </Box>
        ) : null}
      </Box>

      <Box sx={{ flex: 1, minHeight: 0, position: 'relative', bgcolor: palette.canvasBg }}>
        {showFloatingTags ? (
          <Box
            data-mindmap-floating-tags="1"
            data-theme={dark ? 'dark' : 'default'}
            data-color-preset={palette.presetId}
            sx={{
              position: 'absolute',
              top: 10,
              left: 10,
              zIndex: 3,
              maxWidth: 'max(140px, calc(100% - 340px))',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: 0.75,
              pointerEvents: 'none',
              userSelect: 'none',
            }}
          >
            {note.tags.map(tag => (
              <Box
                key={tag}
                sx={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  minHeight: 26,
                  px: 1.25,
                  borderRadius: 999,
                  bgcolor: palette.toolbarBg,
                  boxShadow: palette.headerShadow,
                  backdropFilter: 'blur(8px)',
                  color: palette.chipColor,
                  fontSize: 12,
                  lineHeight: 1,
                  fontWeight: 600,
                }}
              >
                <Box component="span">{tag}</Box>
              </Box>
            ))}
          </Box>
        ) : null}
        {children}
      </Box>
    </Box>
  )
}
