import { describe, expect, it } from 'vitest'

import { buildAssetMarker, parseAssetMarkerBody } from './assetMarker'

describe('parseAssetMarkerBody', () => {
  it('解析仅含 ref 的附件占位符', () => {
    expect(parseAssetMarkerBody('abc123.pdf')).toEqual({
      ref: 'abc123.pdf',
      assetId: 'abc123',
      ext: 'pdf',
      displayName: 'abc123.pdf',
      nameIsDefault: true,
      width: undefined,
    })
  })

  it('解析带双竖线宽度的默认生成形态 {{asset:ref||width}}', () => {
    expect(parseAssetMarkerBody('img01.png||320')).toEqual({
      ref: 'img01.png',
      assetId: 'img01',
      ext: 'png',
      displayName: 'img01.png',
      nameIsDefault: true,
      width: 320,
    })
  })

  it('解析三段式自定义显示名与宽度 {{asset:ref|显示名|width}}', () => {
    expect(parseAssetMarkerBody('demo.mp4|架构演示视频|480')).toEqual({
      ref: 'demo.mp4',
      assetId: 'demo',
      ext: 'mp4',
      displayName: '架构演示视频',
      nameIsDefault: false,
      width: 480,
    })
  })

  it('与 buildAssetMarker 往返一致，并拒绝空白输入', () => {
    const marker = buildAssetMarker({ assetId: 'pic9', ext: 'webp', kind: 'image' })
    expect(marker).toBe('{{asset:pic9.webp||320}}')
    const parsed = parseAssetMarkerBody(marker.slice('{{asset:'.length, -2))
    expect(parsed?.assetId).toBe('pic9')
    expect(parsed?.ext).toBe('webp')
    expect(parsed?.width).toBe(320)

    expect(parseAssetMarkerBody('')).toBeNull()
    expect(parseAssetMarkerBody('   ')).toBeNull()
    expect(parseAssetMarkerBody('||320')).toBeNull()
  })
})
