import * as React from 'react'
import { Box, IconButton, InputBase, Typography } from '@mui/material'
import AttachFileRoundedIcon from '@mui/icons-material/AttachFileRounded'
import CheckCircleOutlineRoundedIcon from '@mui/icons-material/CheckCircleOutlineRounded'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import DescriptionRoundedIcon from '@mui/icons-material/DescriptionRounded'
import FolderRoundedIcon from '@mui/icons-material/FolderRounded'
import SearchOffRoundedIcon from '@mui/icons-material/SearchOffRounded'
import SearchRoundedIcon from '@mui/icons-material/SearchRounded'
import { assetRefKey, type AssetEntry } from '../assetTypes'
import type { NoteMeta } from '../core'
import type { HyperCortexFavoritesDocV1 } from '../favorites'
import { FavoritesTreePickerDialog } from './FavoritesTreePickerDialog'
import type { NoteCardInfo } from './noteCardInfo'
import { unstyledButtonSurfaceSx } from './pluginUiStyles'
import { UnfavoritedAssetCard, UnfavoritedFolderCard, UnfavoritedNoteCard } from './UnfavoritedItemCards'
import {
  collectUnfavoritedItems,
  filterUnfavoritedAssets,
  filterUnfavoritedFolders,
  filterUnfavoritedNotes,
  type UnfavoritedCategory,
} from './unfavoritedModel'
import { useFavoriteTargets } from './useFavoriteTargets'

export type UnfavoritedPageProps = {
  notes: NoteMeta[]
  assetIndex?: Record<string, any> | null
  favoritesDoc: HyperCortexFavoritesDocV1 | null
  noteCardInfoById: Record<string, NoteCardInfo>
  onOpenNote: (note: NoteMeta) => void
  onOpenAsset: (asset: AssetEntry) => void
  onOpenFolder: (folderId: string) => void
  onDocChange: (nextDoc: HyperCortexFavoritesDocV1) => void
  toast: (message: string) => void
}

const CATEGORY_TABS: readonly {
  id: UnfavoritedCategory
  label: string
  searchPlaceholder: string
  emptyTitle: string
  emptySubtitle: string
}[] = [
  {
    id: 'notes',
    label: '笔记',
    searchPlaceholder: '搜索未收藏笔记…',
    emptyTitle: '所有笔记都已收入收藏夹',
    emptySubtitle: '当前仓库内没有遗漏在收藏夹之外的笔记',
  },
  {
    id: 'assets',
    label: '附件',
    searchPlaceholder: '搜索未收藏附件…',
    emptyTitle: '所有附件都已收入收藏夹',
    emptySubtitle: '当前仓库内没有遗漏在收藏夹之外的附件',
  },
  {
    id: 'folders',
    label: '收藏夹',
    searchPlaceholder: '搜索未收藏的收藏夹…',
    emptyTitle: '所有收藏夹都已挂入目录树',
    emptySubtitle: '当前仓库内没有游离在目录之外的收藏夹',
  },
]

function categoryIcon(id: UnfavoritedCategory): React.ReactNode {
  if (id === 'notes') return <DescriptionRoundedIcon sx={{ fontSize: 15 }} />
  if (id === 'assets') return <AttachFileRoundedIcon sx={{ fontSize: 15 }} />
  return <FolderRoundedIcon sx={{ fontSize: 15 }} />
}

/**
 * 「未收藏」清单页面主体（独立页面与模态窗共用同一份身体）：
 * - 顶部提供「笔记 / 附件 / 收藏夹」三分类无线条胶囊切换并实时显示各类未归档计数；
 * - 支持按关键词即时过滤，点击卡片打开对应条目，点击右上星标即可直接收入收藏夹并实时消隐。
 */
export function UnfavoritedPage(props: UnfavoritedPageProps): React.ReactNode {
  const {
    notes,
    assetIndex,
    favoritesDoc,
    noteCardInfoById,
    onOpenNote,
    onOpenAsset,
    onOpenFolder,
    onDocChange,
    toast,
  } = props

  const [category, setCategory] = React.useState<UnfavoritedCategory>('notes')
  const [query, setQuery] = React.useState('')

  const snapshot = React.useMemo(
    () => collectUnfavoritedItems({ notes, assetIndex, favoritesDoc }),
    [assetIndex, favoritesDoc, notes],
  )

  const filteredNotes = React.useMemo(
    () => (category === 'notes' ? filterUnfavoritedNotes(snapshot.notes, noteCardInfoById, query) : []),
    [category, noteCardInfoById, query, snapshot.notes],
  )
  const filteredAssets = React.useMemo(
    () => (category === 'assets' ? filterUnfavoritedAssets(snapshot.assets, query) : []),
    [category, query, snapshot.assets],
  )
  const filteredFolders = React.useMemo(
    () => (category === 'folders' ? filterUnfavoritedFolders(snapshot.folders, query) : []),
    [category, query, snapshot.folders],
  )

  const favoriteTargets = useFavoriteTargets({
    doc: favoritesDoc,
    onDocChange,
    toast,
  })

  const counts: Record<UnfavoritedCategory, number> = {
    notes: snapshot.notes.length,
    assets: snapshot.assets.length,
    folders: snapshot.folders.length,
  }
  const totalCount = counts.notes + counts.assets + counts.folders
  const activeTabMeta = CATEGORY_TABS.find(tab => tab.id === category) ?? CATEGORY_TABS[0]
  const activeTotal = counts[category]
  const activeVisibleCount =
    category === 'notes'
      ? filteredNotes.length
      : category === 'assets'
        ? filteredAssets.length
        : filteredFolders.length

  return (
    <Box data-unfavorited-page="1" sx={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1.5,
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <Typography sx={{ fontSize: 24, lineHeight: 1.25, fontWeight: 900, color: 'var(--hc-text)' }}>
            未收藏
          </Typography>
          <Box
            component="span"
            sx={{
              px: 1,
              py: 0.3,
              borderRadius: 999,
              fontSize: 12,
              fontWeight: 800,
              color: totalCount > 0 ? 'var(--hc-primary)' : 'var(--hc-text-muted)',
              bgcolor: totalCount > 0 ? 'var(--hc-primary-soft)' : 'var(--hc-surface-soft)',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {totalCount > 0 ? `共 ${totalCount} 项` : '已全部归档'}
          </Box>
        </Box>

        <Box
          role="tablist"
          aria-label="未收藏分类切换"
          sx={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 0.4,
            p: 0.45,
            borderRadius: 999,
            bgcolor: 'var(--hc-surface-soft)',
          }}
        >
          {CATEGORY_TABS.map(tab => {
            const active = category === tab.id
            const count = counts[tab.id]
            return (
              <Box
                key={tab.id}
                component="button"
                type="button"
                role="tab"
                aria-selected={active}
                data-unfavorited-tab={tab.id}
                onClick={() => setCategory(tab.id)}
                sx={{
                  ...unstyledButtonSurfaceSx,
                  px: 1.4,
                  py: 0.65,
                  borderRadius: 999,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 0.6,
                  fontSize: 12.5,
                  fontWeight: 800,
                  color: active ? 'var(--hc-text)' : 'var(--hc-text-muted)',
                  bgcolor: active ? 'var(--hc-surface)' : 'transparent',
                  boxShadow: active ? '0 3px 10px var(--hc-shadow)' : 'none',
                  transition: 'background-color 140ms ease, color 140ms ease, box-shadow 140ms ease',
                  '&:hover': {
                    color: 'var(--hc-text)',
                    bgcolor: active ? 'var(--hc-surface)' : 'rgba(20, 20, 19, 0.045)',
                  },
                }}
              >
                {categoryIcon(tab.id)}
                <span>{tab.label}</span>
                <Box
                  component="span"
                  sx={{
                    minWidth: 18,
                    height: 18,
                    px: 0.55,
                    borderRadius: 999,
                    fontSize: 11,
                    lineHeight: '18px',
                    fontWeight: 800,
                    fontVariantNumeric: 'tabular-nums',
                    textAlign: 'center',
                    color: active ? 'var(--hc-primary)' : 'var(--hc-text-subtle)',
                    bgcolor: active ? 'var(--hc-primary-soft)' : 'rgba(20, 20, 19, 0.06)',
                  }}
                >
                  {count}
                </Box>
              </Box>
            )
          })}
        </Box>

        <Box
          sx={{
            flex: { xs: '1 1 100%', md: '0 1 260px' },
            minWidth: 200,
            display: 'flex',
            alignItems: 'center',
            gap: 0.75,
            height: 36,
            px: 1.4,
            borderRadius: 3,
            bgcolor: 'var(--hc-surface-soft)',
            transition: 'background-color 160ms ease, box-shadow 160ms ease',
            '&:hover': { bgcolor: 'var(--hc-surface-muted)' },
            '&:focus-within': {
              bgcolor: 'var(--hc-surface)',
              boxShadow: '0 8px 24px var(--hc-shadow)',
            },
          }}
        >
          <SearchRoundedIcon sx={{ fontSize: 17, color: 'var(--hc-text-subtle)', flexShrink: 0 }} />
          <InputBase
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Escape' && query) {
                e.stopPropagation()
                setQuery('')
              }
            }}
            placeholder={activeTabMeta.searchPlaceholder}
            inputProps={{ 'aria-label': activeTabMeta.searchPlaceholder }}
            fullWidth
            sx={{
              fontSize: 12.5,
              color: 'var(--hc-text)',
              '& input': { p: 0 },
              '& input::placeholder': { color: 'var(--hc-text-subtle)', opacity: 1 },
            }}
          />
          {query ? (
            <IconButton
              size="small"
              aria-label="清空搜索"
              onClick={() => setQuery('')}
              sx={{
                width: 22,
                height: 22,
                color: 'var(--hc-text-subtle)',
                '&:hover': { bgcolor: 'var(--hc-surface-soft)', color: 'var(--hc-text)' },
              }}
            >
              <CloseRoundedIcon sx={{ fontSize: 14 }} />
            </IconButton>
          ) : null}
        </Box>
      </Box>

      {activeTotal === 0 ? (
        <Box
          data-unfavorited-empty="1"
          sx={{
            flex: 1,
            minHeight: 280,
            px: 3,
            pb: 6,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
            gap: 1.1,
          }}
        >
          <Box
            sx={{
              width: 56,
              height: 56,
              borderRadius: '18px',
              bgcolor: 'var(--hc-primary-soft)',
              color: 'var(--hc-primary)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              mb: 0.4,
            }}
          >
            <CheckCircleOutlineRoundedIcon sx={{ fontSize: 28 }} />
          </Box>
          <Typography sx={{ fontSize: 16, fontWeight: 900, color: 'var(--hc-text)' }}>
            {activeTabMeta.emptyTitle}
          </Typography>
          <Typography sx={{ fontSize: 13, color: 'var(--hc-text-muted)', maxWidth: 360, lineHeight: 1.6 }}>
            {activeTabMeta.emptySubtitle}
          </Typography>
        </Box>
      ) : activeVisibleCount === 0 ? (
        <Box
          data-unfavorited-empty="1"
          sx={{
            flex: 1,
            minHeight: 280,
            px: 3,
            pb: 6,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
            gap: 1,
          }}
        >
          <Box
            sx={{
              width: 52,
              height: 52,
              borderRadius: '16px',
              bgcolor: 'var(--hc-surface-soft)',
              color: 'var(--hc-text-subtle)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              mb: 0.25,
            }}
          >
            <SearchOffRoundedIcon sx={{ fontSize: 26 }} />
          </Box>
          <Typography sx={{ fontSize: 15, fontWeight: 900, color: 'var(--hc-text)' }}>
            没有匹配的未收藏条目
          </Typography>
          <Typography sx={{ fontSize: 12.5, color: 'var(--hc-text-muted)' }}>
            试试更换关键词或清空搜索条件
          </Typography>
        </Box>
      ) : (
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
            gap: 1.25,
          }}
        >
          {category === 'notes'
            ? filteredNotes.map(note => (
                <UnfavoritedNoteCard
                  key={note.id}
                  note={note}
                  info={noteCardInfoById[note.id]}
                  onOpen={onOpenNote}
                  onFavorite={target => favoriteTargets.openPicker({ kind: 'note', id: target.id })}
                />
              ))
            : null}

          {category === 'assets'
            ? filteredAssets.map(asset => (
                <UnfavoritedAssetCard
                  key={assetRefKey(asset)}
                  asset={asset}
                  onOpen={onOpenAsset}
                  onFavorite={target => favoriteTargets.openPicker({ kind: 'asset', id: assetRefKey(target) })}
                />
              ))
            : null}

          {category === 'folders'
            ? filteredFolders.map(item => (
                <UnfavoritedFolderCard
                  key={item.folder.id}
                  item={item}
                  onOpen={onOpenFolder}
                  onFavorite={folderId => favoriteTargets.openPicker({ kind: 'folder', id: folderId })}
                />
              ))
            : null}
        </Box>
      )}

      {favoritesDoc && favoriteTargets.target ? (
        <FavoritesTreePickerDialog
          open={favoriteTargets.pickerOpen}
          doc={favoritesDoc}
          kind={favoriteTargets.target.kind}
          targetId={favoriteTargets.target.id}
          onClose={favoriteTargets.closePicker}
          onSave={favoriteTargets.saveResult}
        />
      ) : null}
    </Box>
  )
}
