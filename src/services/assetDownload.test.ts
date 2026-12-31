// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildAssetDownloadFileName, downloadAsset } from './assetDownload'

describe('assetDownload 附件统一下载服务', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('按展示名与扩展名生成不重复后缀的安全文件名', () => {
    expect(
      buildAssetDownloadFileName({
        displayName: '世界模型-飞天闪客',
        sourceName: '43686953864-1-192.mp4',
        fileName: 'hash.mp4',
        ext: 'mp4',
      }),
    ).toBe('世界模型-飞天闪客.mp4')

    expect(
      buildAssetDownloadFileName({
        displayName: '展示图片（b001）.png',
        sourceName: '展示图片（b001）.png',
        fileName: 'hash.png',
        ext: 'png',
      }),
    ).toBe('展示图片（b001）.png')

    expect(
      buildAssetDownloadFileName({
        displayName: '',
        sourceName: '',
        fileName: '',
        ext: 'pdf',
      }),
    ).toBe('附件.pdf')
  })

  it('通过网关读取 Blob URL 并触发统一下载与浏览器预览记录', async () => {
    const clicked: { href: string; download: string }[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push({
        href: this.getAttribute('href') || '',
        download: this.download,
      })
    })

    const getAssetBlobUrl = vi.fn(async () => 'blob:http://127.0.0.1:1488/asset-video')
    const recordBrowserDownload = vi.fn()

    const result = await downloadAsset({
      gateway: {
        assets: { getAssetBlobUrl } as any,
        downloads: { desktopSupported: false, recordBrowserDownload } as any,
      },
      scope: 'library',
      asset: {
        assetId: 'abc123',
        ext: 'mp4',
        size: 79_300_000,
        displayName: '世界模型-飞天闪客',
        sourceName: 'raw.mp4',
        fileName: 'abc123.mp4',
      },
    })

    expect(getAssetBlobUrl).toHaveBeenCalledWith('library', 'abc123', 'mp4')
    expect(clicked).toEqual([
      {
        href: 'blob:http://127.0.0.1:1488/asset-video',
        download: '世界模型-飞天闪客.mp4',
      },
    ])
    expect(recordBrowserDownload).toHaveBeenCalledWith({
      fileName: '世界模型-飞天闪客.mp4',
      bytesSize: 79_300_000,
      url: 'blob:http://127.0.0.1:1488/asset-video',
    })
    expect(result).toEqual({
      fileName: '世界模型-飞天闪客.mp4',
      bytesSize: 79_300_000,
    })
  })
})
