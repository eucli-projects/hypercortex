import type { HyperCortexFavoritesDocV1 } from '../../favorites'
import { getFolderById } from '../../favorites'
import type { DeleteEntityTarget } from './types'

export function folderTitle(doc: HyperCortexFavoritesDocV1, folderId: string): string {
  const id = String(folderId || '').trim() || 'root'
  if (id === 'root') return '根目录'
  return getFolderById(doc, id)?.title || '未命名文件夹'
}

export function folderDeleteHelperText(folderId: string): string {
  if (folderId === 'root') return '根目录是系统入口，不能删除。'
  return '会删除这个收藏夹本体，并把别处指向它的所有引用一并删除；开启回收站时可在回收站恢复。'
}

export function entityDeleteHelperText(kind: DeleteEntityTarget['kind']): string {
  if (kind === 'folder') return '会删除这个收藏夹本体，并把别处指向它的所有引用一并删除；开启回收站时可在回收站恢复。'
  if (kind === 'note') return '会删除这条笔记，并把它在收藏夹里的所有引用一并删除；开启回收站时可在回收站恢复。'
  return '会删除这个附件，并把它在收藏夹里的所有引用一并删除；开启回收站时可恢复。'
}
