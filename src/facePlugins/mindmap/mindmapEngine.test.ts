// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'

/**
 * 行为锁定（096 · 思维导图面）：
 * 引擎装配必须把本面所需的全部插件（节点拖拽 Drag、左键框选 Select、思维导图布局 MindMapLayoutPro、
 * 键盘方向键导航 KeyboardNavigation、关联线 AssociativeLine、外框 OuterFrame、彩虹线条 RainbowLines、
 * 导出 Export 与 XMind 导出 ExportXMind）注册进导图库；缺注册会让对应能力静默缺失，必须在装配期锁死。
 */

const mocks = vi.hoisted(() => ({
  usePlugin: vi.fn(),
  dragPlugin: { plugin: 'drag' },
  selectPlugin: { plugin: 'select' },
  layoutProPlugin: { plugin: 'mindmap-layout-pro' },
  keyboardNavigationPlugin: { plugin: 'keyboard-navigation' },
  associativeLinePlugin: { plugin: 'associative-line' },
  outerFramePlugin: { plugin: 'outer-frame' },
  rainbowLinesPlugin: { plugin: 'rainbow-lines' },
  exportPlugin: { plugin: 'export' },
  exportXMindPlugin: { plugin: 'export-xmind' },
}))

vi.mock('simple-mind-map', () => ({ default: { usePlugin: mocks.usePlugin } }))
vi.mock('simple-mind-map/src/plugins/Drag.js', () => ({ default: mocks.dragPlugin }))
vi.mock('simple-mind-map/src/plugins/Select.js', () => ({ default: mocks.selectPlugin }))
vi.mock('simple-mind-map/src/plugins/MindMapLayoutPro.js', () => ({ default: mocks.layoutProPlugin }))
vi.mock('simple-mind-map/src/plugins/KeyboardNavigation.js', () => ({ default: mocks.keyboardNavigationPlugin }))
vi.mock('simple-mind-map/src/plugins/AssociativeLine.js', () => ({ default: mocks.associativeLinePlugin }))
vi.mock('simple-mind-map/src/plugins/OuterFrame.js', () => ({ default: mocks.outerFramePlugin }))
vi.mock('simple-mind-map/src/plugins/RainbowLines.js', () => ({ default: mocks.rainbowLinesPlugin }))
vi.mock('simple-mind-map/src/plugins/Export.js', () => ({ default: mocks.exportPlugin }))
vi.mock('simple-mind-map/src/plugins/ExportXMind.js', () => ({ default: mocks.exportXMindPlugin }))

import './mindmapEngine'

describe('mindmapEngine 装配', () => {
  it('注册拖拽、框选、布局、方向键导航、关联线、外框、彩虹线条与导出插件', () => {
    expect(mocks.usePlugin).toHaveBeenCalledWith(mocks.dragPlugin)
    expect(mocks.usePlugin).toHaveBeenCalledWith(mocks.selectPlugin)
    expect(mocks.usePlugin).toHaveBeenCalledWith(mocks.layoutProPlugin)
    expect(mocks.usePlugin).toHaveBeenCalledWith(mocks.keyboardNavigationPlugin)
    expect(mocks.usePlugin).toHaveBeenCalledWith(mocks.associativeLinePlugin)
    expect(mocks.usePlugin).toHaveBeenCalledWith(mocks.outerFramePlugin)
    expect(mocks.usePlugin).toHaveBeenCalledWith(mocks.rainbowLinesPlugin)
    expect(mocks.usePlugin).toHaveBeenCalledWith(mocks.exportPlugin)
    expect(mocks.usePlugin).toHaveBeenCalledWith(mocks.exportXMindPlugin)
  })
})
