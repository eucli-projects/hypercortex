import type { HyperCortexNoteVersionSnapshot, HyperCortexNoteVersionSummary } from '../../noteVersions'
import { resolveFaceKindLabel } from '../../facePlugins'

/** 相比旧版 620px 提高约 1.35 倍的定高视口尺寸，内部独立滚动，消除弹窗高度抖动。 */
export const VERSION_HISTORY_MODAL_HEIGHT = 'min(88vh, 840px)'

export type VersionTimelineItemView = {
  versionId: string
  commitName: string
  title: string
  timeLabel: string
  isLatest: boolean
  isSelected: boolean
}

export function formatVersionTimestamp(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return ''
  const d = new Date(ms)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function resolveOrderedFaceIds(snapshot: HyperCortexNoteVersionSnapshot | null): string[] {
  if (!snapshot) return []
  const out: string[] = []
  const push = (id: string) => {
    const faceId = String(id || '').trim()
    if (!faceId || out.includes(faceId) || !snapshot.faces?.[faceId]) return
    out.push(faceId)
  }
  snapshot.manifest.faceOrder.forEach(push)
  Object.keys(snapshot.faces || {}).forEach(push)
  return out
}

export function resolveFaceTitle(snapshot: HyperCortexNoteVersionSnapshot | null, faceId: string): string {
  const face = snapshot?.faces?.[faceId]?.manifest
  if (!face) return faceId
  return String(face.title || '').trim() || resolveFaceKindLabel(face.kind)
}

export function buildVersionTimelineItems(
  versions: readonly HyperCortexNoteVersionSummary[],
  selectedVersionId: string,
): VersionTimelineItemView[] {
  return versions.map((item, index) => ({
    versionId: item.versionId,
    commitName: String(item.commitName || '').trim() || '未命名版本',
    title: String(item.title || '').trim(),
    timeLabel: formatVersionTimestamp(item.createdAtMs),
    isLatest: index === 0,
    isSelected: item.versionId === selectedVersionId,
  }))
}
