// @vitest-environment jsdom
import * as React from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.hoisted(() => {
  ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

import type { HyperCortexGateway } from '../gateway'
import { QuickSearchPopover } from './QuickSearchPopover'

let activeRoot: Root | null = null
let activeHost: HTMLDivElement | null = null

afterEach(() => {
  if (activeRoot) {
    act(() => {
      activeRoot!.unmount()
    })
    activeRoot = null
  }
  activeHost?.remove()
  activeHost = null
  document.body.innerHTML = ''
  vi.useRealTimers()
  vi.restoreAllMocks()
})

function makeGateway(): HyperCortexGateway {
  return {
    search: {
      loadOptions: vi.fn(async () => ({
        noteFields: [],
        assetFields: [],
        faceKinds: [],
        assetKinds: [],
      })),
      queryNotes: vi.fn(async () => ({ items: [], total: 0 })),
      queryAssets: vi.fn(async () => ({ items: [], total: 0 })),
    },
    host: { toast: vi.fn(async () => {}) },
  } as unknown as HyperCortexGateway
}

function Harness(props: { onCloseSpy?: () => void }) {
  const [open, setOpen] = React.useState(false)
  const triggerRef = React.useRef<HTMLButtonElement | null>(null)
  const gateway = React.useMemo(() => makeGateway(), [])

  return (
    <div>
      <button ref={triggerRef} type="button" data-test-top-trigger onClick={() => setOpen(v => !v)}>
        顶栏搜索
      </button>
      <button type="button" data-test-home-search onClick={() => setOpen(true)}>
        快速搜索
      </button>
      <button type="button" data-test-outside>
        外部区域
      </button>
      <QuickSearchPopover
        gateway={gateway}
        scope="library"
        open={open}
        triggerEl={triggerRef.current}
        allNotesLayout="list"
        favoritesDoc={null}
        onToggleAllNotesLayout={() => {}}
        onClose={() => {
          props.onCloseSpy?.()
          setOpen(false)
        }}
        onOpenNote={() => {}}
        onOpenAsset={() => {}}
      />
    </div>
  )
}

function isPopperHidden(): boolean {
  const popper = document.querySelector<HTMLElement>('.MuiPopper-root')
  if (!popper) return true
  return popper.style.display === 'none'
}

function simulateRealButtonClick(btn: HTMLButtonElement) {
  act(() => {
    btn.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    btn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    btn.focus()
    btn.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))
    btn.click()
  })
}

describe('QuickSearchPopover 多入口打开与外部收口契约', () => {
  it('从主页「快速搜索」等非顶栏入口点击打开时不会因同次点击冒泡或焦点竞态被秒关，且自动聚焦搜索框', () => {
    vi.useFakeTimers()
    const onCloseSpy = vi.fn()
    activeHost = document.createElement('div')
    document.body.appendChild(activeHost)
    activeRoot = createRoot(activeHost)
    act(() => {
      activeRoot!.render(<Harness onCloseSpy={onCloseSpy} />)
    })

    expect(isPopperHidden()).toBe(true)

    const homeBtn = document.querySelector<HTMLButtonElement>('[data-test-home-search]')!
    simulateRealButtonClick(homeBtn)

    // 推进定时器与下一帧，确认不会被延迟焦点检测或同次点击冒泡意外关闭
    act(() => {
      vi.advanceTimersByTime(50)
    })

    const searchInput = document.querySelector<HTMLInputElement>('input[placeholder*="搜索笔记"]')
    expect(searchInput).not.toBeNull()
    expect(onCloseSpy).not.toHaveBeenCalled()
    expect(isPopperHidden()).toBe(false)
    expect(document.activeElement).toBe(searchInput)

    // 点击弹层外部区域（pointerdown）应正常关闭
    const outsideBtn = document.querySelector<HTMLButtonElement>('[data-test-outside]')!
    act(() => {
      outsideBtn.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    })
    expect(onCloseSpy).toHaveBeenCalledTimes(1)
    expect(isPopperHidden()).toBe(true)
  })

  it('打开后支持 Esc 关闭与焦外失焦关闭，点击顶栏图标自身可顺畅开合不双重抖动', () => {
    vi.useFakeTimers()
    activeHost = document.createElement('div')
    document.body.appendChild(activeHost)
    activeRoot = createRoot(activeHost)
    act(() => {
      activeRoot!.render(<Harness />)
    })

    const topBtn = document.querySelector<HTMLButtonElement>('[data-test-top-trigger]')!
    simulateRealButtonClick(topBtn)
    act(() => {
      vi.advanceTimersByTime(50)
    })
    const input = document.querySelector<HTMLInputElement>('input[placeholder*="搜索笔记"]')!
    expect(document.activeElement).toBe(input)

    // 再点顶栏搜索图标应稳定关闭（不被 pointerdown + click 双重切换回打开）
    simulateRealButtonClick(topBtn)
    expect(input.closest('.MuiPopper-root')?.getAttribute('style')).toContain('display: none')

    // 重新打开后按 Esc 关闭
    simulateRealButtonClick(topBtn)
    act(() => {
      vi.advanceTimersByTime(50)
    })
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(input.closest('.MuiPopper-root')?.getAttribute('style')).toContain('display: none')

    // 重新打开后焦点切到外部控件（focusin）应自动关闭
    simulateRealButtonClick(topBtn)
    act(() => {
      vi.advanceTimersByTime(50)
    })
    const outsideBtn = document.querySelector<HTMLButtonElement>('[data-test-outside]')!
    act(() => {
      outsideBtn.focus()
      outsideBtn.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    })
    expect(input.closest('.MuiPopper-root')?.getAttribute('style')).toContain('display: none')
  })
})
