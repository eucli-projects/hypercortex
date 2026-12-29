import * as React from 'react'

import type { FaceReadViewProps } from '../protocol'
import { MindmapCanvas } from './MindmapCanvas'
import { readMindmapSettings } from './mindmapSettings'

/** 思维导图面阅读态视窗：只读导图，支持笔记引用跳转与图片/视频/音频/文档占位符渲染。 */
export function MindmapReadView({ content, visible, context }: FaceReadViewProps): React.ReactNode {
  const settings = readMindmapSettings(context.settings)
  const updateSettings = context.updateSettings
  const onSelectLayout = updateSettings ? (layout: string) => void updateSettings({ layout }) : undefined
  const onSelectTheme = updateSettings ? (theme: string) => void updateSettings({ theme }) : undefined
  const onToggleRainbowLines = updateSettings
    ? (next: boolean) => void updateSettings({ rainbowLines: next ? 'on' : 'off' })
    : undefined
  const openRef = React.useCallback(
    (noteId: string, faceId?: string) => {
      const meta = context.getNoteMeta(noteId)
      if (meta) context.onOpenNote(meta, faceId)
    },
    [context],
  )
  const resolveRefTitle = React.useCallback(
    (noteId: string) => context.noteIndexMap[noteId]?.title || noteId,
    [context],
  )
  const toast = React.useCallback((message: string) => context.gateway.host.toast(message), [context.gateway])
  return (
    <MindmapCanvas
      content={content}
      readonly
      layout={settings.layout}
      theme={settings.theme}
      rainbowLines={settings.rainbowLines}
      scale={settings.scale}
      visible={visible}
      assets={context.gateway.assets}
      scope={context.scope}
      onOpenRef={openRef}
      resolveRefTitle={resolveRefTitle}
      onPlayingChange={context.onPlayingChange}
      onToast={toast}
      onSelectLayout={onSelectLayout}
      onSelectTheme={onSelectTheme}
      onToggleRainbowLines={onToggleRainbowLines}
    />
  )
}
