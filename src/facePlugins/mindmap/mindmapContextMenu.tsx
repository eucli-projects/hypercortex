import AddCircleOutlineRoundedIcon from '@mui/icons-material/AddCircleOutlineRounded'
import BorderStyleRoundedIcon from '@mui/icons-material/BorderStyleRounded'
import CheckRoundedIcon from '@mui/icons-material/CheckRounded'
import ClearRoundedIcon from '@mui/icons-material/ClearRounded'
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded'
import ContentCutRoundedIcon from '@mui/icons-material/ContentCutRounded'
import ContentPasteRoundedIcon from '@mui/icons-material/ContentPasteRounded'
import CropFreeRoundedIcon from '@mui/icons-material/CropFreeRounded'
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded'
import EditRoundedIcon from '@mui/icons-material/EditRounded'
import FormatListBulletedRoundedIcon from '@mui/icons-material/FormatListBulletedRounded'
import LayersClearRoundedIcon from '@mui/icons-material/LayersClearRounded'
import PaletteRoundedIcon from '@mui/icons-material/PaletteRounded'
import PlaylistAddRoundedIcon from '@mui/icons-material/PlaylistAddRounded'
import RemoveCircleOutlineRoundedIcon from '@mui/icons-material/RemoveCircleOutlineRounded'
import TimelineRoundedIcon from '@mui/icons-material/TimelineRounded'
import UnfoldLessRoundedIcon from '@mui/icons-material/UnfoldLessRounded'
import UnfoldMoreRoundedIcon from '@mui/icons-material/UnfoldMoreRounded'
import type { ContextMenuItem } from '../../ui/ContextMenu'
import { MINDMAP_OUTER_FRAME_PRESETS, type MindmapOuterFrameColorPreset } from './mindmapOuterFrame'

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
  /** 本次右键生效的选中节点数量（>1 为多选批量操作）。 */
  selectedCount?: number
  hasOuterFrame?: boolean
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
  onSelectOuterFrame?: () => void
  onRemoveOuterFrame?: () => void
  onRemoveNode: () => void
  onRemoveCurrentNode: () => void
}

export type MindmapOuterFrameMenuActionHandlers = {
  hasText: boolean
  dashed: boolean
  strokeColor: string
  onEditTitle: () => void
  onClearTitle: () => void
  onToggleDashed: () => void
  onSelectColor: (preset: MindmapOuterFrameColorPreset) => void
  onRemoveOuterFrame: () => void
}

function normalizeColorToken(color: string): string {
  return String(color || '').trim().toLowerCase()
}

/** 构造导图节点右键菜单项：根节点禁止添同级、剪切、概要、外框与删除，已有外框的节点提供选中/移除外框入口。 */
export function buildMindmapNodeContextMenuItems(opts: MindmapNodeMenuActionHandlers): ContextMenuItem[] {
  const {
    isRoot,
    hasChildren,
    expanded,
    selectedCount = 1,
    hasOuterFrame,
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
    onSelectOuterFrame,
    onRemoveOuterFrame,
    onRemoveNode,
    onRemoveCurrentNode,
  } = opts
  const isMulti = selectedCount > 1

  const outerFrameItems: ContextMenuItem[] = isMulti
    ? [
        {
          id: 'add-outer-frame',
          label: '添加外框',
          icon: <CropFreeRoundedIcon fontSize="small" />,
          disabled: isRoot,
          onSelect: onAddOuterFrame,
        },
        ...(hasOuterFrame && !isRoot
          ? [
              {
                id: 'remove-outer-frame',
                label: '移除外框',
                icon: <LayersClearRoundedIcon fontSize="small" />,
                danger: true,
                onSelect: onRemoveOuterFrame,
              },
            ]
          : []),
      ]
    : !isRoot && hasOuterFrame
      ? [
          {
            id: 'select-outer-frame',
            label: '选中外框',
            icon: <CropFreeRoundedIcon fontSize="small" />,
            onSelect: onSelectOuterFrame,
          },
          {
            id: 'remove-outer-frame',
            label: '移除外框',
            icon: <LayersClearRoundedIcon fontSize="small" />,
            danger: true,
            onSelect: onRemoveOuterFrame,
          },
        ]
      : [
          {
            id: 'add-outer-frame',
            label: '添加外框',
            icon: <CropFreeRoundedIcon fontSize="small" />,
            disabled: isRoot,
            onSelect: onAddOuterFrame,
          },
        ]

  return [
    {
      id: 'edit-node',
      label: '编辑节点',
      icon: <EditRoundedIcon fontSize="small" />,
      disabled: isMulti,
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
      disabled: isMulti,
      onSelect: onAddAssociativeLine,
    },
    ...outerFrameItems,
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

/** 构造导图外框右键菜单项：支持编辑/清除标题、切换虚实线边框、切换配色预设与删除外框。 */
export function buildMindmapOuterFrameContextMenuItems(opts: MindmapOuterFrameMenuActionHandlers): ContextMenuItem[] {
  const {
    hasText,
    dashed,
    strokeColor,
    onEditTitle,
    onClearTitle,
    onToggleDashed,
    onSelectColor,
    onRemoveOuterFrame,
  } = opts
  const normalizedStroke = normalizeColorToken(strokeColor)

  return [
    {
      id: 'outer-frame-edit-title',
      label: '编辑外框标题',
      icon: <EditRoundedIcon fontSize="small" />,
      onSelect: onEditTitle,
    },
    {
      id: 'outer-frame-clear-title',
      label: '清除外框标题',
      icon: <ClearRoundedIcon fontSize="small" />,
      disabled: !hasText,
      onSelect: onClearTitle,
    },
    {
      id: 'outer-frame-toggle-dashed',
      label: dashed ? '改为实线边框' : '改为虚线边框',
      icon: <BorderStyleRoundedIcon fontSize="small" />,
      onSelect: onToggleDashed,
    },
    {
      id: 'outer-frame-color',
      label: '外框配色',
      icon: <PaletteRoundedIcon fontSize="small" />,
      children: MINDMAP_OUTER_FRAME_PRESETS.map(preset => {
        const selected = normalizeColorToken(preset.strokeColor) === normalizedStroke
        return {
          id: `outer-frame-color-${preset.id}`,
          label: preset.label,
          icon: selected ? (
            <CheckRoundedIcon fontSize="small" sx={{ color: preset.strokeColor }} />
          ) : (
            <span
              aria-hidden="true"
              style={{
                display: 'inline-block',
                width: 12,
                height: 12,
                borderRadius: '50%',
                backgroundColor: preset.strokeColor,
              }}
            />
          ),
          onSelect: () => onSelectColor(preset),
        }
      }),
    },
    {
      id: 'outer-frame-remove',
      label: '删除外框',
      icon: <DeleteOutlineRoundedIcon fontSize="small" />,
      danger: true,
      onSelect: onRemoveOuterFrame,
    },
  ]
}
