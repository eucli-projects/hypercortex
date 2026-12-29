import AddCircleOutlineRoundedIcon from '@mui/icons-material/AddCircleOutlineRounded'
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded'
import ContentCutRoundedIcon from '@mui/icons-material/ContentCutRounded'
import ContentPasteRoundedIcon from '@mui/icons-material/ContentPasteRounded'
import CropFreeRoundedIcon from '@mui/icons-material/CropFreeRounded'
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded'
import EditRoundedIcon from '@mui/icons-material/EditRounded'
import FormatListBulletedRoundedIcon from '@mui/icons-material/FormatListBulletedRounded'
import PlaylistAddRoundedIcon from '@mui/icons-material/PlaylistAddRounded'
import RemoveCircleOutlineRoundedIcon from '@mui/icons-material/RemoveCircleOutlineRounded'
import TimelineRoundedIcon from '@mui/icons-material/TimelineRounded'
import UnfoldLessRoundedIcon from '@mui/icons-material/UnfoldLessRounded'
import UnfoldMoreRoundedIcon from '@mui/icons-material/UnfoldMoreRounded'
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
  hasChildren: boolean
  expanded: boolean
  onEditNode: () => void
  onInsertChild: () => void
  onInsertSibling: () => void
  onToggleExpand: () => void
  onCopy: () => void
  onCut: () => void
  onPaste: () => void
  onAddGeneralization: () => void
  onAddAssociativeLine: () => void
  onAddOuterFrame: () => void
  onRemoveNode: () => void
  onRemoveCurrentNode: () => void
}

/** 构造导图节点右键菜单项：根节点禁止添同级、剪切、概要、外框与删除，叶节点禁用展开/收起。 */
export function buildMindmapNodeContextMenuItems(opts: MindmapNodeMenuActionHandlers): ContextMenuItem[] {
  const {
    isRoot,
    hasChildren,
    expanded,
    onEditNode,
    onInsertChild,
    onInsertSibling,
    onToggleExpand,
    onCopy,
    onCut,
    onPaste,
    onAddGeneralization,
    onAddAssociativeLine,
    onAddOuterFrame,
    onRemoveNode,
    onRemoveCurrentNode,
  } = opts

  return [
    {
      id: 'edit-node',
      label: '编辑节点',
      icon: <EditRoundedIcon fontSize="small" />,
      onSelect: onEditNode,
    },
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
      id: 'toggle-expand',
      label: expanded ? '收起子节点' : '展开子节点',
      icon: expanded ? <UnfoldLessRoundedIcon fontSize="small" /> : <UnfoldMoreRoundedIcon fontSize="small" />,
      disabled: !hasChildren,
      onSelect: onToggleExpand,
    },
    {
      id: 'copy-node',
      label: '复制节点',
      icon: <ContentCopyRoundedIcon fontSize="small" />,
      onSelect: onCopy,
    },
    {
      id: 'cut-node',
      label: '剪切节点',
      icon: <ContentCutRoundedIcon fontSize="small" />,
      disabled: isRoot,
      onSelect: onCut,
    },
    {
      id: 'paste-node',
      label: '粘贴节点',
      icon: <ContentPasteRoundedIcon fontSize="small" />,
      onSelect: onPaste,
    },
    {
      id: 'add-generalization',
      label: '添加概要',
      icon: <FormatListBulletedRoundedIcon fontSize="small" />,
      disabled: isRoot,
      onSelect: onAddGeneralization,
    },
    {
      id: 'add-associative-line',
      label: '添加关联线',
      icon: <TimelineRoundedIcon fontSize="small" />,
      onSelect: onAddAssociativeLine,
    },
    {
      id: 'add-outer-frame',
      label: '添加外框',
      icon: <CropFreeRoundedIcon fontSize="small" />,
      disabled: isRoot,
      onSelect: onAddOuterFrame,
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
