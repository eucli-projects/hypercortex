import * as React from 'react'
import { Menu, MenuItem } from '@mui/material'

import type { HyperCortexNoteFaceManifestV2 } from '../../noteFaces'
import { resolveFaceLabel } from '../../facePlugins'
import { menuDangerItemSx, menuPaperSx } from '../pluginUiStyles'
import { useWorkspaceVisible } from '../workspaceVisibility'

/**
 * 笔记详情宿主文件菜单：锚定到当前面内「更多操作」按钮，
 * 统一承载打开目录、版本历史、笔记设置、收藏、删除笔记与删除面子菜单。
 */
export type NoteDetailFileMenusProps = {
  packageAvailable: boolean
  isDraft: boolean
  saving: boolean
  canFavorite: boolean
  deletableFaceIds: string[]
  faceManifests: Record<string, HyperCortexNoteFaceManifestV2>
  moreMenuOpen: boolean
  moreMenuAnchorEl: HTMLElement | null
  onMoreMenuClose: () => void
  onOpenNoteDir: () => void
  onOpenVersionHistory: () => void
  onOpenNoteSettings: () => void
  onOpenFavorites: () => void
  onRequestDeleteNote: () => void
  deleteFaceMenuOpen: boolean
  deleteFaceMenuAnchorEl: HTMLElement | null
  onDeleteFaceMenuOpen: (anchor: HTMLElement) => void
  onDeleteFaceMenuClose: () => void
  onRequestDeleteFace: (faceId: string) => void
}

export function NoteDetailFileMenus(props: NoteDetailFileMenusProps): React.ReactNode {
  const {
    packageAvailable,
    isDraft,
    saving,
    canFavorite,
    deletableFaceIds,
    faceManifests,
    moreMenuOpen,
    moreMenuAnchorEl,
    onMoreMenuClose,
    onOpenNoteDir,
    onOpenVersionHistory,
    onOpenNoteSettings,
    onOpenFavorites,
    onRequestDeleteNote,
    deleteFaceMenuOpen,
    deleteFaceMenuAnchorEl,
    onDeleteFaceMenuOpen,
    onDeleteFaceMenuClose,
    onRequestDeleteFace,
  } = props

  const workspaceVisible = useWorkspaceVisible()

  return (
    <>
      <Menu
        open={workspaceVisible && moreMenuOpen}
        onClose={onMoreMenuClose}
        anchorEl={moreMenuAnchorEl}
        PaperProps={{ sx: menuPaperSx }}
      >
        <MenuItem onClick={() => void onOpenNoteDir()} disabled={!packageAvailable}>
          打开当前笔记文件夹
        </MenuItem>
        <MenuItem onClick={onOpenVersionHistory} disabled={!packageAvailable}>
          版本历史…
        </MenuItem>
        <MenuItem
          onClick={() => {
            onMoreMenuClose()
            onOpenNoteSettings()
          }}
          disabled={!packageAvailable}
        >
          笔记设置…
        </MenuItem>
        <MenuItem onClick={onOpenFavorites} disabled={isDraft || !canFavorite}>
          收藏到…
        </MenuItem>
        <MenuItem onClick={() => onRequestDeleteNote()} disabled={saving} sx={menuDangerItemSx}>
          删除当前整个笔记…
        </MenuItem>
        {deletableFaceIds.length > 0 ? (
          <MenuItem
            onClick={e => onDeleteFaceMenuOpen(e.currentTarget as HTMLElement)}
            disabled={saving}
            sx={{ mt: 0.5, bgcolor: 'var(--hc-danger-soft)', color: 'var(--hc-danger)', '&:hover': { bgcolor: 'var(--hc-accent-clay)' } }}
          >
            删除当前笔记的其中面…
          </MenuItem>
        ) : null}
      </Menu>

      <Menu
        open={workspaceVisible && deleteFaceMenuOpen}
        onClose={onDeleteFaceMenuClose}
        anchorEl={deleteFaceMenuAnchorEl}
        PaperProps={{ sx: menuPaperSx }}
      >
        {deletableFaceIds.map(faceId => (
          <MenuItem key={faceId} onClick={() => onRequestDeleteFace(faceId)} sx={{ color: 'var(--hc-danger)' }}>
            {resolveFaceLabel(faceId, faceManifests)}
          </MenuItem>
        ))}
      </Menu>
    </>
  )
}
