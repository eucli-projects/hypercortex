import * as React from 'react'
import { Box } from '@mui/material'
import type { HyperCortexColorPresetColors } from './colorPresetTypes'
import { useColorPreset } from './colorPresetContext'
import {
  MOSAIC_SHAPE_PATHS,
  buildHoldMorphTimeline,
  buildKineticMosaic,
  buildLoopValues,
  type MosaicBgRole,
  type MosaicCell,
  type MosaicFillRole,
} from './homeMosaicModel'
import { usePrefersReducedMotion } from './usePrefersReducedMotion'

const TIMELINE = buildHoldMorphTimeline()

export function resolveMosaicColor(
  role: MosaicBgRole | MosaicFillRole,
  colors: HyperCortexColorPresetColors,
): string {
  switch (role) {
    case 'surface':
      return colors.surface
    case 'surfaceSoft':
      return colors.surfaceSoft
    case 'primary':
      return colors.primary
    case 'ink':
      return colors.text
    case 'sageBg':
      return colors.tones.sage.bg
    case 'skyBg':
      return colors.tones.sky.bg
    case 'clayBg':
      return colors.tones.clay.bg
    case 'butterBg':
      return colors.tones.butter.bg
    case 'lavenderBg':
      return colors.tones.lavender.bg
    case 'sageFg':
      return colors.tones.sage.fg
    case 'skyFg':
      return colors.tones.sky.fg
    case 'clayFg':
      return colors.tones.clay.fg
    case 'butterFg':
      return colors.tones.butter.fg
    case 'lavenderFg':
      return colors.tones.lavender.fg
  }
}

/** SMIL 原生动画的共享节拍：同一单元格内的形状、颜色、底色与旋转严格同步。 */
function cellClock(cell: MosaicCell, durationSec: number) {
  return {
    dur: `${durationSec}s`,
    begin: `${cell.beginSec}s`,
    repeatCount: 'indefinite',
    calcMode: 'spline' as const,
    keyTimes: TIMELINE.keyTimes,
    keySplines: TIMELINE.keySplines,
  }
}

function MosaicTile(props: {
  cell: MosaicCell
  cellSize: number
  durationSec: number
  colors: HyperCortexColorPresetColors
  animated: boolean
}): React.ReactNode {
  const { cell, cellSize, durationSec, colors, animated } = props
  const first = cell.steps[0]
  const clock = cellClock(cell, durationSec)
  const pathValues = buildLoopValues(cell.steps.map(step => MOSAIC_SHAPE_PATHS[step.shape])).join(';')
  const fillValues = buildLoopValues(cell.steps.map(step => resolveMosaicColor(step.fill, colors))).join(';')
  const bgValues = buildLoopValues(cell.steps.map(step => resolveMosaicColor(step.bg, colors))).join(';')
  const rotateValues = cell.rotations
    .flatMap((angle, index) => (index < cell.rotations.length - 1 ? [angle, angle] : [angle]))
    .map(angle => `${angle} 50 50`)
    .join(';')

  return (
    <g transform={`translate(${cell.column * cellSize} ${cell.row * cellSize})`} data-mosaic-cell={cell.id}>
      <rect width={cellSize} height={cellSize} fill={resolveMosaicColor(first.bg, colors)} shapeRendering="crispEdges">
        {animated ? <animate attributeName="fill" values={bgValues} {...clock} /> : null}
      </rect>
      <g transform={animated ? undefined : `rotate(${cell.rotations[0]} 50 50)`}>
        {animated ? <animateTransform attributeName="transform" type="rotate" values={rotateValues} {...clock} /> : null}
        <path d={MOSAIC_SHAPE_PATHS[first.shape]} fill={resolveMosaicColor(first.fill, colors)}>
          {animated ? <animate attributeName="d" values={pathValues} {...clock} /> : null}
          {animated ? <animate attributeName="fill" values={fillValues} {...clock} /> : null}
        </path>
      </g>
    </g>
  )
}

/**
 * 主页右侧动态几何拼贴：
 * - 4×4 纯色方格，每格一枚几何形在圆、方、扇、叶、半圆、圆点之间缓入缓出地变形、旋转与换色；
 * - 变形沿对角线错峰，形成从左上扫向右下的涟漪节奏；全部颜色取自当前颜色预设，无任何渐变；
 * - 拼贴随知识库规模确定性生成，系统开启「减少动态效果」时整体静止为首帧。
 */
export function HomeKineticMosaic(props: { noteCount: number; assetCount: number }): React.ReactNode {
  const { noteCount, assetCount } = props
  const preset = useColorPreset()
  const reducedMotion = usePrefersReducedMotion()
  const layout = React.useMemo(() => buildKineticMosaic({ noteCount, assetCount }), [assetCount, noteCount])
  const width = layout.columns * layout.cellSize
  const height = layout.rows * layout.cellSize

  return (
    <Box
      data-home-kinetic-mosaic="1"
      data-color-preset={preset.id}
      data-animated={reducedMotion ? '0' : '1'}
      sx={{
        p: '10px',
        borderRadius: '30px',
        bgcolor: 'var(--hc-surface-soft)',
        boxShadow: '0 24px 60px var(--hc-shadow)',
        '@keyframes hcMosaicEnter': {
          '0%': { opacity: 0, transform: 'translate3d(0, 18px, 0) scale(0.97)' },
          '100%': { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' },
        },
        animation: 'hcMosaicEnter 900ms cubic-bezier(0.16, 1, 0.3, 1) 120ms both',
        transition: 'transform 520ms cubic-bezier(0.32, 0.72, 0, 1), box-shadow 520ms cubic-bezier(0.32, 0.72, 0, 1)',
        '&:hover': {
          transform: 'translate3d(0, -3px, 0)',
          boxShadow: '0 32px 72px var(--hc-shadow-strong)',
        },
        '@media (prefers-reduced-motion: reduce)': { animation: 'none', transition: 'none' },
      }}
    >
      <Box sx={{ overflow: 'hidden', borderRadius: '20px', bgcolor: 'var(--hc-surface)', lineHeight: 0 }}>
        <Box
          key={`${preset.id}-${reducedMotion ? 'still' : 'live'}`}
          component="svg"
          viewBox={`0 0 ${width} ${height}`}
          aria-hidden="true"
          sx={{ display: 'block', width: '100%', height: 'auto', aspectRatio: `${layout.columns} / ${layout.rows}` }}
        >
          {layout.cells.map(cell => (
            <MosaicTile
              key={cell.id}
              cell={cell}
              cellSize={layout.cellSize}
              durationSec={layout.durationSec}
              colors={preset.colors}
              animated={!reducedMotion}
            />
          ))}
        </Box>
      </Box>
    </Box>
  )
}
