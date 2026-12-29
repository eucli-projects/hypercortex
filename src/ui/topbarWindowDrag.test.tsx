// @vitest-environment jsdom
import * as React from 'react'
import { createPortal } from 'react-dom'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { bindTopbarWindowDrag, isTopbarInteractiveTarget, shouldStartTopbarWindowDrag } from './topbarWindowDrag'

beforeAll(() => {
  ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

let activeRoot: Root | null = null
let host: HTMLDivElement | null = null

afterEach(() => {
  if (activeRoot) {
    act(() => activeRoot!.unmount())
    activeRoot = null
  }
  host?.remove()
  host = null
})

function dispatchPointerDown(target: EventTarget, button = 0): void {
  const evt = new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button })
  target.dispatchEvent(evt)
}

describe('topbarWindowDrag 顶部栏原生窗口拖拽（兼容跨子树 Portal 槽位）', () => {
  it('命中按钮、链接、输入控件与 role=button 时判定为交互控件，不触发拖拽', () => {
    const toolbar = document.createElement('div')
    toolbar.innerHTML = `
      <div class="blank-area"></div>
      <button type="button" class="btn"><span>图标</span></button>
      <div role="button" class="tab"><span class="tab-text">思维导图</span></div>
      <div data-window-controls="true"><span class="wc-child">×</span></div>
      <input type="text" class="inp" />
    `
    document.body.appendChild(toolbar)
    try {
      expect(isTopbarInteractiveTarget(toolbar.querySelector('.blank-area'))).toBe(false)
      expect(isTopbarInteractiveTarget(toolbar.querySelector('.btn span'))).toBe(true)
      expect(isTopbarInteractiveTarget(toolbar.querySelector('.tab-text'))).toBe(true)
      expect(isTopbarInteractiveTarget(toolbar.querySelector('.wc-child'))).toBe(true)
      expect(isTopbarInteractiveTarget(toolbar.querySelector('.inp'))).toBe(true)

      const rightClick = new MouseEvent('pointerdown', { bubbles: true, button: 2 })
      Object.defineProperty(rightClick, 'target', { value: toolbar.querySelector('.blank-area') })
      expect(shouldStartTopbarWindowDrag(rightClick, toolbar)).toBe(false)
    } finally {
      toolbar.remove()
    }
  })

  it('关键回归：兄弟 React 子树通过 createPortal 挂载进顶部栏中段槽位后，点击槽位空白区仍正常触发窗口拖拽', () => {
    host = document.createElement('div')
    document.body.appendChild(host)
    const onStartDragging = vi.fn()
    const cleanupRef: { current: (() => void) | null } = { current: null }

    function ShellWithSiblingPortal() {
      const [centerSlot, setCenterSlot] = React.useState<HTMLDivElement | null>(null)
      const bindRef = React.useCallback((node: HTMLDivElement | null) => {
        cleanupRef.current?.()
        cleanupRef.current = node ? bindTopbarWindowDrag(node, onStartDragging) : null
      }, [])

      return (
        <div>
          <header ref={bindRef} data-testid="topbar">
            <div data-testid="left-area">
              <button type="button">后退</button>
            </div>
            <div ref={setCenterSlot} data-testid="center-slot" />
            <div data-testid="right-area">
              <button type="button">设置</button>
            </div>
          </header>

          {/* 模拟 NoteDetailSession：在 React 树中位于 header 之外的兄弟子树，经 createPortal 挂入顶部栏中段 */}
          <main>
            {centerSlot
              ? createPortal(
                  <div data-testid="portaled-facebar-wrapper" style={{ width: '100%' }}>
                    <div data-note-face-bar="1">
                      <div role="button" data-face-tab="mindmap">
                        思维导图
                      </div>
                      <button type="button" aria-label="新增面">
                        +
                      </button>
                    </div>
                  </div>,
                  centerSlot,
                )
              : null}
          </main>
        </div>
      )
    }

    const root = createRoot(host)
    activeRoot = root
    act(() => {
      root.render(React.createElement(ShellWithSiblingPortal))
    })

    // 1. 点击由兄弟子树 portal 进来的顶栏空白包裹区：必须触发窗口拖拽！
    const wrapper = host.querySelector('[data-testid="portaled-facebar-wrapper"]')!
    expect(wrapper).not.toBeNull()
    dispatchPointerDown(wrapper, 0)
    expect(onStartDragging).toHaveBeenCalledTimes(1)

    // 2. 点击顶部栏自身空白处：同样触发窗口拖拽
    dispatchPointerDown(host.querySelector('[data-testid="topbar"]')!, 0)
    expect(onStartDragging).toHaveBeenCalledTimes(2)

    // 3. 点击 portal 内的面切换胶囊与新增面按钮：严禁触发拖拽
    dispatchPointerDown(host.querySelector('[data-face-tab="mindmap"]')!, 0)
    dispatchPointerDown(host.querySelector('button[aria-label="新增面"]')!, 0)
    dispatchPointerDown(host.querySelector('[data-testid="left-area"] button')!, 0)
    expect(onStartDragging).toHaveBeenCalledTimes(2)

    // 4. 右键点击顶栏空白区：严禁触发拖拽
    dispatchPointerDown(wrapper, 2)
    expect(onStartDragging).toHaveBeenCalledTimes(2)

    // 5. 卸载后监听必须彻底清理
    act(() => {
      root.unmount()
    })
    activeRoot = null
    expect(onStartDragging).toHaveBeenCalledTimes(2)
  })

  it('从顶部栏内部通过 Portal 弹到 document.body 的浮层菜单中点击，不得误触发窗口拖拽', () => {
    host = document.createElement('div')
    document.body.appendChild(host)
    const onStartDragging = vi.fn()
    const cleanupRef: { current: (() => void) | null } = { current: null }

    function ShellWithOutboundMenu() {
      const bindRef = React.useCallback((node: HTMLDivElement | null) => {
        cleanupRef.current?.()
        cleanupRef.current = node ? bindTopbarWindowDrag(node, onStartDragging) : null
      }, [])

      return (
        <header ref={bindRef} data-testid="topbar">
          {createPortal(<div data-testid="outbound-menu-surface">菜单空白区</div>, document.body)}
        </header>
      )
    }

    const root = createRoot(host)
    activeRoot = root
    act(() => {
      root.render(React.createElement(ShellWithOutboundMenu))
    })

    const menuSurface = document.body.querySelector('[data-testid="outbound-menu-surface"]')!
    expect(menuSurface).not.toBeNull()
    dispatchPointerDown(menuSurface, 0)
    expect(onStartDragging).not.toHaveBeenCalled()
  })
})
