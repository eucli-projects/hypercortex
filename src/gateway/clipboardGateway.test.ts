// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'

import { createClipboardGateway } from './clipboardGateway'

const originalClipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard')

afterEach(() => {
  if (originalClipboardDescriptor) {
    Object.defineProperty(navigator, 'clipboard', originalClipboardDescriptor)
  } else {
    delete (navigator as unknown as Record<string, unknown>).clipboard
  }
})

describe('createClipboardGateway 桌面端原生剪贴板与无弹窗读取契约', () => {
  it('存在原生桌面写/读接口时优先走桌面原生能力，绝不触发浏览器 navigator.clipboard 权限弹窗', async () => {
    const browserWrite = vi.fn(async () => {})
    const browserRead = vi.fn(async () => [])
    const browserReadText = vi.fn(async () => 'browser-text')
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: browserWrite,
        read: browserRead,
        readText: browserReadText,
      },
    })

    const nativeWrite = vi.fn(async () => {})
    const nativeRead = vi.fn(async () => '来自桌面剪贴板')
    const gateway = createClipboardGateway({
      host: {
        writeClipboardText: nativeWrite,
        readClipboardText: nativeRead,
      },
    })

    await gateway.writeText('分支节点文本')
    expect(nativeWrite).toHaveBeenCalledWith('分支节点文本')
    expect(browserWrite).not.toHaveBeenCalled()

    expect(typeof gateway.readText).toBe('function')
    const text = await gateway.readText!()
    expect(text).toBe('来自桌面剪贴板')
    expect(nativeRead).toHaveBeenCalledTimes(1)
    expect(browserRead).not.toHaveBeenCalled()
    expect(browserReadText).not.toHaveBeenCalled()
  })

  it('无原生桌面接口时，writeText 退回浏览器写入，但绝不提供会弹权限框的浏览器 readText', async () => {
    const browserWrite = vi.fn(async () => {})
    const browserRead = vi.fn(async () => [])
    const browserReadText = vi.fn(async () => 'should-never-read')
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: browserWrite,
        read: browserRead,
        readText: browserReadText,
      },
    })

    const gateway = createClipboardGateway({})
    await gateway.writeText('浏览器模式写入')
    expect(browserWrite).toHaveBeenCalledWith('浏览器模式写入')
    expect(gateway.readText).toBeUndefined()
    expect(browserRead).not.toHaveBeenCalled()
    expect(browserReadText).not.toHaveBeenCalled()
  })
})
