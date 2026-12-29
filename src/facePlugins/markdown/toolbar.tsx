import * as React from 'react'
import CodeRoundedIcon from '@mui/icons-material/CodeRounded'
import WysiwygRoundedIcon from '@mui/icons-material/WysiwygRounded'
import { IconButton, Tooltip } from '@mui/material'

/** 文本面编辑模式切换按钮：在 Live 与源码编辑之间切换。 */
export function MarkdownToolbar(props: {
  disabled: boolean
  viewState: Record<string, unknown>
  onViewStateChange: (patch: Record<string, unknown>) => void
}): React.ReactNode {
  const { disabled, viewState, onViewStateChange } = props
  const mode = viewState.mode === 'source' ? 'source' : 'live'
  return (
    <Tooltip title={mode === 'source' ? '切换到 Live 编辑' : '切换到 源码编辑'} placement="bottom-start">
      <span style={{ display: 'inline-flex' }}>
        <IconButton
          size="small"
          aria-label={mode === 'source' ? '切换到 Live 编辑' : '切换到 源码编辑'}
          onClick={() => onViewStateChange({ mode: mode === 'source' ? 'live' : 'source' })}
          disabled={disabled}
          sx={{
            color: 'rgba(0,0,0,.58)',
            bgcolor: 'transparent',
            boxShadow: 'none',
            border: 0,
            flex: '0 0 auto',
            '&:hover': { bgcolor: 'rgba(0,0,0,.06)', color: '#111' },
            '&.Mui-disabled': { color: 'rgba(0,0,0,.28)' },
          }}
        >
          {mode === 'source' ? <WysiwygRoundedIcon fontSize="small" /> : <CodeRoundedIcon fontSize="small" />}
        </IconButton>
      </span>
    </Tooltip>
  )
}
