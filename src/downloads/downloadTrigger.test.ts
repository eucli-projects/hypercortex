// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearRetainedDownloadBlobUrls, triggerUrlDownload } from './downloadTrigger'

describe('triggerUrlDownload 统一下载触发器', () => {
  afterEach(() => {
    clearRetainedDownloadBlobUrls()
    vi.restoreAllMocks()
  })

  it('将 data URL 转为 blob URL 挂载触发点击，并在浏览器模式下记录大小与文件名', () => {
    const createObjectURL = vi.fn(() => 'blob:http://127.0.0.1:1488/export-1')
    const revokeObjectURL = vi.fn()
    vi.stubGlobal('URL', { ...URL, createObjectURL, revokeObjectURL })

    const clicked: { href: string; download: string; inDom: boolean }[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push({
        href: this.getAttribute('href') || '',
        download: this.download,
        inDom: document.body.contains(this),
      })
    })

    const recordBrowserDownload = vi.fn()
    const result = triggerUrlDownload({
      url: 'data:text/plain;base64,SGVsbG8=',
      fileName: '测试/导图.svg',
      downloads: { desktopSupported: false, recordBrowserDownload },
    })

    expect(createObjectURL).toHaveBeenCalledTimes(1)
    expect(clicked).toEqual([
      {
        href: 'blob:http://127.0.0.1:1488/export-1',
        download: '测试 导图.svg',
        inDom: true,
      },
    ])
    expect(document.querySelector('a[download]')).toBeNull()
    expect(result).toEqual({ fileName: '测试 导图.svg', bytesSize: 5 })
    expect(recordBrowserDownload).toHaveBeenCalledWith({
      fileName: '测试 导图.svg',
      bytesSize: 5,
      url: 'blob:http://127.0.0.1:1488/export-1',
    })
  })

  it('桌面端只触发原生锚点下载交由 WebView2 接管，不重复写入浏览器内存记录', () => {
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const recordBrowserDownload = vi.fn()

    triggerUrlDownload({
      url: 'blob:http://tauri.localhost/asset-1',
      fileName: 'demo.mp4',
      bytesSize: 1024,
      downloads: { desktopSupported: true, recordBrowserDownload },
    })

    expect(clickSpy).toHaveBeenCalledTimes(1)
    expect(recordBrowserDownload).not.toHaveBeenCalled()
  })
})
