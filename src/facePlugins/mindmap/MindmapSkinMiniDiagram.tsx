import * as React from 'react'

import type { MindmapSkinDefinition, MindmapSkinPreviewSpec } from './mindmapSkins'

function renderMiniRootShape(preview: MindmapSkinPreviewSpec): React.ReactNode {
  const fill = preview.rootFill
  const x = 8
  const y = 24
  const w = 32
  const h = 20

  if (preview.rootShape === 'roundedRectangle') {
    return <rect x={x} y={y} width={w} height={h} rx={10} ry={10} fill={fill} />
  }
  if (preview.rootShape === 'octagonalRectangle') {
    const c = 4.5
    const pts = [
      `${x + c},${y}`,
      `${x + w - c},${y}`,
      `${x + w},${y + c}`,
      `${x + w},${y + h - c}`,
      `${x + w - c},${y + h}`,
      `${x + c},${y + h}`,
      `${x},${y + h - c}`,
      `${x},${y + c}`,
    ].join(' ')
    return <polygon points={pts} fill={fill} />
  }
  if (preview.rootShape === 'parallelogram') {
    const s = 5
    const pts = `${x + s},${y} ${x + w},${y} ${x + w - s},${y + h} ${x},${y + h}`
    return <polygon points={pts} fill={fill} />
  }
  if (preview.rootShape === 'ellipse') {
    return <ellipse cx={x + w / 2} cy={y + h / 2} rx={w / 2} ry={h / 2} fill={fill} />
  }
  return <rect x={x} y={y} width={w} height={h} rx={3} ry={3} fill={fill} />
}

function buildConnectorPath(
  style: MindmapSkinPreviewSpec['lineStyle'],
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): string {
  if (style === 'direct') {
    return `M${x1},${y1} L${x2},${y2}`
  }
  if (style === 'curve') {
    const mx = (x1 + x2) / 2
    return `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`
  }
  const mx = (x1 + x2) / 2
  return `M${x1},${y1} L${mx},${y1} L${mx},${y2} L${x2},${y2}`
}

/** 导图皮肤微缩实景 SVG 图（皮肤画廊卡片与 JSON 导入弹窗实时预览同源复用，严格纯色无渐变）。 */
export function MindmapSkinMiniDiagram(props: {
  skin: Pick<MindmapSkinDefinition, 'id'>
  preview: MindmapSkinPreviewSpec
  rainbowLines: boolean
  height?: number
  idPrefix?: string
}): React.ReactNode {
  const { skin, preview, rainbowLines, height = 68, idPrefix = 'hc-skin-pat' } = props
  const safeId = skin.id.replace(/[^a-zA-Z0-9_-]/g, '_')
  const patId = `${idPrefix}-${safeId}`
  const dash = preview.lineDashed ? '3,2' : undefined
  const branchTopColor = rainbowLines && preview.rainbowPreview?.[0] ? preview.rainbowPreview[0] : preview.lineColor
  const branchMidColor = rainbowLines && preview.rainbowPreview?.[1] ? preview.rainbowPreview[1] : preview.lineColor
  const branchBotColor = rainbowLines && preview.rainbowPreview?.[2] ? preview.rainbowPreview[2] : preview.lineColor

  return (
    <svg
      viewBox="0 0 132 68"
      width="100%"
      height={height}
      aria-hidden="true"
      style={{ display: 'block', borderRadius: 8 }}
    >
      {preview.pattern !== 'none' ? (
        <defs>
          {preview.pattern === 'dots' ? (
            <pattern id={patId} width="10" height="10" patternUnits="userSpaceOnUse">
              <circle cx="5" cy="5" r="0.85" fill={preview.patternColor} />
            </pattern>
          ) : null}
          {preview.pattern === 'grid' || preview.pattern === 'notebook' ? (
            <pattern id={patId} width="12" height="12" patternUnits="userSpaceOnUse">
              <path
                d="M 12 0 L 0 0 0 12"
                fill="none"
                stroke={preview.patternColor}
                strokeWidth="0.8"
                strokeDasharray={preview.pattern === 'notebook' ? '1.8,1.8' : undefined}
              />
            </pattern>
          ) : null}
        </defs>
      ) : null}

      <rect x="0" y="0" width="132" height="68" fill={preview.bg} />
      {preview.pattern !== 'none' ? <rect x="0" y="0" width="132" height="68" fill={`url(#${patId})`} /> : null}

      <path d={buildConnectorPath(preview.lineStyle, 40, 34, 58, 17)} fill="none" stroke={branchTopColor} strokeWidth="1.5" strokeDasharray={dash} />
      <path d={buildConnectorPath(preview.lineStyle, 40, 34, 58, 34)} fill="none" stroke={branchMidColor} strokeWidth="1.5" strokeDasharray={dash} />
      <path d={buildConnectorPath(preview.lineStyle, 40, 34, 58, 51)} fill="none" stroke={branchBotColor} strokeWidth="1.5" strokeDasharray={dash} />

      <path d={buildConnectorPath(preview.lineStyle, 88, 17, 102, 13)} fill="none" stroke={branchTopColor} strokeWidth="1.2" strokeDasharray={dash} />
      <path d={buildConnectorPath(preview.lineStyle, 88, 17, 102, 23)} fill="none" stroke={branchTopColor} strokeWidth="1.2" strokeDasharray={dash} />
      <path d={buildConnectorPath(preview.lineStyle, 88, 51, 102, 51)} fill="none" stroke={branchBotColor} strokeWidth="1.2" strokeDasharray={dash} />

      {renderMiniRootShape(preview)}
      <rect x="15" y="32.5" width="18" height="3" rx="1.5" fill={preview.rootText} opacity="0.92" />

      {[11, 28, 45].map((y, idx) => (
        <g key={y}>
          <rect
            x="58"
            y={y}
            width="30"
            height="12"
            rx="3"
            fill={preview.secondFill}
            stroke={preview.secondBorder === 'transparent' ? 'none' : preview.secondBorder}
            strokeWidth={preview.secondBorder === 'transparent' ? 0 : 1}
          />
          <rect x="63" y={y + 4.8} width={idx === 1 ? 18 : 20} height="2.4" rx="1.2" fill={preview.secondText} opacity="0.82" />
        </g>
      ))}

      {[
        { y: 10, color: branchTopColor, w: 22 },
        { y: 20, color: branchTopColor, w: 18 },
        { y: 48, color: branchBotColor, w: 21 },
      ].map(leaf =>
        preview.nodeUseLineStyle ? (
          <g key={leaf.y}>
            <rect x="103" y={leaf.y} width={leaf.w - 3} height="2.4" rx="1.2" fill={preview.leafText} opacity="0.78" />
            <line x1="102" y1={leaf.y + 4.5} x2={102 + leaf.w} y2={leaf.y + 4.5} stroke={leaf.color} strokeWidth="1.2" />
          </g>
        ) : (
          <g key={leaf.y}>
            {preview.leafFill !== 'transparent' ? (
              <rect x="102" y={leaf.y - 2} width={leaf.w + 2} height="8.5" rx="3" fill={preview.leafFill} />
            ) : null}
            <rect x="105" y={leaf.y + 1} width={leaf.w - 4} height="2.4" rx="1.2" fill={preview.leafText} opacity="0.76" />
          </g>
        ),
      )}
    </svg>
  )
}
