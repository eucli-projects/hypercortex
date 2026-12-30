import * as React from 'react'
import { Box, IconButton, Tooltip } from '@mui/material'
import SaveRoundedIcon from '@mui/icons-material/SaveRounded'
import EditRoundedIcon from '@mui/icons-material/EditRounded'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import WysiwygRoundedIcon from '@mui/icons-material/WysiwygRounded'
import InfoRoundedIcon from '@mui/icons-material/InfoRounded'
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded'
import HistoryRoundedIcon from '@mui/icons-material/HistoryRounded'
import HubRoundedIcon from '@mui/icons-material/HubRounded'
import MoreHorizRoundedIcon from '@mui/icons-material/MoreHorizRounded'
import PlaylistAddCheckRoundedIcon from '@mui/icons-material/PlaylistAddCheckRounded'
import StarOutlineRoundedIcon from '@mui/icons-material/StarOutlineRounded'
import StarRoundedIcon from '@mui/icons-material/StarRounded'

import type { FaceNoteChrome } from '../protocol'

function buildButtonSx(dark: boolean, active = false) {
  if (dark) {
    return {
      color: active ? 'var(--hc-code-text, #f1f5f9)' : 'var(--hc-code-muted, rgba(226, 232, 240, 0.78))',
      bgcolor: active ? 'var(--hc-code-control-bg, rgba(255, 255, 255, 0.14))' : 'transparent',
      boxShadow: 'none',
      border: 0,
      flex: '0 0 auto',
      '&:hover': { bgcolor: 'var(--hc-code-control-bg, rgba(255, 255, 255, 0.1))', color: 'var(--hc-code-text, #ffffff)' },
      '&.Mui-disabled': { color: 'var(--hc-code-muted, rgba(226, 232, 240, 0.25))', opacity: 0.42 },
    }
  }
  return {
    color: active ? 'var(--hc-text, #141413)' : 'var(--hc-text-muted, rgba(0,0,0,.58))',
    bgcolor: active ? 'var(--hc-surface-soft, rgba(0,0,0,.06))' : 'transparent',
    boxShadow: 'none',
    border: 0,
    flex: '0 0 auto',
    '&:hover': { bgcolor: 'var(--hc-surface-soft, rgba(0,0,0,.06))', color: 'var(--hc-text, #141413)' },
    '&.Mui-disabled': { color: 'var(--hc-text-subtle, rgba(0,0,0,.28))', opacity: 0.48 },
  }
}

/** 笔记主操作按钮组：切阅读/编辑、保存、保存所有面、放弃改动、扩展位及脏/冲突指示点。 */
export function NotePrimaryActions(props: {
  note: FaceNoteChrome
  extra?: React.ReactNode
  dark?: boolean
}): React.ReactNode {
  const { note, extra, dark = false } = props
  const buttonSx = buildButtonSx(dark)
  const saveDisabled = note.saving || (!note.dirty && !note.isDraft)
  const dotRing = dark ? 'var(--hc-code-bg, #1f2430)' : 'var(--hc-surface, #faf9f5)'

  return (
    <>
      <Tooltip title={note.editing ? '切到阅读模式' : '切到编辑模式'} placement="bottom-start">
        <span style={{ display: 'inline-flex' }}>
          <IconButton
            size="small"
            aria-label={note.editing ? '切换到阅读模式' : '切换到编辑模式'}
            onClick={note.onToggleMode}
            disabled={note.saving}
            sx={buttonSx}
          >
            {note.editing ? <WysiwygRoundedIcon fontSize="small" /> : <EditRoundedIcon fontSize="small" />}
          </IconButton>
        </span>
      </Tooltip>

      <Tooltip title="保存" placement="bottom-start">
        <span style={{ display: 'inline-flex' }}>
          <IconButton
            size="small"
            aria-label="保存笔记"
            onClick={note.onSave}
            disabled={saveDisabled}
            sx={buttonSx}
          >
            <SaveRoundedIcon fontSize="small" />
          </IconButton>
        </span>
      </Tooltip>

      <Tooltip title="保存整个笔记所有面" placement="bottom-start">
        <span style={{ display: 'inline-flex' }}>
          <IconButton
            size="small"
            aria-label="保存整个笔记所有面"
            onClick={note.onSaveAllFaces}
            disabled={saveDisabled}
            sx={buttonSx}
          >
            <PlaylistAddCheckRoundedIcon fontSize="small" />
          </IconButton>
        </span>
      </Tooltip>

      {note.dirty ? (
        <Tooltip title="放弃改动（回到已保存状态）" placement="bottom-start">
          <span style={{ display: 'inline-flex' }}>
            <IconButton
              size="small"
              aria-label="放弃未保存改动"
              onClick={note.onDiscard}
              disabled={note.saving}
              sx={buttonSx}
            >
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
          </span>
        </Tooltip>
      ) : null}

      {extra}

      {note.dirty ? (
        <Tooltip title="有未保存改动" placement="bottom-start">
          <Box
            aria-label="有未保存改动"
            sx={{
              ml: 0.25,
              width: 8,
              height: 8,
              borderRadius: 999,
              bgcolor: '#f59e0b',
              boxShadow: `0 0 0 2px ${dotRing}`,
              flex: '0 0 auto',
            }}
          />
        </Tooltip>
      ) : null}

      {note.dirty && note.conflict ? (
        <Tooltip title="有外部改动与未保存改动冲突，点击查看" placement="bottom-start">
          <Box
            component="button"
            type="button"
            aria-label="外部改动冲突"
            onClick={note.onOpenConflict}
            sx={{
              ml: 0.25,
              width: 8,
              height: 8,
              borderRadius: 999,
              bgcolor: '#22c55e',
              boxShadow: `0 0 0 2px ${dotRing}`,
              border: 0,
              p: 0,
              cursor: 'pointer',
              flex: '0 0 auto',
            }}
          />
        </Tooltip>
      ) : null}
    </>
  )
}

/** 笔记辅助动作按钮组：前置面专属扩展、版本历史、局部关系图、收藏、更多操作、复制引用与信息侧栏。 */
export function NoteUtilityActions(props: {
  note: FaceNoteChrome
  leading?: React.ReactNode
  dark?: boolean
}): React.ReactNode {
  const { note, leading, dark = false } = props
  const buttonSx = buildButtonSx(dark)
  const infoSx = buildButtonSx(dark, note.infoSidebarVisible)
  const favoriteSx = note.favorited
    ? {
        ...buttonSx,
        color: dark ? '#f59e0b' : '#d97706',
        '&:hover': {
          ...(buttonSx['&:hover'] || {}),
          color: dark ? '#fbbf24' : '#b45309',
        },
      }
    : buttonSx

  return (
    <>
      {leading}

      <Tooltip title="版本历史" placement="bottom-end">
        <span style={{ display: 'inline-flex' }}>
          <IconButton
            size="small"
            aria-label="版本历史"
            onClick={note.onOpenVersionHistory}
            disabled={!note.packageAvailable}
            sx={buttonSx}
          >
            <HistoryRoundedIcon fontSize="small" />
          </IconButton>
        </span>
      </Tooltip>

      <Tooltip title="查看此笔记的局部关系图" placement="bottom-end">
        <span style={{ display: 'inline-flex' }}>
          <IconButton
            size="small"
            aria-label="查看此笔记的局部关系图"
            onClick={note.onOpenLocalGraph}
            disabled={!note.packageAvailable}
            sx={buttonSx}
          >
            <HubRoundedIcon fontSize="small" />
          </IconButton>
        </span>
      </Tooltip>

      <Tooltip title={note.favorited ? '已收藏（点击管理收藏夹）' : '收藏到收藏夹'} placement="bottom-end">
        <span style={{ display: 'inline-flex' }}>
          <IconButton
            size="small"
            aria-label="收藏到收藏夹"
            aria-pressed={Boolean(note.favorited)}
            onClick={note.onOpenFavorites}
            disabled={!note.canFavorite}
            sx={favoriteSx}
          >
            {note.favorited ? <StarRoundedIcon fontSize="small" /> : <StarOutlineRoundedIcon fontSize="small" />}
          </IconButton>
        </span>
      </Tooltip>

      <Tooltip title="更多操作" placement="bottom-end">
        <span style={{ display: 'inline-flex' }}>
          <IconButton
            size="small"
            aria-label="更多操作"
            onClick={e => note.onOpenMoreMenu(e.currentTarget)}
            sx={buttonSx}
          >
            <MoreHorizRoundedIcon fontSize="small" />
          </IconButton>
        </span>
      </Tooltip>

      <Tooltip title="复制引用占位符" placement="bottom-end">
        <span style={{ display: 'inline-flex' }}>
          <IconButton
            size="small"
            aria-label="复制引用占位符"
            onClick={note.onCopyNoteRef}
            sx={buttonSx}
          >
            <ContentCopyRoundedIcon fontSize="small" />
          </IconButton>
        </span>
      </Tooltip>

      <Tooltip title={note.infoSidebarVisible ? '隐藏信息侧栏' : '显示信息侧栏'} placement="bottom-end">
        <span style={{ display: 'inline-flex' }}>
          <IconButton
            size="small"
            aria-label="笔记信息"
            onClick={note.onToggleInfoSidebar}
            sx={infoSx}
          >
            <InfoRoundedIcon fontSize="small" />
          </IconButton>
        </span>
      </Tooltip>
    </>
  )
}
