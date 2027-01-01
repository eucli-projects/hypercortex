import * as React from 'react'
import AddRoundedIcon from '@mui/icons-material/AddRounded'
import AppsRoundedIcon from '@mui/icons-material/AppsRounded'
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded'
import CreateNewFolderRoundedIcon from '@mui/icons-material/CreateNewFolderRounded'
import ViewListRoundedIcon from '@mui/icons-material/ViewListRounded'
import ViewModuleRoundedIcon from '@mui/icons-material/ViewModuleRounded'
import { Box, Button, IconButton, Tooltip, Typography } from '@mui/material'

import type { IndexPageLayout } from '../../appSettingsModel'
import { softButtonSx, softDangerButtonSx } from '../pluginUiStyles'

type BreadcrumbItem = {
  id: string
  title: string
}

type Props = {
  breadcrumb: BreadcrumbItem[]
  canGoBack: boolean
  currentTitle: string
  refsCount: number
  currentFolderId: string
  layout: IndexPageLayout
  onLayoutChange: (next: IndexPageLayout) => void
  onGoBack: () => void
  onNavigateFolder: (folderId: string) => void
  onOpenAddExistingMenu: (el: HTMLElement) => void
  onOpenCreateNewMenu: (el: HTMLElement) => void
  onDeleteCurrentFolder: () => void
}

const LAYOUT_OPTIONS: readonly {
  id: IndexPageLayout
  label: string
  icon: React.ReactNode
}[] = [
  { id: 'grid', label: '卡片', icon: <ViewModuleRoundedIcon sx={{ fontSize: 15 }} /> },
  { id: 'list', label: '列表', icon: <ViewListRoundedIcon sx={{ fontSize: 15 }} /> },
  { id: 'icon', label: '紧凑', icon: <AppsRoundedIcon sx={{ fontSize: 15 }} /> },
]

export function IndexPageToolbar(props: Props): React.ReactNode {
  const {
    breadcrumb,
    canGoBack,
    currentTitle,
    refsCount,
    currentFolderId,
    layout,
    onLayoutChange,
    onGoBack,
    onNavigateFolder,
    onOpenAddExistingMenu,
    onOpenCreateNewMenu,
    onDeleteCurrentFolder,
  } = props

  return (
    <Box
      sx={{
        pt: 0.25,
        pb: 2,
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 0.5,
          flexWrap: 'wrap',
          py: 0.5,
        }}
      >
        <Tooltip title={canGoBack ? '返回上一级' : '没有上一层'}>
          <span>
            <IconButton
              size="small"
              onClick={onGoBack}
              disabled={!canGoBack}
              aria-label="返回上一级索引路径"
              sx={{
                color: 'var(--hc-text-muted)',
                '&:hover': { bgcolor: 'var(--hc-surface-soft)', color: 'var(--hc-text)' },
              }}
            >
              <ArrowBackRoundedIcon fontSize="small" />
            </IconButton>
          </span>
        </Tooltip>
        {breadcrumb.map((item, idx) => {
          const isLast = idx === breadcrumb.length - 1
          return (
            <React.Fragment key={`${item.id}_${idx}`}>
              <Box
                onClick={() => {
                  if (isLast) return
                  onNavigateFolder(item.id)
                }}
                role={isLast ? undefined : 'button'}
                tabIndex={isLast ? -1 : 0}
                onKeyDown={e => {
                  if (isLast) return
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    onNavigateFolder(item.id)
                  }
                }}
                sx={{
                  cursor: isLast ? 'default' : 'pointer',
                  userSelect: 'none',
                  px: 0.85,
                  py: 0.3,
                  borderRadius: 999,
                  transition: 'background-color 150ms ease',
                  '&:hover': isLast ? undefined : { bgcolor: 'var(--hc-surface-soft)' },
                }}
              >
                <Typography
                  sx={{
                    fontSize: 13,
                    color: isLast ? 'var(--hc-text)' : 'var(--hc-text-muted)',
                    fontWeight: isLast ? 800 : 600,
                  }}
                >
                  {item.title}
                </Typography>
              </Box>
              {!isLast ? <Typography sx={{ fontSize: 13, color: 'var(--hc-text-subtle)' }}>›</Typography> : null}
            </React.Fragment>
          )
        })}
      </Box>

      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1.5,
          pt: 1,
          flexWrap: 'wrap',
        }}
      >
        <Box sx={{ minWidth: 0, display: 'flex', alignItems: 'baseline', gap: 1.25, flexWrap: 'wrap' }}>
          <Typography sx={{ fontSize: 22, fontWeight: 900, letterSpacing: '-0.02em', color: 'var(--hc-text)', lineHeight: 1.2 }}>
            {currentTitle}
          </Typography>
          <Box
            component="span"
            sx={{
              px: 1.05,
              py: 0.25,
              borderRadius: 999,
              bgcolor: 'var(--hc-surface-soft)',
              color: 'var(--hc-text-muted)',
              fontSize: 12,
              fontWeight: 700,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {refsCount} 项
          </Box>
        </Box>

        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          {/* 无线条三段式视角切换胶囊：卡片 / 列表 / 紧凑 */}
          <Box
            data-index-layout-switch="1"
            role="tablist"
            aria-label="收藏夹视图切换"
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 0.35,
              p: '3px',
              borderRadius: 999,
              bgcolor: 'var(--hc-surface-soft)',
            }}
          >
            {LAYOUT_OPTIONS.map(option => {
              const active = layout === option.id
              return (
                <Box
                  key={option.id}
                  data-index-layout-option={option.id}
                  role="tab"
                  aria-selected={active}
                  tabIndex={0}
                  onClick={() => onLayoutChange(option.id)}
                  onKeyDown={e => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      onLayoutChange(option.id)
                    }
                  }}
                  sx={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 0.5,
                    px: 1.35,
                    py: 0.55,
                    borderRadius: 999,
                    fontSize: 12,
                    fontWeight: active ? 800 : 600,
                    lineHeight: 1.2,
                    cursor: 'pointer',
                    userSelect: 'none',
                    color: active ? 'var(--hc-text)' : 'var(--hc-text-muted)',
                    bgcolor: active ? 'var(--hc-surface)' : 'transparent',
                    boxShadow: active ? '0 4px 12px var(--hc-shadow)' : 'none',
                    transition:
                      'background-color 180ms cubic-bezier(0.32, 0.72, 0, 1), color 160ms ease, box-shadow 200ms ease',
                    '&:hover': { color: 'var(--hc-text)' },
                  }}
                >
                  {option.icon}
                  {option.label}
                </Box>
              )
            })}
          </Box>

          {currentFolderId !== 'root' ? (
            <Button variant="text" color="error" onClick={onDeleteCurrentFolder} sx={{ ...softDangerButtonSx, whiteSpace: 'nowrap' }}>
              删除当前收藏夹实体
            </Button>
          ) : null}

          <Button variant="text" startIcon={<AddRoundedIcon />} onClick={e => onOpenAddExistingMenu(e.currentTarget)} sx={{ ...softButtonSx, whiteSpace: 'nowrap' }}>
            添加已有
          </Button>

          <Button
            variant="contained"
            disableElevation
            startIcon={<CreateNewFolderRoundedIcon />}
            onClick={e => onOpenCreateNewMenu(e.currentTarget)}
            sx={{
              borderRadius: 999,
              whiteSpace: 'nowrap',
              fontWeight: 800,
              bgcolor: 'var(--hc-primary)',
              color: 'var(--hc-surface)',
              '&:hover': { bgcolor: 'var(--hc-primary)', opacity: 0.92 },
            }}
          >
            创建新的
          </Button>
        </Box>
      </Box>
    </Box>
  )
}
