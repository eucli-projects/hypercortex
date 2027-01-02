// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.hoisted(() => {
  ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

import { PageOverlayHost } from './PageOverlayHost'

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
})

describe('PageOverlayHost 与页面滚动宿主防水平抖动契约', () => {
  it('模态窗滚动容器固定对称预留滚动条通道（scrollbar-gutter: stable both-edges），防止切页内容高度变化引起横向跳动', () => {
    activeHost = document.createElement('div')
    document.body.appendChild(activeHost)
    activeRoot = createRoot(activeHost)
    act(() => {
      activeRoot!.render(
        <PageOverlayHost open onClose={vi.fn()}>
          <div>测试内容</div>
        </PageOverlayHost>,
      )
    })

    const dialogPaper = document.querySelector<HTMLElement>('[role="dialog"]')
    expect(dialogPaper).not.toBeNull()
    const style = window.getComputedStyle(dialogPaper!)
    expect(style.scrollbarGutter).toBe('stable both-edges')
  })

  it('整页内容滚动宿主同样在非全幅页面启用对称稳定滚动条通道', () => {
    const contentHostSource = fs.readFileSync(path.resolve(__dirname, 'RepoWorkspaceContent.tsx'), 'utf8')
    expect(contentHostSource).toContain("scrollbarGutter: fillPage ? undefined : 'stable both-edges'")
  })
})
