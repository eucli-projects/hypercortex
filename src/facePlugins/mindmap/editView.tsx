import * as React from 'react'

import type { FaceEditViewProps } from '../protocol'
import { MindmapCanvas } from './MindmapCanvas'
import { readMindmapSettings } from './mindmapSettings'

/** 思维导图面编辑态视窗：支持逐节点富渲染（非编辑态节点渲染媒体与引用）、粘贴上传与右键菜单。 */
export function MindmapEditView({ content, visible, onChange, context }: FaceEditViewProps): React.ReactNode {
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
      readonly={false}
      layout={settings.layout}
      theme={settings.theme}
      rainbowLines={settings.rainbowLines}
      scale={settings.scale}
      visible={visible}
      shortcuts={context.shortcuts}
      assets={context.gateway.assets}
      scope={context.scope}
      onContentChange={onChange}
      onOpenRef={openRef}
      resolveRefTitle={resolveRefTitle}
      onUploadFiles={context.uploadFiles}
      onResourcesAdded={context.onResourcesAdded}
      onPlayingChange={context.onPlayingChange}
      onToast={toast}
      onSelectLayout={onSelectLayout}
      onSelectTheme={onSelectTheme}
      onToggleRainbowLines={onToggleRainbowLines}
    />
  )
}
