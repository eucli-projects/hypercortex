import AddCircleOutlineRoundedIcon from '@mui/icons-material/AddCircleOutlineRounded'
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded'
import PlaylistAddRoundedIcon from '@mui/icons-material/PlaylistAddRounded'
import RemoveCircleOutlineRoundedIcon from '@mui/icons-material/RemoveCircleOutlineRounded'
import type { ContextMenuItem } from '../../ui/ContextMenu'

/** 右键按下与抬起的位移阈值：超过视为右键拖动画布，不弹节点菜单。 */
export const RIGHT_CLICK_DRAG_THRESHOLD_PX = 5

export type Point2D = { x: number; y: number }

/** 判断右键是否为原地短按（而非拖动画布）。 */
export function isShortRightClick(downPos: Point2D | null, upPos: Point2D): boolean {
  if (!downPos) return true
  return Math.hypot(upPos.x - downPos.x, upPos.y - downPos.y) <= RIGHT_CLICK_DRAG_THRESHOLD_PX
}

export type MindmapNodeMenuActionHandlers = {
  isRoot: boolean
  onInsertChild: () => void
  onInsertSibling: () => void
  onRemoveNode: () => void
  onRemoveCurrentNode: () => void
}

/** 构造导图节点右键菜单项：根节点仅允许添加子节点，不可添同级或删除。 */
export function buildMindmapNodeContextMenuItems(opts: MindmapNodeMenuActionHandlers): ContextMenuItem[] {
  const { isRoot, onInsertChild, onInsertSibling, onRemoveNode, onRemoveCurrentNode } = opts
  return [
    {
      id: 'insert-child',
      label: '添加子节点',
      icon: <AddCircleOutlineRoundedIcon fontSize="small" />,
      onSelect: onInsertChild,
    },
    {
      id: 'insert-sibling',
      label: '添加同级节点',
      icon: <PlaylistAddRoundedIcon fontSize="small" />,
      disabled: isRoot,
      onSelect: onInsertSibling,
    },
    {
      id: 'remove-node',
      label: '删除节点（含子节点）',
      icon: <DeleteOutlineRoundedIcon fontSize="small" />,
      danger: true,
      disabled: isRoot,
      onSelect: onRemoveNode,
    },
    {
      id: 'remove-current-node',
      label: '仅删当前节点（保留子节点）',
      icon: <RemoveCircleOutlineRoundedIcon fontSize="small" />,
      danger: true,
      disabled: isRoot,
      onSelect: onRemoveCurrentNode,
    },
  ]
}
