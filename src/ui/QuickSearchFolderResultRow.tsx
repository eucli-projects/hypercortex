import * as React from 'react'
import { Box, Typography } from '@mui/material'
import FolderRoundedIcon from '@mui/icons-material/FolderRounded'
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded'
import { EntityIcon } from './entity-icon/EntityIcon'
import { unstyledButtonSurfaceSx } from './pluginUiStyles'
import { HighlightText } from './QuickSearchResultRow'
import type { FavoriteFolderSearchHit } from './quickSearchFolders'
import { tagToneFromText, toneChipSx } from './uiTones'

/**
 * 快速搜索「收藏夹」结果行：
 * - 单击整行在右侧收藏夹栏定位并展开；
 * - 行尾快捷按钮可在收藏夹独立页/浮层中打开该收藏夹，阻止事件冒泡互不干扰。
 */
export function SearchFolderResultRow(props: {
  hit: FavoriteFolderSearchHit
  tokens: string[]
  onOpenInSidebar: (folderId: string) => void
  onOpenInPage?: (folderId: string) => void
}): React.ReactNode {
  const { hit, tokens, onOpenInSidebar, onOpenInPage } = props
  const breadcrumbText = hit.breadcrumbTitles.join(' › ')
  const descMatched = hit.matchedFields.includes('description')

  const openSidebar = () => onOpenInSidebar(hit.folder.id)

  return (
    <Box
      data-quick-search-folder-row="1"
      data-folder-id={hit.folder.id}
      onClick={openSidebar}
      role="button"
      tabIndex={0}
      onKeyDown={e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          openSidebar()
        }
      }}
      sx={{
        px: 1.25,
        py: 0.9,
        borderRadius: 2,
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        gap: 1.1,
        transition: 'background-color 120ms ease',
        '&:hover': { bgcolor: 'var(--hc-surface-soft)' },
        '&:focus-visible': { bgcolor: 'var(--hc-surface-soft)', outline: 'none' },
      }}
    >
      <Box
        sx={{
          width: 30,
          height: 30,
          borderRadius: 2,
          bgcolor: 'var(--hc-primary-soft)',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        <EntityIcon
          icon={hit.folder.icon}
          fallback={<FolderRoundedIcon sx={{ fontSize: 17, color: 'var(--hc-primary)' }} />}
          targetKind="folder"
          targetRef={hit.folder.id}
          size={18}
        />
      </Box>

      <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.25 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, minWidth: 0 }}>
          <Typography
            sx={{
              fontSize: 13.5,
              fontWeight: 900,
              color: 'var(--hc-text)',
              lineHeight: 1.35,
              minWidth: 0,
            }}
            noWrap
            title={hit.title}
          >
            <HighlightText text={hit.title} tokens={tokens} />
          </Typography>

          <Box
            component="span"
            sx={{
              flexShrink: 0,
              px: 0.75,
              py: 0.15,
              borderRadius: 999,
              fontSize: 10.5,
              fontWeight: 700,
              color: 'var(--hc-text-muted)',
              bgcolor: 'var(--hc-surface-soft)',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {hit.itemCount > 0 ? `${hit.itemCount} 项` : '空'}
          </Box>

          {descMatched ? (
            <Box
              component="span"
              sx={{
                flexShrink: 0,
                display: 'inline-flex',
                alignItems: 'center',
                px: 0.8,
                py: 0.15,
                borderRadius: 999,
                fontSize: 10.5,
                ...toneChipSx(tagToneFromText('简介命中')),
                whiteSpace: 'nowrap',
              }}
            >
              简介命中
            </Box>
          ) : null}
        </Box>

        {breadcrumbText || hit.description ? (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, minWidth: 0 }}>
            {breadcrumbText ? (
              <Typography
                sx={{
                  fontSize: 11,
                  color: 'var(--hc-text-subtle)',
                  flexShrink: hit.description ? 0 : 1,
                  maxWidth: hit.description ? '42%' : '100%',
                }}
                noWrap
                title={breadcrumbText}
              >
                {breadcrumbText}
              </Typography>
            ) : null}
            {hit.description ? (
              <Typography
                sx={{
                  fontSize: 11.5,
                  color: 'var(--hc-text-muted)',
                  minWidth: 0,
                  flex: 1,
                }}
                noWrap
                title={hit.description}
              >
                <HighlightText text={hit.description} tokens={tokens} />
              </Typography>
            ) : null}
          </Box>
        ) : null}
      </Box>

      {onOpenInPage ? (
        <Box
          component="button"
          type="button"
          aria-label="在收藏夹页面打开"
          title="在收藏夹页面打开"
          onClick={(e: React.MouseEvent) => {
            e.stopPropagation()
            onOpenInPage(hit.folder.id)
          }}
          onKeyDown={(e: React.KeyboardEvent) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.stopPropagation()
            }
          }}
          sx={{
            ...unstyledButtonSurfaceSx,
            width: 26,
            height: 26,
            borderRadius: 1.5,
            flexShrink: 0,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--hc-text-subtle)',
            bgcolor: 'transparent',
            cursor: 'pointer',
            transition: 'background-color 120ms ease, color 120ms ease',
            '&:hover': { bgcolor: 'var(--hc-primary-soft)', color: 'var(--hc-primary)' },
          }}
        >
          <OpenInNewRoundedIcon sx={{ fontSize: 15 }} />
        </Box>
      ) : null}
    </Box>
  )
}
