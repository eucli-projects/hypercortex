import * as React from 'react'
import { Box } from '@mui/material'
import { toggleInList } from './quickSearchFilters'
import {
  FOLDER_SEARCH_FIELD_OPTIONS,
  type FolderSearchField,
  type FolderSearchFilters,
} from './quickSearchFolders'
import { DateRangeInputs, FilterChip, FilterRow, filterInputSx } from './QuickSearchFilterControls'

/** 快速搜索「收藏夹」标签页专属筛选面板：维度（名称/简介）、所属上级收藏夹与更新时间区间。 */
export function FolderFilterPanel(props: {
  filters: FolderSearchFilters
  folders: { id: string; title: string }[]
  onChange: (next: FolderSearchFilters) => void
}): React.ReactNode {
  const { filters, folders, onChange } = props

  return (
    <Box
      sx={{
        px: 1.25,
        py: 1,
        display: 'flex',
        flexDirection: 'column',
        gap: 0.75,
        bgcolor: 'var(--hc-surface-soft)',
      }}
    >
      <FilterRow label="维度">
        {FOLDER_SEARCH_FIELD_OPTIONS.map(option => (
          <FilterChip
            key={option.key}
            label={option.label}
            active={filters.fields.includes(option.key)}
            onClick={() =>
              onChange({
                ...filters,
                fields: toggleInList(filters.fields, option.key) as FolderSearchField[],
              })
            }
          />
        ))}
      </FilterRow>
      <FilterRow label="上级">
        <Box
          component="select"
          aria-label="按所属上级收藏夹筛选"
          value={filters.parentFolderId}
          onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
            onChange({ ...filters, parentFolderId: e.target.value })
          }
          sx={{ ...filterInputSx, minWidth: 120 }}
        >
          <option value="">全部</option>
          {folders.map(folder => (
            <option key={folder.id} value={folder.id}>
              {folder.title}
            </option>
          ))}
        </Box>
      </FilterRow>
      <FilterRow label="时间">
        <DateRangeInputs
          from={filters.updatedFromMs}
          to={filters.updatedToMs}
          onChange={(from, to) => onChange({ ...filters, updatedFromMs: from, updatedToMs: to })}
        />
      </FilterRow>
    </Box>
  )
}
