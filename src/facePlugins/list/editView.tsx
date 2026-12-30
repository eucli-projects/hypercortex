import * as React from 'react'
import { IconButton, Tooltip } from '@mui/material'

import { DocumentFaceShell } from '../chrome/DocumentFaceShell'
import type { FaceEditViewProps } from '../protocol'
import { ListFaceCanvas } from './ListFaceCanvas'
import { RedoIcon, UndoIcon } from './listIcons'
import { readListSettings } from './listSettings'
import { readListViewState, writeListViewStatePatch, type ListViewStateSnapshot } from './listViewState'
import { useListDocumentHistory } from './useListDocumentHistory'

const historyBtnSx = {
  color: 'rgba(0,0,0,.58)',
  boxShadow: 'none',
  border: 0,
  flex: '0 0 auto',
  '&:hover': { bgcolor: 'rgba(0,0,0,.06)', color: '#111' },
  '&.Mui-disabled': { color: 'rgba(0,0,0,.28)' },
}

/** 列表面编辑态视窗：接入通用文档壳与宿主 faceViewState 展开缓存，并将撤回/重做按钮挂入左上主操作胶囊。 */
export function ListEditView({ content, onChange, viewState, onViewStateChange, context, note }: FaceEditViewProps): React.ReactNode {
  const { maxVisibleLines } = readListSettings(context.settings)
  const history = useListDocumentHistory({ content, onChange })
  const foldState = React.useMemo(() => readListViewState(viewState), [viewState])
  const handleFoldStateChange = React.useCallback(
    (next: ListViewStateSnapshot) => onViewStateChange(writeListViewStatePatch(next)),
    [onViewStateChange],
  )

  const historyButtons = note ? (
    <>
      <Tooltip title="撤回 (Ctrl+Z)" placement="bottom-start">
        <span style={{ display: 'inline-flex' }}>
          <IconButton
            size="small"
            aria-label="撤回"
            onClick={history.undo}
            disabled={!history.canUndo || note.saving}
            sx={historyBtnSx}
          >
            <UndoIcon />
          </IconButton>
        </span>
      </Tooltip>

      <Tooltip title="重做 (Ctrl+Y)" placement="bottom-start">
        <span style={{ display: 'inline-flex' }}>
          <IconButton
            size="small"
            aria-label="重做"
            onClick={history.redo}
            disabled={!history.canRedo || note.saving}
            sx={historyBtnSx}
          >
            <RedoIcon />
          </IconButton>
        </span>
      </Tooltip>
    </>
  ) : null

  return (
    <DocumentFaceShell note={note} leftActions={historyButtons}>
      <ListFaceCanvas
        content={content}
        readonly={false}
        maxVisibleLines={maxVisibleLines}
        onChange={onChange}
        history={history}
        foldState={foldState}
        onFoldStateChange={handleFoldStateChange}
      />
    </DocumentFaceShell>
  )
}
