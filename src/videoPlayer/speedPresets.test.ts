// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { sanitizeAppSettingsForSave } from '../appSettingsModel'
import { buildVideoPlayer } from './index'
import {
  DEFAULT_VIDEO_SPEED_PRESETS,
  MAX_VIDEO_SPEED_RATE,
  MIN_VIDEO_SPEED_RATE,
  applySpeedPresetSelection,
  createSpeedPresetPlaybackState,
  createVideoSpeedPreset,
  findMatchingSpeedPreset,
  normalizeVideoSpeedPresets,
  removeVideoSpeedPreset,
  syncSpeedPresetAfterManualRate,
  syncSpeedPresetAfterPresetsChanged,
  updateVideoSpeedPresetRate,
  updateVideoSpeedPresetShortcut,
  type VideoSpeedPresetV1,
} from './speedPresets'
import {
  bindVideoSpeedPresetsWriter,
  getVideoSpeedPresets,
  resetVideoSpeedPresetsStoreForTest,
  saveVideoSpeedPresets,
} from './speedPresetsStore'

afterEach(() => {
  document.body.innerHTML = ''
  resetVideoSpeedPresetsStoreForTest()
  vi.restoreAllMocks()
})

function mockPlaybackRate(video: HTMLVideoElement, initialRate = 1) {
  let rate = initialRate
  let paused = false
  let duration = 120
  let currentTime = 10

  Object.defineProperty(video, 'duration', { configurable: true, get: () => duration })
  Object.defineProperty(video, 'currentTime', {
    configurable: true,
    get: () => currentTime,
    set: v => {
      currentTime = Number(v)
    },
  })
  Object.defineProperty(video, 'paused', { configurable: true, get: () => paused })
  Object.defineProperty(video, 'playbackRate', {
    configurable: true,
    get: () => rate,
    set: v => {
      rate = Number(v)
      video.dispatchEvent(new Event('ratechange'))
    },
  })
  video.play = vi.fn(async () => {
    paused = false
    video.dispatchEvent(new Event('play'))
  })
  video.pause = vi.fn(() => {
    paused = true
    video.dispatchEvent(new Event('pause'))
  })
  return {
    getRate: () => rate,
    setRateRaw: (r: number) => {
      rate = r
      video.dispatchEvent(new Event('ratechange'))
    },
    setDuration: (d: number) => {
      duration = d
    },
  }
}

describe('视频倍速预设领域模型与往返切换状态机', () => {
  it('旧版设置缺省时自动补齐默认预设（默认不预绑任何快捷键），显式空数组原样保留，归一化满足幂等与边界收敛', () => {
    const legacy = sanitizeAppSettingsForSave({ version: 1 })
    expect(legacy.videoSpeedPresets).toEqual(DEFAULT_VIDEO_SPEED_PRESETS)
    expect(legacy.videoSpeedPresets?.map(item => item.rate)).toEqual([1.5, 2, 3])
    expect(legacy.videoSpeedPresets?.every(item => item.shortcut === '')).toBe(true)

    const cleared = sanitizeAppSettingsForSave({ version: 1, videoSpeedPresets: [] })
    expect(cleared.videoSpeedPresets).toEqual([])

    const dirty = normalizeVideoSpeedPresets([
      { id: 'a', rate: 0.05, shortcut: ' z ' },
      { id: 'b', rate: 12.345, shortcut: 'Shift+Q' },
      { id: 'c', rate: 1.756, shortcut: 'Z' }, // 与 a 冲突，后项快捷键自动清空去重
      { id: 'a', rate: 2, shortcut: 'X' }, // 重复 id 自动分配新 id
    ])
    expect(dirty).toHaveLength(4)
    expect(dirty[0].rate).toBe(MIN_VIDEO_SPEED_RATE)
    expect(dirty[0].shortcut).toBe('Z')
    expect(dirty[1].rate).toBe(MAX_VIDEO_SPEED_RATE)
    expect(dirty[1].shortcut).toBe('Shift+Q')
    expect(dirty[2].rate).toBe(1.76)
    expect(dirty[2].shortcut).toBe('')
    expect(dirty[3].id).not.toBe('a')
    expect(normalizeVideoSpeedPresets(dirty)).toEqual(dirty)
  })

  it('往返切换状态机：首次切入记住原速，跨预设切换保留最初原速，再按当前预设还原原速', () => {
    const p15: VideoSpeedPresetV1 = { id: 'p15', rate: 1.5, shortcut: 'Z' }
    const p20: VideoSpeedPresetV1 = { id: 'p20', rate: 2, shortcut: 'X' }
    const p30: VideoSpeedPresetV1 = { id: 'p30', rate: 3, shortcut: 'C' }

    // 1) 原速 1x -> 切入 1.5x
    let state = createSpeedPresetPlaybackState()
    const r1 = applySpeedPresetSelection(state, 1, p15)
    expect(r1.action).toBe('activated')
    expect(r1.nextRate).toBe(1.5)
    expect(r1.state).toEqual({ activePresetId: 'p15', returnRate: 1 })
    state = r1.state

    // 2) 1.5x 生效中 -> 直接按 2x 预设，切到 2x 且仍记住最初原速 1x
    const r2 = applySpeedPresetSelection(state, 1.5, p20)
    expect(r2.action).toBe('switched')
    expect(r2.nextRate).toBe(2)
    expect(r2.state).toEqual({ activePresetId: 'p20', returnRate: 1 })
    state = r2.state

    // 3) 2x 生效中 -> 直接按 3x 预设，切到 3x 且仍记住最初原速 1x
    const r3 = applySpeedPresetSelection(state, 2, p30)
    expect(r3.action).toBe('switched')
    expect(r3.nextRate).toBe(3)
    expect(r3.state).toEqual({ activePresetId: 'p30', returnRate: 1 })
    state = r3.state

    // 4) 3x 已生效 -> 再按一次 3x 预设快捷键，直接还原为最初原速 1x
    const r4 = applySpeedPresetSelection(state, 3, p30)
    expect(r4.action).toBe('restored')
    expect(r4.nextRate).toBe(1)
    expect(r4.state).toEqual({ activePresetId: null, returnRate: null })
  })

  it('非 1x 基准倍速切入多个预设后再按当前预设，准确还原为切入前的基准倍速；手动已是目标倍速则回落 1x', () => {
    const p15: VideoSpeedPresetV1 = { id: 'p15', rate: 1.5, shortcut: 'Z' }
    const p20: VideoSpeedPresetV1 = { id: 'p20', rate: 2, shortcut: 'X' }

    const s1 = applySpeedPresetSelection(createSpeedPresetPlaybackState(), 1.25, p20)
    expect(s1.nextRate).toBe(2)
    expect(s1.state.returnRate).toBe(1.25)

    const s2 = applySpeedPresetSelection(s1.state, 2, p15)
    expect(s2.nextRate).toBe(1.5)
    expect(s2.state.returnRate).toBe(1.25)

    const s3 = applySpeedPresetSelection(s2.state, 1.5, p15)
    expect(s3.action).toBe('restored')
    expect(s3.nextRate).toBe(1.25)

    // 未在预设中但当前恰好已是 2x：再按 2x 预设优雅回到 1x，不变成无响应死键
    const sAlready = applySpeedPresetSelection(createSpeedPresetPlaybackState(), 2, p20)
    expect(sAlready.action).toBe('restored')
    expect(sAlready.nextRate).toBe(1)

    // 手动选速与删除生效预设都能安全清理状态
    expect(syncSpeedPresetAfterManualRate(s1.state)).toEqual({ activePresetId: null, returnRate: null })
    expect(syncSpeedPresetAfterPresetsChanged(s1.state, [p15])).toEqual({ activePresetId: null, returnRate: null })
  })

  it('支持增删改预设及快捷键自动去重，并正确匹配键盘事件', () => {
    let list = normalizeVideoSpeedPresets(undefined)
    list = updateVideoSpeedPresetShortcut(list, list[0].id, 'z')
    expect(list[0].shortcut).toBe('Z')

    const added = createVideoSpeedPreset(list)
    list = [...list, added]
    list = updateVideoSpeedPresetRate(list, added.id, 2.25)
    // 把 Z 改绑给新预设：原 1.5x 上的 Z 自动清空避免冲突
    list = updateVideoSpeedPresetShortcut(list, added.id, 'z')
    expect(list.find(p => p.id === added.id)).toMatchObject({ rate: 2.25, shortcut: 'Z' })
    expect(list[0].shortcut).toBe('')

    const matched = findMatchingSpeedPreset(list, {
      key: 'z',
      ctrlKey: false,
      altKey: false,
      shiftKey: false,
      metaKey: false,
      repeat: false,
      isComposing: false,
    })
    expect(matched?.id).toBe(added.id)

    list = removeVideoSpeedPreset(list, added.id)
    expect(list.some(p => p.id === added.id)).toBe(false)
  })
})

describe('播放器 DOM 快捷键与倍速预设管理浮层集成', () => {
  it('默认预设不预绑快捷键；用户自主绑定后在 1x -> 1.5x -> 2x -> 1x 间流畅往返，且不劫持输入框打字', () => {
    const wrap = buildVideoPlayer('blob:speed-preset-demo', '倍速预设演示', 760)
    document.body.appendChild(wrap)
    const video = wrap.querySelector('video')!
    const mock = mockPlaybackRate(video, 1)
    const root = wrap.querySelector<HTMLElement>('.hc-vp-root')!
    const speedTrigger = root.querySelector<HTMLButtonElement>('[data-vp-act="speed-menu"]')!

    // 默认预设无快捷键：按 Z/X/C 均不应误触发倍速切换，且浮层胶囊不渲染空键帽
    root.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', bubbles: true }))
    root.dispatchEvent(new KeyboardEvent('keydown', { key: 'x', bubbles: true }))
    root.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true }))
    expect(mock.getRate()).toBe(1)
    expect(root.querySelectorAll('.hc-vp-keycap')).toHaveLength(0)

    // 用户自行绑定 Z=1.5x、X=2x 后往返切换立即生效
    saveVideoSpeedPresets([
      { id: 'preset-1_5x', rate: 1.5, shortcut: 'Z' },
      { id: 'preset-2x', rate: 2, shortcut: 'X' },
      { id: 'preset-3x', rate: 3, shortcut: '' },
    ])
    expect(root.querySelectorAll('.hc-vp-keycap')).toHaveLength(2)

    root.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', bubbles: true }))
    expect(mock.getRate()).toBe(1.5)
    expect(speedTrigger.textContent?.trim()).toBe('1.5x')

    root.dispatchEvent(new KeyboardEvent('keydown', { key: 'x', bubbles: true }))
    expect(mock.getRate()).toBe(2)
    expect(speedTrigger.textContent?.trim()).toBe('2x')

    // 再次按下当前生效预设 X -> 直接切回原本的 1x
    root.dispatchEvent(new KeyboardEvent('keydown', { key: 'x', bubbles: true }))
    expect(mock.getRate()).toBe(1)
    expect(speedTrigger.textContent?.trim()).toBe('1x')

    // 控制层已隐藏时，通过倍速预设快捷键切入/切换/还原原速均不主动唤醒视频 UI
    root.dispatchEvent(new Event('pointerleave'))
    expect(root.getAttribute('data-idle')).toBe('1')
    root.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', bubbles: true }))
    expect(mock.getRate()).toBe(1.5)
    expect(root.getAttribute('data-idle')).toBe('1')
    root.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', bubbles: true }))
    expect(mock.getRate()).toBe(1)
    expect(root.getAttribute('data-idle')).toBe('1')

    // 外部输入框内按 Z 绝不触发倍速切换
    const input = document.createElement('input')
    document.body.appendChild(input)
    input.focus()
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', bubbles: true }))
    expect(mock.getRate()).toBe(1)
  })

  it('在倍速浮层内联管理预设（新增、改倍速、录制 Shift+Q 快捷键）后实时生效并持久化', () => {
    const persisted: VideoSpeedPresetV1[][] = []
    bindVideoSpeedPresetsWriter(next => persisted.push(next))

    const wrap = buildVideoPlayer('blob:speed-preset-editor', '预设编辑演示', 760)
    document.body.appendChild(wrap)
    const video = wrap.querySelector('video')!
    const mock = mockPlaybackRate(video, 1)
    const root = wrap.querySelector<HTMLElement>('.hc-vp-root')!

    // 打开倍速浮层 -> 进入「管理」视图
    root.querySelector<HTMLButtonElement>('[data-vp-act="speed-menu"]')!.click()
    root.querySelector<HTMLButtonElement>('[data-vp-speed-manage]')!.click()

    // 新增一条预设并修改倍速为 2.25、录制快捷键 Shift+Q
    const beforeCount = getVideoSpeedPresets().length
    root.querySelector<HTMLButtonElement>('[data-vp-preset-add]')!.click()
    expect(getVideoSpeedPresets().length).toBe(beforeCount + 1)
    const created = getVideoSpeedPresets()[getVideoSpeedPresets().length - 1]

    const rateInput = root.querySelector<HTMLInputElement>(`[data-vp-preset-rate="${created.id}"]`)!
    rateInput.value = '2.25'
    rateInput.dispatchEvent(new Event('change', { bubbles: true }))

    const recordBtn = root.querySelector<HTMLButtonElement>(`[data-vp-preset-record="${created.id}"]`)!
    recordBtn.click()
    recordBtn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Q', shiftKey: true, bubbles: true }))

    expect(persisted.length).toBeGreaterThan(0)
    expect(getVideoSpeedPresets().find(p => p.id === created.id)).toMatchObject({
      rate: 2.25,
      shortcut: 'Shift+Q',
    })

    // 退出管理并关闭浮层，按 Shift+Q 立即跳 2.25x，再按一次还原 1x
    root.querySelector<HTMLButtonElement>('[data-vp-speed-manage-back]')!.click()
    root.querySelector<HTMLButtonElement>('[data-vp-act="speed-menu"]')!.click()

    root.dispatchEvent(new KeyboardEvent('keydown', { key: 'Q', shiftKey: true, bubbles: true }))
    expect(mock.getRate()).toBe(2.25)
    root.dispatchEvent(new KeyboardEvent('keydown', { key: 'Q', shiftKey: true, bubbles: true }))
    expect(mock.getRate()).toBe(1)

    // 外部（例如设置页）更新 store，已挂载播放器立刻同步响应新快捷键
    saveVideoSpeedPresets([{ id: 'custom-1', rate: 1.75, shortcut: 'Alt+S' }])
    root.dispatchEvent(new KeyboardEvent('keydown', { key: 's', altKey: true, bubbles: true }))
    expect(mock.getRate()).toBe(1.75)
  })
})
