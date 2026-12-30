import * as React from 'react'
import { Box, Menu, MenuItem, Typography } from '@mui/material'

import { menuDangerItemSx, menuPaperSx } from '../../ui/pluginUiStyles'
import { useWorkspaceVisible } from '../../ui/workspaceVisibility'
import { LIST_TONE_OPTIONS, type ListTone } from './listDocument'

export type ListRowMenuProps = {
  anchorEl: HTMLElement | null
  level: 1 | 2
  currentTone: ListTone
  canMoveUp: boolean
  canMoveDown: boolean
  onClose: () => void
  onSelectTone: (tone: ListTone) => void
  onMoveUp: () => void
  onMoveDown: () => void
  onDuplicate: () => void
  onDelete: () => void
}

/**
 * 列表条目「⋯」无线条浮层菜单（一级与二级复用）：
 * 内置四色柔色标切换、上下移、复制与免二次确认删除（可由撤回栈立即还原）。
 */
export function ListRowMenu(props: ListRowMenuProps): React.ReactNode {
  const {
    anchorEl,
    level,
    currentTone,
    canMoveUp,
    canMoveDown,
    onClose,
    onSelectTone,
    onMoveUp,
    onMoveDown,
    onDuplicate,
    onDelete,
  } = props

  const workspaceVisible = useWorkspaceVisible()
  const isSub = level === 2

  return (
    <Menu
      open={workspaceVisible && Boolean(anchorEl)}
      anchorEl={anchorEl}
      onClose={onClose}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      PaperProps={{ sx: { ...menuPaperSx, minWidth: 186, p: 0.5 } }}
      MenuListProps={{ dense: true, sx: { p: 0.25 } }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1.25,
          px: 1.25,
          py: 0.85,
        }}
      >
        <Typography sx={{ fontSize: 12, fontWeight: 700, color: 'var(--hc-text-subtle, #87867f)' }}>
          色标
        </Typography>
        <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.85 }}>
          {LIST_TONE_OPTIONS.map(option => {
            const selected = currentTone === option.id
            return (
              <Box
                key={option.id}
                component="button"
                type="button"
                title={option.label}
                aria-label={`色标：${option.label}`}
                aria-pressed={selected}
                onClick={e => {
                  e.stopPropagation()
                  onSelectTone(option.id)
                  onClose()
                }}
                sx={{
                  width: 18,
                  height: 18,
                  p: 0,
                  border: 0,
                  borderRadius: 999,
                  bgcolor: option.dot,
                  cursor: 'pointer',
                  boxShadow: selected ? '0 0 0 2px #fff, 0 0 0 4px var(--hc-text, #141413)' : 'none',
                  transition: 'transform 120ms ease',
                  '&:hover': { transform: 'scale(1.18)' },
                }}
              />
            )
          })}
        </Box>
      </Box>

      <MenuItem
        disabled={!canMoveUp}
        onClick={() => {
          onClose()
          onMoveUp()
        }}
        sx={{ borderRadius: 2.5, fontSize: 13, fontWeight: 600 }}
      >
        {isSub ? '上移子项' : '上移一行'}
      </MenuItem>

      <MenuItem
        disabled={!canMoveDown}
        onClick={() => {
          onClose()
          onMoveDown()
        }}
        sx={{ borderRadius: 2.5, fontSize: 13, fontWeight: 600 }}
      >
        {isSub ? '下移子项' : '下移一行'}
      </MenuItem>

      <MenuItem
        onClick={() => {
          onClose()
          onDuplicate()
        }}
        sx={{ borderRadius: 2.5, fontSize: 13, fontWeight: 600 }}
      >
        {isSub ? '复制本子项' : '复制本行'}
      </MenuItem>

      <MenuItem
        onClick={() => {
          onClose()
          onDelete()
        }}
        sx={{ ...menuDangerItemSx, borderRadius: 2.5, fontSize: 13, fontWeight: 600 }}
      >
        删除（免确认）
      </MenuItem>
    </Menu>
  )
}
