import { describe, expect, it } from 'vitest'

import { readMindmapSettings } from './mindmapSettings'

describe('readMindmapSettings 思维导图默认配置解析', () => {
  it('未配置时默认使用从左向右发散的逻辑结构图（logicalStructure）并默认开启彩虹线条', () => {
    expect(readMindmapSettings(undefined)).toEqual({
      layout: 'logicalStructure',
      theme: 'default',
      rainbowLines: true,
      scale: 1,
    })
    expect(readMindmapSettings({})).toEqual({
      layout: 'logicalStructure',
      theme: 'default',
      rainbowLines: true,
      scale: 1,
    })
  })

  it('显式关闭彩虹线条或切换其他布局与缩放时严格尊重保存值', () => {
    expect(
      readMindmapSettings({
        layout: 'mindMap',
        theme: 'dark',
        rainbowLines: 'off',
        scale: 1.5,
      }),
    ).toEqual({
      layout: 'mindMap',
      theme: 'dark',
      rainbowLines: false,
      scale: 1.5,
    })
  })
})
