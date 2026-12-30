import * as React from 'react'
import { Box, IconButton, InputBase, Typography } from '@mui/material'
import AddRoundedIcon from '@mui/icons-material/AddRounded'

import type { FaceNoteChrome } from '../protocol'
import { NotePrimaryActions, NoteUtilityActions } from './NoteActionButtons'

/**
 * 文档类面通用壳：面向文本、HTML 等垂直文档流面（以及空面/未知面降级态），
 * 完整承载顶部悬浮操作胶囊、笔记大标题、标签栏与可滚动正文区；
 * 当未传入 note 契约（例如侧栏按住预览）时直接透传正文。
 */
export function DocumentFaceShell(props: {
  note?: FaceNoteChrome
  leftActions?: React.ReactNode
  rightActions?: React.ReactNode
  children?: React.ReactNode
}): React.ReactNode {
  const { note, leftActions, rightActions, children } = props

  if (!note) {
    return <>{children}</>
  }

  return (
    <Box
      data-document-face-shell="1"
      sx={{
        width: '100%',
        height: '100%',
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        p: 2,
        boxSizing: 'border-box',
        position: 'relative',
      }}
    >
      <Box
        sx={{
          position: 'absolute',
          top: 16,
          left: 16,
          right: 16,
          zIndex: 10,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1,
          pointerEvents: 'none',
        }}
      >
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 0.5,
            bgcolor: 'color-mix(in srgb, var(--hc-surface, #faf9f5) 86%, transparent)',
            backdropFilter: 'blur(8px)',
            borderRadius: 999,
            px: 0.5,
            pointerEvents: 'auto',
          }}
        >
          <NotePrimaryActions note={note} extra={leftActions} />
        </Box>

        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 0.5,
            bgcolor: 'color-mix(in srgb, var(--hc-surface, #faf9f5) 86%, transparent)',
            backdropFilter: 'blur(8px)',
            borderRadius: 999,
            px: 0.5,
            pointerEvents: 'auto',
          }}
        >
          <NoteUtilityActions note={note} leading={rightActions} />
        </Box>
      </Box>

      <Box
        ref={note.bodyScrollRef}
        sx={{
          flex: 1,
          minWidth: 0,
          minHeight: 0,
          overflow: 'auto',
          overscrollBehavior: 'contain',
          pt: 7,
        }}
      >
        <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
          {note.editing ? (
            <Box
              sx={{
                minWidth: 0,
                width: '100%',
                mt: 0.5,
                px: 1,
                py: 0.75,
                borderRadius: 3,
                bgcolor: 'rgba(15,23,42,.035)',
              }}
            >
              <InputBase
                value={note.title}
                onChange={e => note.onTitleChange(e.target.value)}
                placeholder="输入标题"
                fullWidth
                inputProps={{ 'aria-label': '编辑笔记标题' }}
                sx={{
                  fontSize: 28,
                  lineHeight: 1.2,
                  fontWeight: 900,
                  color: '#111',
                  '& input': { p: 0 },
                }}
              />
            </Box>
          ) : (
            <Typography sx={{ minWidth: 0, width: '100%', mt: 0.5, fontSize: 28, lineHeight: 1.2, fontWeight: 900, color: '#111' }}>
              {note.title || note.fallbackTitle || '未命名'}
            </Typography>
          )}

          <Box sx={{ width: '100%', display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center' }}>
            {note.editing ? (
              <>
                {note.tags.map(tag => (
                  <Box
                    key={tag}
                    sx={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      minHeight: 30,
                      pl: 1.25,
                      pr: 0.5,
                      borderRadius: 999,
                      bgcolor: 'rgba(0,0,0,.05)',
                      color: '#374151',
                      fontSize: 12,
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
                        color: 'rgba(0,0,0,.48)',
                        p: 0.35,
                        '&:hover': { bgcolor: 'rgba(0,0,0,.06)', color: '#111' },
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
                    minHeight: 30,
                    pl: 1.25,
                    pr: 0.5,
                    borderRadius: 999,
                    bgcolor: 'rgba(15,23,42,.045)',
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
                      minWidth: 88,
                      fontSize: 12,
                      lineHeight: 1,
                      color: '#374151',
                      '& input': { p: 0 },
                    }}
                  />
                  <IconButton
                    size="small"
                    aria-label="添加标签"
                    onClick={note.onAddTag}
                    sx={{
                      color: 'rgba(0,0,0,.58)',
                      p: 0.35,
                      '&:hover': { bgcolor: 'rgba(0,0,0,.06)', color: '#111' },
                    }}
                  >
                    <AddRoundedIcon fontSize="inherit" />
                  </IconButton>
                </Box>
              </>
            ) : note.tags.length > 0 ? (
              note.tags.map(tag => (
                <Box
                  key={tag}
                  sx={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    minHeight: 28,
                    px: 1.25,
                    borderRadius: 999,
                    bgcolor: 'rgba(0,0,0,.05)',
                    color: '#374151',
                    fontSize: 12,
                    lineHeight: 1,
                    fontWeight: 600,
                  }}
                >
                  {tag}
                </Box>
              ))
            ) : (
              <Typography sx={{ fontSize: 13, lineHeight: 1.5, color: 'rgba(0,0,0,.38)' }}>暂无标签</Typography>
            )}
          </Box>

          {children}
        </Box>
      </Box>
    </Box>
  )
}
