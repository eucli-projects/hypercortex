import * as React from 'react'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import HistoryRoundedIcon from '@mui/icons-material/HistoryRounded'
import { Box, Button, Dialog, IconButton, InputBase, Typography } from '@mui/material'

import type { VaultScope } from '../../core'
import type { HyperCortexGateway } from '../../gateway'
import type { HyperCortexNoteVersionSnapshot, HyperCortexNoteVersionSummary } from '../../noteVersions'
import { useWorkspaceVisible } from '../workspaceVisibility'
import {
  VERSION_HISTORY_MODAL_HEIGHT,
  buildVersionTimelineItems,
  findPreviousVersionSummary,
  resolveOrderedFaceIds,
} from './versionHistoryModel'
import { VersionSnapshotStage, type VersionSnapshotViewMode } from './VersionSnapshotStage'
import { VersionTimelineList } from './VersionTimelineList'

type Props = {
  open: boolean
  gateway: HyperCortexGateway
  scope: VaultScope
  packageDir: string
  dirty: boolean
  onClose: () => void
  onSaveCurrent: () => Promise<void>
  onRestoreVersion: (versionId: string) => Promise<void>
}

/**
 * 笔记版本历史模态窗：
 * - 严格遵守定高单栏视野规范（无底部动作栏，顶栏收口发布与关闭，高度增至旧版约 1.35 倍）；
 * - 严格遵守无线条视觉规范（纯底色层级与柔和投影建立空气感，零分割线、零硬描边、零渐变）。
 */
export function NoteVersionHistoryDialog(props: Props): React.ReactNode {
  const { open, gateway, scope, packageDir, dirty, onClose, onSaveCurrent, onRestoreVersion } = props
  const workspaceVisible = useWorkspaceVisible()
  const [versions, setVersions] = React.useState<HyperCortexNoteVersionSummary[]>([])
  const [selectedVersionId, setSelectedVersionId] = React.useState('')
  const [snapshot, setSnapshot] = React.useState<HyperCortexNoteVersionSnapshot | null>(null)
  const [previousSnapshot, setPreviousSnapshot] = React.useState<HyperCortexNoteVersionSnapshot | null>(null)
  const [selectedFaceId, setSelectedFaceId] = React.useState('')
  const [viewMode, setViewMode] = React.useState<VersionSnapshotViewMode>('preview')
  const [commitName, setCommitName] = React.useState('')
  const [loadingList, setLoadingList] = React.useState(false)
  const [loadingSnapshot, setLoadingSnapshot] = React.useState(false)
  const [loadingPrevious, setLoadingPrevious] = React.useState(false)
  const [publishing, setPublishing] = React.useState(false)
  const [restoring, setRestoring] = React.useState(false)
  const [restoreConfirmOpen, setRestoreConfirmOpen] = React.useState(false)
  const [error, setError] = React.useState('')
  const snapshotCacheRef = React.useRef<Map<string, HyperCortexNoteVersionSnapshot>>(new Map())

  const previousVersion = React.useMemo(
    () => findPreviousVersionSummary(versions, selectedVersionId),
    [versions, selectedVersionId],
  )
  const previousVersionId = previousVersion?.versionId || ''

  const refreshVersions = React.useCallback(async () => {
    const dir = String(packageDir || '').trim()
    if (!dir) return
    setLoadingList(true)
    setError('')
    try {
      const next = await gateway.notes.listNoteVersions(scope, dir)
      setVersions(next)
      setSelectedVersionId(prev => (next.some(item => item.versionId === prev) ? prev : next[0]?.versionId || ''))
    } catch (err: any) {
      setError(String(err?.message || err || '加载版本历史失败'))
    } finally {
      setLoadingList(false)
    }
  }, [gateway, packageDir, scope])

  React.useEffect(() => {
    if (!open) return
    void refreshVersions()
  }, [open, refreshVersions])

  React.useEffect(() => {
    const dir = String(packageDir || '').trim()
    if (!open || !selectedVersionId || !dir) {
      setSnapshot(null)
      setPreviousSnapshot(null)
      setSelectedFaceId('')
      setLoadingPrevious(false)
      return
    }
    let cancelled = false
    const cache = snapshotCacheRef.current
    const loadCached = async (versionId: string): Promise<HyperCortexNoteVersionSnapshot> => {
      const key = `${scope}:${dir}:${versionId}`
      const hit = cache.get(key)
      if (hit) return hit
      const loaded = await gateway.notes.loadNoteVersion(scope, dir, versionId)
      cache.set(key, loaded)
      return loaded
    }

    const currentKey = `${scope}:${dir}:${selectedVersionId}`
    const cachedCurrent = cache.get(currentKey)
    if (cachedCurrent) {
      setSnapshot(cachedCurrent)
      const faceIds = resolveOrderedFaceIds(cachedCurrent)
      setSelectedFaceId(prev => (faceIds.includes(prev) ? prev : faceIds[0] || ''))
      setLoadingSnapshot(false)
    } else {
      setLoadingSnapshot(true)
    }
    setError('')

    const loadCurrentPromise = cachedCurrent
      ? Promise.resolve()
      : loadCached(selectedVersionId)
          .then(next => {
            if (cancelled) return
            setSnapshot(next)
            const faceIds = resolveOrderedFaceIds(next)
            setSelectedFaceId(prev => (faceIds.includes(prev) ? prev : faceIds[0] || ''))
          })
          .catch((err: any) => {
            if (cancelled) return
            setError(String(err?.message || err || '加载版本快照失败'))
          })
          .finally(() => {
            if (!cancelled) setLoadingSnapshot(false)
          })

    if (!previousVersionId) {
      setPreviousSnapshot(null)
      setLoadingPrevious(false)
    } else {
      const prevKey = `${scope}:${dir}:${previousVersionId}`
      const cachedPrev = cache.get(prevKey)
      if (cachedPrev) {
        setPreviousSnapshot(cachedPrev)
        setLoadingPrevious(false)
      } else {
        setPreviousSnapshot(null)
        setLoadingPrevious(true)
        void loadCached(previousVersionId)
          .then(prevSnap => {
            if (cancelled) return
            setPreviousSnapshot(prevSnap)
          })
          .catch(() => {
            if (cancelled) return
            setPreviousSnapshot(null)
          })
          .finally(() => {
            if (!cancelled) setLoadingPrevious(false)
          })
      }
    }

    void loadCurrentPromise
    return () => {
      cancelled = true
    }
  }, [gateway, open, packageDir, previousVersionId, scope, selectedVersionId])

  const publish = React.useCallback(async () => {
    const name = String(commitName || '').trim()
    if (!name || publishing || restoring) return
    setPublishing(true)
    setError('')
    try {
      if (dirty) await onSaveCurrent()
      const published = await gateway.notes.publishNoteVersion(scope, packageDir, name)
      setCommitName('')
      await refreshVersions()
      setSelectedVersionId(published.versionId)
      await gateway.host.toast('版本已发布')
    } catch (err: any) {
      const message = String(err?.message || err || '发布版本失败')
      setError(message)
    } finally {
      setPublishing(false)
    }
  }, [commitName, dirty, gateway, onSaveCurrent, packageDir, publishing, refreshVersions, restoring, scope])

  const restore = React.useCallback(async () => {
    if (!selectedVersionId || restoring || publishing) return
    setRestoring(true)
    setError('')
    try {
      await onRestoreVersion(selectedVersionId)
      await gateway.host.toast('已恢复到所选版本')
      onClose()
    } catch (err: any) {
      const message = String(err?.message || err || '恢复版本失败')
      setError(message)
      await gateway.host.toast(message)
    } finally {
      setRestoring(false)
    }
  }, [gateway, onClose, onRestoreVersion, publishing, restoring, selectedVersionId])

  const timelineItems = React.useMemo(
    () => buildVersionTimelineItems(versions, selectedVersionId),
    [versions, selectedVersionId],
  )
  const canPublish = Boolean(String(commitName || '').trim()) && !publishing && !restoring && Boolean(String(packageDir || '').trim())

  return (
    <Dialog
      open={workspaceVisible && open}
      onClose={onClose}
      maxWidth={false}
      PaperProps={{
        'data-version-history-dialog': '1',
        sx: {
          width: 'min(1140px, 94vw)',
          maxWidth: 'none',
          height: VERSION_HISTORY_MODAL_HEIGHT,
          maxHeight: '92vh',
          borderRadius: '24px',
          bgcolor: 'var(--hc-app-bg)',
          color: 'var(--hc-text)',
          boxShadow: '0 28px 80px var(--hc-shadow-strong, var(--hc-shadow))',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        },
      }}
    >
      {/* 唯一顶栏：左侧标题与数量，右侧内联快速发布胶囊与关闭按钮，彻底取消底部栏释放完整浏览视野 */}
      <Box
        sx={{
          flexShrink: 0,
          px: 3,
          pt: 2.25,
          pb: 1.75,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 2,
          flexWrap: 'wrap',
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, minWidth: 0 }}>
          <Box
            sx={{
              width: 36,
              height: 36,
              borderRadius: '12px',
              bgcolor: 'var(--hc-primary-soft)',
              color: 'var(--hc-primary)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <HistoryRoundedIcon fontSize="small" />
          </Box>
          <Box sx={{ minWidth: 0 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <Typography sx={{ fontSize: 19, lineHeight: 1.2, fontWeight: 900, letterSpacing: '-0.02em', color: 'var(--hc-text)' }}>
                版本历史
              </Typography>
              <Box
                component="span"
                sx={{
                  px: 1,
                  py: 0.2,
                  borderRadius: 999,
                  bgcolor: 'var(--hc-surface-soft)',
                  color: 'var(--hc-text-muted)',
                  fontSize: 11.5,
                  fontWeight: 700,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {versions.length} 个快照
              </Box>
            </Box>
          </Box>
        </Box>

        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, flex: '1 1 360px', justifyContent: 'flex-end', minWidth: 0 }}>
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 0.75,
              flex: '1 1 280px',
              maxWidth: 440,
              p: '4px 4px 4px 14px',
              borderRadius: 999,
              bgcolor: 'var(--hc-surface)',
              boxShadow: '0 6px 20px var(--hc-shadow)',
              transition: 'box-shadow 180ms ease',
              '&:focus-within': {
                boxShadow: '0 0 0 2px var(--hc-primary), 0 8px 24px var(--hc-shadow)',
              },
            }}
          >
            <InputBase
              value={commitName}
              onChange={event => setCommitName(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  void publish()
                }
              }}
              placeholder={dirty ? '命名新版本（自动先保存改动）' : '输入版本名以留存快照…'}
              inputProps={{ 'aria-label': '版本提交名' }}
              sx={{
                flex: 1,
                minWidth: 0,
                fontSize: 13.5,
                color: 'var(--hc-text)',
                '& input::placeholder': { color: 'var(--hc-text-subtle)', opacity: 1 },
              }}
            />
            <Button
              data-version-publish-btn
              variant="contained"
              disableElevation
              size="small"
              onClick={() => void publish()}
              disabled={!canPublish}
              sx={{
                flexShrink: 0,
                borderRadius: 999,
                px: 2,
                py: 0.65,
                fontSize: 12.5,
                fontWeight: 800,
                textTransform: 'none',
                bgcolor: 'var(--hc-primary)',
                color: 'var(--hc-surface)',
                transition: 'transform 150ms cubic-bezier(0.32, 0.72, 0, 1), opacity 150ms ease',
                '&:hover': { bgcolor: 'var(--hc-primary)', opacity: 0.92 },
                '&:active': { transform: 'scale(0.96)' },
                '&.Mui-disabled': {
                  bgcolor: 'var(--hc-surface-muted)',
                  color: 'var(--hc-text-subtle)',
                },
              }}
            >
              {publishing ? '发布中…' : dirty ? '保存并发布' : '发布版本'}
            </Button>
          </Box>

          <IconButton
            size="small"
            aria-label="关闭版本历史"
            onClick={onClose}
            sx={{
              width: 36,
              height: 36,
              bgcolor: 'var(--hc-surface-soft)',
              color: 'var(--hc-text-muted)',
              transition: 'background-color 160ms ease, color 160ms ease, transform 150ms ease',
              '&:hover': { bgcolor: 'var(--hc-surface-muted)', color: 'var(--hc-text)' },
              '&:active': { transform: 'scale(0.94)' },
            }}
          >
            <CloseRoundedIcon fontSize="small" />
          </IconButton>
        </Box>
      </Box>

      {error ? (
        <Box sx={{ px: 3, pb: 1.25 }}>
          <Box
            sx={{
              px: 1.75,
              py: 0.75,
              borderRadius: '12px',
              bgcolor: 'var(--hc-danger-soft)',
              color: 'var(--hc-danger)',
              fontSize: 12.5,
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 1,
            }}
          >
            <span>{error}</span>
            <IconButton
              size="small"
              aria-label="关闭错误提示"
              onClick={() => setError('')}
              sx={{ color: 'var(--hc-danger)', p: 0.35 }}
            >
              <CloseRoundedIcon sx={{ fontSize: 15 }} />
            </IconButton>
          </Box>
        </Box>
      ) : null}

      {/* 主体双区：柔和底色差与投影自然分隔，各自内部平滑滚动 */}
      <Box
        sx={{
          flex: 1,
          minHeight: 0,
          px: 2.5,
          pb: 2.5,
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', md: '286px minmax(0, 1fr)' },
          gridTemplateRows: { xs: '220px minmax(0, 1fr)', md: '1fr' },
          gap: 2,
          overflow: 'hidden',
        }}
      >
        <VersionTimelineList items={timelineItems} loading={loadingList} onSelect={setSelectedVersionId} />
        <VersionSnapshotStage
          snapshot={snapshot}
          previousVersion={previousVersion}
          previousSnapshot={previousSnapshot}
          selectedFaceId={selectedFaceId}
          viewMode={viewMode}
          loading={loadingSnapshot}
          loadingPrevious={loadingPrevious}
          restoring={restoring}
          publishing={publishing}
          onSelectFace={setSelectedFaceId}
          onChangeViewMode={setViewMode}
          onRequestRestore={() => {
            if (dirty) {
              setRestoreConfirmOpen(true)
              return
            }
            void restore()
          }}
        />
      </Box>

      {/* 短确认弹窗：遵循单栏视野规范，无底栏，确认按钮内联紧贴正文末尾 */}
      <Dialog
        open={workspaceVisible && restoreConfirmOpen}
        onClose={() => setRestoreConfirmOpen(false)}
        maxWidth="xs"
        fullWidth
        PaperProps={{
          sx: {
            borderRadius: '20px',
            bgcolor: 'var(--hc-surface)',
            color: 'var(--hc-text)',
            boxShadow: '0 24px 64px var(--hc-shadow-strong, var(--hc-shadow))',
            p: 2.75,
          },
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
          <Typography sx={{ fontSize: 17, fontWeight: 900, color: 'var(--hc-text)' }}>确认恢复此版本</Typography>
          <IconButton
            size="small"
            aria-label="取消恢复"
            onClick={() => setRestoreConfirmOpen(false)}
            disabled={restoring}
            sx={{ color: 'var(--hc-text-muted)' }}
          >
            <CloseRoundedIcon fontSize="small" />
          </IconButton>
        </Box>
        <Typography sx={{ mt: 1.25, fontSize: 13.5, lineHeight: 1.65, color: 'var(--hc-text-muted)' }}>
          当前笔记存在未保存改动。恢复后这些未保存内容会被所选快照覆盖，确定继续恢复吗？
        </Typography>
        <Box sx={{ mt: 2.5, display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 1 }}>
          <Button
            size="small"
            onClick={() => setRestoreConfirmOpen(false)}
            disabled={restoring}
            sx={{
              borderRadius: 999,
              px: 2,
              fontWeight: 700,
              color: 'var(--hc-text-muted)',
              bgcolor: 'var(--hc-surface-soft)',
              '&:hover': { bgcolor: 'var(--hc-surface-muted)' },
            }}
          >
            取消
          </Button>
          <Button
            data-version-restore-confirm
            size="small"
            variant="contained"
            disableElevation
            disabled={restoring}
            onClick={() => {
              setRestoreConfirmOpen(false)
              void restore()
            }}
            sx={{
              borderRadius: 999,
              px: 2.25,
              fontWeight: 800,
              bgcolor: 'var(--hc-danger)',
              color: 'var(--hc-surface)',
              '&:hover': { bgcolor: 'var(--hc-danger)', opacity: 0.92 },
            }}
          >
            确认恢复
          </Button>
        </Box>
      </Dialog>
    </Dialog>
  )
}
