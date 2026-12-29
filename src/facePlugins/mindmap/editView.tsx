import * as React from 'react'

import type { FaceEditViewProps } from '../protocol'
import { MindmapCanvas } from './MindmapCanvas'
import { readMindmapSettings } from './mindmapSettings'

/** 思维导图面编辑态视窗：内嵌导图编辑器，支持悬浮工具条、粘贴上传附件与右键菜单。 */
export function MindmapEditView({ content, visible, onChange, context }: FaceEditViewProps): React.ReactNode {
  const settings = readMindmapSettings(context.settings)
  const updateSettings = context.updateSettings
  const onSelectLayout = updateSettings ? (layout: string) => void updateSettings({ layout }) : undefined
  const onSelectTheme = updateSettings ? (theme: string) => void updateSettings({ theme }) : undefined
  const onToggleRainbowLines = updateSettings
    ? (next: boolean) => void updateSettings({ rainbowLines: next ? 'on' : 'off' })
    : undefined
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
      onContentChange={onChange}
      onUploadFiles={context.uploadFiles}
      onResourcesAdded={context.onResourcesAdded}
      onToast={toast}
      onSelectLayout={onSelectLayout}
      onSelectTheme={onSelectTheme}
      onToggleRainbowLines={onToggleRainbowLines}
    />
  )
}
