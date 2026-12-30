import * as React from 'react'

import type { FaceContentPreviewProps } from '../protocol'
import { ListFaceCanvas } from './ListFaceCanvas'
import { DEFAULT_LIST_MAX_VISIBLE_LINES } from './listSettings'

/** 版本历史等只读场景的列表面内容预览。 */
export function ListContentPreview({ content }: FaceContentPreviewProps): React.ReactNode {
  return <ListFaceCanvas content={content} readonly maxVisibleLines={DEFAULT_LIST_MAX_VISIBLE_LINES} />
}
