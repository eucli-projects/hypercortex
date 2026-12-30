import * as React from 'react'

import { DocumentFaceShell } from '../chrome/DocumentFaceShell'
import type { FaceReadViewProps } from '../protocol'
import { ListFaceCanvas } from './ListFaceCanvas'
import { readListSettings } from './listSettings'

/** 列表面阅读态视窗：完整复用方案 D 暖纸条带与自定义内滚动，隐藏全部编辑操作按钮。 */
export function ListReadView({ content, context, note }: FaceReadViewProps): React.ReactNode {
  const { maxVisibleLines } = readListSettings(context.settings)
  return (
    <DocumentFaceShell note={note}>
      <ListFaceCanvas content={content} readonly maxVisibleLines={maxVisibleLines} />
    </DocumentFaceShell>
  )
}
