import * as React from 'react'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import AudioFileRoundedIcon from '@mui/icons-material/AudioFileRounded'
import DescriptionRoundedIcon from '@mui/icons-material/DescriptionRounded'
import DragIndicatorRoundedIcon from '@mui/icons-material/DragIndicatorRounded'
import FolderRoundedIcon from '@mui/icons-material/FolderRounded'
import InsertDriveFileRoundedIcon from '@mui/icons-material/InsertDriveFileRounded'
import { Box, Typography } from '@mui/material'

import type { IndexPageLayout } from '../../appSettingsModel'
import type { AssetEntry } from '../../assetTypes'
import { getAssetPreviewDescriptor } from '../assetPreview/registry'
import { EntityIcon } from '../entity-icon/EntityIcon'
import { toneBgVar, toneChipSx, toneFgVar, toneFocusVisibleSx } from '../uiTones'
import type { ResolvedFavoriteItem } from './favoritesViewModel'

function renderAssetFallbackIcon(asset: AssetEntry, size: number): React.ReactNode {
  const preview = getAssetPreviewDescriptor(asset)
  if (preview.kind !== 'unsupported') {
    const PreviewIcon = preview.icon
    return <PreviewIcon sx={{ fontSize: size, color: preview.color }} />
  }
  if (asset.kind === 'audio') return <AudioFileRoundedIcon sx={{ fontSize: size }} />
  return <InsertDriveFileRoundedIcon sx={{ fontSize: size }} />
}

function renderItemIcon(item: ResolvedFavoriteItem, iconSize: number): React.ReactNode {
  if (item.kind === 'folder') {
    return (
      <EntityIcon
        icon={item.icon}
        fallback={<FolderRoundedIcon sx={{ fontSize: iconSize }} />}
        targetKind="folder"
        targetRef={item.targetRef}
        size={iconSize}
      />
    )
  }
  if (item.kind === 'note') {
    return (
      <EntityIcon
        icon={item.icon}
        fallback={<DescriptionRoundedIcon sx={{ fontSize: iconSize }} />}
        targetKind="note"
        targetRef={item.targetRef}
        size={iconSize}
      />
    )
  }
  if (item.icon) {
    return (
      <EntityIcon
        icon={item.icon}
        fallback={renderAssetFallbackIcon(item.asset, iconSize)}
        targetKind="asset"
        targetRef={item.targetRef}
        size={iconSize}
      />
    )
  }
  if (item.thumbnailUrl) {
    return (
      <Box
        component="img"
        src={item.thumbnailUrl}
        alt={item.title}
        sx={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
      />
    )
  }
  return renderAssetFallbackIcon(item.asset, iconSize)
}

export type FavoriteItemSurfaceProps = {
  item: ResolvedFavoriteItem
  layout: IndexPageLayout
  isDragging?: boolean
  isOverlay?: boolean
  onOpen?: (item: ResolvedFavoriteItem) => void
  onContextMenu?: (event: React.MouseEvent, item: ResolvedFavoriteItem) => void
}

/** 无线条收藏条目表面：同一份模型平滑适配「卡片 / 列表 / 紧凑」三种视角与拖拽浮层。 */
export function FavoriteItemCardSurface({
  item,
  layout,
  isDragging = false,
  isOverlay = false,
  onOpen,
  onContextMenu,
}: FavoriteItemSurfaceProps): React.ReactNode {
  const accent = toneFgVar(item.tone)
  const iconTileBg = item.kind === 'asset' && item.thumbnailUrl && !item.icon ? 'var(--hc-surface-soft)' : toneBgVar(item.tone)

  const interactiveSx = {
    cursor: isOverlay ? 'grabbing' : 'pointer',
    userSelect: 'none' as const,
    opacity: isDragging && !isOverlay ? 0.34 : 1,
    bgcolor: isOverlay ? 'var(--hc-surface)' : 'var(--hc-surface)',
    boxShadow: isOverlay ? '0 20px 44px var(--hc-shadow-strong, var(--hc-shadow))' : '0 4px 16px var(--hc-shadow)',
    transition: isOverlay
      ? 'none'
      : 'background-color 160ms ease, box-shadow 180ms cubic-bezier(0.32, 0.72, 0, 1), transform 180ms cubic-bezier(0.32, 0.72, 0, 1), opacity 140ms ease',
    '&:hover': isOverlay
      ? undefined
      : {
          bgcolor: 'var(--hc-surface-soft)',
          boxShadow: '0 10px 26px var(--hc-shadow-strong, var(--hc-shadow))',
          transform: layout === 'list' ? 'translateY(-1px)' : 'translateY(-2px)',
        },
    '&:hover .hc-fav-drag-grip': { opacity: 0.78 },
    '&:focus-visible': toneFocusVisibleSx(item.tone, '0 10px 26px var(--hc-shadow)'),
  }

  const commonProps = {
    'data-favorite-item-ref': item.ref.id,
    'data-favorite-item-kind': item.kind,
    role: 'button' as const,
    tabIndex: isOverlay ? -1 : 0,
    onClick: isOverlay ? undefined : () => onOpen?.(item),
    onContextMenu: isOverlay ? undefined : (e: React.MouseEvent) => onContextMenu?.(e, item),
    onKeyDown: isOverlay
      ? undefined
      : (e: React.KeyboardEvent) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            onOpen?.(item)
          }
        },
  }

  if (layout === 'list') {
    return (
      <Box
        {...commonProps}
        sx={{
          ...interactiveSx,
          display: 'flex',
          alignItems: 'center',
          gap: 1.25,
          px: 1.5,
          py: 1.15,
          borderRadius: '14px',
        }}
      >
        <DragIndicatorRoundedIcon
          className="hc-fav-drag-grip"
          sx={{ fontSize: 17, color: 'var(--hc-text-subtle)', opacity: 0.35, flexShrink: 0, transition: 'opacity 150ms ease' }}
        />

        <Box
          sx={{
            width: 34,
            height: 34,
            borderRadius: '10px',
            bgcolor: iconTileBg,
            color: accent,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
            flexShrink: 0,
          }}
        >
          {renderItemIcon(item, 18)}
        </Box>

        <Box sx={{ minWidth: 0, flex: 1, display: 'flex', alignItems: 'center', gap: 1.25 }}>
          <Typography
            sx={{
              fontSize: 14,
              lineHeight: 1.4,
              fontWeight: 700,
              color: 'var(--hc-text)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              flexShrink: 0,
              maxWidth: '48%',
            }}
          >
            {item.title}
          </Typography>
          {item.subtitle ? (
            <Typography
              sx={{
                fontSize: 12.5,
                lineHeight: 1.4,
                color: 'var(--hc-text-muted)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                minWidth: 0,
                flex: 1,
              }}
            >
              {item.subtitle}
            </Typography>
          ) : null}
        </Box>

        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexShrink: 0 }}>
          <Box
            component="span"
            sx={{
              px: 1,
              py: 0.3,
              borderRadius: 999,
              fontSize: 11.5,
              fontWeight: 700,
              ...toneChipSx(item.tone),
            }}
          >
            {item.badgePrimary}
          </Box>
          <Typography sx={{ fontSize: 11.5, fontWeight: 700, color: 'var(--hc-text-subtle)', minWidth: 36, textAlign: 'right' }}>
            {item.typeLabel}
          </Typography>
        </Box>
      </Box>
    )
  }

  if (layout === 'icon') {
    return (
      <Box
        {...commonProps}
        sx={{
          ...interactiveSx,
          position: 'relative',
          height: '100%',
          minHeight: 124,
          boxSizing: 'border-box',
          px: 1.25,
          py: 1.6,
          borderRadius: '16px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'flex-start',
          textAlign: 'center',
          gap: 0.85,
        }}
      >
        <DragIndicatorRoundedIcon
          className="hc-fav-drag-grip"
          sx={{
            position: 'absolute',
            top: 8,
            left: 8,
            fontSize: 15,
            color: 'var(--hc-text-subtle)',
            opacity: 0,
            transition: 'opacity 150ms ease',
          }}
        />

        <Box
          sx={{
            width: 44,
            height: 44,
            borderRadius: '14px',
            bgcolor: iconTileBg,
            color: accent,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
            flexShrink: 0,
          }}
        >
          {renderItemIcon(item, 22)}
        </Box>

        <Typography
          sx={{
            fontSize: 13,
            lineHeight: 1.38,
            fontWeight: 700,
            color: 'var(--hc-text)',
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
            wordBreak: 'break-word',
          }}
        >
          {item.title}
        </Typography>

        <Typography sx={{ mt: 'auto', fontSize: 11, fontWeight: 700, color: 'var(--hc-text-subtle)' }}>
          {item.badgePrimary}
        </Typography>
      </Box>
    )
  }

  // 默认：卡片视图（grid）
  return (
    <Box
      {...commonProps}
      sx={{
        ...interactiveSx,
        height: '100%',
        minHeight: 156,
        boxSizing: 'border-box',
        px: 1.75,
        py: 1.65,
        borderRadius: '18px',
        display: 'flex',
        flexDirection: 'column',
        gap: 1.1,
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <Box
            sx={{
              width: 38,
              height: 38,
              borderRadius: '12px',
              bgcolor: iconTileBg,
              color: accent,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              overflow: 'hidden',
              flexShrink: 0,
            }}
          >
            {renderItemIcon(item, 20)}
          </Box>
          <Box
            component="span"
            sx={{
              px: 0.9,
              py: 0.22,
              borderRadius: 999,
              bgcolor: 'var(--hc-surface-soft)',
              color: 'var(--hc-text-subtle)',
              fontSize: 11,
              fontWeight: 700,
            }}
          >
            {item.typeLabel}
          </Box>
        </Box>

        <DragIndicatorRoundedIcon
          className="hc-fav-drag-grip"
          sx={{ fontSize: 17, color: 'var(--hc-text-subtle)', opacity: 0.28, transition: 'opacity 150ms ease' }}
        />
      </Box>

      <Box sx={{ minWidth: 0 }}>
        <Typography
          sx={{
            fontSize: 14.5,
            lineHeight: 1.4,
            fontWeight: 800,
            color: 'var(--hc-text)',
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
            wordBreak: 'break-word',
          }}
        >
          {item.title}
        </Typography>
        {item.subtitle ? (
          <Typography
            sx={{
              mt: 0.45,
              fontSize: 12,
              lineHeight: 1.5,
              color: 'var(--hc-text-muted)',
              display: '-webkit-box',
              WebkitLineClamp: 2,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden',
              wordBreak: 'break-word',
            }}
          >
            {item.subtitle}
          </Typography>
        ) : null}
      </Box>

      <Box sx={{ mt: 'auto', pt: 0.4, display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
        <Box
          component="span"
          sx={{
            px: 1,
            py: 0.3,
            borderRadius: 999,
            fontSize: 11.5,
            fontWeight: 700,
            ...toneChipSx(item.tone),
          }}
        >
          {item.badgePrimary}
        </Box>
        {item.badgeSecondary ? (
          <Typography sx={{ fontSize: 11.5, fontWeight: 600, color: 'var(--hc-text-subtle)' }}>
            {item.badgeSecondary}
          </Typography>
        ) : null}
      </Box>
    </Box>
  )
}

type SortableItemProps = {
  item: ResolvedFavoriteItem
  layout: IndexPageLayout
  onOpen: (item: ResolvedFavoriteItem) => void
  onContextMenu: (event: React.MouseEvent, item: ResolvedFavoriteItem) => void
}

export function FavoriteSortableItem({ item, layout, onOpen, onContextMenu }: SortableItemProps): React.ReactNode {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.ref.id })

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    touchAction: 'manipulation',
  }

  return (
    <Box ref={setNodeRef} style={style} {...attributes} {...listeners} sx={{ minWidth: 0, height: layout === 'list' ? 'auto' : '100%' }}>
      <FavoriteItemCardSurface
        item={item}
        layout={layout}
        isDragging={isDragging}
        onOpen={onOpen}
        onContextMenu={onContextMenu}
      />
    </Box>
  )
}
