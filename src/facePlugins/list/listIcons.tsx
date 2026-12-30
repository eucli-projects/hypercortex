import * as React from 'react'

/** 方案 D 定制 SVG 图标集合：与定稿原型像素级 1:1 一致。 */

export function PrependRowIcon(): React.ReactNode {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <line x1="6.5" y1="4.5" x2="6.5" y2="10.5" />
      <line x1="3.5" y1="7.5" x2="9.5" y2="7.5" />
      <line x1="12.5" y1="7.5" x2="20.5" y2="7.5" />
      <line x1="4" y1="14" x2="20" y2="14" opacity="0.42" />
      <line x1="4" y1="19" x2="16" y2="19" opacity="0.42" />
    </svg>
  )
}

export function AppendRowIcon(): React.ReactNode {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <line x1="4" y1="5" x2="20" y2="5" opacity="0.42" />
      <line x1="4" y1="10" x2="16" y2="10" opacity="0.42" />
      <line x1="6.5" y1="13.5" x2="6.5" y2="19.5" />
      <line x1="3.5" y1="16.5" x2="9.5" y2="16.5" />
      <line x1="12.5" y1="16.5" x2="20.5" y2="16.5" />
    </svg>
  )
}

/** 一级子列表展开与二级内容收放共用的单向旋转箭头。 */
export function ChevronIcon(): React.ReactNode {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <polyline points="6 9 12 15 18 9" />
    </svg>
  )
}

/** 一键收起当前一级下全部已展开子项的对向收拢图标。 */
export function FoldAllIcon(): React.ReactNode {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <polyline points="7 5 12 10 17 5" />
      <polyline points="7 19 12 14 17 19" />
    </svg>
  )
}

export function PlusIcon(): React.ReactNode {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <line x1="12" y1="5" x2="12" y2="19" />
      <line x1="5" y1="12" x2="19" y2="12" />
    </svg>
  )
}

export function DotsIcon(): React.ReactNode {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="5" cy="12" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="19" cy="12" r="1.5" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function UndoIcon(): React.ReactNode {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 14L4 9l5-5" />
      <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
    </svg>
  )
}

export function RedoIcon(): React.ReactNode {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M15 14l5-5-5-5" />
      <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
    </svg>
  )
}
