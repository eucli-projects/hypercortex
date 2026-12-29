import * as React from 'react'
import AccountTreeRoundedIcon from '@mui/icons-material/AccountTreeRounded'
import AddCircleOutlineRoundedIcon from '@mui/icons-material/AddCircleOutlineRounded'
import AddRoundedIcon from '@mui/icons-material/AddRounded'
import CenterFocusStrongRoundedIcon from '@mui/icons-material/CenterFocusStrongRounded'
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded'
import FitScreenRoundedIcon from '@mui/icons-material/FitScreenRounded'
import LooksRoundedIcon from '@mui/icons-material/LooksRounded'
import PaletteRoundedIcon from '@mui/icons-material/PaletteRounded'
import RedoRoundedIcon from '@mui/icons-material/RedoRounded'
import RemoveRoundedIcon from '@mui/icons-material/RemoveRounded'
import RestartAltRoundedIcon from '@mui/icons-material/RestartAltRounded'
import UndoRoundedIcon from '@mui/icons-material/UndoRounded'
import { Divider, IconButton, Menu, MenuItem, Tooltip } from '@mui/material'

export type MindmapExportFormat = 'png' | 'svg' | 'xmind'

const LAYOUT_OPTIONS = [
  { value: 'logicalStructure', label: '逻辑结构图' },
  { value: 'mindMap', label: '思维导图' },
  { value: 'organizationStructure', label: '组织结构图' },
  { value: 'timeline', label: '时间轴' },
  { value: 'fishbone', label: '鱼骨图' },
]

const THEME_OPTIONS = [
  { value: 'default', label: '默认' },
  { value: 'dark', label: '暗色' },
]

const EXPORT_OPTIONS: { format: MindmapExportFormat; label: string }[] = [
  { format: 'png', label: '导出 PNG 图片' },
  { format: 'svg', label: '导出 SVG 矢量图' },
  { format: 'xmind', label: '导出 XMind' },
]

function buildToolbarVisualTokens(dark: boolean) {
  return {
    container: dark
      ? {
          background: 'rgba(31, 36, 48, 0.92)',
          border: '1px solid rgba(255, 255, 255, 0.12)',
          boxShadow: '0 2px 10px rgba(0, 0, 0, 0.36)',
        }
      : {
          background: 'rgba(255, 255, 255, 0.92)',
          border: '1px solid rgba(0, 0, 0, 0.06)',
          boxShadow: '0 1px 6px rgba(0, 0, 0, 0.14)',
        },
    textColor: dark ? 'rgba(226, 232, 240, 0.85)' : 'rgba(0, 0, 0, 0.6)',
    dividerColor: dark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(0, 0, 0, 0.12)',
    iconSx: dark
      ? {
          color: 'rgba(226, 232, 240, 0.82)',
          p: 0.5,
          '&:hover': { bgcolor: 'rgba(255, 255, 255, 0.1)', color: '#ffffff' },
          '&.Mui-disabled': { color: 'rgba(226, 232, 240, 0.25)' },
        }
      : {
          color: 'rgba(0, 0, 0, 0.6)',
          p: 0.5,
          '&:hover': { bgcolor: 'rgba(0, 0, 0, 0.06)', color: '#111' },
          '&.Mui-disabled': { color: 'rgba(0, 0, 0, 0.24)' },
        },
    activeIconSx: dark
      ? {
          color: '#a5b4fc',
          bgcolor: 'rgba(99, 102, 241, 0.22)',
          p: 0.5,
          '&:hover': { bgcolor: 'rgba(99, 102, 241, 0.3)', color: '#c7d2fe' },
        }
      : {
          color: '#4f46e5',
          bgcolor: 'rgba(79, 70, 229, 0.1)',
          p: 0.5,
          '&:hover': { bgcolor: 'rgba(79, 70, 229, 0.16)', color: '#4338ca' },
        },
  }
}

/** 画布内悬浮工具条：编辑动作（新增/撤销/重做）+ 视图导航（缩放/适配全图/回中心）+ 布局/主题/彩虹线条/导出。 */
export type MindmapFloatingToolbarProps = {
  scale: number
  onZoomIn: () => void
  onZoomOut: () => void
  onResetZoom: () => void
  onFitView?: () => void
  onCenterRoot?: () => void
  /** 添加子节点（作用于当前选中节点）；缺省不显示该控件（阅读态）。 */
  onAddChild?: () => void
  /** 无选中节点时置灰。 */
  addChildDisabled?: boolean
  onUndo?: () => void
  onRedo?: () => void
  canUndo?: boolean
  canRedo?: boolean
  layout?: string
  theme?: string
  rainbowLines?: boolean
  onSelectLayout?: (layout: string) => void
  onSelectTheme?: (theme: string) => void
  onToggleRainbowLines?: (next: boolean) => void
  onExport?: (format: MindmapExportFormat) => void
}

export function MindmapFloatingToolbar(props: MindmapFloatingToolbarProps): React.ReactNode {
  const {
    scale,
    onZoomIn,
    onZoomOut,
    onResetZoom,
    onFitView,
    onCenterRoot,
    onAddChild,
    addChildDisabled,
    onUndo,
    onRedo,
    canUndo,
    canRedo,
    layout,
    theme,
    rainbowLines,
    onSelectLayout,
    onSelectTheme,
    onToggleRainbowLines,
    onExport,
  } = props
  const [layoutAnchor, setLayoutAnchor] = React.useState<HTMLElement | null>(null)
  const [themeAnchor, setThemeAnchor] = React.useState<HTMLElement | null>(null)
  const [exportAnchor, setExportAnchor] = React.useState<HTMLElement | null>(null)
  const dark = theme === 'dark'
  const tokens = buildToolbarVisualTokens(dark)

  return (
    <div
      data-mindmap-toolbar="1"
      data-theme={dark ? 'dark' : 'default'}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        padding: '2px 6px',
        borderRadius: 999,
        backdropFilter: 'blur(8px)',
        ...tokens.container,
      }}
    >
      {onAddChild ? (
        <>
          <Tooltip title={addChildDisabled ? '先选中一个节点' : '添加子节点'}>
            <span style={{ display: 'inline-flex' }}>
              <IconButton size="small" aria-label="添加子节点" disabled={addChildDisabled} onClick={onAddChild} sx={tokens.iconSx}>
                <AddCircleOutlineRoundedIcon fontSize="small" />
              </IconButton>
            </span>
          </Tooltip>
          {onUndo ? (
            <Tooltip title="撤销">
              <span style={{ display: 'inline-flex' }}>
                <IconButton size="small" aria-label="撤销" disabled={!canUndo} onClick={onUndo} sx={tokens.iconSx}>
                  <UndoRoundedIcon fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
          ) : null}
          {onRedo ? (
            <Tooltip title="重做">
              <span style={{ display: 'inline-flex' }}>
                <IconButton size="small" aria-label="重做" disabled={!canRedo} onClick={onRedo} sx={tokens.iconSx}>
                  <RedoRoundedIcon fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
          ) : null}
          <Divider orientation="vertical" flexItem sx={{ my: 0.75, mx: 0.25, borderColor: tokens.dividerColor }} />
        </>
      ) : null}

      <Tooltip title="缩小">
        <IconButton size="small" aria-label="缩小" onClick={onZoomOut} sx={tokens.iconSx}>
          <RemoveRoundedIcon fontSize="small" />
        </IconButton>
      </Tooltip>
      <span style={{ minWidth: 42, textAlign: 'center', fontSize: 12, fontVariantNumeric: 'tabular-nums', color: tokens.textColor }}>
        {Math.round(scale * 100)}%
      </span>
      <Tooltip title="放大">
        <IconButton size="small" aria-label="放大" onClick={onZoomIn} sx={tokens.iconSx}>
          <AddRoundedIcon fontSize="small" />
        </IconButton>
      </Tooltip>
      <Tooltip title="重置缩放">
        <IconButton size="small" aria-label="重置缩放" onClick={onResetZoom} sx={tokens.iconSx}>
          <RestartAltRoundedIcon fontSize="small" />
        </IconButton>
      </Tooltip>
      {onFitView ? (
        <Tooltip title="适配全图">
          <IconButton size="small" aria-label="适配全图" onClick={onFitView} sx={tokens.iconSx}>
            <FitScreenRoundedIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      ) : null}
      {onCenterRoot ? (
        <Tooltip title="回到中心">
          <IconButton size="small" aria-label="回到中心" onClick={onCenterRoot} sx={tokens.iconSx}>
            <CenterFocusStrongRoundedIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      ) : null}

      {onSelectLayout || onSelectTheme || onToggleRainbowLines || onExport ? (
        <Divider orientation="vertical" flexItem sx={{ my: 0.75, mx: 0.25, borderColor: tokens.dividerColor }} />
      ) : null}

      {onSelectLayout ? (
        <>
          <Tooltip title="布局结构">
            <IconButton size="small" aria-label="布局结构" onClick={event => setLayoutAnchor(event.currentTarget)} sx={tokens.iconSx}>
              <AccountTreeRoundedIcon fontSize="small" />
            </IconButton>
          </Tooltip>
          <Menu anchorEl={layoutAnchor} open={Boolean(layoutAnchor)} onClose={() => setLayoutAnchor(null)}>
            {LAYOUT_OPTIONS.map(option => (
              <MenuItem
                key={option.value}
                selected={option.value === layout}
                onClick={() => {
                  onSelectLayout(option.value)
                  setLayoutAnchor(null)
                }}
                sx={{ fontSize: 13 }}
              >
                {option.label}
              </MenuItem>
            ))}
          </Menu>
        </>
      ) : null}

      {onSelectTheme ? (
        <>
          <Tooltip title="主题">
            <IconButton size="small" aria-label="主题" onClick={event => setThemeAnchor(event.currentTarget)} sx={tokens.iconSx}>
              <PaletteRoundedIcon fontSize="small" />
            </IconButton>
          </Tooltip>
          <Menu anchorEl={themeAnchor} open={Boolean(themeAnchor)} onClose={() => setThemeAnchor(null)}>
            {THEME_OPTIONS.map(option => (
              <MenuItem
                key={option.value}
                selected={option.value === theme}
                onClick={() => {
                  onSelectTheme(option.value)
                  setThemeAnchor(null)
                }}
                sx={{ fontSize: 13 }}
              >
                {option.label}
              </MenuItem>
            ))}
          </Menu>
        </>
      ) : null}

      {onToggleRainbowLines ? (
        <Tooltip title={rainbowLines ? '关闭彩虹线条' : '开启彩虹线条'}>
          <IconButton
            size="small"
            aria-label="彩虹线条"
            aria-pressed={Boolean(rainbowLines)}
            onClick={() => onToggleRainbowLines(!rainbowLines)}
            sx={rainbowLines ? tokens.activeIconSx : tokens.iconSx}
          >
            <LooksRoundedIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      ) : null}

      {onExport ? (
        <>
          <Tooltip title="导出">
            <IconButton size="small" aria-label="导出" onClick={event => setExportAnchor(event.currentTarget)} sx={tokens.iconSx}>
              <DownloadRoundedIcon fontSize="small" />
            </IconButton>
          </Tooltip>
          <Menu anchorEl={exportAnchor} open={Boolean(exportAnchor)} onClose={() => setExportAnchor(null)}>
            {EXPORT_OPTIONS.map(option => (
              <MenuItem
                key={option.format}
                onClick={() => {
                  setExportAnchor(null)
                  onExport(option.format)
                }}
                sx={{ fontSize: 13 }}
              >
                {option.label}
              </MenuItem>
            ))}
          </Menu>
        </>
      ) : null}
    </div>
  )
}
