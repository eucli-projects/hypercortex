import * as React from 'react'
import { Box, IconButton, InputBase, Typography } from '@mui/material'
import AddRoundedIcon from '@mui/icons-material/AddRounded'

import { NotePrimaryActions, NoteUtilityActions } from '../chrome/NoteActionButtons'
import type { FaceNoteChrome } from '../protocol'

function buildHeaderTokens(dark: boolean) {
  return dark
    ? {
        surface: 'rgba(26, 31, 43, 0.96)',
        border: '1px solid rgba(255, 255, 255, 0.1)',
        titleColor: '#f1f5f9',
        titleBg: 'rgba(255, 255, 255, 0.07)',
        titleHoverBg: 'rgba(255, 255, 255, 0.11)',
        chipBg: 'rgba(255, 255, 255, 0.1)',
        chipColor: '#e2e8f0',
        chipRemoveColor: 'rgba(226, 232, 240, 0.6)',
        chipRemoveHover: '#ffffff',
        inputBg: 'rgba(255, 255, 255, 0.08)',
      }
    : {
        surface: 'rgba(255, 255, 255, 0.92)',
        border: '1px solid rgba(15, 23, 42, 0.08)',
        titleColor: '#111827',
        titleBg: 'rgba(15, 23, 42, 0.04)',
        titleHoverBg: 'rgba(15, 23, 42, 0.07)',
        chipBg: 'rgba(15, 23, 42, 0.06)',
        chipColor: '#374151',
        chipRemoveColor: 'rgba(0, 0, 0, 0.48)',
        chipRemoveHover: '#111827',
        inputBg: 'rgba(15, 23, 42, 0.05)',
      }
}

/**
 * 思维导图全幅面壳：自主接管笔记主舞台，顶部以紧凑内部顶栏承载笔记操作、标题与标签
 *（阅读态无标签时收拢为单排，编辑态或有标签时以紧凑第二排展示标签），
 * 下方由导图画布全幅铺满，画布内原有悬浮小工具栏保持原样不动。
 * 预览场景未传入 note 契约时直接渲染纯画布。
 */
export function MindmapFaceShell(props: {
  note?: FaceNoteChrome
  theme?: string
  children?: React.ReactNode
}): React.ReactNode {
  const { note, theme, children } = props

  if (!note) {
    return <>{children}</>
  }

  const dark = theme === 'dark'
  const tokens = buildHeaderTokens(dark)
  const showTagsRow = note.editing || note.tags.length > 0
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
      }}
    >
      <Box
        data-mindmap-note-header="1"
        data-theme={dark ? 'dark' : 'default'}
        sx={{
          flex: '0 0 auto',
          bgcolor: tokens.surface,
          borderBottom: tokens.border,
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
                  bgcolor: tokens.titleBg,
                  fontSize: 15,
                  lineHeight: 1.3,
                  fontWeight: 800,
                  color: tokens.titleColor,
                  '&:hover': { bgcolor: tokens.titleHoverBg },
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
                  color: tokens.titleColor,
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

        {showTagsRow ? (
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
                  pr: note.editing ? 0.35 : 1,
                  borderRadius: 999,
                  bgcolor: tokens.chipBg,
                  color: tokens.chipColor,
                  fontSize: 11.5,
                  lineHeight: 1,
                  fontWeight: 600,
                  gap: 0.25,
                }}
              >
                <Box component="span">{tag}</Box>
                {note.editing ? (
                  <IconButton
                    size="small"
                    aria-label={`删除标签 ${tag}`}
                    onClick={() => note.onRemoveTag(tag)}
                    sx={{
                      color: tokens.chipRemoveColor,
                      p: 0.2,
                      fontSize: 13,
                      lineHeight: 1,
                      '&:hover': { bgcolor: tokens.titleHoverBg, color: tokens.chipRemoveHover },
                    }}
                  >
                    ×
                  </IconButton>
                ) : null}
              </Box>
            ))}

            {note.editing ? (
              <Box
                sx={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  minHeight: 24,
                  pl: 1,
                  pr: 0.35,
                  borderRadius: 999,
                  bgcolor: tokens.inputBg,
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
                    color: tokens.chipColor,
                    '& input': { p: 0 },
                  }}
                />
                <IconButton
                  size="small"
                  aria-label="添加标签"
                  onClick={note.onAddTag}
                  sx={{
                    color: tokens.chipRemoveColor,
                    p: 0.2,
                    '&:hover': { bgcolor: tokens.titleHoverBg, color: tokens.chipRemoveHover },
                  }}
                >
                  <AddRoundedIcon sx={{ fontSize: 14 }} />
                </IconButton>
              </Box>
            ) : null}
          </Box>
        ) : null}
      </Box>

      <Box sx={{ flex: 1, minHeight: 0, position: 'relative' }}>
        {children}
      </Box>
    </Box>
  )
}
