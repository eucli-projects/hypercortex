import { describe, expect, it } from 'vitest'
import {
  buildCleanDownloadFileName,
  canOpenDownloadFile,
  canRevealDownloadFile,
  computeAggregateProgress,
  computeDownloadPercent,
  describeDownloadMeta,
  formatDownloadBytes,
  formatDownloadSpeed,
  formatDownloadTime,
  hasClearableDownloads,
  isDeletedDownload,
  normalizeDownloadsPayload,
  type AppDownloadItem,
} from './downloadModel'

function makeItem(overrides: Partial<AppDownloadItem> = {}): AppDownloadItem {
  return {
    id: 'dl-1',
    fileName: 'p0.png',
    filePath: 'D:\\data\\downloads\\p0.png',
    url: 'blob:http://tauri.localhost/1',
    status: 'completed',
    bytesSize: 2_243_952,
    startedAtMs: new Date(2026, 11, 31, 14, 43, 0).getTime(),
    finishedAtMs: new Date(2026, 11, 31, 14, 43, 0).getTime(),
    fileExists: true,
    ...overrides,
  }
}

describe('downloadModel 纯函数契约', () => {
  it('规范化下载负载并统计进行中任务数', () => {
    const normalized = normalizeDownloadsPayload({
      downloadDir: 'D:\\data\\downloads',
      items: [
        makeItem({ id: 'dl-active', status: 'inProgress', fileExists: false }),
        makeItem({ id: 'dl-done', status: 'completed', fileExists: true }),
        { id: '', fileName: 'invalid' } as AppDownloadItem,
      ],
    })
    expect(normalized.items).toHaveLength(2)
    expect(normalized.activeCount).toBe(1)
    expect(normalized.downloadDir).toBe('D:\\data\\downloads')
  })

  it('格式化字节大小、速率、百分比与时间', () => {
    expect(formatDownloadBytes(512)).toBe('512 B')
    expect(formatDownloadBytes(2_243_952)).toBe('2.14 MB')
    expect(formatDownloadSpeed(512_000)).toBe('500 KB/s')
    expect(
      computeDownloadPercent(
        makeItem({ status: 'inProgress', bytesReceived: 250, totalBytes: 1000 }),
      ),
    ).toBe(25)
    expect(
      computeAggregateProgress([
        makeItem({ id: '1', status: 'inProgress', bytesReceived: 500, totalBytes: 1000 }),
        makeItem({ id: '2', status: 'paused', bytesReceived: 500, totalBytes: 1000 }),
      ]),
    ).toBe(50)

    const now = new Date(2026, 11, 31, 16, 0, 0).getTime()
    expect(formatDownloadTime(new Date(2026, 11, 31, 14, 43, 0).getTime(), now)).toBe('14:43')
    expect(formatDownloadTime(new Date(2026, 11, 30, 9, 5, 0).getTime(), now)).toBe('12-30 09:05')
  })

  it('正确描述已完成、已删除、进行中、已暂停与已取消元信息', () => {
    const now = new Date(2026, 11, 31, 16, 0, 0).getTime()
    expect(describeDownloadMeta(makeItem(), now)).toBe('已完成 · 2.14 MB · 14:43')

    const deleted = makeItem({ fileExists: false })
    expect(isDeletedDownload(deleted)).toBe(true)
    expect(describeDownloadMeta(deleted, now)).toBe('已删除')
    expect(canOpenDownloadFile(deleted)).toBe(false)
    expect(canRevealDownloadFile(deleted)).toBe(false)

    expect(
      describeDownloadMeta(
        makeItem({
          status: 'inProgress',
          bytesReceived: 512 * 1024,
          totalBytes: 2 * 1024 * 1024,
          speedBytesPerSec: 256 * 1024,
        }),
        now,
      ),
    ).toBe('25% · 512 KB / 2 MB · 256 KB/s')

    expect(
      describeDownloadMeta(
        makeItem({ status: 'paused', bytesReceived: 1024, totalBytes: 2048 }),
        now,
      ),
    ).toBe('已暂停 · 50% · 1 KB / 2 KB')

    expect(
      describeDownloadMeta(makeItem({ status: 'failed', error: '已取消' }), now),
    ).toBe('已取消 · 14:43')
  })

  it('已完成且存在的记录一律开放打开与资源管理器操作，清空按钮仅对已结束记录生效', () => {
    const done = makeItem()
    const browserDone = makeItem({ filePath: '' })
    expect(canOpenDownloadFile(done)).toBe(true)
    expect(canRevealDownloadFile(done)).toBe(true)
    expect(canOpenDownloadFile(browserDone)).toBe(true)
    expect(canRevealDownloadFile(browserDone)).toBe(true)
    expect(hasClearableDownloads([makeItem({ status: 'inProgress' })])).toBe(false)
    expect(hasClearableDownloads([done])).toBe(true)
  })

  it('生成干净的下载文件名且不重复追加扩展名', () => {
    expect(buildCleanDownloadFileName('世界模型-飞天闪客', 'mp4')).toBe('世界模型-飞天闪客.mp4')
    expect(buildCleanDownloadFileName('展示图片（b001）.png', 'png')).toBe('展示图片（b001）.png')
    expect(buildCleanDownloadFileName('a/b:c*?d', 'svg')).toBe('a b c d.svg')
    expect(buildCleanDownloadFileName('', 'xmind', '思维导图')).toBe('思维导图.xmind')
    expect(buildCleanDownloadFileName('.png', 'png', '附件')).toBe('附件.png')
  })
})
