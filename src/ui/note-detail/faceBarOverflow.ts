/** 跨面顶部栏平铺与自动溢出拆分算法（纯函数）：空间够时全部平铺，空间不足时始终保住当前激活面并把余项收进下拉。 */

export type PartitionFaceBarInput = {
  faces: readonly string[]
  activeFace: string
  itemWidths: Readonly<Record<string, number>>
  availableWidth: number
  overflowButtonWidth: number
  addButtonWidth: number
  hasAddButton: boolean
  gap: number
}

export type PartitionFaceBarResult = {
  visibleFaces: string[]
  overflowFaces: string[]
}

const DEFAULT_ITEM_WIDTH = 80

function measureRowWidth(ids: readonly string[], itemWidths: Readonly<Record<string, number>>, gap: number): number {
  if (ids.length === 0) return 0
  let total = 0
  for (let i = 0; i < ids.length; i += 1) {
    if (i > 0) total += gap
    const raw = itemWidths[ids[i]]
    total += typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_ITEM_WIDTH
  }
  return total
}

/** 根据面名称估算胶囊宽度（含左右内边距与复制引用小图标），供跨面栏零抖动溢出拆分使用。 */
export function estimateFaceItemWidth(label: string): number {
  const text = String(label || '').trim()
  let textWidth = 0
  for (const ch of text) {
    // CJK 与全角字符按 13px，ASCII 按 7.5px 估算，适度留余防止窄屏裁切。
    textWidth += ch.charCodeAt(0) > 255 ? 13 : 7.5
  }
  return Math.max(76, Math.ceil(textWidth + 52))
}

export function partitionFaceBarItems(input: PartitionFaceBarInput): PartitionFaceBarResult {
  const { faces, activeFace, itemWidths, availableWidth, overflowButtonWidth, addButtonWidth, hasAddButton, gap } = input
  if (faces.length === 0) {
    return { visibleFaces: [], overflowFaces: [] }
  }

  const addReserved = hasAddButton ? addButtonWidth + gap : 0
  if (faces.length === 1 || !Number.isFinite(availableWidth) || availableWidth <= 0) {
    return { visibleFaces: [...faces], overflowFaces: [] }
  }

  if (measureRowWidth(faces, itemWidths, gap) + addReserved <= availableWidth) {
    return { visibleFaces: [...faces], overflowFaces: [] }
  }

  const budget = Math.max(0, availableWidth - overflowButtonWidth - gap - addReserved)
  const visible: string[] = []
  for (const id of faces) {
    const candidate = [...visible, id]
    if (measureRowWidth(candidate, itemWidths, gap) <= budget) {
      visible.push(id)
    } else {
      break
    }
  }

  const hasActiveInFaces = Boolean(activeFace) && faces.includes(activeFace)
  if (hasActiveInFaces && !visible.includes(activeFace)) {
    while (visible.length > 0 && measureRowWidth([...visible, activeFace], itemWidths, gap) > budget) {
      visible.pop()
    }
    visible.push(activeFace)
  } else if (visible.length === 0) {
    visible.push(hasActiveInFaces ? activeFace : faces[0])
  }

  // 按原始面顺序排列可见项与溢出项，视觉与逻辑顺序保持一致。
  const visibleSet = new Set(visible)
  const visibleFaces = faces.filter(id => visibleSet.has(id))
  const overflowFaces = faces.filter(id => !visibleSet.has(id))
  return { visibleFaces, overflowFaces }
}
