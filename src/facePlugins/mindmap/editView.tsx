import * as React from 'react'

import type { FaceEditViewProps } from '../protocol'
import { triggerUrlDownload } from '../../downloads'
import { MindmapCanvas } from './MindmapCanvas'
import { MindmapFaceShell } from './MindmapFaceShell'
import { readMindmapSettings } from './mindmapSettings'
import {
  MINDMAP_VIEWPORT_STATE_KEY,
  readMindmapViewportState,
  type MindmapViewportSnapshot,
} from './mindmapViewport'

/** 思维导图面编辑态视窗：自主承载紧凑内部顶栏与全幅可编辑导图，支持逐节点富渲染、跨模式视角保持与粘贴上传。 */
export function MindmapEditView({ content, visible, onChange, viewState, onViewStateChange, context, note }: FaceEditViewProps): React.ReactNode {
  const settings = readMindmapSettings(context.settings)
  const viewport = readMindmapViewportState(viewState)
  const updateSettings = context.updateSettings
  const onSelectLayout = updateSettings ? (layout: string) => void updateSettings({ layout }) : undefined
  const onSelectTheme = updateSettings ? (theme: string) => void updateSettings({ theme }) : undefined
  const onToggleRainbowLines = updateSettings
    ? (next: boolean) => void updateSettings({ rainbowLines: next ? 'on' : 'off' })
    : undefined
  const onViewportChange = React.useCallback(
    (snapshot: MindmapViewportSnapshot) => onViewStateChange({ [MINDMAP_VIEWPORT_STATE_KEY]: snapshot }),
    [onViewStateChange],
  )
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
  const handleDownloadFile = React.useCallback(
    (url: string, fileName: string) => {
      triggerUrlDownload({ url, fileName, downloads: context.gateway.downloads })
    },
    [context.gateway],
  )
  return (
    <MindmapFaceShell note={note} theme={settings.theme}>
      <MindmapCanvas
        content={content}
        readonly={false}
        layout={settings.layout}
        theme={settings.theme}
        rainbowLines={settings.rainbowLines}
        scale={settings.scale}
        visible={visible}
        shortcuts={context.shortcuts}
        viewport={viewport}
        onViewportChange={onViewportChange}
        assets={context.gateway.assets}
        clipboard={context.gateway.clipboard}
        scope={context.scope}
        onContentChange={onChange}
        onOpenRef={openRef}
        resolveRefTitle={resolveRefTitle}
        onUploadFiles={context.uploadFiles}
        onResourcesAdded={context.onResourcesAdded}
        onPlayingChange={context.onPlayingChange}
        onToast={toast}
        onDownloadFile={handleDownloadFile}
        downloads={context.gateway.downloads}
        onSelectLayout={onSelectLayout}
        onSelectTheme={onSelectTheme}
        onToggleRainbowLines={onToggleRainbowLines}
      />
    </MindmapFaceShell>
  )
}
