import { chordFromKeyboardEvent } from '../shortcuts'
import { PLAYBACK_SPEEDS, formatSpeedBadge } from './playerModel'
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
} from './speedPresets'

function escapeHtml(text: string): string {
  return String(text || '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] || ch))
}

export type SpeedPopoverControllerOptions = {
  popoverEl: HTMLElement
  getPresets: () => readonly VideoSpeedPresetV1[]
  savePresets: (next: readonly VideoSpeedPresetV1[]) => void
  getCurrentRate: () => number
  getActivePresetId: () => string | null
  onSelectManualRate: (rate: number) => void
  onSelectPreset: (preset: VideoSpeedPresetV1) => void
  onNotify: (message: string) => void
  onInteract: () => void
}

export type SpeedPopoverController = {
  render: () => void
  isRecording: () => boolean
  resetView: () => void
  dispose: () => void
}

/**
 * 播放器倍速浮层控制器：
 * - 选择态：顶部展示可定制「倍速预设」（含快捷键键帽与激活高亮），下方展示常用倍速网格；
 * - 管理态：直接在浮层内增删预设、修改倍速与录制快捷键，实时同步至全局设置与全部已挂载播放器。
 */
export function createSpeedPopoverController(opts: SpeedPopoverControllerOptions): SpeedPopoverController {
  const { popoverEl } = opts
  let managing = false
  let recordingId: string | null = null

  const renderSelectView = () => {
    const presets = opts.getPresets()
    const currentRate = opts.getCurrentRate()
    const activePresetId = opts.getActivePresetId()

    const presetHtml = presets.length
      ? `<div class="hc-vp-preset-chips">${presets
          .map(preset => {
            const active = activePresetId === preset.id
            const badge = preset.shortcut ? `<kbd class="hc-vp-keycap">${escapeHtml(preset.shortcut)}</kbd>` : ''
            const title = active
              ? '再次按下或点击还原原速'
              : preset.shortcut
                ? `点击或按 ${preset.shortcut} 切入此预设`
                : '点击切入此预设（可在「管理」中绑定快捷键）'
            return `<button type="button" class="hc-vp-preset-chip" data-vp-preset-id="${escapeHtml(preset.id)}" data-active="${active ? '1' : '0'}" title="${escapeHtml(title)}"><span>${formatSpeedBadge(preset.rate)}</span>${badge}</button>`
          })
          .join('')}</div>`
      : '<div class="hc-vp-preset-empty">暂无倍速预设，点右上角「管理」新增</div>'

    const speedChips = PLAYBACK_SPEEDS.map(
      rate =>
        `<button type="button" class="hc-vp-chip" data-vp-rate="${rate}" data-active="${!activePresetId && Math.abs(currentRate - rate) < 0.001 ? '1' : '0'}">${formatSpeedBadge(rate)}</button>`,
    ).join('')

    popoverEl.innerHTML = `
      <div class="hc-vp-popover-head">
        <span class="hc-vp-popover-title">倍速预设 · 再按还原本速</span>
        <button type="button" class="hc-vp-mini-btn" data-vp-speed-manage>管理</button>
      </div>
      ${presetHtml}
      <div class="hc-vp-popover-title">常用倍速</div>
      <div class="hc-vp-speed-grid">${speedChips}</div>
    `
  }

  const renderManageView = () => {
    const presets = opts.getPresets()
    const rowsHtml = presets.length
      ? presets
          .map(preset => {
            const isRec = recordingId === preset.id
            const recLabel = isRec ? '请按键…' : preset.shortcut ? escapeHtml(preset.shortcut) : '设快捷键'
            return `
              <div class="hc-vp-preset-row">
                <label class="hc-vp-rate-box">
                  <input type="number" class="hc-vp-rate-input" data-vp-preset-rate="${escapeHtml(preset.id)}" value="${preset.rate}" min="${MIN_VIDEO_SPEED_RATE}" max="${MAX_VIDEO_SPEED_RATE}" step="0.25" aria-label="预设倍速" />
                  <span class="hc-vp-rate-unit">x</span>
                </label>
                <button type="button" class="hc-vp-record-btn" data-vp-preset-record="${escapeHtml(preset.id)}" data-recording="${isRec ? '1' : '0'}" title="${isRec ? '按下目标快捷键，Esc 取消，Backspace 清空' : '点击录制快捷键'}">${recLabel}</button>
                <button type="button" class="hc-vp-del-btn" data-vp-preset-del="${escapeHtml(preset.id)}" aria-label="删除预设" title="删除预设">×</button>
              </div>
            `
          })
          .join('')
      : '<div class="hc-vp-preset-empty">还没有预设，点下方「+ 新增预设」创建</div>'

    const disableAdd = presets.length >= MAX_VIDEO_SPEED_PRESETS ? 'disabled' : ''
    popoverEl.innerHTML = `
      <div class="hc-vp-popover-head">
        <button type="button" class="hc-vp-mini-btn" data-vp-speed-manage-back>← 返回</button>
        <span class="hc-vp-popover-title">预设与快捷键</span>
        <button type="button" class="hc-vp-mini-btn" data-vp-preset-reset>默认</button>
      </div>
      <div class="hc-vp-preset-list">${rowsHtml}</div>
      <button type="button" class="hc-vp-chip hc-vp-preset-add-btn" data-vp-preset-add ${disableAdd}>+ 新增预设</button>
    `

    if (recordingId) {
      popoverEl.querySelector<HTMLButtonElement>(`[data-vp-preset-record="${CSS.escape(recordingId)}"]`)?.focus()
    }
  }

  const detachRecorder = () => {
    window.removeEventListener('keydown', onRecordKeyDown, true)
  }

  const syncRecordingUi = () => {
    popoverEl.querySelectorAll<HTMLButtonElement>('[data-vp-preset-record]').forEach(btn => {
      const id = btn.getAttribute('data-vp-preset-record') || ''
      const isRec = recordingId === id
      const preset = opts.getPresets().find(item => item.id === id)
      btn.setAttribute('data-recording', isRec ? '1' : '0')
      btn.textContent = isRec ? '请按键…' : preset?.shortcut || '设快捷键'
      btn.title = isRec ? '按下目标快捷键，Esc 取消，Backspace 清空' : '点击录制快捷键'
    })
  }

  const setRecordingId = (nextId: string | null) => {
    recordingId = nextId
    if (recordingId) {
      window.addEventListener('keydown', onRecordKeyDown, true)
    } else {
      detachRecorder()
    }
  }

  const render = () => {
    popoverEl.setAttribute('data-managing', managing ? '1' : '0')
    if (managing) renderManageView()
    else renderSelectView()
  }

  const onClick = (event: MouseEvent) => {
    const target = event.target instanceof Element ? event.target : null
    if (!target) return

    const presetBtn = target.closest<HTMLButtonElement>('[data-vp-preset-id]')
    if (presetBtn) {
      event.stopPropagation()
      opts.onInteract()
      const id = presetBtn.getAttribute('data-vp-preset-id')
      const preset = opts.getPresets().find(item => item.id === id)
      if (preset) opts.onSelectPreset(preset)
      return
    }

    const rateBtn = target.closest<HTMLButtonElement>('[data-vp-rate]')
    if (rateBtn) {
      event.stopPropagation()
      opts.onInteract()
      const rate = Number(rateBtn.getAttribute('data-vp-rate')) || 1
      opts.onSelectManualRate(rate)
      return
    }

    if (target.closest('[data-vp-speed-manage]')) {
      event.stopPropagation()
      opts.onInteract()
      managing = true
      setRecordingId(null)
      render()
      return
    }

    if (target.closest('[data-vp-speed-manage-back]')) {
      event.stopPropagation()
      opts.onInteract()
      managing = false
      setRecordingId(null)
      render()
      return
    }

    if (target.closest('[data-vp-preset-reset]')) {
      event.stopPropagation()
      opts.onInteract()
      setRecordingId(null)
      opts.savePresets(cloneDefaultVideoSpeedPresets())
      opts.onNotify('已恢复默认倍速预设')
      render()
      return
    }

    if (target.closest('[data-vp-preset-add]')) {
      event.stopPropagation()
      opts.onInteract()
      const current = opts.getPresets()
      if (current.length >= MAX_VIDEO_SPEED_PRESETS) return
      const created = createVideoSpeedPreset(current)
      opts.savePresets([...current, created])
      render()
      return
    }

    const delBtn = target.closest<HTMLButtonElement>('[data-vp-preset-del]')
    if (delBtn) {
      event.stopPropagation()
      opts.onInteract()
      const id = delBtn.getAttribute('data-vp-preset-del') || ''
      if (recordingId === id) setRecordingId(null)
      opts.savePresets(removeVideoSpeedPreset(opts.getPresets(), id))
      render()
      return
    }

    const recBtn = target.closest<HTMLButtonElement>('[data-vp-preset-record]')
    if (recBtn) {
      event.stopPropagation()
      opts.onInteract()
      const id = recBtn.getAttribute('data-vp-preset-record') || ''
      setRecordingId(recordingId === id ? null : id)
      syncRecordingUi()
      if (recordingId) recBtn.focus()
      return
    }
  }

  const onChange = (event: Event) => {
    const target = event.target instanceof HTMLInputElement ? event.target : null
    if (!target) return
    const id = target.getAttribute('data-vp-preset-rate')
    if (!id) return
    event.stopPropagation()
    opts.onInteract()
    opts.savePresets(updateVideoSpeedPresetRate(opts.getPresets(), id, target.value))
    render()
  }

  const onRecordKeyDown = (event: KeyboardEvent) => {
    if (!recordingId) return
    event.preventDefault()
    event.stopPropagation()
    opts.onInteract()

    if (event.key === 'Escape') {
      setRecordingId(null)
      syncRecordingUi()
      return
    }

    if (event.key === 'Backspace' || event.key === 'Delete') {
      const id = recordingId
      setRecordingId(null)
      opts.savePresets(updateVideoSpeedPresetShortcut(opts.getPresets(), id, ''))
      opts.onNotify('已清空该预设快捷键')
      render()
      return
    }

    const chord = chordFromKeyboardEvent(event)
    if (!chord) return
    const id = recordingId
    setRecordingId(null)
    opts.savePresets(updateVideoSpeedPresetShortcut(opts.getPresets(), id, chord))
    opts.onNotify(`快捷键已设为 ${chord}`)
    render()
  }

  popoverEl.addEventListener('click', onClick)
  popoverEl.addEventListener('change', onChange)

  render()

  return {
    render,
    isRecording: () => recordingId !== null,
    resetView: () => {
      managing = false
      setRecordingId(null)
      render()
    },
    dispose: () => {
      detachRecorder()
      popoverEl.removeEventListener('click', onClick)
      popoverEl.removeEventListener('change', onChange)
    },
  }
}
