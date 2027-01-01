import * as React from 'react'
import { Box, IconButton, Tooltip, Typography } from '@mui/material'
import AudioFileRoundedIcon from '@mui/icons-material/AudioFileRounded'
import DescriptionRoundedIcon from '@mui/icons-material/DescriptionRounded'
import FolderRoundedIcon from '@mui/icons-material/FolderRounded'
import InsertDriveFileRoundedIcon from '@mui/icons-material/InsertDriveFileRounded'
import StarBorderRoundedIcon from '@mui/icons-material/StarBorderRounded'
import { pickAssetDisplayName } from '../assetDisplayName'
import type { AssetEntry } from '../assetTypes'
import type { NoteMeta } from '../core'
import { getAssetPreviewDescriptor } from './assetPreview/registry'
import { humanSize } from './AssetPoolAssetCard'
import { EntityIcon } from './entity-icon/EntityIcon'
import type { NoteCardInfo } from './noteCardInfo'
import { assetToneFromKind, tagToneFromText, toneBgVar, toneChipSx, toneFgVar } from './uiTones'
import type { UnfavoritedFolderItem } from './unfavoritedModel'

function formatUpdatedDate(ms?: number): string {
  if (!ms || !Number.isFinite(ms)) return ''
  const date = new Date(ms)
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}/${m}/${d}`
}

function renderAssetFallbackIcon(asset: AssetEntry, size: number): React.ReactNode {
  const preview = getAssetPreviewDescriptor(asset)
  if (preview.kind !== 'unsupported') {
    const PreviewIcon = preview.icon
    return <PreviewIcon sx={{ fontSize: size, color: preview.color }} />
  }
  if (asset.kind === 'audio') return <AudioFileRoundedIcon sx={{ fontSize: size }} />
  return <InsertDriveFileRoundedIcon sx={{ fontSize: size }} />
}

const cardSurfaceSx = {
  position: 'relative',
  p: 1.6,
  borderRadius: '18px',
  bgcolor: 'var(--hc-surface)',
  boxShadow: '0 4px 16px var(--hc-shadow)',
  cursor: 'pointer',
  display: 'flex',
  flexDirection: 'column',
  gap: 1,
  minWidth: 0,
  transition: 'background-color 150ms ease, box-shadow 180ms cubic-bezier(0.32, 0.72, 0, 1), transform 180ms cubic-bezier(0.32, 0.72, 0, 1)',
  '&:hover': {
    bgcolor: 'var(--hc-surface-soft)',
    boxShadow: '0 10px 26px var(--hc-shadow-strong, var(--hc-shadow))',
    transform: 'translateY(-2px)',
  },
  '&:focus-visible': {
    outline: 'none',
    boxShadow: '0 0 0 2px var(--hc-primary), 0 10px 26px var(--hc-shadow)',
  },
} as const

function FavoriteActionButton(props: { onClick: () => void }): React.ReactNode {
  return (
    <Tooltip title="收藏到收藏夹" placement="top">
      <IconButton
        size="small"
        aria-label="收藏到收藏夹"
        onClick={e => {
          e.stopPropagation()
          props.onClick()
        }}
        onKeyDown={e => {
          if (e.key === 'Enter' || e.key === ' ') e.stopPropagation()
        }}
        sx={{
          width: 30,
          height: 30,
          borderRadius: 999,
          color: 'var(--hc-text-muted)',
          bgcolor: 'var(--hc-surface-soft)',
          flexShrink: 0,
          transition: 'background-color 140ms ease, color 140ms ease',
          '&:hover': {
            bgcolor: 'var(--hc-primary-soft)',
            color: 'var(--hc-primary)',
          },
        }}
      >
        <StarBorderRoundedIcon sx={{ fontSize: 17 }} />
      </IconButton>
    </Tooltip>
  )
}

export function UnfavoritedNoteCard(props: {
  note: NoteMeta
  info?: NoteCardInfo
  onOpen: (note: NoteMeta) => void
  onFavorite: (note: NoteMeta) => void
}): React.ReactNode {
  const { note, info, onOpen, onFavorite } = props
  const title = note.title || '未命名'
  const tags = (info?.tags || []).slice(0, 3)
  const dateLabel = formatUpdatedDate(note.updatedAtMs || note.createdAtMs)
  const faceSummary = (info?.faceLabels || []).join(' · ')

  return (
    <Box
      data-unfavorited-card="note"
      data-entity-id={note.id}
      role="button"
      tabIndex={0}
      onClick={() => onOpen(note)}
      onKeyDown={e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onOpen(note)
        }
      }}
      sx={cardSurfaceSx}
    >
      <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.1, minWidth: 0 }}>
        <Box
          sx={{
            width: 34,
            height: 34,
            borderRadius: '11px',
            bgcolor: 'var(--hc-surface-soft)',
            color: 'var(--hc-text-muted)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <EntityIcon
            icon={note.icon}
            fallback={<DescriptionRoundedIcon sx={{ fontSize: 18 }} />}
            targetKind="note"
            targetRef={note.dir}
            size={18}
          />
        </Box>

        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography
            sx={{
              fontSize: 14,
              fontWeight: 900,
              color: 'var(--hc-text)',
              lineHeight: 1.35,
              display: '-webkit-box',
              WebkitLineClamp: 2,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden',
            }}
            title={title}
          >
            {title}
          </Typography>
          {note.description ? (
            <Typography
              sx={{
                mt: 0.35,
                fontSize: 12,
                color: 'var(--hc-text-muted)',
                lineHeight: 1.45,
                display: '-webkit-box',
                WebkitLineClamp: 2,
                WebkitBoxOrient: 'vertical',
                overflow: 'hidden',
              }}
              title={note.description}
            >
              {note.description}
            </Typography>
          ) : null}
        </Box>

        <FavoriteActionButton onClick={() => onFavorite(note)} />
      </Box>

      {tags.length ? (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
          {tags.map(tag => (
            <Box
              key={tag}
              component="span"
              sx={{
                px: 0.85,
                py: 0.2,
                borderRadius: 999,
                fontSize: 11,
                fontWeight: 700,
                ...toneChipSx(tagToneFromText(tag)),
              }}
            >
              {tag}
            </Box>
          ))}
        </Box>
      ) : null}

      <Box sx={{ mt: 'auto', pt: 0.25, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
        <Typography sx={{ fontSize: 11, color: 'var(--hc-text-subtle)' }} noWrap>
          {faceSummary || '笔记'}
        </Typography>
        {dateLabel ? (
          <Typography sx={{ fontSize: 11, color: 'var(--hc-text-subtle)', fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>
            {dateLabel}
          </Typography>
        ) : null}
      </Box>
    </Box>
  )
}

export function UnfavoritedAssetCard(props: {
  asset: AssetEntry
  onOpen: (asset: AssetEntry) => void
  onFavorite: (asset: AssetEntry) => void
}): React.ReactNode {
  const { asset, onOpen, onFavorite } = props
  const title = pickAssetDisplayName({
    explicitName: asset.displayName,
    indexName: asset.sourceName || asset.fileName,
    ext: asset.ext,
  })
  const tone = assetToneFromKind(asset.kind)
  const sizeLabel = asset.size > 0 ? humanSize(asset.size) : ''
  const extLabel = asset.ext ? asset.ext.toUpperCase() : '附件'
  const dateLabel = formatUpdatedDate(asset.updatedAtMs || asset.modifiedMs || asset.uploadedAtMs || asset.createdAtMs)

  return (
    <Box
      data-unfavorited-card="asset"
      data-entity-id={asset.assetId}
      role="button"
      tabIndex={0}
      onClick={() => onOpen(asset)}
      onKeyDown={e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onOpen(asset)
        }
      }}
      sx={cardSurfaceSx}
    >
      <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.1, minWidth: 0 }}>
        <Box
          sx={{
            width: 34,
            height: 34,
            borderRadius: '11px',
            bgcolor: toneBgVar(tone),
            color: toneFgVar(tone),
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <EntityIcon
            icon={asset.icon}
            fallback={renderAssetFallbackIcon(asset, 18)}
            targetKind="asset"
            targetRef={asset.ext ? `${asset.assetId}.${asset.ext}` : asset.assetId}
            size={18}
          />
        </Box>

        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography
            sx={{
              fontSize: 14,
              fontWeight: 900,
              color: 'var(--hc-text)',
              lineHeight: 1.35,
              display: '-webkit-box',
              WebkitLineClamp: 2,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden',
            }}
            title={title}
          >
            {title}
          </Typography>
          {asset.remark ? (
            <Typography
              sx={{
                mt: 0.35,
                fontSize: 12,
                color: 'var(--hc-text-muted)',
                lineHeight: 1.45,
                display: '-webkit-box',
                WebkitLineClamp: 2,
                WebkitBoxOrient: 'vertical',
                overflow: 'hidden',
              }}
              title={asset.remark}
            >
              {asset.remark}
            </Typography>
          ) : null}
        </Box>

        <FavoriteActionButton onClick={() => onFavorite(asset)} />
      </Box>

      <Box sx={{ mt: 'auto', pt: 0.25, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
        <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.6, minWidth: 0 }}>
          <Box
            component="span"
            sx={{
              px: 0.75,
              py: 0.15,
              borderRadius: 999,
              fontSize: 10.5,
              fontWeight: 800,
              ...toneChipSx(tone),
            }}
          >
            {extLabel}
          </Box>
          {sizeLabel ? (
            <Typography sx={{ fontSize: 11, color: 'var(--hc-text-subtle)', fontVariantNumeric: 'tabular-nums' }}>
              {sizeLabel}
            </Typography>
          ) : null}
        </Box>
        {dateLabel ? (
          <Typography sx={{ fontSize: 11, color: 'var(--hc-text-subtle)', fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>
            {dateLabel}
          </Typography>
        ) : null}
      </Box>
    </Box>
  )
}

export function UnfavoritedFolderCard(props: {
  item: UnfavoritedFolderItem
  onOpen: (folderId: string) => void
  onFavorite: (folderId: string) => void
}): React.ReactNode {
  const { item, onOpen, onFavorite } = props
  const dateLabel = formatUpdatedDate(item.updatedAtMs)

  return (
    <Box
      data-unfavorited-card="folder"
      data-entity-id={item.folder.id}
      role="button"
      tabIndex={0}
      onClick={() => onOpen(item.folder.id)}
      onKeyDown={e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onOpen(item.folder.id)
        }
      }}
      sx={cardSurfaceSx}
    >
      <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.1, minWidth: 0 }}>
        <Box
          sx={{
            width: 34,
            height: 34,
            borderRadius: '11px',
            bgcolor: 'var(--hc-primary-soft)',
            color: 'var(--hc-primary)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <EntityIcon
            icon={item.folder.icon}
            fallback={<FolderRoundedIcon sx={{ fontSize: 18, color: 'var(--hc-primary)' }} />}
            targetKind="folder"
            targetRef={item.folder.id}
            size={18}
          />
        </Box>

        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography
            sx={{
              fontSize: 14,
              fontWeight: 900,
              color: 'var(--hc-text)',
              lineHeight: 1.35,
              display: '-webkit-box',
              WebkitLineClamp: 2,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden',
            }}
            title={item.title}
          >
            {item.title}
          </Typography>
          {item.description ? (
            <Typography
              sx={{
                mt: 0.35,
                fontSize: 12,
                color: 'var(--hc-text-muted)',
                lineHeight: 1.45,
                display: '-webkit-box',
                WebkitLineClamp: 2,
                WebkitBoxOrient: 'vertical',
                overflow: 'hidden',
              }}
              title={item.description}
            >
              {item.description}
            </Typography>
          ) : null}
        </Box>

        <FavoriteActionButton onClick={() => onFavorite(item.folder.id)} />
      </Box>

      <Box sx={{ mt: 'auto', pt: 0.25, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
        <Typography sx={{ fontSize: 11, fontWeight: 700, color: 'var(--hc-text-subtle)', fontVariantNumeric: 'tabular-nums' }}>
          {item.itemCount > 0 ? `内含 ${item.itemCount} 项` : '空收藏夹'}
        </Typography>
        {dateLabel ? (
          <Typography sx={{ fontSize: 11, color: 'var(--hc-text-subtle)', fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>
            {dateLabel}
          </Typography>
        ) : null}
      </Box>
    </Box>
  )
}
