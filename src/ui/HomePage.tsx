import * as React from 'react'
import { Box, Typography } from '@mui/material'
import AddRoundedIcon from '@mui/icons-material/AddRounded'
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded'
import AttachFileRoundedIcon from '@mui/icons-material/AttachFileRounded'
import SearchRoundedIcon from '@mui/icons-material/SearchRounded'
import StarBorderRoundedIcon from '@mui/icons-material/StarBorderRounded'
import type { NoteMeta } from '../core'
import { useColorPreset } from './colorPresetContext'
import { HomeKineticMosaic } from './HomeKineticMosaic'
import {
  MOSAIC_SHAPE_PATHS,
  buildHoldMorphTimeline,
  buildLoopValues,
  formatHomeCalendarDate,
  formatRecentNoteDate,
  selectVisibleRecentNotes,
  type MosaicShapeId,
} from './homeMosaicModel'
import { unstyledButtonSurfaceSx } from './pluginUiStyles'
import { usePrefersReducedMotion } from './usePrefersReducedMotion'
import type { HyperCortexToneId } from './uiTones'

type HomePageStats = {
  noteCount: number
  assetCount: number
  openTabCount: number
  workspaceCount: number
}

type HomePageProps = {
  stats: HomePageStats
  recentNotes: NoteMeta[]
  activeWorkspaceTitle?: string
  onCreateNote: () => void
  onOpenIndex: () => void
  onOpenAttachments: () => void
  onOpenAllNotes: () => void
  onOpenSearch: () => void
  onOpenNote: (note: NoteMeta) => void
}

const ENTER_EASE = 'cubic-bezier(0.16, 1, 0.3, 1)'
const HAPTIC_EASE = 'cubic-bezier(0.32, 0.72, 0, 1)'
const TITLE_PARTS: { text: string; weight: number; accent: boolean }[] = [
  { text: 'Hyper', weight: 800, accent: false },
  { text: 'Cortex', weight: 300, accent: true },
]
const GLYPH_SEQUENCE: MosaicShapeId[] = ['circle', 'quarter', 'leaf', 'half']
const GLYPH_TIMELINE = buildHoldMorphTimeline(GLYPH_SEQUENCE.length, 0.55)
const RECENT_CARD_MOTIFS: { tone: HyperCortexToneId; from: MosaicShapeId; to: MosaicShapeId }[] = [
  { tone: 'sage', from: 'circle', to: 'leaf' },
  { tone: 'clay', from: 'quarter', to: 'circle' },
  { tone: 'sky', from: 'half', to: 'square' },
]

function riseSx(delayMs: number) {
  return {
    '@keyframes hcHomeRise': {
      '0%': { opacity: 0, transform: 'translate3d(0, 16px, 0)' },
      '100%': { opacity: 1, transform: 'translate3d(0, 0, 0)' },
    },
    animation: `hcHomeRise 720ms ${ENTER_EASE} both`,
    animationDelay: `${delayMs}ms`,
    '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
  }
}

/** 日期前的呼吸几何字形：在圆、扇、叶、半圆之间循环变形并缓慢自转。 */
function MorphGlyph(): React.ReactNode {
  const reducedMotion = usePrefersReducedMotion()
  const clock = {
    dur: '9s',
    repeatCount: 'indefinite',
    calcMode: 'spline' as const,
    keyTimes: GLYPH_TIMELINE.keyTimes,
    keySplines: GLYPH_TIMELINE.keySplines,
  }
  const pathValues = buildLoopValues(GLYPH_SEQUENCE.map(id => MOSAIC_SHAPE_PATHS[id])).join(';')
  const rotateValues = buildLoopValues([0, 90, 180, 270].map(a => `${a} 50 50`))
  rotateValues[rotateValues.length - 1] = '360 50 50'

  return (
    <Box component="svg" viewBox="0 0 100 100" aria-hidden="true" sx={{ width: 16, height: 16, display: 'block', flexShrink: 0 }}>
      <g>
        {reducedMotion ? null : <animateTransform attributeName="transform" type="rotate" values={rotateValues.join(';')} {...clock} />}
        <path d={MOSAIC_SHAPE_PATHS.circle} fill="var(--hc-primary)">
          {reducedMotion ? null : <animate attributeName="d" values={pathValues} {...clock} />}
        </path>
      </g>
    </Box>
  )
}

/** 逐字母错峰升起的标题：按所在左栏内联宽度自适应缩放，始终完整展示不被右侧拼贴遮挡。 */
function KineticTitle(): React.ReactNode {
  let letterIndex = 0
  return (
    <Box
      data-home-title-shell="1"
      sx={{
        mt: 2.5,
        width: '100%',
        minWidth: 0,
        containerType: 'inline-size',
      }}
    >
      <Typography
        component="h1"
        data-home-title="1"
        aria-label="HyperCortex"
        sx={{
          fontSize: 'clamp(0.85rem, 16.2cqi, 4.4rem)',
          lineHeight: 1.04,
          letterSpacing: '-0.045em',
          color: 'var(--hc-text)',
          userSelect: 'none',
          whiteSpace: 'nowrap',
          '@keyframes hcHomeLetter': {
            '0%': { opacity: 0, transform: 'translate3d(0, 0.42em, 0) rotate(6deg)' },
            '100%': { opacity: 1, transform: 'translate3d(0, 0, 0) rotate(0deg)' },
          },
        }}
      >
        {TITLE_PARTS.map(part => (
          <Box
            key={part.text}
            component="span"
            aria-hidden="true"
            sx={{ fontWeight: part.weight, color: part.accent ? 'var(--hc-primary)' : 'inherit' }}
          >
            {Array.from(part.text).map(char => {
              const delay = 80 + letterIndex * 42
              letterIndex += 1
              return (
                <Box
                  key={`${part.text}-${delay}`}
                  component="span"
                  sx={{
                    display: 'inline-block',
                    animation: `hcHomeLetter 760ms ${ENTER_EASE} both`,
                    animationDelay: `${delay}ms`,
                    '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
                  }}
                >
                  {char}
                </Box>
              )
            })}
          </Box>
        ))}
      </Typography>
    </Box>
  )
}

function QuietMetric(props: { value: number; unit: string; delayMs: number }): React.ReactNode {
  return (
    <Box sx={{ display: 'inline-flex', alignItems: 'baseline', gap: 0.75, ...riseSx(props.delayMs) }}>
      <Typography
        component="span"
        sx={{
          fontSize: 'clamp(22px, 3cqi, 30px)',
          lineHeight: 1,
          fontWeight: 350,
          letterSpacing: '-0.03em',
          color: 'var(--hc-text)',
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        {props.value}
      </Typography>
      <Typography component="span" sx={{ fontSize: 12, fontWeight: 500, color: 'var(--hc-text-subtle)' }}>
        {props.unit}
      </Typography>
    </Box>
  )
}

function QuietTextTrigger(props: { label: string; icon: React.ReactNode; onClick: () => void }): React.ReactNode {
  return (
    <Box
      component="button"
      type="button"
      onClick={props.onClick}
      sx={{
        ...unstyledButtonSurfaceSx,
        display: 'inline-flex',
        alignItems: 'center',
        gap: 0.65,
        height: 38,
        px: 1.5,
        borderRadius: 999,
        bgcolor: 'transparent',
        color: 'var(--hc-text-muted)',
        fontSize: 13,
        fontWeight: 600,
        whiteSpace: 'nowrap',
        cursor: 'pointer',
        transition: `background-color 240ms ${HAPTIC_EASE}, color 240ms ${HAPTIC_EASE}, transform 180ms ${HAPTIC_EASE}`,
        '& .hc-trigger-icon': { display: 'inline-flex', transition: `transform 360ms ${HAPTIC_EASE}` },
        '&:hover': { bgcolor: 'var(--hc-surface-soft)', color: 'var(--hc-text)' },
        '&:hover .hc-trigger-icon': { transform: 'rotate(-12deg) scale(1.12)' },
        '&:active': { transform: 'scale(0.97)' },
        '&:focus-visible': { bgcolor: 'var(--hc-primary-soft)', color: 'var(--hc-primary)' },
      }}
    >
      <Box component="span" className="hc-trigger-icon">
        {props.icon}
      </Box>
      <Box component="span">{props.label}</Box>
    </Box>
  )
}

function PrimaryCreateButton(props: { onClick: () => void }): React.ReactNode {
  return (
    <Box
      component="button"
      type="button"
      onClick={props.onClick}
      sx={{
        ...unstyledButtonSurfaceSx,
        display: 'inline-flex',
        alignItems: 'center',
        gap: 1.5,
        height: 48,
        pl: 2.75,
        pr: 0.9,
        borderRadius: 999,
        bgcolor: 'var(--hc-text)',
        color: 'var(--hc-surface)',
        fontSize: 14,
        fontWeight: 700,
        letterSpacing: '0.02em',
        whiteSpace: 'nowrap',
        cursor: 'pointer',
        boxShadow: '0 14px 32px var(--hc-shadow-strong)',
        transition: `transform 280ms ${HAPTIC_EASE}, box-shadow 280ms ${HAPTIC_EASE}`,
        '& .hc-create-orb': {
          width: 32,
          height: 32,
          borderRadius: 999,
          bgcolor: 'var(--hc-primary)',
          color: 'var(--hc-surface)',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          transition: `transform 460ms ${HAPTIC_EASE}`,
        },
        '&:hover': { transform: 'translate3d(0, -2px, 0)', boxShadow: '0 20px 42px var(--hc-shadow-strong)' },
        '&:hover .hc-create-orb': { transform: 'rotate(90deg) scale(1.08)' },
        '&:active': { transform: 'scale(0.97)' },
        '&:focus-visible': { outline: '2px solid var(--hc-primary)', outlineOffset: 3 },
      }}
    >
      <Box component="span">新建笔记</Box>
      <Box component="span" className="hc-create-orb">
        <AddRoundedIcon sx={{ fontSize: 18 }} />
      </Box>
    </Box>
  )
}

function RecentNoteCard(props: {
  note: NoteMeta
  index: number
  nowMs: number
  onOpen: (note: NoteMeta) => void
}): React.ReactNode {
  const { note, index, nowMs, onOpen } = props
  const motif = RECENT_CARD_MOTIFS[index % RECENT_CARD_MOTIFS.length]

  return (
    <Box
      component="button"
      type="button"
      data-home-recent-note={note.id}
      onClick={() => onOpen(note)}
      sx={{
        ...unstyledButtonSurfaceSx,
        width: '100%',
        minWidth: 0,
        textAlign: 'left',
        p: 1.5,
        pr: 2,
        borderRadius: '20px',
        bgcolor: 'var(--hc-surface)',
        boxShadow: '0 6px 20px var(--hc-shadow)',
        cursor: 'pointer',
        display: 'grid',
        gridTemplateColumns: '48px minmax(0, 1fr) 18px',
        alignItems: 'center',
        gap: 1.5,
        ...riseSx(520 + index * 90),
        transition: `transform 300ms ${HAPTIC_EASE}, box-shadow 300ms ${HAPTIC_EASE}`,
        '& .hc-recent-shape': {
          d: `path("${MOSAIC_SHAPE_PATHS[motif.from]}")`,
          transformOrigin: '50px 50px',
          transition: `d 620ms ${HAPTIC_EASE}, transform 620ms ${HAPTIC_EASE}`,
        },
        '& .hc-recent-arrow': {
          opacity: 0,
          transform: 'translate3d(-6px, 0, 0)',
          transition: `opacity 260ms ${HAPTIC_EASE}, transform 320ms ${HAPTIC_EASE}`,
        },
        '&:hover': { transform: 'translate3d(0, -3px, 0)', boxShadow: '0 16px 36px var(--hc-shadow-strong)' },
        '&:hover .hc-recent-shape': { d: `path("${MOSAIC_SHAPE_PATHS[motif.to]}")`, transform: 'rotate(90deg)' },
        '&:hover .hc-recent-arrow': { opacity: 1, transform: 'translate3d(0, 0, 0)' },
        '&:active': { transform: 'scale(0.985)' },
        '&:focus-visible': { bgcolor: 'var(--hc-primary-soft)' },
      }}
    >
      <Box
        sx={{
          width: 48,
          height: 48,
          borderRadius: '14px',
          bgcolor: `var(--hc-tone-${motif.tone}-bg)`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Box component="svg" viewBox="0 0 100 100" aria-hidden="true" sx={{ width: 28, height: 28, display: 'block' }}>
          <path className="hc-recent-shape" d={MOSAIC_SHAPE_PATHS[motif.from]} fill={`var(--hc-tone-${motif.tone}-fg)`} />
        </Box>
      </Box>

      <Box sx={{ minWidth: 0 }}>
        <Typography noWrap sx={{ fontSize: 14, fontWeight: 700, lineHeight: 1.35, color: 'var(--hc-text)' }}>
          {note.title || '未命名'}
        </Typography>
        <Typography noWrap sx={{ mt: 0.25, fontSize: 12, lineHeight: 1.45, color: 'var(--hc-text-subtle)' }}>
          {note.description || formatRecentNoteDate(note.updatedAtMs, nowMs)}
        </Typography>
      </Box>

      <ArrowForwardRoundedIcon className="hc-recent-arrow" sx={{ fontSize: 18, color: 'var(--hc-text-muted)' }} />
    </Box>
  )
}

export function HomePage(props: HomePageProps): React.ReactNode {
  const {
    stats,
    recentNotes,
    activeWorkspaceTitle,
    onCreateNote,
    onOpenIndex,
    onOpenAttachments,
    onOpenAllNotes,
    onOpenSearch,
    onOpenNote,
  } = props
  const preset = useColorPreset()
  const now = new Date()
  const nowMs = now.getTime()
  const visibleRecent = selectVisibleRecentNotes(recentNotes, 3)

  return (
    <Box
      component="main"
      data-home-page="1"
      data-color-preset={preset.id}
      sx={{
        position: 'relative',
        flex: '1 1 auto',
        width: '100%',
        minHeight: '100%',
        display: 'flex',
        flexDirection: 'column',
        overflowX: 'hidden',
        containerType: 'inline-size',
        containerName: 'hc-home',
      }}
    >
      <Box
        sx={{
          width: '100%',
          maxWidth: 1100,
          mx: 'auto',
          my: 'auto',
          px: 'clamp(16px, 4cqi, 36px)',
          py: 'clamp(20px, 3.5cqi, 32px)',
          display: 'flex',
          flexDirection: 'column',
          gap: 'clamp(24px, 4.5cqi, 48px)',
        }}
      >
        <Box
          data-home-hero="1"
          sx={{
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1.08fr) minmax(0, 0.88fr)',
            gap: 'clamp(20px, 5cqi, 56px)',
            alignItems: 'center',
            '@container hc-home (max-width: 559px)': {
              gridTemplateColumns: '1fr',
              gap: '28px',
            },
          }}
        >
          <Box sx={{ width: '100%', minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
            <Box
              sx={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 1.25,
                color: 'var(--hc-text-subtle)',
                fontSize: 12.5,
                fontWeight: 550,
                letterSpacing: '0.04em',
                fontVariantNumeric: 'tabular-nums',
                ...riseSx(0),
              }}
            >
              <MorphGlyph />
              <Box component="span">{formatHomeCalendarDate(now)}</Box>
              {activeWorkspaceTitle ? (
                <Box component="span" sx={{ color: 'var(--hc-text-muted)' }}>
                  {activeWorkspaceTitle}
                </Box>
              ) : null}
            </Box>

            <KineticTitle />

            <Box sx={{ mt: 'clamp(20px, 3.5cqi, 36px)', display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 'clamp(20px, 3cqi, 32px)', rowGap: 1.5 }}>
              <QuietMetric value={stats.noteCount} unit="篇笔记" delayMs={420} />
              <QuietMetric value={stats.assetCount} unit="份附件" delayMs={480} />
              <QuietMetric value={stats.workspaceCount} unit="个工作区" delayMs={540} />
            </Box>

            <Box sx={{ mt: 'clamp(20px, 3.5cqi, 36px)', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1.25, ...riseSx(600) }}>
              <PrimaryCreateButton onClick={onCreateNote} />
              <QuietTextTrigger label="快速搜索" icon={<SearchRoundedIcon sx={{ fontSize: 16 }} />} onClick={onOpenSearch} />
              <QuietTextTrigger label="收藏夹" icon={<StarBorderRoundedIcon sx={{ fontSize: 16 }} />} onClick={onOpenIndex} />
              <QuietTextTrigger label="附件" icon={<AttachFileRoundedIcon sx={{ fontSize: 16 }} />} onClick={onOpenAttachments} />
            </Box>
          </Box>

          <Box
            sx={{
              minWidth: 0,
              width: '100%',
              maxWidth: 420,
              justifySelf: 'end',
              '@container hc-home (max-width: 559px)': {
                justifySelf: 'center',
                maxWidth: 340,
              },
            }}
          >
            <HomeKineticMosaic noteCount={stats.noteCount} assetCount={stats.assetCount} />
          </Box>
        </Box>

        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', px: 0.5, ...riseSx(480) }}>
            <Typography sx={{ fontSize: 13, fontWeight: 700, color: 'var(--hc-text-muted)' }}>最近更新</Typography>
            <Box
              component="button"
              type="button"
              onClick={onOpenAllNotes}
              sx={{
                ...unstyledButtonSurfaceSx,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 0.5,
                px: 1,
                py: 0.5,
                borderRadius: 999,
                color: 'var(--hc-text-muted)',
                fontSize: 12.5,
                fontWeight: 600,
                cursor: 'pointer',
                transition: `color 220ms ${HAPTIC_EASE}, background-color 220ms ${HAPTIC_EASE}`,
                '& .hc-all-arrow': { transition: `transform 260ms ${HAPTIC_EASE}` },
                '&:hover': { color: 'var(--hc-text)', bgcolor: 'var(--hc-surface-soft)' },
                '&:hover .hc-all-arrow': { transform: 'translate3d(3px, 0, 0)' },
              }}
            >
              <Box component="span">全部笔记</Box>
              <ArrowForwardRoundedIcon className="hc-all-arrow" sx={{ fontSize: 14 }} />
            </Box>
          </Box>

          {visibleRecent.length > 0 ? (
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: `repeat(${visibleRecent.length}, minmax(0, 1fr))`,
                gap: 1.5,
                '@container hc-home (max-width: 760px)': {
                  gridTemplateColumns: `repeat(${Math.min(visibleRecent.length, 2)}, minmax(0, 1fr))`,
                },
                '@container hc-home (max-width: 480px)': {
                  gridTemplateColumns: '1fr',
                },
              }}
            >
              {visibleRecent.map((note, index) => (
                <RecentNoteCard key={note.id} note={note} index={index} nowMs={nowMs} onOpen={onOpenNote} />
              ))}
            </Box>
          ) : (
            <Box sx={{ px: 2.25, py: 2, borderRadius: '20px', bgcolor: 'var(--hc-surface)', boxShadow: '0 6px 20px var(--hc-shadow)', ...riseSx(520) }}>
              <Typography sx={{ fontSize: 13, color: 'var(--hc-text-muted)' }}>还没有笔记，新建一篇开始吧。</Typography>
            </Box>
          )}
        </Box>
      </Box>
    </Box>
  )
}

export type { HomePageStats }
