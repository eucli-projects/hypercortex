import * as React from 'react'
import DifferenceRoundedIcon from '@mui/icons-material/DifferenceRounded'
import RestoreRoundedIcon from '@mui/icons-material/RestoreRounded'
import AutoStoriesRoundedIcon from '@mui/icons-material/AutoStoriesRounded'
import { Box, Button, Typography } from '@mui/material'

import type { HyperCortexNoteVersionSnapshot, HyperCortexNoteVersionSummary } from '../../noteVersions'
import { getFaceViewPlugin } from '../../facePlugins'
import {
  formatVersionTimestamp,
  resolveDiffBaseline,
  resolveFaceTitle,
  resolveOrderedFaceIds,
} from './versionHistoryModel'

export type VersionSnapshotViewMode = 'preview' | 'diff'

type VersionSnapshotStageProps = {
  snapshot: HyperCortexNoteVersionSnapshot | null
  previousVersion: HyperCortexNoteVersionSummary | null
  previousSnapshot: HyperCortexNoteVersionSnapshot | null
  selectedFaceId: string
  viewMode: VersionSnapshotViewMode
  loading: boolean
  loadingPrevious: boolean
  restoring: boolean
  publishing: boolean
  onSelectFace: (faceId: string) => void
  onChangeViewMode: (mode: VersionSnapshotViewMode) => void
  onRequestRestore: () => void
}

/** 右侧无线条快照阅读纸面：顶区承载快照标题、源码 Diff 切换、回溯动作与面切换胶囊，下方大视野展示富内容或统一源码差异。 */
export function VersionSnapshotStage({
  snapshot,
  previousVersion,
  previousSnapshot,
  selectedFaceId,
  viewMode,
  loading,
  loadingPrevious,
  restoring,
  publishing,
  onSelectFace,
  onChangeViewMode,
  onRequestRestore,
}: VersionSnapshotStageProps): React.ReactNode {
  const faceIds = resolveOrderedFaceIds(snapshot)
  const selectedFace = selectedFaceId ? snapshot?.faces?.[selectedFaceId] : null
  const facePlugin = selectedFace ? getFaceViewPlugin(selectedFace.manifest.kind) : null
  const FaceContentPreview = facePlugin?.ContentPreview
  const FaceDiffView = facePlugin?.DiffView
  const supportsDiff = Boolean(FaceDiffView)
  const effectiveViewMode: VersionSnapshotViewMode = supportsDiff ? viewMode : 'preview'
  const isCanvasPreview = Boolean(
    effectiveViewMode === 'preview' && selectedFace && FaceContentPreview && selectedFace.manifest.kind !== 'markdown',
  )
  const isCanvasDiff = Boolean(effectiveViewMode === 'diff' && facePlugin?.diffLayout === 'canvas')
  const singleFaceTitle = snapshot && faceIds.length === 1 ? resolveFaceTitle(snapshot, faceIds[0]) : ''
  const diffBaseline = React.useMemo(
    () => resolveDiffBaseline(previousVersion, previousSnapshot, selectedFaceId),
    [previousSnapshot, previousVersion, selectedFaceId],
  )

  return (
    <Box
      component="section"
      aria-label="版本快照预览"
      sx={{
        minWidth: 0,
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        borderRadius: '20px',
        bgcolor: 'var(--hc-surface)',
        boxShadow: '0 10px 30px var(--hc-shadow)',
        overflow: 'hidden',
      }}
    >
      {loading ? (
        <Box sx={{ p: 3.5, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          <Box sx={{ width: '42%', height: 24, borderRadius: 2, bgcolor: 'var(--hc-surface-soft)' }} />
          <Box sx={{ width: '26%', height: 16, borderRadius: 2, bgcolor: 'var(--hc-surface-soft)' }} />
          <Box sx={{ mt: 2, width: '100%', height: 180, borderRadius: 3, bgcolor: 'var(--hc-surface-soft)' }} />
        </Box>
      ) : !snapshot ? (
        <Box
          sx={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
            gap: 1.25,
            px: 4,
          }}
        >
          <Box
            sx={{
              width: 48,
              height: 48,
              borderRadius: '16px',
              bgcolor: 'var(--hc-surface-soft)',
              color: 'var(--hc-text-subtle)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <AutoStoriesRoundedIcon fontSize="small" />
          </Box>
          <Typography sx={{ fontSize: 14.5, fontWeight: 800, color: 'var(--hc-text)' }}>
            选择一个版本以预览快照
          </Typography>
          <Typography sx={{ fontSize: 12.5, color: 'var(--hc-text-muted)', maxWidth: 320, lineHeight: 1.65 }}>
            左侧时间线中点击任意历史节点，即可在此完整阅读该时刻的各个笔记面内容。
          </Typography>
        </Box>
      ) : (
        <>
          <Box sx={{ px: 3.25, pt: 2.5, pb: 1.5, display: 'flex', flexDirection: 'column', gap: 1.25 }}>
            <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 2 }}>
              <Box sx={{ minWidth: 0 }}>
                <Typography
                  sx={{
                    fontSize: 21,
                    lineHeight: 1.25,
                    fontWeight: 900,
                    letterSpacing: '-0.02em',
                    color: 'var(--hc-text)',
                  }}
                >
                  {snapshot.manifest.title || '未命名笔记'}
                </Typography>
                <Box sx={{ mt: 0.85, display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                  <Box
                    component="span"
                    sx={{
                      px: 1.1,
                      py: 0.25,
                      borderRadius: 999,
                      bgcolor: 'var(--hc-primary-soft)',
                      color: 'var(--hc-primary)',
                      fontSize: 12,
                      fontWeight: 800,
                    }}
                  >
                    {snapshot.commitName}
                  </Box>
                  <Typography
                    sx={{
                      fontSize: 12,
                      fontVariantNumeric: 'tabular-nums',
                      color: 'var(--hc-text-subtle)',
                    }}
                  >
                    {formatVersionTimestamp(snapshot.createdAtMs)}
                    {singleFaceTitle ? ` · ${singleFaceTitle}` : ''}
                  </Typography>
                </Box>
                {snapshot.manifest.description ? (
                  <Typography sx={{ mt: 0.9, fontSize: 13, lineHeight: 1.6, color: 'var(--hc-text-muted)' }}>
                    {snapshot.manifest.description}
                  </Typography>
                ) : null}
              </Box>

              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flex: '0 0 auto' }}>
                {supportsDiff ? (
                  <Box
                    data-version-view-mode-switch="1"
                    role="tablist"
                    aria-label="版本视图模式"
                    sx={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 0.35,
                      p: '3px',
                      borderRadius: 999,
                      bgcolor: 'var(--hc-surface-soft)',
                    }}
                  >
                    <Box
                      data-version-mode-preview="1"
                      role="tab"
                      aria-selected={effectiveViewMode === 'preview'}
                      tabIndex={0}
                      onClick={() => onChangeViewMode('preview')}
                      onKeyDown={event => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          onChangeViewMode('preview')
                        }
                      }}
                      sx={{
                        px: 1.45,
                        py: 0.55,
                        borderRadius: 999,
                        fontSize: 12,
                        fontWeight: effectiveViewMode === 'preview' ? 800 : 600,
                        lineHeight: 1.2,
                        cursor: 'pointer',
                        color: effectiveViewMode === 'preview' ? 'var(--hc-text)' : 'var(--hc-text-muted)',
                        bgcolor: effectiveViewMode === 'preview' ? 'var(--hc-surface)' : 'transparent',
                        boxShadow: effectiveViewMode === 'preview' ? '0 4px 12px var(--hc-shadow)' : 'none',
                        transition:
                          'background-color 180ms cubic-bezier(0.32, 0.72, 0, 1), color 160ms ease, box-shadow 200ms ease',
                        '&:hover': { color: 'var(--hc-text)' },
                      }}
                    >
                      预览
                    </Box>
                    <Box
                      data-version-mode-diff="1"
                      role="tab"
                      aria-selected={effectiveViewMode === 'diff'}
                      tabIndex={0}
                      onClick={() => onChangeViewMode('diff')}
                      onKeyDown={event => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          onChangeViewMode('diff')
                        }
                      }}
                      sx={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 0.45,
                        px: 1.45,
                        py: 0.55,
                        borderRadius: 999,
                        fontSize: 12,
                        fontWeight: effectiveViewMode === 'diff' ? 800 : 600,
                        lineHeight: 1.2,
                        cursor: 'pointer',
                        color: effectiveViewMode === 'diff' ? 'var(--hc-primary)' : 'var(--hc-text-muted)',
                        bgcolor: effectiveViewMode === 'diff' ? 'var(--hc-surface)' : 'transparent',
                        boxShadow: effectiveViewMode === 'diff' ? '0 4px 12px var(--hc-shadow)' : 'none',
                        transition:
                          'background-color 180ms cubic-bezier(0.32, 0.72, 0, 1), color 160ms ease, box-shadow 200ms ease',
                        '&:hover': { color: effectiveViewMode === 'diff' ? 'var(--hc-primary)' : 'var(--hc-text)' },
                      }}
                    >
                      <DifferenceRoundedIcon sx={{ fontSize: 14 }} />
                      Diff
                    </Box>
                  </Box>
                ) : null}

                <Button
                  data-version-restore-btn
                  size="small"
                  startIcon={<RestoreRoundedIcon sx={{ fontSize: '16px !important' }} />}
                  onClick={onRequestRestore}
                  disabled={restoring || publishing}
                  sx={{
                    flex: '0 0 auto',
                    px: 2,
                    py: 0.75,
                    borderRadius: 999,
                    fontSize: 12.5,
                    fontWeight: 800,
                    textTransform: 'none',
                    bgcolor: 'var(--hc-primary-soft)',
                    color: 'var(--hc-primary)',
                    transition:
                      'background-color 180ms cubic-bezier(0.32, 0.72, 0, 1), color 180ms ease, transform 160ms cubic-bezier(0.32, 0.72, 0, 1)',
                    '&:hover': {
                      bgcolor: 'var(--hc-primary)',
                      color: 'var(--hc-surface)',
                    },
                    '&:active': {
                      transform: 'scale(0.97)',
                    },
                  }}
                >
                  {restoring ? '恢复中…' : '恢复此版本'}
                </Button>
              </Box>
            </Box>

            {faceIds.length > 1 ? (
              <Box
                role="tablist"
                aria-label="版本笔记面"
                sx={{
                  alignSelf: 'flex-start',
                  display: 'inline-flex',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 0.5,
                  p: '4px',
                  borderRadius: 999,
                  bgcolor: 'var(--hc-surface-soft)',
                }}
              >
                {faceIds.map(id => {
                  const active = selectedFaceId === id
                  return (
                    <Box
                      key={id}
                      data-version-face-tab={id}
                      role="tab"
                      aria-selected={active}
                      tabIndex={0}
                      onClick={() => onSelectFace(id)}
                      onKeyDown={event => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          onSelectFace(id)
                        }
                      }}
                      sx={{
                        px: 1.6,
                        py: 0.55,
                        borderRadius: 999,
                        fontSize: 12.5,
                        fontWeight: active ? 800 : 600,
                        cursor: 'pointer',
                        color: active ? 'var(--hc-text)' : 'var(--hc-text-muted)',
                        bgcolor: active ? 'var(--hc-surface)' : 'transparent',
                        boxShadow: active ? '0 4px 12px var(--hc-shadow)' : 'none',
                        transition:
                          'background-color 180ms cubic-bezier(0.32, 0.72, 0, 1), color 160ms ease, box-shadow 200ms ease',
                        '&:hover': {
                          color: 'var(--hc-text)',
                        },
                      }}
                    >
                      {resolveFaceTitle(snapshot, id)}
                    </Box>
                  )
                })}
              </Box>
            ) : null}
          </Box>

          <Box
            sx={{
              flex: 1,
              minHeight: 0,
              display: 'flex',
              flexDirection: 'column',
              overflowY: isCanvasPreview || isCanvasDiff ? 'hidden' : 'auto',
              overscrollBehavior: 'contain',
              px: 3.25,
              pb: 3,
              pt: 1,
            }}
          >
            {selectedFace ? (
              effectiveViewMode === 'diff' && FaceDiffView ? (
                loadingPrevious ? (
                  <Box
                    data-version-diff-loading="1"
                    sx={{ p: 2.5, borderRadius: '16px', bgcolor: 'var(--hc-surface-soft)', display: 'flex', flexDirection: 'column', gap: 1.25 }}
                  >
                    <Box sx={{ width: '36%', height: 16, borderRadius: 2, bgcolor: 'var(--hc-surface)' }} />
                    <Box sx={{ width: '100%', height: 22, borderRadius: 2, bgcolor: 'var(--hc-surface)' }} />
                    <Box sx={{ width: '88%', height: 22, borderRadius: 2, bgcolor: 'var(--hc-surface)' }} />
                    <Box sx={{ width: '94%', height: 22, borderRadius: 2, bgcolor: 'var(--hc-surface)' }} />
                  </Box>
                ) : isCanvasDiff ? (
                  <Box
                    data-version-diff-view="1"
                    sx={{
                      flex: 1,
                      minHeight: 420,
                      display: 'flex',
                      flexDirection: 'column',
                      '& > *': { flex: 1, minHeight: 0 },
                    }}
                  >
                    <FaceDiffView
                      beforeContent={diffBaseline.beforeContent}
                      afterContent={selectedFace.content}
                      caption={diffBaseline.caption}
                      unchangedLabel="较上一版本无改动"
                    />
                  </Box>
                ) : (
                  <Box data-version-diff-view="1">
                    <FaceDiffView
                      beforeContent={diffBaseline.beforeContent}
                      afterContent={selectedFace.content}
                      caption={diffBaseline.caption}
                      unchangedLabel="较上一版本无改动"
                    />
                  </Box>
                )
              ) : FaceContentPreview ? (
                isCanvasPreview ? (
                  <Box
                    sx={{
                      flex: 1,
                      minHeight: 420,
                      borderRadius: '16px',
                      overflow: 'hidden',
                      bgcolor: 'var(--hc-app-bg)',
                      display: 'flex',
                      flexDirection: 'column',
                      '& > *': { flex: 1, minHeight: 0 },
                    }}
                  >
                    <FaceContentPreview content={selectedFace.content} />
                  </Box>
                ) : (
                  <FaceContentPreview content={selectedFace.content} />
                )
              ) : (
                <Box
                  component="pre"
                  sx={{
                    m: 0,
                    p: 2.5,
                    borderRadius: '16px',
                    bgcolor: 'var(--hc-surface-soft)',
                    color: 'var(--hc-text)',
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                    fontSize: 13.5,
                    lineHeight: 1.75,
                    fontFamily: 'var(--hc-md-code-font, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace)',
                  }}
                >
                  {selectedFace.content}
                </Box>
              )
            ) : (
              <Typography sx={{ py: 4, textAlign: 'center', fontSize: 13, color: 'var(--hc-text-subtle)' }}>
                这个版本没有可预览内容
              </Typography>
            )}
          </Box>
        </>
      )}
    </Box>
  )
}
