import * as React from 'react'
import { Box, Button, Checkbox, ListItemIcon, ListItemText, Menu, MenuItem, Typography } from '@mui/material'
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded'
import DeleteSweepRoundedIcon from '@mui/icons-material/DeleteSweepRounded'
import DriveFileMoveRoundedIcon from '@mui/icons-material/DriveFileMoveRounded'
import StarBorderRoundedIcon from '@mui/icons-material/StarBorderRounded'
import { menuPaperSx } from './pluginUiStyles'

// 收藏夹侧边栏多选操作栏：无线条纯色层次呈现，适配侧边栏紧凑宽度。
// 顶部为全选与已选计数、退出入口；底部集中提供「收藏到」「移动」「删除（含引用/本体二选一）」。

export type FavoritesBatchActionBarProps = {
  selectedCount: number
  totalCount: number
  canDeleteEntities: boolean
  onToggleSelectAll: () => void
  onExit: () => void
  onFavorite: () => void
  onMove: () => void
  onRemoveRefs: () => void
  onDeleteEntities: () => void
}

const COMPACT_ACTION_BUTTON_SX = {
  flex: 1,
  minWidth: 0,
  px: 0.5,
  py: 0.45,
  minHeight: 28,
  borderRadius: 1.75,
  textTransform: 'none',
  fontSize: 11.5,
  fontWeight: 700,
  lineHeight: 1.2,
  whiteSpace: 'nowrap',
  gap: 0.35,
  bgcolor: 'var(--hc-surface)',
  color: 'var(--hc-text)',
  '&:hover': { bgcolor: 'var(--hc-primary-soft)' },
  '&.Mui-disabled': {
    bgcolor: 'transparent',
    color: 'var(--hc-text-subtle)',
    opacity: 0.55,
  },
} as const

export function FavoritesBatchActionBar(props: FavoritesBatchActionBarProps): React.ReactNode {
  const {
    selectedCount,
    totalCount,
    canDeleteEntities,
    onToggleSelectAll,
    onExit,
    onFavorite,
    onMove,
    onRemoveRefs,
    onDeleteEntities,
  } = props

  const [deleteMenuAnchorEl, setDeleteMenuAnchorEl] = React.useState<HTMLElement | null>(null)
  const deleteMenuOpen = Boolean(deleteMenuAnchorEl)
  const hasSelection = selectedCount > 0
  const allSelected = totalCount > 0 && selectedCount === totalCount
  const indeterminate = selectedCount > 0 && selectedCount < totalCount

  const closeDeleteMenu = React.useCallback(() => setDeleteMenuAnchorEl(null), [])

  return (
    <Box
      sx={{
        mx: 0.75,
        mb: 0.5,
        px: 0.75,
        py: 0.65,
        borderRadius: 2.5,
        bgcolor: 'var(--hc-surface-soft)',
        display: 'flex',
        flexDirection: 'column',
        gap: 0.6,
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25, minHeight: 24 }}>
        <Checkbox
          size="small"
          checked={allSelected}
          indeterminate={indeterminate}
          disabled={totalCount === 0}
          onChange={onToggleSelectAll}
          inputProps={{ 'aria-label': '全选' }}
          sx={{ p: 0.25, mr: 0.25 }}
        />
        <Typography noWrap sx={{ flex: 1, minWidth: 0, fontSize: 11.5, fontWeight: 700, color: 'var(--hc-text)' }}>
          已选 {selectedCount} / {totalCount}
        </Typography>
        <Button
          size="small"
          aria-label="退出多选"
          onClick={onExit}
          sx={{
            minWidth: 0,
            px: 0.75,
            py: 0.2,
            minHeight: 24,
            borderRadius: 1.5,
            textTransform: 'none',
            fontSize: 11.5,
            fontWeight: 700,
            color: 'var(--hc-text-muted)',
            '&:hover': { bgcolor: 'var(--hc-primary-soft)', color: 'var(--hc-text)' },
          }}
        >
          退出
        </Button>
      </Box>

      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
        <Button
          size="small"
          disabled={!hasSelection}
          onClick={onFavorite}
          sx={COMPACT_ACTION_BUTTON_SX}
        >
          <StarBorderRoundedIcon sx={{ fontSize: 14, flexShrink: 0 }} />
          收藏到
        </Button>
        <Button
          size="small"
          disabled={!hasSelection}
          onClick={onMove}
          sx={COMPACT_ACTION_BUTTON_SX}
        >
          <DriveFileMoveRoundedIcon sx={{ fontSize: 14, flexShrink: 0 }} />
          移动
        </Button>
        <Button
          size="small"
          disabled={!hasSelection}
          aria-haspopup="menu"
          aria-expanded={deleteMenuOpen ? 'true' : undefined}
          onClick={e => setDeleteMenuAnchorEl(e.currentTarget)}
          sx={{
            ...COMPACT_ACTION_BUTTON_SX,
            color: hasSelection ? 'var(--hc-danger)' : undefined,
          }}
        >
          <DeleteOutlineRoundedIcon sx={{ fontSize: 14, flexShrink: 0 }} />
          删除
        </Button>
      </Box>

      <Menu
        anchorEl={deleteMenuAnchorEl}
        open={deleteMenuOpen}
        onClose={closeDeleteMenu}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        transitionDuration={0}
        slotProps={{ paper: { sx: { ...menuPaperSx, borderRadius: 2.5 } } }}
      >
        <MenuItem
          onClick={() => {
            closeDeleteMenu()
            onRemoveRefs()
          }}
          sx={{ fontSize: 12 }}
        >
          <ListItemIcon sx={{ minWidth: 28 }}>
            <DeleteOutlineRoundedIcon fontSize="small" />
          </ListItemIcon>
          <ListItemText primary="删除引用" primaryTypographyProps={{ fontSize: 12, fontWeight: 600 }} />
        </MenuItem>
        {canDeleteEntities ? (
          <MenuItem
            onClick={() => {
              closeDeleteMenu()
              onDeleteEntities()
            }}
            sx={{ fontSize: 12, color: 'var(--hc-danger)' }}
          >
            <ListItemIcon sx={{ minWidth: 28, color: 'inherit' }}>
              <DeleteSweepRoundedIcon fontSize="small" />
            </ListItemIcon>
            <ListItemText primary="删除引用与本体" primaryTypographyProps={{ fontSize: 12, fontWeight: 600 }} />
          </MenuItem>
        ) : null}
      </Menu>
    </Box>
  )
}
