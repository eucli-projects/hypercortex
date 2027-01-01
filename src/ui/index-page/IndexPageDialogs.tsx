import * as React from 'react'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import { Box, Button, Dialog, IconButton, Typography } from '@mui/material'
import type { HyperCortexFavoritesDocV1 } from '../../favorites'
import type { AddKind, AddMode } from './types'
import { folderDeleteHelperText, folderTitle } from './helpers'
import { useWorkspaceVisible } from '../workspaceVisibility'
import { EntityInfoDialog } from '../EntityInfoDialog'

type Props = {
  doc: HyperCortexFavoritesDocV1
  currentFolderId: string
  addMode: AddMode | null
  addKind: AddKind | null
  deleteFolderConfirmId: string
  onCloseAddDialog: () => void
  onConfirmAddFolder: (info: { title: string; description: string }) => void
  onCloseDeleteFolder: () => void
  onConfirmDeleteFolder: () => void
}

export function IndexPageDialogs(props: Props): React.ReactNode {
  const {
    doc,
    currentFolderId,
    addMode,
    addKind,
    deleteFolderConfirmId,
    onCloseAddDialog,
    onConfirmAddFolder,
    onCloseDeleteFolder,
    onConfirmDeleteFolder,
  } = props
  const workspaceVisible = useWorkspaceVisible()

  return (
    <>
      <EntityInfoDialog
        open={workspaceVisible && addMode === 'create' && addKind === 'folder'}
        mode="create"
        title=""
        description=""
        onClose={onCloseAddDialog}
        onConfirm={onConfirmAddFolder}
      />

      <Dialog
        open={workspaceVisible && !!deleteFolderConfirmId}
        onClose={onCloseDeleteFolder}
        maxWidth="xs"
        fullWidth
        PaperProps={{
          sx: {
            borderRadius: '20px',
            bgcolor: 'var(--hc-surface)',
            color: 'var(--hc-text)',
            boxShadow: '0 24px 64px var(--hc-shadow-strong, var(--hc-shadow))',
            p: 2.75,
          },
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
          <Typography sx={{ fontSize: 17, fontWeight: 900, color: 'var(--hc-text)' }}>确认删除收藏夹实体</Typography>
          <IconButton
            size="small"
            aria-label="取消删除"
            onClick={onCloseDeleteFolder}
            sx={{ color: 'var(--hc-text-muted)' }}
          >
            <CloseRoundedIcon fontSize="small" />
          </IconButton>
        </Box>

        <Typography sx={{ mt: 1.25, fontSize: 13.5, lineHeight: 1.65, color: 'var(--hc-text-muted)' }}>
          {folderDeleteHelperText(deleteFolderConfirmId)}
        </Typography>

        <Box
          sx={{
            mt: 1.5,
            px: 1.5,
            py: 1,
            borderRadius: '12px',
            bgcolor: 'var(--hc-surface-soft)',
            fontSize: 12.5,
            fontWeight: 700,
            color: 'var(--hc-text)',
          }}
        >
          目标收藏夹：{folderTitle(doc, deleteFolderConfirmId || currentFolderId)}
        </Box>

        <Box sx={{ mt: 2.5, display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 1 }}>
          <Button
            size="small"
            onClick={onCloseDeleteFolder}
            sx={{
              borderRadius: 999,
              px: 2,
              fontWeight: 700,
              color: 'var(--hc-text-muted)',
              bgcolor: 'var(--hc-surface-soft)',
              '&:hover': { bgcolor: 'var(--hc-surface-muted)' },
            }}
          >
            取消
          </Button>
          <Button
            data-index-delete-confirm-btn="1"
            size="small"
            variant="contained"
            disableElevation
            onClick={onConfirmDeleteFolder}
            sx={{
              borderRadius: 999,
              px: 2.25,
              fontWeight: 800,
              bgcolor: 'var(--hc-danger)',
              color: 'var(--hc-surface)',
              '&:hover': { bgcolor: 'var(--hc-danger)', opacity: 0.92 },
            }}
          >
            确认删除
          </Button>
        </Box>
      </Dialog>
    </>
  )
}
