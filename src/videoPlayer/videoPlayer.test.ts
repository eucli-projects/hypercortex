// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_FRAME_STEP_SEC,
  PLAYBACK_SPEEDS,
  clampSeekTime,
  clearAbLoop,
  createAbLoopState,
  cycleRotationDeg,
  formatMediaTime,
  formatRemainingTime,
  resolvePlayerShortcut,
  setAbLoopPointA,
  setAbLoopPointB,
  shouldWrapAbLoop,
  stepFrameTime,
  toggleAspectFit,
} from './playerModel'
import { MATERIAL_VIDEO_PLAYER_CSS } from './playerStyles'
import { buildVideoPlayer, enhanceVideoElement } from './index'

afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

function mockVideoMedia(video: HTMLVideoElement, opts?: { duration?: number; currentTime?: number; paused?: boolean }) {
  let duration = opts?.duration ?? 120
  let currentTime = opts?.currentTime ?? 20
  let paused = opts?.paused ?? true
  let playbackRate = 1
  let volume = 1
  let muted = false
  let loop = false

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
    get: () => playbackRate,
    set: v => {
      playbackRate = Number(v)
      video.dispatchEvent(new Event('ratechange'))
    },
  })
  Object.defineProperty(video, 'volume', {
    configurable: true,
    get: () => volume,
    set: v => {
      volume = Number(v)
      video.dispatchEvent(new Event('volumechange'))
    },
  })
  Object.defineProperty(video, 'muted', {
    configurable: true,
    get: () => muted,
    set: v => {
      muted = Boolean(v)
      video.dispatchEvent(new Event('volumechange'))
    },
  })
  Object.defineProperty(video, 'loop', {
    configurable: true,
    get: () => loop,
    set: v => {
      loop = Boolean(v)
    },
  })

  const playSpy = vi.fn(async () => {
    paused = false
    video.dispatchEvent(new Event('play'))
  })
  const pauseSpy = vi.fn(() => {
    paused = true
    video.dispatchEvent(new Event('pause'))
  })
  video.play = playSpy
  video.pause = pauseSpy

  return {
    playSpy,
    pauseSpy,
    setDuration: (d: number) => {
      duration = d
    },
    getCurrentTime: () => currentTime,
    setCurrentTimeRaw: (t: number) => {
      currentTime = t
    },
  }
}

describe('playerModel 纯领域逻辑', () => {
  it('正确格式化时间与剩余时间，边界非法值安全归零', () => {
    expect(formatMediaTime(0)).toBe('00:00')
    expect(formatMediaTime(65)).toBe('01:05')
    expect(formatMediaTime(3661)).toBe('1:01:01')
    expect(formatMediaTime(-5)).toBe('00:00')
    expect(formatMediaTime(Number.NaN)).toBe('00:00')
    expect(formatRemainingTime(20, 95)).toBe('-01:15')
    expect(formatRemainingTime(100, 95)).toBe('-00:00')
  })

  it('进度夹取、逐帧步进、旋转循环与画面比例切换正确', () => {
    expect(clampSeekTime(-3, 120)).toBe(0)
    expect(clampSeekTime(150, 120)).toBe(120)
    expect(clampSeekTime(42, 120)).toBe(42)

    expect(stepFrameTime(10, 1, 120)).toBeCloseTo(10 + DEFAULT_FRAME_STEP_SEC, 5)
    expect(stepFrameTime(0.01, -1, 120)).toBe(0)
    expect(stepFrameTime(119.99, 1, 120)).toBe(120)

    expect(cycleRotationDeg(0)).toBe(90)
    expect(cycleRotationDeg(90)).toBe(180)
    expect(cycleRotationDeg(180)).toBe(270)
    expect(cycleRotationDeg(270)).toBe(0)

    expect(toggleAspectFit('contain')).toBe('cover')
    expect(toggleAspectFit('cover')).toBe('contain')
    expect(PLAYBACK_SPEEDS).toContain(1)
    expect(PLAYBACK_SPEEDS).toContain(2)
  })

  it('A-B 区间复读状态机自动校正逆序起止点并在越界时触发回跳', () => {
    let ab = createAbLoopState()
    expect(shouldWrapAbLoop(50, ab)).toBe(false)

    ab = setAbLoopPointA(ab, 30)
    expect(ab).toEqual({ a: 30, b: null })
    expect(shouldWrapAbLoop(50, ab)).toBe(false)

    // 设终点 B=12 < A=30：自动整理为 [12, 30]
    ab = setAbLoopPointB(ab, 12)
    expect(ab).toEqual({ a: 12, b: 30 })
    expect(shouldWrapAbLoop(25, ab)).toBe(false)
    expect(shouldWrapAbLoop(30.05, ab)).toBe(true)

    ab = clearAbLoop()
    expect(ab).toEqual({ a: null, b: null })
  })

  it('快捷键映射完整且在输入控件或带修饰键时自动避让', () => {
    expect(resolvePlayerShortcut({ key: ' ', ctrlKey: false, metaKey: false, altKey: false })).toEqual({ type: 'toggle-play' })
    expect(resolvePlayerShortcut({ key: 'ArrowLeft', ctrlKey: false, metaKey: false, altKey: false })).toEqual({ type: 'seek-delta', delta: -5 })
    expect(resolvePlayerShortcut({ key: 'j', ctrlKey: false, metaKey: false, altKey: false })).toEqual({ type: 'seek-delta', delta: -10 })
    expect(resolvePlayerShortcut({ key: 'l', ctrlKey: false, metaKey: false, altKey: false })).toEqual({ type: 'seek-delta', delta: 10 })
    expect(resolvePlayerShortcut({ key: '.', ctrlKey: false, metaKey: false, altKey: false })).toEqual({ type: 'step-frame', direction: 1 })
    expect(resolvePlayerShortcut({ key: ',', ctrlKey: false, metaKey: false, altKey: false })).toEqual({ type: 'step-frame', direction: -1 })
    expect(resolvePlayerShortcut({ key: 'm', ctrlKey: false, metaKey: false, altKey: false })).toEqual({ type: 'toggle-mute' })
    expect(resolvePlayerShortcut({ key: 'f', ctrlKey: false, metaKey: false, altKey: false })).toEqual({ type: 'toggle-fullscreen' })
    expect(resolvePlayerShortcut({ key: '5', ctrlKey: false, metaKey: false, altKey: false })).toEqual({ type: 'seek-percent', ratio: 0.5 })
    expect(resolvePlayerShortcut({ key: ' ', ctrlKey: true, metaKey: false, altKey: false })).toBeNull()
  })
})

describe('Material 3 Expressive 悬浮岛播放器 DOM 交互与契约', () => {
  it('构建悬浮岛播放器并支持播放形变、快进退、剩余时间切换、倍速浮层、逐帧、A-B复读、旋转与画面比例', () => {
    const wrap = buildVideoPlayer('blob:demo-video', '演示视频', 720)
    document.body.appendChild(wrap)
    const video = wrap.querySelector('video')!
    expect(video).not.toBeNull()
    expect(video.controls).toBe(false)
    expect(wrap.querySelector('select')).toBeNull()

    const mock = mockVideoMedia(video, { duration: 120, currentTime: 20, paused: true })
    video.dispatchEvent(new Event('loadedmetadata'))

    const root = wrap.querySelector<HTMLElement>('.hc-vp-root')!
    expect(root).not.toBeNull()
    expect(root.getAttribute('data-playing')).toBe('0')

    // 播放/暂停主按钮：切换播放态驱动圆↔圆角方 M3 形变
    const playBtn = root.querySelector<HTMLButtonElement>('[data-vp-act="play"]')!
    playBtn.click()
    expect(mock.playSpy).toHaveBeenCalledTimes(1)
    expect(root.getAttribute('data-playing')).toBe('1')
    playBtn.click()
    expect(mock.pauseSpy).toHaveBeenCalledTimes(1)
    expect(root.getAttribute('data-playing')).toBe('0')

    // 快进/快退按钮 ±10s
    root.querySelector<HTMLButtonElement>('[data-vp-act="forward"]')!.click()
    expect(mock.getCurrentTime()).toBe(30)
    root.querySelector<HTMLButtonElement>('[data-vp-act="back"]')!.click()
    expect(mock.getCurrentTime()).toBe(20)

    // 时间读数点击切换已播 / 剩余时间
    const timeBtn = root.querySelector<HTMLButtonElement>('[data-vp-act="toggle-time"]')!
    expect(timeBtn.textContent).toContain('00:20')
    timeBtn.click()
    expect(timeBtn.textContent).toContain('-01:40')

    // 打开倍速灵动弹层并选择 1.5x
    const speedTrigger = root.querySelector<HTMLButtonElement>('[data-vp-act="speed-menu"]')!
    speedTrigger.click()
    const rate15 = root.querySelector<HTMLButtonElement>('[data-vp-rate="1.5"]')!
    rate15.click()
    expect(video.playbackRate).toBe(1.5)
    expect(speedTrigger.textContent?.trim()).toBe('1.5x')

    // 打开工具面板：逐帧微调、A-B 区间复读、循环、旋转、画面铺满
    root.querySelector<HTMLButtonElement>('[data-vp-act="tools-menu"]')!.click()
    root.querySelector<HTMLButtonElement>('[data-vp-act="frame-next"]')!.click()
    expect(mock.getCurrentTime()).toBeCloseTo(20 + DEFAULT_FRAME_STEP_SEC, 4)

    // A-B 复读：设 A=20，跳到 35 设 B=35，然后时间越过 36 触发自动回跳至 A
    mock.setCurrentTimeRaw(20)
    root.querySelector<HTMLButtonElement>('[data-vp-act="ab-a"]')!.click()
    mock.setCurrentTimeRaw(35)
    root.querySelector<HTMLButtonElement>('[data-vp-act="ab-b"]')!.click()
    expect(root.getAttribute('data-ab-active')).toBe('1')
    mock.setCurrentTimeRaw(36)
    video.dispatchEvent(new Event('timeupdate'))
    expect(mock.getCurrentTime()).toBe(20)
    root.querySelector<HTMLButtonElement>('[data-vp-act="ab-clear"]')!.click()
    expect(root.getAttribute('data-ab-active')).toBe('0')

    // 循环播放、旋转与铺满切换
    root.querySelector<HTMLButtonElement>('[data-vp-act="loop"]')!.click()
    expect(video.loop).toBe(true)
    root.querySelector<HTMLButtonElement>('[data-vp-act="rotate"]')!.click()
    expect(root.getAttribute('data-rotation')).toBe('90')
    root.querySelector<HTMLButtonElement>('[data-vp-act="aspect"]')!.click()
    expect(root.getAttribute('data-fit')).toBe('cover')
  })

  it('enhanceVideoElement 清理函数完整卸载浮层并还原原始 video 节点', () => {
    const host = document.createElement('div')
    const video = document.createElement('video')
    video.src = 'blob:cleanup-test'
    host.appendChild(video)
    document.body.appendChild(host)

    const cleanup = enhanceVideoElement(video, { title: '清理测试' })
    expect(host.querySelector('.hc-vp-root')).not.toBeNull()
    expect(host.querySelector('.hc-vp-title')?.textContent).toBe('清理测试')

    cleanup()
    expect(host.querySelector('.hc-vp-root')).toBeNull()
    expect(host.firstElementChild).toBe(video)
  })

  it('支持双击左右快进快退保持播放态、长按临时 2x 倍速与键盘快捷键', () => {
    const wrap = buildVideoPlayer('blob:gestures-video', '手势测试', 800)
    document.body.appendChild(wrap)
    const video = wrap.querySelector('video')!
    const mock = mockVideoMedia(video, { duration: 100, currentTime: 30, paused: false })
    video.dispatchEvent(new Event('loadedmetadata'))

    const root = wrap.querySelector<HTMLElement>('.hc-vp-root')!
    const stage = root.querySelector<HTMLElement>('[data-vp-stage]')!
    stage.getBoundingClientRect = () => ({ left: 0, top: 0, right: 800, bottom: 450, width: 800, height: 450, x: 0, y: 0, toJSON: () => ({}) })

    // 双击右侧区域：快进 10 秒并维持播放状态
    stage.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 700, clientY: 200 }))
    stage.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 700, clientY: 200 }))
    expect(mock.getCurrentTime()).toBe(40)
    expect(root.getAttribute('data-playing')).toBe('1')

    // 长按播放画布：按下触发 holding，holdClock 完成后临时进入 2x，松手后恢复原始倍速
    video.playbackRate = 1.25
    stage.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }))
    expect(root.getAttribute('data-holding')).toBe('1')
    root.querySelector<HTMLElement>('[data-vp-hold-clock]')!.dispatchEvent(new Event('animationend'))
    expect(root.getAttribute('data-boost')).toBe('1')
    expect(video.playbackRate).toBe(2)
    window.dispatchEvent(new Event('pointerup'))
    expect(root.getAttribute('data-boost')).toBe('0')
    expect(video.playbackRate).toBe(1.25)

    // 键盘快捷键：m 静音、5 跳至 50%、r 旋转 90°
    root.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', bubbles: true }))
    expect(video.muted).toBe(true)
    root.dispatchEvent(new KeyboardEvent('keydown', { key: '5', bubbles: true }))
    expect(mock.getCurrentTime()).toBe(50)
    root.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', bubbles: true }))
    expect(root.getAttribute('data-rotation')).toBe('90')
  })

  it('截帧走异步 Blob 与应用统一 download 通道并写入下载记录', () => {
    const recordBrowserDownload = vi.fn()
    const origCreateObjectURL = URL.createObjectURL
    const origRevokeObjectURL = URL.revokeObjectURL
    URL.createObjectURL = vi.fn(() => 'blob:mock-frame-png')
    URL.revokeObjectURL = vi.fn()

    const fakeBlob = new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' })
    const origCreateElement = document.createElement.bind(document)
    const clicked: { href: string; download: string }[] = []
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      const el = origCreateElement(tag)
      if (tag === 'canvas') {
        ;(el as HTMLCanvasElement).getContext = vi.fn(() => ({ drawImage: vi.fn() })) as unknown as HTMLCanvasElement['getContext']
        ;(el as HTMLCanvasElement).toBlob = (cb: BlobCallback) => cb(fakeBlob)
      }
      if (tag === 'a') {
        ;(el as HTMLAnchorElement).click = function clickMock(this: HTMLAnchorElement) {
          clicked.push({ href: this.href, download: this.download })
        }
      }
      return el
    }) as typeof document.createElement)

    try {
      const wrap = buildVideoPlayer('blob:frame-test', '世界模型演示', 640, {
        desktopSupported: false,
        recordBrowserDownload,
      })
      document.body.appendChild(wrap)
      const video = wrap.querySelector('video')!
      mockVideoMedia(video, { duration: 100, currentTime: 12, paused: true })
      Object.defineProperty(video, 'videoWidth', { configurable: true, get: () => 1280 })
      Object.defineProperty(video, 'videoHeight', { configurable: true, get: () => 720 })

      wrap.querySelector<HTMLButtonElement>('[data-vp-act="screenshot"]')!.click()
      expect(clicked).toEqual([{ href: 'blob:mock-frame-png', download: '世界模型演示-00-12.png' }])
      expect(recordBrowserDownload).toHaveBeenCalledWith({
        fileName: '世界模型演示-00-12.png',
        bytesSize: 4,
        url: 'blob:mock-frame-png',
      })
    } finally {
      URL.createObjectURL = origCreateObjectURL
      URL.revokeObjectURL = origRevokeObjectURL
    }
  })

  it('暂停状态下鼠标离开视频区域后同样隐藏全部控制层，移回即恢复；菜单展开或悬停静止时不误隐藏', () => {
    const wrap = buildVideoPlayer('blob:paused-autohide', '暂停自动隐藏测试', 760)
    document.body.appendChild(wrap)
    const video = wrap.querySelector('video')!
    mockVideoMedia(video, { duration: 120, currentTime: 15, paused: false })
    video.dispatchEvent(new Event('play'))

    const root = wrap.querySelector<HTMLElement>('.hc-vp-root')!
    const playBtn = root.querySelector<HTMLButtonElement>('[data-vp-act="play"]')!
    const idleClock = root.querySelector<HTMLElement>('[data-vp-idle-clock]')!

    // 播放中点击暂停 -> 暂停瞬间显示控制层
    playBtn.click()
    expect(root.getAttribute('data-playing')).toBe('0')
    expect(root.getAttribute('data-idle')).toBe('0')

    // 暂停且鼠标仍在视频内静止超时 -> 不主动隐藏控制层
    idleClock.dispatchEvent(new Event('animationend'))
    expect(root.getAttribute('data-idle')).toBe('0')

    // 暂停后鼠标离开视频区域 -> 进入空闲隐藏态（隐藏顶栏、贴底栏与中央播放按钮）
    root.dispatchEvent(new Event('pointerleave'))
    expect(root.getAttribute('data-idle')).toBe('1')

    // 鼠标移回视频区域 -> 立刻唤醒控制层
    root.dispatchEvent(new Event('pointerenter'))
    expect(root.getAttribute('data-idle')).toBe('0')

    // 展开倍速菜单时鼠标移出 -> 不隐藏，防止菜单突然消失
    root.querySelector<HTMLButtonElement>('[data-vp-act="speed-menu"]')!.click()
    expect(root.getAttribute('data-menu-open')).toBe('1')
    root.dispatchEvent(new Event('pointerleave'))
    expect(root.getAttribute('data-idle')).toBe('0')
  })

  it('控制层已隐藏时，任意视频快捷键（含空格暂停/播放、快进退、静音、旋转等）均不主动显现 UI', () => {
    const wrap = buildVideoPlayer('blob:shortcut-silent-ui', '快捷键静默测试', 760)
    document.body.appendChild(wrap)
    const video = wrap.querySelector('video')!
    mockVideoMedia(video, { duration: 120, currentTime: 30, paused: false })
    video.dispatchEvent(new Event('play'))

    const root = wrap.querySelector<HTMLElement>('.hc-vp-root')!
    // 鼠标离开 -> 控制层隐藏
    root.dispatchEvent(new Event('pointerleave'))
    expect(root.getAttribute('data-idle')).toBe('1')

    // 播放中按快进、静音、旋转、空格暂停、再按空格恢复播放 -> 全程保持 data-idle="1"，绝不弹出 UI
    root.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    expect(root.getAttribute('data-idle')).toBe('1')

    root.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', bubbles: true }))
    expect(root.getAttribute('data-idle')).toBe('1')

    root.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', bubbles: true }))
    expect(root.getAttribute('data-idle')).toBe('1')

    root.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }))
    expect(root.getAttribute('data-playing')).toBe('0')
    expect(root.getAttribute('data-idle')).toBe('1')

    root.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }))
    expect(root.getAttribute('data-playing')).toBe('1')
    expect(root.getAttribute('data-idle')).toBe('1')
  })

  it('播放器样式零渐变、采用应用主题变量与容器查询自适应，且与编辑器排版及命中层级隔离', () => {
    expect(MATERIAL_VIDEO_PLAYER_CSS).not.toMatch(/linear-gradient|radial-gradient|conic-gradient/i)
    expect(MATERIAL_VIDEO_PLAYER_CSS).toContain('var(--hc-primary)')
    expect(MATERIAL_VIDEO_PLAYER_CSS).toContain('@container hc-vp')
    // 回归防线：防止嵌入 CodeMirror 6 时继承 white-space/line-height 或轨道层抢占下方控制行点击命中
    expect(MATERIAL_VIDEO_PLAYER_CSS).toMatch(/\.hc-vp-root\{[^}]*white-space:normal;/)
    expect(MATERIAL_VIDEO_PLAYER_CSS).toMatch(/\.hc-vp-track\{[^}]*pointer-events:none;/)
    expect(MATERIAL_VIDEO_PLAYER_CSS).toMatch(/\.hc-vp-row\{[^}]*z-index:2;/)
    expect(MATERIAL_VIDEO_PLAYER_CSS).toMatch(/\.hc-vp-island\{[^}]*left:0;[^}]*right:0;[^}]*bottom:0;/)
    // 回归防线：暂停态离开鼠标也能通过 data-idle="1" 隐藏顶栏、底栏与中央播放按钮（不绑死 data-playing="1"）
    expect(MATERIAL_VIDEO_PLAYER_CSS).toContain('.hc-vp-root[data-idle="1"][data-menu-open="0"][data-scrubbing="0"] .hc-vp-top')
    expect(MATERIAL_VIDEO_PLAYER_CSS).toContain('.hc-vp-root[data-idle="1"][data-menu-open="0"][data-scrubbing="0"] .hc-vp-island')
    expect(MATERIAL_VIDEO_PLAYER_CSS).toContain('.hc-vp-root[data-idle="1"][data-menu-open="0"][data-scrubbing="0"] .hc-vp-center-play')
  })
})
