import * as React from 'react'

import type { FaceReadViewProps } from '../protocol'
import { triggerUrlDownload } from '../../downloads'
import { MindmapCanvas } from './MindmapCanvas'
import { MindmapFaceShell } from './MindmapFaceShell'
import { readMindmapSettings } from './mindmapSettings'
import {
  MINDMAP_VIEWPORT_STATE_KEY,
  readMindmapViewportState,
  type MindmapViewportSnapshot,
} from './mindmapViewport'

/** 思维导图面阅读态视窗：自主承载紧凑内部顶栏与全幅只读导图，支持引用跳转、附件渲染与跨模式视角保持。 */
export function MindmapReadView({ content, visible, viewState, onViewStateChange, context, note }: FaceReadViewProps): React.ReactNode {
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
        readonly
        layout={settings.layout}
        theme={settings.theme}
        rainbowLines={settings.rainbowLines}
        scale={settings.scale}
        visible={visible}
        viewport={viewport}
        onViewportChange={onViewportChange}
        assets={context.gateway.assets}
        scope={context.scope}
        onOpenRef={openRef}
        resolveRefTitle={resolveRefTitle}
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
