import * as React from 'react'

import type { FaceContentPreviewProps } from '../protocol'
import { MindmapCanvas } from './MindmapCanvas'

/** 版本历史等只读场景的内容预览：只读导图（沿用逻辑结构图与彩虹线条默认视觉）。 */
export function MindmapContentPreview({ content }: FaceContentPreviewProps): React.ReactNode {
  return <MindmapCanvas content={content} readonly layout="logicalStructure" theme="default" rainbowLines scale={1} />
}
