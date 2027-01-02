import * as React from 'react'
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import CompareArrowsRoundedIcon from '@mui/icons-material/CompareArrowsRounded'
import RadioButtonUncheckedRoundedIcon from '@mui/icons-material/RadioButtonUncheckedRounded'
import { Box, Button, Dialog, IconButton, Typography } from '@mui/material'

import { getFaceViewPlugin } from '../../facePlugins'
import { TextDiffView } from '../../facePlugins/diff/TextDiffView'

export type NoteConflictChoice = 'mine' | 'external'

export type NoteConflictDialogProps = {
  open: boolean
  noteTitle: string
  faceLabel: string
  /** 当前冲突面类型（如 markdown / html / list / mindmap），用于解析对应面插件的 DiffView。 */
  faceKind?: string
  mine: string
  base: string
  external: string
  busy: boolean
  onAccept: (choice: NoteConflictChoice) => void
  onClose: () => void
}

const CONFLICT_DIALOG_HEIGHT = 'min(86vh, 840px)'

type ConflictSideCardProps = {
  side: NoteConflictChoice
  title: string
  subtitle: string
  selected: boolean
  isCanvasDiff: boolean
  onSelect: () => void
  children: React.ReactNode
}

function ConflictSideCard({
  side,
  title,
  subtitle,
  selected,
  isCanvasDiff,
  onSelect,
  children,
}: ConflictSideCardProps) {
  return (
    <Box
      component="section"
      data-conflict-pane={side}
      data-conflict-selected={selected ? '1' : '0'}
      sx={{
        minWidth: 0,
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        borderRadius: '20px',
        bgcolor: 'var(--hc-surface)',
        boxShadow: selected
          ? '0 0 0 2.5px var(--hc-primary), 0 14px 36px var(--hc-shadow)'
          : '0 8px 24px var(--hc-shadow)',
        overflow: 'hidden',
        transition: 'box-shadow 180ms cubic-bezier(0.32, 0.72, 0, 1)',
      }}
    >
      <Box
        data-conflict-select={side}
        role="radio"
        aria-checked={selected}
        tabIndex={0}
        onClick={onSelect}
        onKeyDown={event => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            onSelect()
          }
        }}
        sx={{
          flexShrink: 0,
          px: 2.25,
          py: 1.6,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1.5,
          cursor: 'pointer',
          bgcolor: selected
            ? 'color-mix(in srgb, var(--hc-primary-soft) 44%, var(--hc-surface))'
            : 'var(--hc-surface)',
          transition: 'background-color 180ms ease',
          '&:hover': {
            bgcolor: selected
              ? 'color-mix(in srgb, var(--hc-primary-soft) 56%, var(--hc-surface))'
              : 'var(--hc-surface-soft)',
          },
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.1, minWidth: 0 }}>
          {selected ? (
            <CheckCircleRoundedIcon sx={{ fontSize: 20, color: 'var(--hc-primary)', flexShrink: 0 }} />
          ) : (
            <RadioButtonUncheckedRoundedIcon sx={{ fontSize: 20, color: 'var(--hc-text-subtle)', flexShrink: 0 }} />
          )}
          <Box sx={{ minWidth: 0 }}>
            <Typography
              sx={{
                fontSize: 15,
                lineHeight: 1.25,
                fontWeight: 900,
                color: selected ? 'var(--hc-text)' : 'var(--hc-text-muted)',
              }}
            >
              {title}
            </Typography>
            <Typography sx={{ mt: 0.25, fontSize: 11.5, color: 'var(--hc-text-subtle)' }}>
              {subtitle}
            </Typography>
          </Box>
        </Box>

        <Box
          component="span"
          sx={{
            flexShrink: 0,
            px: 1.2,
            py: 0.35,
            borderRadius: 999,
            fontSize: 11.5,
            fontWeight: 800,
            bgcolor: selected ? 'var(--hc-primary-soft)' : 'var(--hc-surface-soft)',
            color: selected ? 'var(--hc-primary)' : 'var(--hc-text-muted)',
          }}
        >
          {selected ? '将保留此份' : '点击选用'}
        </Box>
      </Box>

      <Box
        sx={{
          flex: 1,
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
          overflowY: isCanvasDiff ? 'hidden' : 'auto',
          overscrollBehavior: 'contain',
          px: 2,
          pb: 2,
          pt: 0.75,
        }}
      >
        {children}
      </Box>
    </Box>
  )
}

function NoteConflictDialogBody({
  noteTitle,
  faceLabel,
  faceKind,
  mine,
  base,
  external,
  busy,
  onAccept,
  onClose,
}: Omit<NoteConflictDialogProps, 'open'>) {
  const [choice, setChoice] = React.useState<NoteConflictChoice>('mine')
  const facePlugin = faceKind ? getFaceViewPlugin(faceKind) : null
  const FaceDiffView = facePlugin?.DiffView ?? TextDiffView
  const isCanvasDiff = facePlugin?.diffLayout === 'canvas'

  return (
    <>
      {/* 唯一顶栏：标题、目标面徽章、方案切换与接受/关闭动作；无底部动作栏，释放完整双栏比对视野 */}
      <Box
        sx={{
          flexShrink: 0,
          px: 3,
          pt: 2.25,
          pb: 1.75,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 2,
          flexWrap: 'wrap',
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, minWidth: 0 }}>
          <Box
            sx={{
              width: 36,
              height: 36,
              borderRadius: '12px',
              bgcolor: 'var(--hc-primary-soft)',
              color: 'var(--hc-primary)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <CompareArrowsRoundedIcon fontSize="small" />
          </Box>
          <Box sx={{ minWidth: 0 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
              <Typography
                sx={{
                  fontSize: 19,
                  lineHeight: 1.2,
                  fontWeight: 900,
                  letterSpacing: '-0.02em',
                  color: 'var(--hc-text)',
                }}
              >
                外部修改冲突
              </Typography>
              <Box
                component="span"
                sx={{
                  px: 1.1,
                  py: 0.25,
                  borderRadius: 999,
                  bgcolor: 'var(--hc-surface-soft)',
                  color: 'var(--hc-text-muted)',
                  fontSize: 12,
                  fontWeight: 700,
                  maxWidth: 360,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {noteTitle || '未命名笔记'} · {faceLabel}
              </Box>
            </Box>
            <Typography sx={{ mt: 0.35, fontSize: 12, color: 'var(--hc-text-subtle)' }}>
              左右两侧均对照修改前原文展示差异；点选任一侧卡片标题后点击「接受」落盘
            </Typography>
          </Box>
        </Box>

        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.1, flexShrink: 0 }}>
          <Box
            role="radiogroup"
            aria-label="选择保留方案"
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 0.35,
              p: '3px',
              borderRadius: 999,
              bgcolor: 'var(--hc-surface-soft)',
            }}
          >
            {(
              [
                { id: 'mine', label: '保留我的修改' },
                { id: 'external', label: '采用外部修改' },
              ] as const
            ).map(opt => {
              const active = choice === opt.id
              return (
                <Box
                  key={opt.id}
                  role="radio"
                  aria-checked={active}
                  tabIndex={0}
                  onClick={() => setChoice(opt.id)}
                  onKeyDown={event => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      setChoice(opt.id)
                    }
                  }}
                  sx={{
                    px: 1.5,
                    py: 0.55,
                    borderRadius: 999,
                    fontSize: 12.5,
                    fontWeight: active ? 800 : 600,
                    cursor: 'pointer',
                    color: active ? 'var(--hc-text)' : 'var(--hc-text-muted)',
                    bgcolor: active ? 'var(--hc-surface)' : 'transparent',
                    boxShadow: active ? '0 4px 12px var(--hc-shadow)' : 'none',
                    transition:
                      'background-color 180ms cubic-bezier(0.32, 0.72, 0, 1), color 160ms ease, box-shadow 200ms ease',
                    '&:hover': { color: 'var(--hc-text)' },
                  }}
                >
                  {opt.label}
                </Box>
              )
            })}
          </Box>

          <Button
            data-conflict-accept-btn="1"
            variant="contained"
            disableElevation
            size="small"
            onClick={() => onAccept(choice)}
            disabled={busy}
            sx={{
              borderRadius: 999,
              px: 2.5,
              py: 0.75,
              fontSize: 13,
              fontWeight: 800,
              textTransform: 'none',
              bgcolor: 'var(--hc-primary)',
              color: 'var(--hc-surface)',
              transition: 'transform 150ms cubic-bezier(0.32, 0.72, 0, 1), opacity 150ms ease',
              '&:hover': { bgcolor: 'var(--hc-primary)', opacity: 0.92 },
              '&:active': { transform: 'scale(0.96)' },
              '&.Mui-disabled': {
                bgcolor: 'var(--hc-surface-muted)',
                color: 'var(--hc-text-subtle)',
              },
            }}
          >
            接受
          </Button>

          <IconButton
            size="small"
            aria-label="关闭冲突弹窗"
            onClick={onClose}
            disabled={busy}
            sx={{
              width: 36,
              height: 36,
              bgcolor: 'var(--hc-surface-soft)',
              color: 'var(--hc-text-muted)',
              transition: 'background-color 160ms ease, color 160ms ease, transform 150ms ease',
              '&:hover': { bgcolor: 'var(--hc-surface-muted)', color: 'var(--hc-text)' },
              '&:active': { transform: 'scale(0.94)' },
            }}
          >
            <CloseRoundedIcon fontSize="small" />
          </IconButton>
        </Box>
      </Box>

      {/* 双栏对称 Diff 对比主区：左侧「我的修改（改前 → 我的）」，右侧「外部修改（改前 → 外部）」 */}
      <Box
        sx={{
          flex: 1,
          minHeight: 0,
          px: 2.5,
          pt: 0.5,
          pb: 2.5,
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 1fr) minmax(0, 1fr)' },
          gridTemplateRows: { xs: '1fr 1fr', md: '1fr' },
          gap: 2,
          overflow: 'hidden',
        }}
      >
        <ConflictSideCard
          side="mine"
          title="我的修改"
          subtitle="保留后将以此覆盖外部版本"
          selected={choice === 'mine'}
          isCanvasDiff={isCanvasDiff}
          onSelect={() => setChoice('mine')}
        >
          <FaceDiffView
            beforeContent={base}
            afterContent={mine}
            caption="相较改前原文的本地变更"
            unchangedLabel="与改前原文一致"
            compact={isCanvasDiff}
          />
        </ConflictSideCard>

        <ConflictSideCard
          side="external"
          title="外部修改"
          subtitle="采用后将丢弃本地未保存改动"
          selected={choice === 'external'}
          isCanvasDiff={isCanvasDiff}
          onSelect={() => setChoice('external')}
        >
          <FaceDiffView
            beforeContent={base}
            afterContent={external}
            caption="相较改前原文的外部变更"
            unchangedLabel="与改前原文一致"
            compact={isCanvasDiff}
          />
        </ConflictSideCard>
      </Box>
    </>
  )
}

/**
 * 外部改动冲突解决弹窗（无线条定高双栏 Diff）：
 * - 按当前冲突面类型自动装配对应面插件的 DiffView（文本/HTML 源码 Diff、列表结构 Diff、导图染色 Diff）；
 * - 打开时通过内部主体按条件挂载自然重置默认选中项，无副作用钩子、零底部栏、零硬分割线。
 */
export function NoteConflictDialog(props: NoteConflictDialogProps): React.ReactNode {
  const { open, busy, onClose, ...rest } = props
  return (
    <Dialog
      open={open}
      onClose={busy ? undefined : onClose}
      maxWidth={false}
      PaperProps={{
        'data-conflict-dialog': '1',
        sx: {
          width: 'min(1260px, 95vw)',
          maxWidth: 'none',
          height: CONFLICT_DIALOG_HEIGHT,
          maxHeight: '92vh',
          borderRadius: '24px',
          bgcolor: 'var(--hc-app-bg)',
          color: 'var(--hc-text)',
          boxShadow: '0 28px 80px var(--hc-shadow-strong, var(--hc-shadow))',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        },
      }}
    >
      {open ? <NoteConflictDialogBody {...rest} busy={busy} onClose={onClose} /> : null}
    </Dialog>
  )
}
