import * as React from 'react'
import CheckRoundedIcon from '@mui/icons-material/CheckRounded'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded'
import FileUploadRoundedIcon from '@mui/icons-material/FileUploadRounded'
import { Box, Button, IconButton, Popover, Tooltip, Typography } from '@mui/material'

import type { HyperCortexColorPreset } from '../../ui/colorPresetTypes'
import { useCustomMindmapSkins } from './customMindmapSkinsContext'
import { MindmapSkinImportDialog } from './MindmapSkinImportDialog'
import { MindmapSkinMiniDiagram } from './MindmapSkinMiniDiagram'
import type { CustomMindmapSkinRecordV1 } from './mindmapSkinImport'
import {
  MINDMAP_SKIN_CATALOG,
  getMindmapSkinPreview,
  resolveMindmapSkin,
  type MindmapSkinCategory,
} from './mindmapSkins'
import { buildMindmapSurfacePalette, hexToRgba } from './mindmapTheme'

type SkinFilterKey = 'all' | 'custom' | MindmapSkinCategory

export type MindmapSkinPickerProps = {
  anchorEl: HTMLElement | null
  activeTheme: string
  rainbowLines: boolean
  colorPreset: HyperCortexColorPreset
  onSelectTheme: (theme: string) => void
  onClose: () => void
}

/** 思维导图外观皮肤可视化画廊弹层：支持内置 18 套与自定义导入皮肤分类筛选、实景微缩预览、导入与删除。 */
export function MindmapSkinPicker(props: MindmapSkinPickerProps): React.ReactNode {
  const { anchorEl, activeTheme, rainbowLines, colorPreset, onSelectTheme, onClose } = props
  const { records: customRecords, customSkins, upsertSkin, deleteSkin } = useCustomMindmapSkins()
  const [filter, setFilter] = React.useState<SkinFilterKey>('all')
  const [importOpen, setImportOpen] = React.useState(false)
  const open = Boolean(anchorEl)

  const allSkins = React.useMemo(
    () => [...MINDMAP_SKIN_CATALOG, ...customSkins],
    [customSkins],
  )
  const activeSkin = resolveMindmapSkin(activeTheme, customSkins)
  const palette = buildMindmapSurfacePalette(activeSkin.id, colorPreset, customSkins)

  const effectiveFilter: SkinFilterKey = filter === 'custom' && customSkins.length === 0 ? 'all' : filter

  const filterTabs = React.useMemo(() => {
    const base: Array<{ key: SkinFilterKey; label: string }> = [
      { key: 'all', label: '全部' },
      { key: 'adaptive', label: '随预设' },
      { key: 'light', label: '浅色质感' },
      { key: 'dark', label: '深色氛围' },
    ]
    if (customSkins.length > 0) {
      base.push({ key: 'custom', label: '自定义' })
    }
    return base
  }, [customSkins.length])

  const filteredSkins = React.useMemo(() => {
    if (effectiveFilter === 'all') return allSkins
    if (effectiveFilter === 'custom') return customSkins
    return allSkins.filter(skin => skin.category === effectiveFilter)
  }, [allSkins, customSkins, effectiveFilter])

  const countOf = React.useCallback(
    (key: SkinFilterKey) => {
      if (key === 'all') return allSkins.length
      if (key === 'custom') return customSkins.length
      return allSkins.filter(skin => skin.category === key).length
    },
    [allSkins, customSkins.length],
  )

  const handleImportSuccess = React.useCallback(
    (record: CustomMindmapSkinRecordV1) => {
      upsertSkin(record)
      onSelectTheme(record.id)
      setImportOpen(false)
    },
    [onSelectTheme, upsertSkin],
  )

  const handleDeleteCustom = React.useCallback(
    (event: React.MouseEvent, skinId: string) => {
      event.stopPropagation()
      deleteSkin(skinId)
      if (activeSkin.id === skinId) {
        onSelectTheme('default')
      }
    },
    [activeSkin.id, deleteSkin, onSelectTheme],
  )

  return (
    <>
      <Popover
        open={open}
        anchorEl={anchorEl}
        onClose={onClose}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{
          paper: {
            'data-mindmap-skin-picker': '1',
            sx: {
              mt: 1,
              width: 504,
              maxWidth: 'calc(100vw - 24px)',
              borderRadius: 3,
              bgcolor: palette.toolbarBg,
              color: palette.titleColor,
              boxShadow: palette.dark
                ? '0 18px 46px rgba(0, 0, 0, 0.52), 0 0 0 1px rgba(255, 255, 255, 0.08)'
                : `0 18px 42px ${palette.headerShadow}, 0 0 0 1px ${hexToRgba(palette.titleColor, 0.07)}`,
              backdropFilter: 'blur(14px)',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
            },
          } as Record<string, unknown>,
        }}
      >
        <Box
          sx={{
            px: 2,
            pt: 1.5,
            pb: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 1,
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}>
            <Typography sx={{ fontSize: 14, fontWeight: 800, color: palette.titleColor, letterSpacing: '0.01em' }}>
              导图外观皮肤
            </Typography>
            <Box
              component="span"
              sx={{
                px: 1,
                py: 0.25,
                borderRadius: 999,
                fontSize: 11,
                fontWeight: 700,
                bgcolor: palette.activeBg,
                color: palette.activeColor,
                whiteSpace: 'nowrap',
              }}
            >
              {activeSkin.label}
            </Box>
          </Box>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flex: '0 0 auto' }}>
            <Button
              size="small"
              variant="text"
              data-mindmap-skin-open-import="1"
              startIcon={<FileUploadRoundedIcon sx={{ fontSize: 15 }} />}
              onClick={() => {
                onClose()
                setImportOpen(true)
              }}
              sx={{
                textTransform: 'none',
                fontSize: 11.5,
                fontWeight: 700,
                px: 1,
                py: 0.35,
                minHeight: 26,
                borderRadius: 999,
                bgcolor: palette.chipBg,
                color: palette.titleColor,
                '&:hover': { bgcolor: palette.activeBg, color: palette.activeColor },
              }}
            >
              导入 JSON
            </Button>
            <IconButton
              size="small"
              aria-label="关闭皮肤面板"
              onClick={onClose}
              sx={{
                color: palette.iconColor,
                p: 0.4,
                '&:hover': { bgcolor: palette.iconHoverBg, color: palette.iconHoverColor },
              }}
            >
              <CloseRoundedIcon sx={{ fontSize: 16 }} />
            </IconButton>
          </Box>
        </Box>

        <Box sx={{ px: 2, pb: 1.25, display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
          {filterTabs.map(tab => {
            const selected = effectiveFilter === tab.key
            return (
              <Box
                key={tab.key}
                component="button"
                type="button"
                data-mindmap-skin-filter={tab.key}
                aria-pressed={selected}
                onClick={() => setFilter(tab.key)}
                sx={{
                  appearance: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  px: 1.15,
                  py: 0.45,
                  borderRadius: 999,
                  fontSize: 11.5,
                  fontWeight: selected ? 700 : 600,
                  fontFamily: 'inherit',
                  bgcolor: selected ? palette.activeBg : palette.chipBg,
                  color: selected ? palette.activeColor : palette.chipColor,
                  transition: 'background-color 140ms ease, color 140ms ease',
                  '&:hover': {
                    bgcolor: selected ? palette.activeHoverBg : palette.titleHoverBg,
                    color: selected ? palette.activeHoverColor : palette.titleColor,
                  },
                }}
              >
                {tab.label} ({countOf(tab.key)})
              </Box>
            )
          })}
        </Box>

        <Box
          sx={{
            px: 2,
            pb: 2,
            maxHeight: 'min(440px, calc(100vh - 180px))',
            overflowY: 'auto',
            display: 'grid',
            gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
            gap: 1.1,
          }}
        >
          {filteredSkins.map(skin => {
            const isActive = skin.id === activeSkin.id
            const preview = getMindmapSkinPreview(skin, colorPreset)
            return (
              <Box key={skin.id} sx={{ position: 'relative' }}>
                <Box
                  component="button"
                  type="button"
                  data-mindmap-skin-card={skin.id}
                  aria-pressed={isActive}
                  onClick={() => onSelectTheme(skin.id)}
                  sx={{
                    width: '100%',
                    position: 'relative',
                    appearance: 'none',
                    border: 'none',
                    padding: '6px',
                    borderRadius: 2.25,
                    textAlign: 'left',
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                    bgcolor: isActive ? palette.activeBg : palette.chipBg,
                    boxShadow: isActive
                      ? `0 0 0 2px ${palette.activeColor}`
                      : `0 0 0 1px ${hexToRgba(palette.titleColor, palette.dark ? 0.08 : 0.06)}`,
                    transition: 'transform 140ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 140ms ease, background-color 140ms ease',
                    '&:hover': {
                      transform: 'translateY(-1px)',
                      boxShadow: isActive
                        ? `0 0 0 2px ${palette.activeColor}`
                        : `0 4px 14px ${hexToRgba('#000000', palette.dark ? 0.32 : 0.1)}, 0 0 0 1px ${hexToRgba(palette.activeColor, 0.45)}`,
                    },
                    '&:active': {
                      transform: 'scale(0.985)',
                    },
                  }}
                >
                  <Box
                    sx={{
                      position: 'relative',
                      borderRadius: 1.5,
                      overflow: 'hidden',
                      boxShadow: `inset 0 0 0 1px ${hexToRgba(skin.dark ? '#ffffff' : '#000000', 0.08)}`,
                    }}
                  >
                    <MindmapSkinMiniDiagram skin={skin} preview={preview} rainbowLines={rainbowLines} />
                    {isActive ? (
                      <Box
                        sx={{
                          position: 'absolute',
                          top: 5,
                          right: 5,
                          width: 18,
                          height: 18,
                          borderRadius: '50%',
                          bgcolor: palette.activeColor,
                          color: skin.dark && palette.dark ? '#111111' : '#ffffff',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          boxShadow: '0 2px 6px rgba(0, 0, 0, 0.25)',
                        }}
                      >
                        <CheckRoundedIcon sx={{ fontSize: 12 }} />
                      </Box>
                    ) : null}
                  </Box>
                  <Box sx={{ mt: 0.75, px: 0.25, pr: skin.isCustom ? 2.5 : 0.25 }}>
                    <Typography
                      noWrap
                      sx={{
                        fontSize: 12.5,
                        fontWeight: isActive ? 800 : 700,
                        lineHeight: 1.25,
                        color: isActive ? palette.activeColor : palette.titleColor,
                      }}
                    >
                      {skin.label}
                    </Typography>
                    <Typography
                      noWrap
                      sx={{
                        mt: 0.2,
                        fontSize: 10.5,
                        lineHeight: 1.3,
                        color: palette.toolbarTextColor,
                        opacity: 0.86,
                      }}
                    >
                      {skin.tagline}
                    </Typography>
                  </Box>
                </Box>
                {skin.isCustom ? (
                  <Tooltip title={`删除自定义皮肤「${skin.label}」`}>
                    <IconButton
                      size="small"
                      aria-label={`删除自定义皮肤 ${skin.label}`}
                      data-mindmap-skin-delete={skin.id}
                      onClick={e => handleDeleteCustom(e, skin.id)}
                      sx={{
                        position: 'absolute',
                        right: 6,
                        bottom: 8,
                        p: 0.3,
                        color: palette.iconColor,
                        '&:hover': { bgcolor: palette.titleHoverBg, color: palette.dark ? '#fca5a5' : '#b91c1c' },
                      }}
                    >
                      <DeleteOutlineRoundedIcon sx={{ fontSize: 14 }} />
                    </IconButton>
                  </Tooltip>
                ) : null}
              </Box>
            )
          })}
        </Box>
      </Popover>

      {importOpen ? (
        <MindmapSkinImportDialog
          open={importOpen}
          activeTheme={activeSkin.id}
          colorPreset={colorPreset}
          existingSkins={customRecords}
          onImport={handleImportSuccess}
          onClose={() => setImportOpen(false)}
        />
      ) : null}
    </>
  )
}
