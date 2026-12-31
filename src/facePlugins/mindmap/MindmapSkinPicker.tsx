import * as React from 'react'
import CheckRoundedIcon from '@mui/icons-material/CheckRounded'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import { Box, IconButton, Popover, Typography } from '@mui/material'

import type { HyperCortexColorPreset } from '../../ui/colorPresetTypes'
import {
  MINDMAP_SKIN_CATALOG,
  getMindmapSkinPreview,
  resolveMindmapSkin,
  type MindmapSkinCategory,
  type MindmapSkinDefinition,
  type MindmapSkinPreviewSpec,
} from './mindmapSkins'
import { buildMindmapSurfacePalette, hexToRgba } from './mindmapTheme'

type SkinFilterKey = 'all' | MindmapSkinCategory

const FILTER_TABS: readonly { key: SkinFilterKey; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'adaptive', label: '随预设' },
  { key: 'light', label: '浅色质感' },
  { key: 'dark', label: '深色氛围' },
]

function renderMiniRootShape(preview: MindmapSkinPreviewSpec, gradId: string): React.ReactNode {
  const fill = preview.rootEndFill ? `url(#${gradId})` : preview.rootFill
  const x = 8
  const y = 24
  const w = 32
  const h = 20

  if (preview.rootShape === 'roundedRectangle') {
    return <rect x={x} y={y} width={w} height={h} rx={10} ry={10} fill={fill} />
  }
  if (preview.rootShape === 'octagonalRectangle') {
    const c = 4.5
    const pts = [
      `${x + c},${y}`,
      `${x + w - c},${y}`,
      `${x + w},${y + c}`,
      `${x + w},${y + h - c}`,
      `${x + w - c},${y + h}`,
      `${x + c},${y + h}`,
      `${x},${y + h - c}`,
      `${x},${y + c}`,
    ].join(' ')
    return <polygon points={pts} fill={fill} />
  }
  if (preview.rootShape === 'parallelogram') {
    const s = 5
    const pts = `${x + s},${y} ${x + w},${y} ${x + w - s},${y + h} ${x},${y + h}`
    return <polygon points={pts} fill={fill} />
  }
  if (preview.rootShape === 'ellipse') {
    return <ellipse cx={x + w / 2} cy={y + h / 2} rx={w / 2} ry={h / 2} fill={fill} />
  }
  return <rect x={x} y={y} width={w} height={h} rx={3} ry={3} fill={fill} />
}

function buildConnectorPath(
  style: MindmapSkinPreviewSpec['lineStyle'],
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): string {
  if (style === 'direct') {
    return `M${x1},${y1} L${x2},${y2}`
  }
  if (style === 'curve') {
    const mx = (x1 + x2) / 2
    return `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`
  }
  const mx = (x1 + x2) / 2
  return `M${x1},${y1} L${mx},${y1} L${mx},${y2} L${x2},${y2}`
}

function MindmapSkinMiniDiagram(props: {
  skin: MindmapSkinDefinition
  preview: MindmapSkinPreviewSpec
  rainbowLines: boolean
}): React.ReactNode {
  const { skin, preview, rainbowLines } = props
  const gradId = `hc-skin-grad-${skin.id}`
  const patId = `hc-skin-pat-${skin.id}`
  const dash = preview.lineDashed ? '3,2' : undefined
  const branchTopColor = rainbowLines && preview.rainbowPreview?.[0] ? preview.rainbowPreview[0] : preview.lineColor
  const branchMidColor = rainbowLines && preview.rainbowPreview?.[1] ? preview.rainbowPreview[1] : preview.lineColor
  const branchBotColor = rainbowLines && preview.rainbowPreview?.[2] ? preview.rainbowPreview[2] : preview.lineColor

  return (
    <svg
      viewBox="0 0 132 68"
      width="100%"
      height="68"
      aria-hidden="true"
      style={{ display: 'block', borderRadius: 8 }}
    >
      <defs>
        {preview.rootEndFill ? (
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={preview.rootFill} />
            <stop offset="100%" stopColor={preview.rootEndFill} />
          </linearGradient>
        ) : null}
        {preview.pattern === 'dots' ? (
          <pattern id={patId} width="10" height="10" patternUnits="userSpaceOnUse">
            <circle cx="5" cy="5" r="0.85" fill={preview.patternColor} />
          </pattern>
        ) : null}
        {preview.pattern === 'grid' || preview.pattern === 'notebook' ? (
          <pattern id={patId} width="12" height="12" patternUnits="userSpaceOnUse">
            <path
              d="M 12 0 L 0 0 0 12"
              fill="none"
              stroke={preview.patternColor}
              strokeWidth="0.8"
              strokeDasharray={preview.pattern === 'notebook' ? '1.8,1.8' : undefined}
            />
          </pattern>
        ) : null}
      </defs>

      <rect x="0" y="0" width="132" height="68" fill={preview.bg} />
      {preview.pattern !== 'none' ? <rect x="0" y="0" width="132" height="68" fill={`url(#${patId})`} /> : null}

      {/* 一级到二级连线 */}
      <path d={buildConnectorPath(preview.lineStyle, 40, 34, 58, 17)} fill="none" stroke={branchTopColor} strokeWidth="1.5" strokeDasharray={dash} />
      <path d={buildConnectorPath(preview.lineStyle, 40, 34, 58, 34)} fill="none" stroke={branchMidColor} strokeWidth="1.5" strokeDasharray={dash} />
      <path d={buildConnectorPath(preview.lineStyle, 40, 34, 58, 51)} fill="none" stroke={branchBotColor} strokeWidth="1.5" strokeDasharray={dash} />

      {/* 二级到三级连线 */}
      <path d={buildConnectorPath(preview.lineStyle, 88, 17, 102, 13)} fill="none" stroke={branchTopColor} strokeWidth="1.2" strokeDasharray={dash} />
      <path d={buildConnectorPath(preview.lineStyle, 88, 17, 102, 23)} fill="none" stroke={branchTopColor} strokeWidth="1.2" strokeDasharray={dash} />
      <path d={buildConnectorPath(preview.lineStyle, 88, 51, 102, 51)} fill="none" stroke={branchBotColor} strokeWidth="1.2" strokeDasharray={dash} />

      {/* 根节点 */}
      {renderMiniRootShape(preview, gradId)}
      <rect x="15" y="32.5" width="18" height="3" rx="1.5" fill={preview.rootText} opacity="0.92" />

      {/* 二级节点卡片 */}
      {[11, 28, 45].map((y, idx) => (
        <g key={y}>
          <rect
            x="58"
            y={y}
            width="30"
            height="12"
            rx="3"
            fill={preview.secondFill}
            stroke={preview.secondBorder === 'transparent' ? 'none' : preview.secondBorder}
            strokeWidth={preview.secondBorder === 'transparent' ? 0 : 1}
          />
          <rect x="63" y={y + 4.8} width={idx === 1 ? 18 : 20} height="2.4" rx="1.2" fill={preview.secondText} opacity="0.82" />
        </g>
      ))}

      {/* 三级叶节点（底线风格或微胶囊风格） */}
      {[
        { y: 10, color: branchTopColor, w: 22 },
        { y: 20, color: branchTopColor, w: 18 },
        { y: 48, color: branchBotColor, w: 21 },
      ].map(leaf =>
        preview.nodeUseLineStyle ? (
          <g key={leaf.y}>
            <rect x="103" y={leaf.y} width={leaf.w - 3} height="2.4" rx="1.2" fill={preview.leafText} opacity="0.78" />
            <line x1="102" y1={leaf.y + 4.5} x2={102 + leaf.w} y2={leaf.y + 4.5} stroke={leaf.color} strokeWidth="1.2" />
          </g>
        ) : (
          <g key={leaf.y}>
            {preview.leafFill !== 'transparent' ? (
              <rect x="102" y={leaf.y - 2} width={leaf.w + 2} height="8.5" rx="3" fill={preview.leafFill} />
            ) : null}
            <rect x="105" y={leaf.y + 1} width={leaf.w - 4} height="2.4" rx="1.2" fill={preview.leafText} opacity="0.76" />
          </g>
        ),
      )}
    </svg>
  )
}

export type MindmapSkinPickerProps = {
  anchorEl: HTMLElement | null
  activeTheme: string
  rainbowLines: boolean
  colorPreset: HyperCortexColorPreset
  onSelectTheme: (theme: string) => void
  onClose: () => void
}

/** 思维导图外观皮肤可视化画廊弹层：支持按分类筛选与微缩实景图一触切换。 */
export function MindmapSkinPicker(props: MindmapSkinPickerProps): React.ReactNode {
  const { anchorEl, activeTheme, rainbowLines, colorPreset, onSelectTheme, onClose } = props
  const [filter, setFilter] = React.useState<SkinFilterKey>('all')
  const open = Boolean(anchorEl)
  const activeSkin = resolveMindmapSkin(activeTheme)
  const palette = buildMindmapSurfacePalette(activeSkin.id, colorPreset)

  const filteredSkins = React.useMemo(
    () => (filter === 'all' ? MINDMAP_SKIN_CATALOG : MINDMAP_SKIN_CATALOG.filter(skin => skin.category === filter)),
    [filter],
  )

  const countOf = React.useCallback((key: SkinFilterKey) => {
    if (key === 'all') return MINDMAP_SKIN_CATALOG.length
    return MINDMAP_SKIN_CATALOG.filter(skin => skin.category === key).length
  }, [])

  return (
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
      {/* 头部标题与当前皮肤徽标 */}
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

      {/* 分类筛选胶囊栏 */}
      <Box sx={{ px: 2, pb: 1.25, display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
        {FILTER_TABS.map(tab => {
          const selected = filter === tab.key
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

      {/* 微缩实景皮肤网格 */}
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
            <Box
              key={skin.id}
              component="button"
              type="button"
              data-mindmap-skin-card={skin.id}
              aria-pressed={isActive}
              onClick={() => onSelectTheme(skin.id)}
              sx={{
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
              <Box sx={{ mt: 0.75, px: 0.25 }}>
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
          )
        })}
      </Box>
    </Popover>
  )
}
