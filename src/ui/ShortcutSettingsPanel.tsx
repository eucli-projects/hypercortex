import * as React from 'react'
import { Box, Button, Typography } from '@mui/material'
import {
  listDeclaredFaceShortcutGroups,
  useFaceDeclarations,
  type FacePluginShortcutsMap,
} from '../facePlugins'
import {
  chordFromKeyboardEvent,
  DEFAULT_SHORTCUT_BINDINGS,
  formatChordForDisplay,
  type HyperCortexShortcutBindingsV1,
  type HyperCortexShortcutId,
} from '../shortcuts'
import { settingsSelectableSurfaceSx } from './settingsUiStyles'

type ShortcutKey = Exclude<keyof HyperCortexShortcutBindingsV1, 'version'>

type RecordingTarget =
  | { scope: 'global'; id: HyperCortexShortcutId }
  | { scope: 'face'; kind: string; id: string }

const KEY_BY_ID: Record<HyperCortexShortcutId, ShortcutKey> = {
  newNote: 'newNote',
  saveNote: 'saveNote',
  toggleMode: 'toggleMode',
  toggleQuickSearch: 'toggleQuickSearch',
  toggleSidebar: 'toggleSidebar',
  goBackPage: 'goBackPage',
  goHomePage: 'goHomePage',
  goFavoritesPage: 'goFavoritesPage',
  goAttachmentsPage: 'goAttachmentsPage',
  goAllNotesPage: 'goAllNotesPage',
  goGraphPage: 'goGraphPage',
  goSettingsPage: 'goSettingsPage',
  closeActiveTab: 'closeActiveTab',
  selectPrevTab: 'selectPrevTab',
  selectNextTab: 'selectNextTab',
  cycleFace: 'cycleFace',
  holdPreview: 'holdPreview',
  toggleFavoritesSidebar: 'toggleFavoritesSidebar',
}

function updateBinding(bindings: HyperCortexShortcutBindingsV1, id: HyperCortexShortcutId, nextChord: string): HyperCortexShortcutBindingsV1 {
  const chord = String(nextChord || '').trim()
  const key = KEY_BY_ID[id]
  return { ...bindings, [key]: chord } as HyperCortexShortcutBindingsV1
}

function isSameTarget(a: RecordingTarget | null, b: RecordingTarget): boolean {
  if (!a || a.scope !== b.scope) return false
  if (a.scope === 'global' && b.scope === 'global') return a.id === b.id
  if (a.scope === 'face' && b.scope === 'face') return a.kind === b.kind && a.id === b.id
  return false
}

const MONO_FONT =
  'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace'

type ShortcutRowProps = {
  rowKey: string
  title: string
  value: string
  isRecording: boolean
  onToggleRecording: () => void
  onClear: () => void
  showResetDefault?: boolean
  resetDefaultDisabled?: boolean
  onResetDefault?: () => void
}

function ShortcutRow(p: ShortcutRowProps) {
  return (
    <Box
      data-shortcut-row={p.rowKey}
      sx={{
        display: 'grid',
        gridTemplateColumns: p.showResetDefault ? '160px 1fr auto auto auto' : '160px 1fr auto auto',
        alignItems: 'center',
        gap: 1,
        px: 1,
        py: 0.75,
        borderRadius: 2,
        ...settingsSelectableSurfaceSx(p.isRecording),
      }}
    >
      <Typography sx={{ fontSize: 13, fontWeight: 700, color: 'var(--hc-text)' }}>{p.title}</Typography>
      <Typography
        sx={{
          fontSize: 13,
          color: p.isRecording ? 'var(--hc-primary)' : p.value ? 'var(--hc-text-muted)' : 'var(--hc-text-subtle)',
          fontFamily: MONO_FONT,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
        title={p.value || '未设置'}
      >
        {p.isRecording ? '正在录制…（按 Esc 取消）' : formatChordForDisplay(p.value)}
      </Typography>
      <Button
        size="small"
        variant={p.isRecording ? 'contained' : 'text'}
        onClick={p.onToggleRecording}
      >
        {p.isRecording ? '录制中' : '录制'}
      </Button>
      <Button
        size="small"
        onClick={p.onClear}
        disabled={!p.value}
      >
        清空
      </Button>
      {p.showResetDefault ? (
        <Button
          size="small"
          onClick={p.onResetDefault}
          disabled={p.resetDefaultDisabled}
        >
          恢复默认
        </Button>
      ) : null}
    </Box>
  )
}

export function ShortcutSettingsPanel(props: {
  bindings: HyperCortexShortcutBindingsV1
  onChange: (next: HyperCortexShortcutBindingsV1) => void
  facePluginShortcuts?: FacePluginShortcutsMap
  onFacePluginShortcutChange?: (kind: string, id: string, nextChord: string | undefined) => void
  onRecordingChange?: (active: boolean) => void
}) {
  const { onChange, facePluginShortcuts, onFacePluginShortcutChange, onRecordingChange } = props
  const bindings = props.bindings || DEFAULT_SHORTCUT_BINDINGS
  const faceDeclarations = useFaceDeclarations()
  const faceShortcutGroups = React.useMemo(
    () => listDeclaredFaceShortcutGroups(faceDeclarations, facePluginShortcuts),
    [faceDeclarations, facePluginShortcuts],
  )
  const [recording, setRecording] = React.useState<RecordingTarget | null>(null)

  React.useEffect(() => {
    onRecordingChange?.(!!recording)
    return () => onRecordingChange?.(false)
  }, [onRecordingChange, recording])

  React.useEffect(() => {
    if (!recording) return

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        setRecording(null)
        return
      }
      const chord = chordFromKeyboardEvent(e)
      if (!chord) return
      e.preventDefault()
      e.stopPropagation()
      if (recording.scope === 'global') {
        onChange(updateBinding(bindings, recording.id, chord))
      } else {
        onFacePluginShortcutChange?.(recording.kind, recording.id, chord)
      }
      setRecording(null)
    }

    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [bindings, onChange, onFacePluginShortcutChange, recording])

  const toggleRecording = (target: RecordingTarget) => {
    setRecording(prev => (isSameTarget(prev, target) ? null : target))
  }

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.25 }}>
        <Typography sx={{ fontSize: 18, lineHeight: 1.25, fontWeight: 900, color: 'var(--hc-text)' }}>快捷键</Typography>
        <Typography sx={{ fontSize: 13, lineHeight: 1.6, color: 'var(--hc-text-muted)' }}>
          全局快捷键默认留空（不启用）。点击「录制」后按下组合键即可保存。
        </Typography>

        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.25 }}>
          {(
            [
              { id: 'goBackPage', title: '返回上一个页面' },
              { id: 'goHomePage', title: '切换到主页' },
              { id: 'goFavoritesPage', title: '切换到收藏夹页面' },
              { id: 'goAttachmentsPage', title: '切换到附件页面' },
              { id: 'goAllNotesPage', title: '切换到全部笔记页面' },
              { id: 'goGraphPage', title: '切换到全局关系图页面' },
              { id: 'goSettingsPage', title: '切换到设置页面' },
              { id: 'closeActiveTab', title: '关闭当前标签页' },
              { id: 'selectPrevTab', title: '切换到上一个标签页（向上）' },
              { id: 'selectNextTab', title: '切换到下一个标签页（向下）' },
              { id: 'newNote', title: '新建笔记' },
              { id: 'saveNote', title: '保存笔记' },
              { id: 'toggleQuickSearch', title: '快速搜索（显示/隐藏）' },
              { id: 'toggleMode', title: '切换阅读/编辑' },
              { id: 'cycleFace', title: '切换笔记面（文本/HTML）' },
              { id: 'toggleSidebar', title: '工作区侧边栏展开/收起' },
              { id: 'toggleFavoritesSidebar', title: '收藏夹侧边栏展开/收起' },
              { id: 'holdPreview', title: '按住预览侧边栏条目' },
            ] satisfies { id: HyperCortexShortcutId; title: string }[]
          ).map(row => (
            <ShortcutRow
              key={row.id}
              rowKey={`global:${row.id}`}
              title={row.title}
              value={bindings[KEY_BY_ID[row.id]]}
              isRecording={isSameTarget(recording, { scope: 'global', id: row.id })}
              onToggleRecording={() => toggleRecording({ scope: 'global', id: row.id })}
              onClear={() => onChange(updateBinding(bindings, row.id, ''))}
            />
          ))}
        </Box>
      </Box>

      {faceShortcutGroups.map(group => (
        <Box key={group.kind} sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
          <Typography sx={{ fontSize: 16, lineHeight: 1.3, fontWeight: 900, color: 'var(--hc-text)' }}>
            {`${group.label}面快捷键`}
          </Typography>
          <Typography sx={{ fontSize: 12.5, lineHeight: 1.5, color: 'var(--hc-text-muted)' }}>
            仅在对应笔记面编辑态生效；清空即禁用该动作快捷键，修改后以此处配置为准。
          </Typography>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.25 }}>
            {group.items.map(item => (
              <ShortcutRow
                key={item.id}
                rowKey={`face:${group.kind}:${item.id}`}
                title={item.label}
                value={item.chord}
                isRecording={isSameTarget(recording, { scope: 'face', kind: group.kind, id: item.id })}
                onToggleRecording={() => toggleRecording({ scope: 'face', kind: group.kind, id: item.id })}
                onClear={() => onFacePluginShortcutChange?.(group.kind, item.id, '')}
                showResetDefault={!!item.defaultChord}
                resetDefaultDisabled={!item.customized}
                onResetDefault={() => onFacePluginShortcutChange?.(group.kind, item.id, undefined)}
              />
            ))}
          </Box>
        </Box>
      ))}
    </Box>
  )
}
