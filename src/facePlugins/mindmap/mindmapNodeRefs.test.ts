// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'

import { computeMindmapImageSize, createMindmapAssetResolver } from './mindmapNodeAssets'
import { buildMindmapNodeContent, nodeTextHasRef } from './mindmapNodeRefs'

describe('mindmapNodeRefs 笔记引用与附件占位符渲染', () => {
  it('优先展示引用占位符里的自定义 title，留空或省略时回退实时笔记标题', () => {
    const customEl = buildMindmapNodeContent(
      '参考 [[note_id=n1|face=mindmap|title=自定义标题|remarks=旧备注]]',
      () => '目标笔记实时标题',
    )
    const customLink = customEl?.querySelector('a[data-mindmap-ref-note="n1"]') as HTMLAnchorElement | null
    expect(customLink?.textContent).toBe('自定义标题')
    expect(customLink?.getAttribute('data-mindmap-ref-face')).toBe('mindmap')

    const emptyTitleEl = buildMindmapNodeContent(
      '[[note_id=n2|title=|remarks=旧标题]]',
      () => '目标笔记最新标题',
    )
    const emptyTitleLink = emptyTitleEl?.querySelector('a[data-mindmap-ref-note="n2"]') as HTMLAnchorElement | null
    expect(emptyTitleLink?.textContent).toBe('目标笔记最新标题')
  })

  it('暗色主题下使用高对比度链接配色与深色适配文字', () => {
    const lightEl = buildMindmapNodeContent('[[note_id=n1]]', () => '亮色引用', { theme: 'default' })
    const darkEl = buildMindmapNodeContent('[[note_id=n1]]', () => '暗色引用', { theme: 'dark' })
    const lightColor = (lightEl?.querySelector('a') as HTMLElement | null)?.style.color
    const darkColor = (darkEl?.querySelector('a') as HTMLElement | null)?.style.color
    expect(lightColor).toBeTruthy()
    expect(darkColor).toBeTruthy()
    expect(darkColor).not.toBe(lightColor)
  })

  it('支持图片、视频、音频、文档附件占位符及与笔记引用混排', () => {
    expect(nodeTextHasRef('普通文本')).toBe(false)
    expect(nodeTextHasRef('图 {{asset:img1.png||320}}')).toBe(true)

    const resolveAsset = vi.fn((ref: string) => {
      if (ref === 'img1.png') {
        return { status: 'ready' as const, kind: 'image' as const, blobUrl: 'blob:img1', displayName: '截图', naturalWidth: 800, naturalHeight: 400 }
      }
      if (ref === 'vid1.mp4') {
        return { status: 'ready' as const, kind: 'video' as const, blobUrl: 'blob:vid1', displayName: '演示视频' }
      }
      if (ref === 'aud1.mp3') {
        return { status: 'ready' as const, kind: 'audio' as const, blobUrl: 'blob:aud1', displayName: '语音笔记' }
      }
      if (ref === 'doc1.pdf') {
        return { status: 'ready' as const, kind: 'document' as const, displayName: '设计稿.pdf' }
      }
      return { status: 'loading' as const, kind: 'image' as const, displayName: ref }
    })

    const el = buildMindmapNodeContent(
      '关联 [[note_id=n1|title=主笔记]] {{asset:img1.png||200}} {{asset:vid1.mp4|演示视频|320}} {{asset:aud1.mp3}} {{asset:doc1.pdf}}',
      () => '主笔记',
      { theme: 'default', resolveAsset },
    )
    expect(el).not.toBeNull()

    const img = el!.querySelector('img[data-mindmap-asset-image="1"]') as HTMLImageElement | null
    expect(img).not.toBeNull()
    expect(img!.draggable).toBe(false)
    expect(img!.getAttribute('src')).toBe('blob:img1')
    expect(Number(img!.getAttribute('width'))).toBe(200)
    expect(Number(img!.getAttribute('height'))).toBe(100)

    const videoCard = el!.querySelector('[data-mindmap-asset-video="blob:vid1"]') as HTMLElement | null
    expect(videoCard).not.toBeNull()
    expect(videoCard!.textContent).toContain('演示视频')

    const audio = el!.querySelector('audio[data-mindmap-asset-audio="1"]') as HTMLAudioElement | null
    expect(audio).not.toBeNull()
    expect(audio!.getAttribute('src')).toBe('blob:aud1')

    expect(el!.textContent).toContain('设计稿.pdf')
    expect(el!.querySelector('a[data-mindmap-ref-note="n1"]')?.textContent).toBe('主笔记')
  })

  it('编辑态富渲染提供显式视频播放按钮、禁用图片原生拖拽、继承节点文字色并附带 Ctrl+点击提示', () => {
    const resolveAsset = (ref: string) =>
      ref === 'img1.png'
        ? { status: 'ready' as const, kind: 'image' as const, blobUrl: 'blob:img1', displayName: '截图', naturalWidth: 400, naturalHeight: 200 }
        : { status: 'ready' as const, kind: 'video' as const, blobUrl: 'blob:vid1', displayName: '演示视频' }

    const el = buildMindmapNodeContent(
      '说明 [[note_id=n1|title=引用]] {{asset:img1.png||200}} {{asset:vid1.mp4|演示视频}}',
      () => '引用',
      { theme: 'default', interactiveMode: 'edit', textColor: '#ffffff', resolveAsset },
    )
    expect(el).not.toBeNull()
    expect(el!.style.color).toBe('rgb(255, 255, 255)')
    expect(el!.style.padding).toBeTruthy()

    const link = el!.querySelector('a[data-mindmap-ref-note="n1"]') as HTMLAnchorElement | null
    expect(link?.getAttribute('title')).toContain('Ctrl')

    const img = el!.querySelector('img[data-mindmap-asset-image="1"]') as HTMLImageElement | null
    expect(img?.draggable).toBe(false)
    expect(img?.getAttribute('title')).toContain('Ctrl')

    const videoCard = el!.querySelector('[data-mindmap-asset-video="blob:vid1"]') as HTMLElement | null
    expect(videoCard).not.toBeNull()
    const playBtn = videoCard!.querySelector<HTMLButtonElement>('[data-mindmap-asset-video-play="1"]')
    expect(playBtn).not.toBeNull()
    expect(playBtn!.tabIndex).toBe(-1)
  })

  it('computeMindmapImageSize 按比例缩放并限制最大宽高避免撑爆节点', () => {
    expect(computeMindmapImageSize(200, 800, 400)).toEqual({ width: 200, height: 100 })
    expect(computeMindmapImageSize(900, 1200, 600)).toEqual({ width: 340, height: 170 })
    expect(computeMindmapImageSize(undefined, 300, 900)).toEqual({ width: 87, height: 260 })
  })

  it('createMindmapAssetResolver 异步加载资源、缓存去重，并在 dispose 后屏蔽迟到回调', async () => {
    const onResolved = vi.fn()
    const assets = {
      ensureAssetsIndex: vi.fn(async () => ({ assets: { 'doc1.pdf': { displayName: '项目规范.pdf' } } })),
      getAssetBlobUrl: vi.fn(async () => 'blob:vid-ready'),
    }

    const resolver = createMindmapAssetResolver({
      assets: assets as any,
      scope: 'library',
      onResolved,
    })

    const first = resolver.resolve({
      ref: 'vid1.mp4',
      assetId: 'vid1',
      ext: 'mp4',
      displayName: 'vid1.mp4',
      nameIsDefault: true,
    })
    expect(first.status).toBe('loading')

    // 同资源二次请求不重复发 RPC
    resolver.resolve({
      ref: 'vid1.mp4',
      assetId: 'vid1',
      ext: 'mp4',
      displayName: 'vid1.mp4',
      nameIsDefault: true,
    })
    expect(assets.getAssetBlobUrl).toHaveBeenCalledTimes(1)

    await new Promise(resolve => setTimeout(resolve, 0))
    expect(onResolved).toHaveBeenCalledTimes(1)

    const ready = resolver.resolve({
      ref: 'vid1.mp4',
      assetId: 'vid1',
      ext: 'mp4',
      displayName: 'vid1.mp4',
      nameIsDefault: true,
    })
    expect(ready.status).toBe('ready')
    expect(ready.blobUrl).toBe('blob:vid-ready')

    // 文档从索引补齐展示名
    resolver.resolve({
      ref: 'doc1.pdf',
      assetId: 'doc1',
      ext: 'pdf',
      displayName: 'doc1.pdf',
      nameIsDefault: true,
    })
    await new Promise(resolve => setTimeout(resolve, 0))
    const readyDoc = resolver.resolve({
      ref: 'doc1.pdf',
      assetId: 'doc1',
      ext: 'pdf',
      displayName: 'doc1.pdf',
      nameIsDefault: true,
    })
    expect(readyDoc.displayName).toBe('项目规范.pdf')

    // dispose 后新加载完成不触发 onResolved
    onResolved.mockClear()
    resolver.dispose()
    resolver.resolve({
      ref: 'aud2.mp3',
      assetId: 'aud2',
      ext: 'mp3',
      displayName: 'aud2.mp3',
      nameIsDefault: true,
    })
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(onResolved).not.toHaveBeenCalled()
  })
})
