import type { VaultScope } from '../../core'
import type { HyperCortexGateway } from '../../gateway'
import type { HyperCortexNoteManifestV1 } from '../../noteSchema'
import type { FaceContentStore } from '../../facePlugins'

export type RawNotePackage = {
  manifest: HyperCortexNoteManifestV1
  contents: Record<string, string>
}

export type LoadedNotePackage = {
  manifest: HyperCortexNoteManifestV1
  stores: Record<string, FaceContentStore>
  savedContents: Record<string, string>
}

/** 读取笔记包清单与各面原文内容（不建立会话内容存储），供加载、刷新与冲突对照共用。 */
export async function loadNotePackageRaw(
  gateway: HyperCortexGateway,
  scope: VaultScope,
  packageDir: string,
): Promise<RawNotePackage> {
  const manifest = await gateway.notes.loadNoteManifest(scope, packageDir)
  const faceIds = Object.keys(manifest.faces)
  const faceDocs = await Promise.all(
    faceIds.map(id => gateway.notes.loadNoteFace(scope, packageDir, id).catch(() => null)),
  )
  const contents: Record<string, string> = {}
  for (let i = 0; i < faceIds.length; i++) {
    contents[faceIds[i]] = faceDocs[i]?.content ?? ''
  }
  return { manifest, contents }
}

/** 从已读取的原始笔记包构建会话内容存储与已保存基线。 */
export function buildNotePackageStores(
  raw: RawNotePackage,
  createFaceStore: (faceId: string, kind: string, initialContent: string, savedContent?: string) => FaceContentStore | null,
  explicitSavedBaseline = false,
): LoadedNotePackage {
  const stores: Record<string, FaceContentStore> = {}
  const savedContents: Record<string, string> = {}
  for (const [faceId, faceManifest] of Object.entries(raw.manifest.faces)) {
    const content = raw.contents[faceId] ?? ''
    savedContents[faceId] = content
    const store = explicitSavedBaseline
      ? createFaceStore(faceId, faceManifest.kind, content, content)
      : createFaceStore(faceId, faceManifest.kind, content)
    if (store) stores[faceId] = store
  }
  return { manifest: raw.manifest, stores, savedContents }
}
