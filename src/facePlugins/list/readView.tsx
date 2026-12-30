import * as React from 'react'

import { DocumentFaceShell } from '../chrome/DocumentFaceShell'
import type { FaceReadViewProps } from '../protocol'
import { ListFaceCanvas } from './ListFaceCanvas'
import { readListSettings } from './listSettings'
import { readListViewState, writeListViewStatePatch, type ListViewStateSnapshot } from './listViewState'

/** 列表面阅读态视窗：复用暖石条带与自定义内滚动，并与编辑态共享宿主 faceViewState 展开缓存。 */
export function ListReadView({ content, viewState, onViewStateChange, context, note }: FaceReadViewProps): React.ReactNode {
  const { maxVisibleLines } = readListSettings(context.settings)
  const foldState = React.useMemo(() => readListViewState(viewState), [viewState])
  const handleFoldStateChange = React.useCallback(
    (next: ListViewStateSnapshot) => onViewStateChange(writeListViewStatePatch(next)),
    [onViewStateChange],
  )
  return (
    <DocumentFaceShell note={note}>
      <ListFaceCanvas
        content={content}
        readonly
        maxVisibleLines={maxVisibleLines}
        foldState={foldState}
        onFoldStateChange={handleFoldStateChange}
      />
    </DocumentFaceShell>
  )
}
