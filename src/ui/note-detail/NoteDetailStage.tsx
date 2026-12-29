import * as React from 'react'
import { Box, Typography } from '@mui/material'

import type {
  FaceDeclaration,
  FaceEditViewProps,
  FaceNoteChrome,
  FaceReadViewProps,
  FaceViewContext,
} from '../../facePlugins'
import { DocumentFaceShell } from '../../facePlugins/chrome/DocumentFaceShell'
import type { NoteFaceId } from './noteDetailTools'
import { NoteDetailEmptyFacesStage, NoteDetailUnsupportedFaceStage } from './NoteDetailEmptyStage'

/**
 * 笔记详情主舞台分发器：按加载态与面插件能力把整块主舞台交给对应面视窗；
 * 空面与未知面回落到标准文档壳承接。
 */
export type NoteDetailStageProps = {
  loading: boolean
  loadError: string | null
  loaded: boolean
  facesReady: boolean
  faces: readonly NoteFaceId[]
  creatableFaceDeclarations: readonly FaceDeclaration[]
  onAddFace: (kind: string) => void
  FaceReadView: React.ComponentType<FaceReadViewProps> | null
  FaceEditView: React.ComponentType<FaceEditViewProps> | null
  faceEditing: boolean
  activeContent: { content: string; setContent: (next: string) => void }
  visible: boolean
  faceViewState: Record<string, unknown>
  onFaceViewStateChange: (patch: Record<string, unknown>) => void
  faceViewContext: FaceViewContext
  faceNoteChrome: FaceNoteChrome
  infoSidebar: React.ReactNode
}

export function NoteDetailStage(props: NoteDetailStageProps): React.ReactNode {
  const {
    loading,
    loadError,
    loaded,
    facesReady,
    faces,
    creatableFaceDeclarations,
    onAddFace,
    FaceReadView,
    FaceEditView,
    faceEditing,
    activeContent,
    visible,
    faceViewState,
    onFaceViewStateChange,
    faceViewContext,
    faceNoteChrome,
    infoSidebar,
  } = props

  if (loading) {
    return <Typography sx={{ p: 2, pt: 7 }} color="text.secondary">正在加载笔记...</Typography>
  }
  if (loadError) {
    return <Typography sx={{ p: 2, pt: 7 }} color="error">{loadError}</Typography>
  }
  if (!loaded) {
    return null
  }

  let faceView: React.ReactNode
  if (facesReady && faces.length === 0) {
    faceView = (
      <DocumentFaceShell note={faceNoteChrome}>
        <NoteDetailEmptyFacesStage declarations={creatableFaceDeclarations} onCreateFace={onAddFace} />
      </DocumentFaceShell>
    )
  } else if (FaceReadView) {
    faceView =
      faceEditing && FaceEditView ? (
        <FaceEditView
          content={activeContent.content}
          visible={visible}
          onChange={activeContent.setContent}
          viewState={faceViewState}
          onViewStateChange={onFaceViewStateChange}
          context={faceViewContext}
          note={faceNoteChrome}
        />
      ) : (
        <FaceReadView
          content={activeContent.content}
          visible={visible}
          viewState={faceViewState}
          onViewStateChange={onFaceViewStateChange}
          context={faceViewContext}
          note={faceNoteChrome}
        />
      )
  } else {
    faceView = (
      <DocumentFaceShell note={faceNoteChrome}>
        <NoteDetailUnsupportedFaceStage />
      </DocumentFaceShell>
    )
  }

  return (
    <Box sx={{ width: '100%', flex: 1, minHeight: 0, display: 'flex', minWidth: 0, alignItems: 'stretch' }}>
      <Box sx={{ flex: 1, minWidth: 0, minHeight: 0, position: 'relative', display: 'flex', flexDirection: 'column' }}>
        {faceView}
      </Box>
      {infoSidebar}
    </Box>
  )
}
