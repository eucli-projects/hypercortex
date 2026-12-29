import * as React from 'react'
import { Box, IconButton, Menu, MenuItem, Tooltip, Typography } from '@mui/material'
import AddRoundedIcon from '@mui/icons-material/AddRounded'
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded'
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded'

import type { HyperCortexNoteFaceManifestV2 } from '../../noteFaces'
import { resolveFaceLabel, type FaceDeclaration } from '../../facePlugins'
import { ContextMenu, type ContextMenuItem } from '../ContextMenu'
import { menuPaperSx } from '../pluginUiStyles'
import { useWorkspaceVisible } from '../workspaceVisibility'
import { estimateFaceItemWidth, partitionFaceBarItems } from './faceBarOverflow'

const FACE_BAR_GAP = 4
const OVERFLOW_TRIGGER_WIDTH = 56
const ADD_BUTTON_WIDTH = 30
const CONTAINER_HORIZONTAL_PADDING = 10

/**
 * 全局顶部栏中段的跨面入口：空间够时直接平铺各面胶囊，
 * 面较多或窄窗时保证当前激活面可见并把余项自动收进「更多面」下拉；
 * 新增面固定为点击「+」弹下拉一步添加，绝不横向撑破顶部栏。
 */
export type NoteDetailFaceBarProps = {
  face: string
  faces: readonly string[]
  faceManifests: Record<string, HyperCortexNoteFaceManifestV2>
  creatableFaceDeclarations: readonly FaceDeclaration[]
  deletableFaceIds?: readonly string[]
  onSelectFace: (faceId: string) => void
  onCopyFaceRef: (faceId: string) => void
  onAddFace: (kind: string) => void
  onRequestDeleteFace?: (faceId: string) => void
  onOpenFaceSettings?: () => void
  canOpenFaceSettings?: boolean
  /** 供单测注入容器可用宽度；生产环境由 ResizeObserver 实时测量槽位宽度。 */
  availableWidthOverride?: number
}

export function NoteDetailFaceBar(props: NoteDetailFaceBarProps): React.ReactNode {
  const {
    face,
    faces,
    faceManifests,
    creatableFaceDeclarations,
    deletableFaceIds,
    onSelectFace,
    onCopyFaceRef,
    onAddFace,
    onRequestDeleteFace,
    onOpenFaceSettings,
    canOpenFaceSettings = false,
    availableWidthOverride,
  } = props

  const workspaceVisible = useWorkspaceVisible()
  const [measuredWidth, setMeasuredWidth] = React.useState(0)
  const observerRef = React.useRef<ResizeObserver | null>(null)
  const [overflowAnchorEl, setOverflowAnchorEl] = React.useState<HTMLElement | null>(null)
  const [addMenuAnchorEl, setAddMenuAnchorEl] = React.useState<HTMLElement | null>(null)
  const [contextMenu, setContextMenu] = React.useState<{ x: number; y: number; faceId: string } | null>(null)

  const openFaceContextMenu = React.useCallback((event: React.MouseEvent, targetFaceId: string) => {
    event.preventDefault()
    event.stopPropagation()
    setOverflowAnchorEl(null)
    setAddMenuAnchorEl(null)
    setContextMenu({ x: event.clientX, y: event.clientY, faceId: targetFaceId })
  }, [])

  const closeFaceContextMenu = React.useCallback(() => {
    setContextMenu(null)
  }, [])

  const contextMenuItems = React.useMemo<ContextMenuItem[]>(() => {
    if (!contextMenu) return []
    const targetFaceId = contextMenu.faceId
    const items: ContextMenuItem[] = []
    if (targetFaceId !== face) {
      items.push({
        id: 'switch-face',
        label: '切换到此面',
        onSelect: () => onSelectFace(targetFaceId),
      })
    }
    items.push({
      id: 'copy-face-ref',
      label: '复制此面引用占位符',
      onSelect: () => onCopyFaceRef(targetFaceId),
    })
    if (onOpenFaceSettings) {
      items.push({
        id: 'face-settings',
        label: '面顺序与设置…',
        disabled: !canOpenFaceSettings,
        onSelect: () => onOpenFaceSettings(),
      })
    }
    if (onRequestDeleteFace) {
      const deletable = deletableFaceIds ? deletableFaceIds.includes(targetFaceId) : false
      items.push({
        id: 'delete-face',
        label: '删除此面…',
        danger: true,
        disabled: !deletable,
        onSelect: () => onRequestDeleteFace(targetFaceId),
      })
    }
    return items
  }, [canOpenFaceSettings, contextMenu, deletableFaceIds, face, onCopyFaceRef, onOpenFaceSettings, onRequestDeleteFace, onSelectFace])

  // 用回调 ref 挂载/卸载 ResizeObserver，避免引入额外 useEffect。
  const handleContainerRef = React.useCallback((node: HTMLDivElement | null) => {
    observerRef.current?.disconnect()
    observerRef.current = null
    if (!node) return
    const syncWidth = () => {
      const next = Math.floor(node.clientWidth)
      setMeasuredWidth(prev => (prev === next ? prev : next))
    }
    syncWidth()
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(syncWidth)
      observer.observe(node)
      observerRef.current = observer
    }
  }, [])

  const availableToAdd = React.useMemo(
    () => creatableFaceDeclarations.filter(declaration => !faces.some(f => faceManifests[f]?.kind === declaration.kind)),
    [creatableFaceDeclarations, faceManifests, faces],
  )

  const itemWidths = React.useMemo(() => {
    const map: Record<string, number> = {}
    for (const id of faces) {
      map[id] = estimateFaceItemWidth(resolveFaceLabel(id, faceManifests))
    }
    return map
  }, [faceManifests, faces])

  const effectiveWidth =
    typeof availableWidthOverride === 'number'
      ? Math.max(0, availableWidthOverride - CONTAINER_HORIZONTAL_PADDING)
      : measuredWidth > 0
        ? Math.max(0, measuredWidth - CONTAINER_HORIZONTAL_PADDING)
        : Number.POSITIVE_INFINITY

  const { visibleFaces, overflowFaces } = React.useMemo(
    () =>
      partitionFaceBarItems({
        faces,
        activeFace: face,
        itemWidths,
        availableWidth: effectiveWidth,
        overflowButtonWidth: OVERFLOW_TRIGGER_WIDTH,
        addButtonWidth: ADD_BUTTON_WIDTH,
        hasAddButton: creatableFaceDeclarations.length > 0,
        gap: FACE_BAR_GAP,
      }),
    [creatableFaceDeclarations.length, effectiveWidth, face, faces, itemWidths],
  )

  const showAddButton = creatableFaceDeclarations.length > 0
  const addDisabled = availableToAdd.length === 0

  if (faces.length === 0 && !showAddButton) {
    return null
  }

  return (
    <Box
      ref={handleContainerRef}
      sx={{
        width: '100%',
        minWidth: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        pointerEvents: 'none',
      }}
    >
      <Box
        data-note-face-bar="1"
        sx={{
          display: 'inline-flex',
          alignItems: 'center',
          maxWidth: '100%',
          p: '3px',
          borderRadius: 999,
          bgcolor: 'rgba(15, 23, 42, 0.05)',
          gap: `${FACE_BAR_GAP}px`,
          overflow: 'hidden',
          pointerEvents: 'auto',
        }}
      >
        {visibleFaces.map(f => {
          const label = resolveFaceLabel(f, faceManifests)
          const active = face === f
          // 仅剩单个可见面（窄窗溢出态）时允许该面文字省略收缩，保住右侧「更多面」与「新增面」按钮不被裁切。
          const allowShrink = visibleFaces.length === 1 && overflowFaces.length > 0
          const hideInlineCopy = allowShrink && effectiveWidth < 150
          return (
            <Box
              key={f}
              onContextMenu={e => openFaceContextMenu(e, f)}
              sx={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 0.25,
                flex: allowShrink ? '1 1 auto' : '0 0 auto',
                minWidth: allowShrink ? 0 : undefined,
                overflow: allowShrink ? 'hidden' : undefined,
                borderRadius: 999,
                bgcolor: active ? '#111' : 'transparent',
                color: active ? '#fff' : '#374151',
                transition: 'background-color 120ms ease, color 120ms ease',
                '&:hover': active ? undefined : { bgcolor: 'rgba(0,0,0,.05)' },
              }}
            >
              <Box
                role="button"
                tabIndex={0}
                data-face-tab={f}
                aria-pressed={active}
                title={label}
                onClick={() => onSelectFace(f)}
                onKeyDown={e => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    onSelectFace(f)
                  }
                }}
                sx={{
                  flex: allowShrink ? '1 1 auto' : '0 0 auto',
                  minWidth: 0,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  pl: 1.25,
                  pr: hideInlineCopy ? 1.25 : 0.5,
                  py: 0.5,
                  fontSize: 12,
                  lineHeight: 1.2,
                  fontWeight: 700,
                  whiteSpace: 'nowrap',
                  cursor: 'pointer',
                  userSelect: 'none',
                }}
              >
                {label}
              </Box>
              {!hideInlineCopy ? (
                <Tooltip title="复制此面引用" placement="bottom" describeChild>
                  <IconButton
                    size="small"
                    aria-label={`复制 ${label} 面引用`}
                    onClick={e => {
                      e.stopPropagation()
                      onCopyFaceRef(f)
                    }}
                    sx={{
                      flex: '0 0 auto',
                      color: active ? 'rgba(255,255,255,.72)' : 'rgba(0,0,0,.44)',
                      p: 0.35,
                      mr: 0.25,
                      '&:hover': {
                        bgcolor: active ? 'rgba(255,255,255,.16)' : 'rgba(0,0,0,.08)',
                        color: active ? '#fff' : '#111',
                      },
                    }}
                  >
                    <ContentCopyRoundedIcon sx={{ fontSize: 13 }} />
                  </IconButton>
                </Tooltip>
              ) : null}
            </Box>
          )
        })}

        {overflowFaces.length > 0 ? (
          <>
            <Tooltip title={`展开其余 ${overflowFaces.length} 个面`} placement="bottom">
              <Box
                component="button"
                type="button"
                aria-label="更多面"
                onClick={e => setOverflowAnchorEl(e.currentTarget)}
                sx={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 0.15,
                  flex: '0 0 auto',
                  border: 0,
                  borderRadius: 999,
                  px: 1,
                  py: 0.45,
                  bgcolor: overflowAnchorEl ? 'rgba(0,0,0,.09)' : 'rgba(0,0,0,.04)',
                  color: '#374151',
                  fontSize: 11.5,
                  fontWeight: 700,
                  lineHeight: 1.2,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  '&:hover': { bgcolor: 'rgba(0,0,0,.09)', color: '#111' },
                }}
              >
                <span>+{overflowFaces.length}</span>
                <ExpandMoreRoundedIcon sx={{ fontSize: 15 }} />
              </Box>
            </Tooltip>

            <Menu
              open={workspaceVisible && Boolean(overflowAnchorEl)}
              anchorEl={overflowAnchorEl}
              onClose={() => setOverflowAnchorEl(null)}
              PaperProps={{ sx: menuPaperSx }}
            >
              {overflowFaces.map(f => {
                const label = resolveFaceLabel(f, faceManifests)
                return (
                  <MenuItem
                    key={f}
                    data-overflow-face-item={f}
                    onContextMenu={e => openFaceContextMenu(e, f)}
                    onClick={() => {
                      setOverflowAnchorEl(null)
                      onSelectFace(f)
                    }}
                    sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1.5, minWidth: 160 }}
                  >
                    <Typography sx={{ fontSize: 13, fontWeight: 600 }}>{label}</Typography>
                    <Tooltip title="复制此面引用" placement="right" describeChild>
                      <IconButton
                        size="small"
                        aria-label={`复制 ${label} 面引用`}
                        onClick={e => {
                          e.stopPropagation()
                          setOverflowAnchorEl(null)
                          onCopyFaceRef(f)
                        }}
                        sx={{
                          color: 'rgba(0,0,0,.48)',
                          p: 0.35,
                          '&:hover': { bgcolor: 'rgba(0,0,0,.08)', color: '#111' },
                        }}
                      >
                        <ContentCopyRoundedIcon sx={{ fontSize: 14 }} />
                      </IconButton>
                    </Tooltip>
                  </MenuItem>
                )
              })}
            </Menu>
          </>
        ) : null}

        {showAddButton ? (
          <>
            <Tooltip title={addDisabled ? '已包含全部可用面' : '新增面'} placement="bottom">
              <span style={{ display: 'inline-flex', flex: '0 0 auto' }}>
                <IconButton
                  size="small"
                  aria-label="新增面"
                  disabled={addDisabled}
                  onClick={e => setAddMenuAnchorEl(e.currentTarget)}
                  sx={{
                    color: 'rgba(0,0,0,.58)',
                    p: 0.4,
                    '&:hover': { bgcolor: 'rgba(0,0,0,.08)', color: '#111' },
                    '&.Mui-disabled': { color: 'rgba(0,0,0,.25)' },
                  }}
                >
                  <AddRoundedIcon sx={{ fontSize: 17 }} />
                </IconButton>
              </span>
            </Tooltip>

            <Menu
              open={workspaceVisible && Boolean(addMenuAnchorEl)}
              anchorEl={addMenuAnchorEl}
              onClose={() => setAddMenuAnchorEl(null)}
              PaperProps={{ sx: menuPaperSx }}
            >
              {availableToAdd.map(declaration => (
                <MenuItem
                  key={declaration.kind}
                  data-add-face-kind={declaration.kind}
                  onClick={() => {
                    setAddMenuAnchorEl(null)
                    onAddFace(declaration.kind)
                  }}
                  sx={{ fontSize: 13, fontWeight: 600, minWidth: 140 }}
                >
                  {declaration.label}
                </MenuItem>
              ))}
            </Menu>
          </>
        ) : null}
      </Box>

      <ContextMenu
        open={Boolean(contextMenu)}
        x={contextMenu?.x ?? 0}
        y={contextMenu?.y ?? 0}
        items={contextMenuItems}
        onClose={closeFaceContextMenu}
      />
    </Box>
  )
}
