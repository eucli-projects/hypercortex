import * as React from 'react'
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { Box, type SxProps, type Theme } from '@mui/material'

import type { IndexPageLayout } from '../../appSettingsModel'
import { FavoriteItemCardSurface, FavoriteSortableItem } from './FavoriteSortableItem'
import type { ResolvedFavoriteItem } from './favoritesViewModel'

type FavoritesSortableBoardProps = {
  items: readonly ResolvedFavoriteItem[]
  layout: IndexPageLayout
  onOpenItem: (item: ResolvedFavoriteItem) => void
  onContextMenuItem: (event: React.MouseEvent, item: ResolvedFavoriteItem) => void
  onReorderIds: (activeId: string, overId: string) => void
}

/**
 * 收藏夹统一拖拽重排容器：
 * - 彻底取代旧二维自由坐标网格与拉伸机制；
 * - 卡片 / 列表 / 紧凑三种视角共享同一套指针+键盘自由拖拽排序，落手即更新统一顺序。
 */
export function FavoritesSortableBoard({
  items,
  layout,
  onOpenItem,
  onContextMenuItem,
  onReorderIds,
}: FavoritesSortableBoardProps): React.ReactNode {
  const [activeId, setActiveId] = React.useState('')

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  )

  const itemIds = React.useMemo(() => items.map(item => item.ref.id), [items])
  const activeItem = React.useMemo(
    () => (activeId ? items.find(item => item.ref.id === activeId) ?? null : null),
    [activeId, items],
  )

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(String(event.active.id || ''))
  }

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveId('')
    const active = String(event.active.id || '')
    const over = event.over ? String(event.over.id || '') : ''
    if (!active || !over || active === over) return
    onReorderIds(active, over)
  }

  const handleDragCancel = () => {
    setActiveId('')
  }

  const strategy = layout === 'list' ? verticalListSortingStrategy : rectSortingStrategy
  const containerSx: SxProps<Theme> =
    layout === 'list'
      ? { display: 'flex', flexDirection: 'column', gap: 0.9 }
      : layout === 'icon'
        ? { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(128px, 1fr))', gap: 1.15 }
        : { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(236px, 1fr))', gap: 1.5 }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
    >
      <SortableContext items={itemIds} strategy={strategy}>
        <Box data-index-board-layout={layout} sx={containerSx}>
          {items.map(item => (
            <FavoriteSortableItem
              key={item.ref.id}
              item={item}
              layout={layout}
              onOpen={onOpenItem}
              onContextMenu={onContextMenuItem}
            />
          ))}
        </Box>
      </SortableContext>

      <DragOverlay dropAnimation={null}>
        {activeItem ? <FavoriteItemCardSurface item={activeItem} layout={layout} isOverlay /> : null}
      </DragOverlay>
    </DndContext>
  )
}
