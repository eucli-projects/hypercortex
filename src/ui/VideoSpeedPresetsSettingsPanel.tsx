import * as React from 'react'
import { Box, Button, InputBase, Typography } from '@mui/material'
import { chordFromKeyboardEvent, formatChordForDisplay } from '../shortcuts'
import {
  MAX_VIDEO_SPEED_PRESETS,
  MAX_VIDEO_SPEED_RATE,
  MIN_VIDEO_SPEED_RATE,
  cloneDefaultVideoSpeedPresets,
  createVideoSpeedPreset,
  removeVideoSpeedPreset,
  updateVideoSpeedPresetRate,
  updateVideoSpeedPresetShortcut,
  type VideoSpeedPresetV1,
} from '../videoPlayer/speedPresets'
import { settingsSelectableSurfaceSx } from './settingsUiStyles'

const MONO_FONT =
  'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace'

export type VideoSpeedPresetsSettingsPanelProps = {
  presets: readonly VideoSpeedPresetV1[]
  onChange: (next: VideoSpeedPresetV1[]) => void
  onRecordingChange?: (active: boolean) => void
}

/**
 * 视频倍速预设设置面板：
 * - 支持自定义多条倍速预设与专属快捷键（自动去重）；
 * - 零 useEffect 设计：通过录制按钮聚焦态 onKeyDown / onBlur 捕获与释放，严格守住源码治理棘轮。
 */
export function VideoSpeedPresetsSettingsPanel({
  presets,
  onChange,
  onRecordingChange,
}: VideoSpeedPresetsSettingsPanelProps) {
  const [recordingId, setRecordingId] = React.useState<string | null>(null)
  const [draftRates, setDraftRates] = React.useState<Record<string, string>>({})

  const stopRecording = React.useCallback(() => {
    setRecordingId(null)
    onRecordingChange?.(false)
  }, [onRecordingChange])

  const handleToggleRecording = (id: string) => {
    if (recordingId === id) {
      stopRecording()
      return
    }
    setRecordingId(id)
    onRecordingChange?.(true)
  }

  const handleRecordKeyDown = (id: string, e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (recordingId !== id) return
    e.preventDefault()
    e.stopPropagation()

    if (e.key === 'Escape') {
      stopRecording()
      return
    }
    if (e.key === 'Backspace' || e.key === 'Delete') {
      onChange(updateVideoSpeedPresetShortcut(presets, id, ''))
      stopRecording()
      return
    }
    const chord = chordFromKeyboardEvent(e.nativeEvent)
    if (!chord) return
    onChange(updateVideoSpeedPresetShortcut(presets, id, chord))
    stopRecording()
  }

  const commitRate = (id: string, raw: string) => {
    setDraftRates(prev => {
      if (!(id in prev)) return prev
      const next = { ...prev }
      delete next[id]
      return next
    })
    onChange(updateVideoSpeedPresetRate(presets, id, raw))
  }

  const handleAddPreset = () => {
    if (presets.length >= MAX_VIDEO_SPEED_PRESETS) return
    stopRecording()
    onChange([...presets, createVideoSpeedPreset(presets)])
  }

  const handleResetDefaults = () => {
    stopRecording()
    setDraftRates({})
    onChange(cloneDefaultVideoSpeedPresets())
  }

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.25 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, flexWrap: 'wrap' }}>
        <Typography sx={{ fontSize: 16, lineHeight: 1.3, fontWeight: 900, color: 'var(--hc-text)' }}>视频倍速预设</Typography>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
          <Button
            size="small"
            variant="contained"
            disableElevation
            onClick={handleAddPreset}
            disabled={presets.length >= MAX_VIDEO_SPEED_PRESETS}
            sx={{ borderRadius: 999, fontWeight: 700, textTransform: 'none' }}
          >
            新增预设
          </Button>
          <Button
            size="small"
            onClick={handleResetDefaults}
            sx={{ borderRadius: 999, fontWeight: 700, textTransform: 'none' }}
          >
            恢复默认
          </Button>
        </Box>
      </Box>

      <Typography sx={{ fontSize: 12.5, color: 'var(--hc-text-muted)', lineHeight: 1.6 }}>
        为常用视频倍速绑定独立快捷键：按下立即切入该预设；按另一预设快捷键直接切换；再次按下当前生效预设的快捷键，自动切回原本倍速。
      </Typography>

      {presets.length === 0 ? (
        <Box sx={{ py: 2, textAlign: 'center', borderRadius: 2.5, bgcolor: 'var(--hc-surface-soft)' }}>
          <Typography sx={{ fontSize: 13, color: 'var(--hc-text-subtle)' }}>
            当前没有倍速预设，点击右上角「新增预设」即可添加。
          </Typography>
        </Box>
      ) : (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
          {presets.map(preset => {
            const isRec = recordingId === preset.id
            const rateDisplay = preset.id in draftRates ? draftRates[preset.id] : String(preset.rate)
            return (
              <Box
                key={preset.id}
                data-video-speed-preset-row={preset.id}
                sx={{
                  display: 'grid',
                  gridTemplateColumns: '160px 1fr auto auto auto',
                  alignItems: 'center',
                  gap: 1,
                  px: 1,
                  py: 0.75,
                  borderRadius: 2,
                  ...settingsSelectableSurfaceSx(isRec),
                }}
              >
                <Box
                  sx={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 0.5,
                    width: 96,
                    px: 1,
                    py: 0.35,
                    borderRadius: 999,
                    bgcolor: 'var(--hc-surface)',
                  }}
                >
                  <InputBase
                    type="number"
                    value={rateDisplay}
                    onChange={e => setDraftRates(prev => ({ ...prev, [preset.id]: e.target.value }))}
                    onBlur={e => commitRate(preset.id, e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') commitRate(preset.id, (e.target as HTMLInputElement).value)
                    }}
                    inputProps={{
                      min: MIN_VIDEO_SPEED_RATE,
                      max: MAX_VIDEO_SPEED_RATE,
                      step: 0.25,
                      'aria-label': `倍速 ${preset.rate}x`,
                    }}
                    sx={{
                      width: 62,
                      fontSize: 13,
                      fontWeight: 800,
                      fontFamily: MONO_FONT,
                      color: 'var(--hc-text)',
                      '& input': { p: 0, textAlign: 'right' },
                    }}
                  />
                  <Typography sx={{ fontSize: 12.5, fontWeight: 800, color: 'var(--hc-text-muted)' }}>x</Typography>
                </Box>

                <Typography
                  sx={{
                    fontSize: 13,
                    fontFamily: MONO_FONT,
                    color: isRec ? 'var(--hc-primary)' : preset.shortcut ? 'var(--hc-text-muted)' : 'var(--hc-text-subtle)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                  title={preset.shortcut || '未设置'}
                >
                  {isRec ? '请直接按下快捷键…（Esc 取消）' : formatChordForDisplay(preset.shortcut)}
                </Typography>

                <Button
                  size="small"
                  variant={isRec ? 'contained' : 'text'}
                  disableElevation
                  onClick={() => handleToggleRecording(preset.id)}
                  onKeyDown={e => handleRecordKeyDown(preset.id, e)}
                  onBlur={() => {
                    if (isRec) stopRecording()
                  }}
                  sx={{ borderRadius: 999, minWidth: 64, fontWeight: 700 }}
                >
                  {isRec ? '录制中' : '录制'}
                </Button>

                <Button
                  size="small"
                  onClick={() => {
                    if (isRec) stopRecording()
                    onChange(updateVideoSpeedPresetShortcut(presets, preset.id, ''))
                  }}
                  disabled={!preset.shortcut}
                  sx={{ borderRadius: 999 }}
                >
                  清空
                </Button>

                <Button
                  size="small"
                  color="error"
                  onClick={() => {
                    if (isRec) stopRecording()
                    onChange(removeVideoSpeedPreset(presets, preset.id))
                  }}
                  sx={{ borderRadius: 999 }}
                >
                  删除
                </Button>
              </Box>
            )
          })}
        </Box>
      )}
    </Box>
  )
}
