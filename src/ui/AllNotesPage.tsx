import * as React from 'react'
import { Box, IconButton, InputBase, Tooltip, Typography } from '@mui/material'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import SearchRoundedIcon from '@mui/icons-material/SearchRounded'
import ViewListRoundedIcon from '@mui/icons-material/ViewListRounded'
import ViewModuleRoundedIcon from '@mui/icons-material/ViewModuleRounded'
import AppsRoundedIcon from '@mui/icons-material/AppsRounded'
import type { NoteMeta } from '../core'
import type { NoteCardInfo } from './noteCardInfo'
import { AllNotesGridNoteCard, AllNotesIconNoteCard, AllNotesListNoteRow } from './AllNotesNoteCard'

export type AllNotesLayout = 'list' | 'grid' | 'icon'

export function filterAllNotes(
  notes: readonly NoteMeta[],
  noteCardInfoById: Record<string, NoteCardInfo>,
  rawQuery: string,
): NoteMeta[] {
  const terms = String(rawQuery || '')
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
  if (!terms.length) return [...notes]

  return notes.filter(note => {
    const info = noteCardInfoById[note.id]
    const haystack = [
      String(note.title || ''),
      String(note.id || ''),
      String(note.description || ''),
      ...(info?.tags || []),
      ...(info?.faceLabels || []),
    ]
      .join(' ')
      .toLowerCase()
    return terms.every(term => haystack.includes(term))
  })
}

// 「全部笔记」页面主体：独立页面与模态窗共用同一份身体。
export function AllNotesPage(props: {
  notes: NoteMeta[]
  loading?: boolean
  errorText?: string | null
  layout: AllNotesLayout
  noteCardInfoById: Record<string, NoteCardInfo>
  onLayoutToggle: () => void
  onOpenNote: (note: NoteMeta) => void
  onCopyRef: (note: NoteMeta) => void
  onMore: (event: React.MouseEvent, note: NoteMeta) => void
  filterText?: string
  picker?: {
    alreadyIds: ReadonlySet<string>
    onPick: (note: NoteMeta) => void
  }
}) {
  const {
    notes,
    loading,
    errorText,
    layout,
    noteCardInfoById,
    onLayoutToggle,
    onOpenNote,
    onCopyRef,
    onMore,
    filterText,
    picker,
  } = props
  const [localQuery, setLocalQuery] = React.useState('')
  const effectiveQuery = picker ? (filterText ?? '') : localQuery
  const hasError = !!errorText
  const filteredNotes = React.useMemo(
    () => filterAllNotes(notes, noteCardInfoById, effectiveQuery),
    [effectiveQuery, noteCardInfoById, notes],
  )
  const hasItems = !loading && !hasError && filteredNotes.length > 0
  const renderNote = (note: NoteMeta): React.ReactNode => {
    const picked = picker ? picker.alreadyIds.has(note.id) : undefined
    const openNote = picker ? () => picker.onPick(note) : () => onOpenNote(note)
    const card =
      layout === 'list' ? (
        <AllNotesListNoteRow note={note} info={noteCardInfoById[note.id]} onOpen={openNote} onCopyRef={picker ? undefined : onCopyRef} onMore={picker ? undefined : onMore} />
      ) : layout === 'icon' ? (
        <AllNotesIconNoteCard note={note} info={noteCardInfoById[note.id]} onOpen={openNote} onCopyRef={picker ? undefined : onCopyRef} onMore={picker ? undefined : onMore} />
      ) : (
        <AllNotesGridNoteCard note={note} info={noteCardInfoById[note.id]} onOpen={openNote} onCopyRef={picker ? undefined : onCopyRef} onMore={picker ? undefined : onMore} />
      )
    return (
      <Box
        key={note.id}
        sx={{
          opacity: picked ? 0.55 : 1,
          position: 'relative',
        }}
      >
        {card}
        {picked ? (
          <Typography
            sx={{
              position: 'absolute',
              top: 8,
              right: 8,
              px: 0.8,
              py: 0.3,
              borderRadius: 999,
              bgcolor: 'var(--hc-surface)',
              boxShadow: '0 1px 4px rgba(0,0,0,.08)',
              fontSize: 11,
              lineHeight: 1,
              fontWeight: 800,
              color: 'var(--hc-text-subtle)',
              pointerEvents: 'none',
            }}
          >
            已添加
          </Typography>
        ) : null}
      </Box>
    )
  }

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <Box
        sx={
          picker
            ? { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }
            : {
                display: 'grid',
                gridTemplateColumns: { xs: '1fr auto', sm: 'minmax(0, 1fr) minmax(220px, 420px) minmax(0, 1fr)' },
                alignItems: 'center',
                gap: 1.5,
              }
        }
      >
        {!picker ? (
          <Typography sx={{ fontSize: 24, lineHeight: 1.25, fontWeight: 900, color: 'var(--hc-text)' }}>
            全部笔记
          </Typography>
        ) : (
          <Box sx={{ flex: 1 }} />
        )}

        {!picker ? (
          <Box
            sx={{
              gridColumn: { xs: '1 / -1', sm: 'auto' },
              order: { xs: 3, sm: 0 },
              display: 'flex',
              alignItems: 'center',
              gap: 0.75,
              height: 38,
              px: 1.5,
              borderRadius: 3,
              bgcolor: 'var(--hc-surface-soft)',
              transition: 'background-color 180ms ease, box-shadow 180ms ease',
              '&:hover': { bgcolor: 'var(--hc-surface-muted)' },
              '&:focus-within': {
                bgcolor: 'var(--hc-surface)',
                boxShadow: '0 8px 24px var(--hc-shadow)',
              },
            }}
          >
            <SearchRoundedIcon sx={{ fontSize: 18, color: 'var(--hc-text-subtle)', flexShrink: 0 }} />
            <InputBase
              value={localQuery}
              onChange={e => setLocalQuery(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Escape' && localQuery) {
                  e.stopPropagation()
                  setLocalQuery('')
                }
              }}
              placeholder="搜索标题、标签或面类型…"
              inputProps={{ 'aria-label': '搜索全部笔记' }}
              fullWidth
              sx={{
                fontSize: 13,
                color: 'var(--hc-text)',
                '& input': { p: 0 },
                '& input::placeholder': { color: 'var(--hc-text-subtle)', opacity: 1 },
              }}
            />
            {localQuery ? (
              <IconButton
                size="small"
                aria-label="清空搜索"
                onClick={() => setLocalQuery('')}
                sx={{
                  width: 22,
                  height: 22,
                  color: 'var(--hc-text-subtle)',
                  '&:hover': { bgcolor: 'var(--hc-surface-soft)', color: 'var(--hc-text)' },
                }}
              >
                <CloseRoundedIcon sx={{ fontSize: 15 }} />
              </IconButton>
            ) : null}
          </Box>
        ) : null}

        <Box sx={{ justifySelf: 'end', display: 'inline-flex', alignItems: 'center' }}>
          <Tooltip title={layout === 'list' ? '切换到网格' : layout === 'grid' ? '切换到紧凑' : '切换到列表'} placement="left">
            <IconButton
              size="small"
              aria-label={layout === 'list' ? '切换到网格' : layout === 'grid' ? '切换到紧凑' : '切换到列表'}
              onClick={onLayoutToggle}
              sx={{
                color: 'var(--hc-text-muted)',
                bgcolor: 'transparent',
                boxShadow: 'none',
                border: 0,
                '&:hover': { bgcolor: 'var(--hc-surface-soft)', color: 'var(--hc-text)' },
              }}
            >
              {layout === 'list' ? (
                <ViewModuleRoundedIcon fontSize="small" />
              ) : layout === 'grid' ? (
                <AppsRoundedIcon fontSize="small" />
              ) : (
                <ViewListRoundedIcon fontSize="small" />
              )}
            </IconButton>
          </Tooltip>
        </Box>
      </Box>

      {loading ? <Typography color="text.secondary">正在加载笔记...</Typography> : null}
      {!loading && hasError ? <Typography color="error">{errorText}</Typography> : null}
      {!loading && !hasError && notes.length === 0 ? <Typography color="text.secondary">还没有笔记。</Typography> : null}
      {!loading && !hasError && notes.length > 0 && filteredNotes.length === 0 ? <Typography color="text.secondary">没有匹配的结果。</Typography> : null}

      {hasItems && layout === 'grid' ? (
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
            gap: 1,
          }}
        >
          {filteredNotes.map(renderNote)}
        </Box>
      ) : null}

      {hasItems && layout === 'icon' ? (
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(112px, 1fr))',
            gap: 1,
          }}
        >
          {filteredNotes.map(renderNote)}
        </Box>
      ) : null}

      {hasItems && layout === 'list' ? (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
          {filteredNotes.map(renderNote)}
        </Box>
      ) : null}
    </Box>
  )
}
