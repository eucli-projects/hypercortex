/**
 * 列表面方案 D 局部作用域样式表：
 * 1:1 复刻定稿暖纸无线条视觉、四色柔色标、非输入区拖拽指示、
 * 零闪白平滑两级展开/多行收放动画，以及彻底隐藏原生滚动条的自定义悬浮细胶囊滚动条。
 */
export const LIST_FACE_SCOPED_CSS = `
.hc-list-root {
  --hc-list-app-bg: var(--hc-app-bg, #f5f4ed);
  --hc-list-surface: var(--hc-surface, #faf9f5);
  --hc-list-surface-soft: var(--hc-surface-soft, #e8e6dc);
  --hc-list-surface-muted: var(--hc-surface-muted, #d1cfc5);
  --hc-list-l1-hover: color-mix(in srgb, var(--hc-list-surface-soft) 84%, var(--hc-list-surface-muted) 16%);
  --hc-list-l2-bg: rgba(20, 20, 19, 0.055);
  --hc-list-l2-hover: rgba(20, 20, 19, 0.085);
  --hc-list-l2-focus: color-mix(in srgb, var(--hc-list-app-bg) 52%, var(--hc-list-surface-soft) 48%);
  --hc-list-text: var(--hc-text, #141413);
  --hc-list-text-muted: var(--hc-text-muted, #5e5d59);
  --hc-list-text-subtle: var(--hc-text-subtle, #87867f);
  --hc-list-primary: var(--hc-primary, #c96442);
  --hc-list-primary-soft: var(--hc-primary-soft, #ead3c8);
  --hc-list-sage-fg: var(--hc-accent-sage-fg, #4e6343);
  --hc-list-butter-fg: var(--hc-accent-butter-fg, #7e6625);
  --hc-list-shadow: var(--hc-shadow, rgba(20, 20, 19, 0.06));
  --hc-list-shadow-strong: var(--hc-shadow-strong, rgba(20, 20, 19, 0.14));
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding-bottom: 56px;
  box-sizing: border-box;
  outline: none;
}

.hc-list-root.is-readonly,
.hc-list-root.is-readonly .hc-list-read-text {
  user-select: none;
  -webkit-user-select: none;
}

.hc-list-root.is-pointer-dragging,
.hc-list-root.is-pointer-dragging * {
  cursor: grabbing !important;
  user-select: none !important;
}

.hc-list-root button,
.hc-list-root textarea {
  font: inherit;
  color: inherit;
  border: 0;
  outline: none;
  background: transparent;
}

.hc-list-root button {
  cursor: pointer;
}

.hc-list-topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 38px;
}

.hc-list-count-pill {
  font-size: 12px;
  font-weight: 700;
  color: var(--hc-list-text-subtle);
  padding: 0 4px;
  font-variant-numeric: tabular-nums;
  user-select: none;
}

/* 右上角两个独立圆按钮（开头加行 + 末尾加行） */
.hc-list-quick-add-group {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.hc-list-circle-btn {
  width: 38px;
  height: 38px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--hc-list-surface);
  color: var(--hc-list-text-muted);
  box-shadow: 0 8px 22px var(--hc-list-shadow);
  transition: background 120ms ease, color 120ms ease, box-shadow 140ms ease, transform 120ms ease;
  flex: 0 0 auto;
  padding: 0;
}

.hc-list-circle-btn:hover {
  background: var(--hc-list-surface-soft);
  color: var(--hc-list-text);
  box-shadow: 0 12px 28px var(--hc-list-shadow-strong);
  transform: translateY(-1px);
}

.hc-list-circle-btn:active {
  transform: scale(0.94);
}

.hc-list-circle-btn svg {
  width: 18px;
  height: 18px;
  stroke: currentColor;
  fill: none;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.hc-list-items {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

@keyframes hcListRowEnter {
  from { opacity: 0; transform: translateY(-6px); }
  to { opacity: 1; transform: translateY(0); }
}

.hc-list-row-enter {
  animation: hcListRowEnter 170ms cubic-bezier(0.22, 1, 0.36, 1);
}

/* ==================== 输入/只读文本与自定义悬浮细胶囊滚动条 ==================== */
.hc-list-input {
  width: 100%;
  resize: none;
  overflow-x: hidden;
  overflow-y: auto;
  font-size: 14.5px;
  line-height: 1.55;
  color: var(--hc-list-text);
  padding: 2px 10px 2px 0;
  display: block;
  cursor: text;
  box-sizing: border-box;
  scrollbar-width: none;
  -ms-overflow-style: none;
}

.hc-list-input::-webkit-scrollbar {
  display: none;
  width: 0;
  height: 0;
}

.hc-list-input::placeholder {
  color: var(--hc-list-text-subtle);
}

.hc-list-read-text {
  font-size: 14.5px;
  line-height: 1.6;
  color: var(--hc-list-text);
  white-space: pre-wrap;
  word-break: break-word;
  padding: 2px 10px 2px 0;
  overflow-x: hidden;
  overflow-y: auto;
  box-sizing: border-box;
  scrollbar-width: none;
  -ms-overflow-style: none;
}

.hc-list-read-text::-webkit-scrollbar {
  display: none;
  width: 0;
  height: 0;
}

.hc-list-read-text.is-empty {
  color: var(--hc-list-text-subtle);
  font-style: italic;
}

.hc-scroll-host {
  position: relative;
  width: 100%;
  min-width: 0;
}

.hc-custom-scrollbar {
  position: absolute;
  top: 2px;
  right: 0;
  bottom: 2px;
  width: 8px;
  opacity: 0;
  pointer-events: none;
  transition: opacity 160ms ease;
  z-index: 3;
}

.hc-scroll-host.has-overflow .hc-custom-scrollbar {
  opacity: 0.34;
  pointer-events: auto;
}

.hc-scroll-host.has-overflow:hover .hc-custom-scrollbar,
.hc-scroll-host.has-overflow:focus-within .hc-custom-scrollbar,
.hc-scroll-host.has-overflow.is-thumb-dragging .hc-custom-scrollbar {
  opacity: 1;
}

.hc-list-sub-row.is-folded .hc-custom-scrollbar {
  opacity: 0 !important;
  pointer-events: none !important;
}

.hc-custom-scrollbar-thumb {
  position: absolute;
  right: 1px;
  top: 0;
  width: 4px;
  min-height: 20px;
  border-radius: 999px;
  background: rgba(20, 20, 19, 0.24);
  cursor: pointer;
  transition: width 120ms ease, background 120ms ease, right 120ms ease;
}

.hc-custom-scrollbar:hover .hc-custom-scrollbar-thumb,
.hc-scroll-host.is-thumb-dragging .hc-custom-scrollbar-thumb {
  width: 5px;
  right: 0.5px;
  background: rgba(20, 20, 19, 0.48);
}

.hc-list-row[data-tone="clay"] > .hc-list-row-head .hc-custom-scrollbar-thumb,
.hc-list-sub-row[data-tone="clay"] .hc-custom-scrollbar-thumb {
  background: rgba(201, 100, 66, 0.32);
}

.hc-list-row[data-tone="clay"] > .hc-list-row-head .hc-custom-scrollbar:hover .hc-custom-scrollbar-thumb,
.hc-list-sub-row[data-tone="clay"] .hc-custom-scrollbar:hover .hc-custom-scrollbar-thumb {
  background: rgba(201, 100, 66, 0.62);
}

.hc-list-row[data-tone="sage"] > .hc-list-row-head .hc-custom-scrollbar-thumb,
.hc-list-sub-row[data-tone="sage"] .hc-custom-scrollbar-thumb {
  background: rgba(78, 99, 67, 0.32);
}

.hc-list-row[data-tone="sage"] > .hc-list-row-head .hc-custom-scrollbar:hover .hc-custom-scrollbar-thumb,
.hc-list-sub-row[data-tone="sage"] .hc-custom-scrollbar:hover .hc-custom-scrollbar-thumb {
  background: rgba(78, 99, 67, 0.62);
}

.hc-list-row[data-tone="butter"] > .hc-list-row-head .hc-custom-scrollbar-thumb,
.hc-list-sub-row[data-tone="butter"] .hc-custom-scrollbar-thumb {
  background: rgba(126, 102, 37, 0.32);
}

.hc-list-row[data-tone="butter"] > .hc-list-row-head .hc-custom-scrollbar:hover .hc-custom-scrollbar-thumb,
.hc-list-sub-row[data-tone="butter"] .hc-custom-scrollbar:hover .hc-custom-scrollbar-thumb {
  background: rgba(126, 102, 37, 0.62);
}

/* ==================== 行尾操作按钮群 ==================== */
.hc-list-row-actions {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  flex: 0 0 auto;
}

.hc-list-action-btn {
  width: 30px;
  height: 30px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--hc-list-text-subtle);
  transition: background 120ms ease, color 120ms ease, opacity 120ms ease, transform 120ms ease;
  position: relative;
  padding: 0;
}

.hc-list-action-btn:hover:not(:disabled) {
  background: rgba(20, 20, 19, 0.07);
  color: var(--hc-list-text);
}

.hc-list-action-btn.is-add:hover:not(:disabled) {
  background: var(--hc-list-primary-soft);
  color: var(--hc-list-primary);
}

.hc-list-action-btn:active:not(:disabled) {
  transform: scale(0.92);
}

.hc-list-action-btn:disabled {
  opacity: 0.34;
  cursor: default;
}

.hc-list-action-btn svg {
  width: 16px;
  height: 16px;
  stroke: currentColor;
  fill: none;
  stroke-width: 2.2;
  stroke-linecap: round;
  stroke-linejoin: round;
  transition: transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
}

.hc-list-action-btn.is-expand.is-expanded {
  background: rgba(20, 20, 19, 0.07);
  color: var(--hc-list-text);
}

.hc-list-action-btn.is-expand.is-expanded svg {
  transform: rotate(180deg);
}

.hc-list-action-btn.is-expand.has-children {
  width: auto;
  padding: 0 8px 0 9px;
  gap: 3px;
  color: var(--hc-list-text-muted);
  background: rgba(20, 20, 19, 0.05);
}

.hc-list-expand-count {
  font-size: 11px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  line-height: 1;
}

/* ==================== 一级条带（方案 D · 零泛白闪动） ==================== */
.hc-list-row {
  display: flex;
  flex-direction: column;
  border-radius: 18px;
  background: var(--hc-list-surface-soft);
  transition: background 180ms ease, box-shadow 180ms ease, opacity 140ms ease, transform 160ms ease;
}

.hc-list-row.is-editing-drag { cursor: grab; touch-action: pan-y; }
.hc-list-row.is-editing-drag:active { cursor: grabbing; }
.hc-list-row:hover { background: var(--hc-list-l1-hover); }
.hc-list-row:has(> .hc-list-row-head textarea:focus) {
  box-shadow: 0 12px 28px var(--hc-list-shadow);
}

.hc-list-row[data-tone="clay"] { background: #f4e2d9; }
.hc-list-row[data-tone="clay"]:hover { background: #f0dad0; }
.hc-list-row[data-tone="clay"]:has(> .hc-list-row-head textarea:focus) { box-shadow: 0 12px 28px rgba(201, 100, 66, 0.16); }
.hc-list-row[data-tone="clay"] > .hc-list-row-head .hc-list-row-index { color: var(--hc-list-primary); }

.hc-list-row[data-tone="sage"] { background: #e1e7d9; }
.hc-list-row[data-tone="sage"]:hover { background: #dae2d0; }
.hc-list-row[data-tone="sage"]:has(> .hc-list-row-head textarea:focus) { box-shadow: 0 12px 28px rgba(78, 99, 67, 0.15); }
.hc-list-row[data-tone="sage"] > .hc-list-row-head .hc-list-row-index { color: var(--hc-list-sage-fg); }

.hc-list-row[data-tone="butter"] { background: #f1ead0; }
.hc-list-row[data-tone="butter"]:hover { background: #ece3c4; }
.hc-list-row[data-tone="butter"]:has(> .hc-list-row-head textarea:focus) { box-shadow: 0 12px 28px rgba(126, 102, 37, 0.15); }
.hc-list-row[data-tone="butter"] > .hc-list-row-head .hc-list-row-index { color: var(--hc-list-butter-fg); }

.hc-list-row.is-dragging {
  opacity: 0.42;
  transform: scale(0.99);
}

.hc-list-row.is-drag-over-top {
  box-shadow: 0 -3px 0 0 var(--hc-list-primary), 0 12px 28px var(--hc-list-shadow);
}

.hc-list-row.is-drag-over-bottom {
  box-shadow: 0 3px 0 0 var(--hc-list-primary), 0 12px 28px var(--hc-list-shadow);
}

.hc-list-row-head {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 12px 12px 12px 16px;
}

.hc-list-row.is-read-toggleable,
.hc-list-row.is-read-toggleable > .hc-list-row-head .hc-list-read-text,
.hc-list-sub-row.is-read-toggleable,
.hc-list-sub-row.is-read-toggleable .hc-list-read-text {
  cursor: pointer;
}

.hc-list-root.is-readonly .hc-list-sub-row:not(.is-read-toggleable),
.hc-list-root.is-readonly .hc-list-sub-row:not(.is-read-toggleable) .hc-list-read-text {
  cursor: default;
}

.hc-list-row-index {
  min-width: 28px;
  padding: 3px 4px;
  margin: -1px 0 -1px -4px;
  border-radius: 8px;
  text-align: center;
  font-size: 12.5px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  color: var(--hc-list-text-subtle);
  user-select: none;
  flex: 0 0 auto;
  transition: color 150ms ease, background 140ms ease;
}

.hc-list-row.is-editing-drag > .hc-list-row-head > .hc-list-row-index {
  cursor: grab;
  touch-action: none;
}

.hc-list-row.is-editing-drag > .hc-list-row-head > .hc-list-row-index:hover {
  background: rgba(20, 20, 19, 0.065);
  color: var(--hc-list-text);
}

.hc-list-row-body {
  flex: 1;
  min-width: 0;
}

.hc-list-row > .hc-list-row-head > .hc-list-row-actions { opacity: 0.72; }
.hc-list-row:hover > .hc-list-row-head > .hc-list-row-actions,
.hc-list-row:focus-within > .hc-list-row-head > .hc-list-row-actions,
.hc-list-row.is-menu-open > .hc-list-row-head > .hc-list-row-actions { opacity: 1; }

/* ==================== 二级子列表平滑展开容器 ==================== */
.hc-list-sub-wrap {
  display: grid;
  grid-template-rows: 0fr;
  opacity: 0;
  transition: grid-template-rows 240ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease;
}

.hc-list-sub-wrap.is-open {
  grid-template-rows: 1fr;
  opacity: 1;
}

.hc-list-sub-wrap-inner {
  overflow: hidden;
  min-height: 0;
}

.hc-list-sub-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 2px 12px 12px 44px;
}

/* ==================== 二级子项条带（方案 A 暖石内嵌下沉 + 原地多行收放） ==================== */
.hc-list-sub-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 9px 10px 9px 14px;
  border-radius: 13px;
  background: var(--hc-list-l2-bg);
  transition: background 150ms ease, box-shadow 150ms ease, opacity 130ms ease, transform 130ms ease;
}

.hc-list-sub-row.is-editing-drag { cursor: grab; touch-action: pan-y; }
.hc-list-sub-row.is-editing-drag:active { cursor: grabbing; }
.hc-list-sub-row:hover { background: var(--hc-list-l2-hover); }
.hc-list-sub-row:has(textarea:focus) {
  background: var(--hc-list-l2-focus);
  box-shadow: 0 6px 18px var(--hc-list-shadow);
}

.hc-list-sub-row[data-tone="clay"] { background: rgba(234, 211, 200, 0.62); }
.hc-list-sub-row[data-tone="clay"]:hover,
.hc-list-sub-row[data-tone="clay"]:has(textarea:focus) { background: rgba(244, 226, 217, 0.88); }
.hc-list-sub-row[data-tone="clay"] .hc-list-sub-index { color: var(--hc-list-primary); }

.hc-list-sub-row[data-tone="sage"] { background: rgba(217, 222, 208, 0.65); }
.hc-list-sub-row[data-tone="sage"]:hover,
.hc-list-sub-row[data-tone="sage"]:has(textarea:focus) { background: rgba(225, 231, 217, 0.9); }
.hc-list-sub-row[data-tone="sage"] .hc-list-sub-index { color: var(--hc-list-sage-fg); }

.hc-list-sub-row[data-tone="butter"] { background: rgba(235, 227, 198, 0.68); }
.hc-list-sub-row[data-tone="butter"]:hover,
.hc-list-sub-row[data-tone="butter"]:has(textarea:focus) { background: rgba(241, 234, 208, 0.92); }
.hc-list-sub-row[data-tone="butter"] .hc-list-sub-index { color: var(--hc-list-butter-fg); }

.hc-list-sub-row.is-dragging { opacity: 0.4; }
.hc-list-sub-row.is-drag-over-top { box-shadow: 0 -2.5px 0 0 var(--hc-list-primary), 0 8px 20px var(--hc-list-shadow); }
.hc-list-sub-row.is-drag-over-bottom { box-shadow: 0 2.5px 0 0 var(--hc-list-primary), 0 8px 20px var(--hc-list-shadow); }

.hc-list-sub-index {
  min-width: 22px;
  padding: 3px 3px;
  margin: -1px 0 -1px -3px;
  border-radius: 7px;
  text-align: center;
  font-size: 11.5px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  color: var(--hc-list-text-subtle);
  user-select: none;
  flex: 0 0 auto;
  transition: color 140ms ease, background 140ms ease;
}

.hc-list-sub-row.is-editing-drag > .hc-list-sub-index {
  cursor: grab;
  touch-action: none;
}

.hc-list-sub-row.is-editing-drag > .hc-list-sub-index:hover {
  background: rgba(20, 20, 19, 0.065);
  color: var(--hc-list-text);
}

.hc-list-sub-body {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: flex-start;
  gap: 6px;
}

.hc-list-sub-fold-wrap {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  height: var(--hc-fold-open-h, auto);
  transition: height 230ms cubic-bezier(0.22, 1, 0.36, 1);
}

.hc-list-sub-row.is-folded .hc-list-sub-fold-wrap {
  height: 24px;
}

.hc-list-sub-row.is-folded .hc-list-input {
  cursor: pointer;
}

.hc-list-sub-fold-badge {
  flex: 0 0 auto;
  margin-top: 3px;
  font-size: 10.5px;
  font-weight: 800;
  color: var(--hc-list-text-subtle);
  background: rgba(20, 20, 19, 0.06);
  padding: 1px 6px;
  border-radius: 999px;
  line-height: 1.4;
  opacity: 0;
  pointer-events: none;
  transform: scale(0.9);
  transition: opacity 160ms ease, transform 160ms ease;
}

.hc-list-sub-row.is-folded .hc-list-sub-fold-badge.has-extra {
  opacity: 1;
  pointer-events: auto;
  cursor: pointer;
  transform: scale(1);
}

.hc-list-sub-row .hc-list-input,
.hc-list-sub-row .hc-list-read-text {
  font-size: 13.5px;
  line-height: 1.5;
}

.hc-list-sub-row .hc-list-row-actions { opacity: 0.6; }
.hc-list-sub-row:hover .hc-list-row-actions,
.hc-list-sub-row:focus-within .hc-list-row-actions,
.hc-list-sub-row.is-menu-open .hc-list-row-actions { opacity: 1; }

.hc-list-sub-row .hc-list-action-btn {
  width: 26px;
  height: 26px;
}

.hc-list-sub-row .hc-list-action-btn svg {
  width: 14px;
  height: 14px;
}

.hc-list-sub-row .hc-list-action-btn.is-fold.is-expanded {
  background: rgba(20, 20, 19, 0.07);
  color: var(--hc-list-text);
}

.hc-list-sub-row .hc-list-action-btn.is-fold.is-expanded svg {
  transform: rotate(180deg);
}

/* ==================== 空状态与底部浮动撤回胶囊 ==================== */
.hc-list-empty {
  padding: 36px 20px;
  border-radius: 18px;
  background: var(--hc-list-surface-soft);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  text-align: center;
  color: var(--hc-list-text-muted);
  font-size: 13.5px;
}

.hc-list-empty-btn {
  padding: 8px 18px;
  border-radius: 999px;
  background: var(--hc-list-text);
  color: #faf9f5;
  font-size: 13px;
  font-weight: 800;
  transition: transform 120ms ease, opacity 120ms ease;
}

.hc-list-empty-btn:hover {
  opacity: 0.9;
  transform: translateY(-1px);
}

.hc-list-undo-banner {
  position: fixed;
  left: 50%;
  bottom: 24px;
  transform: translateX(-50%);
  z-index: 1200;
  display: inline-flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px 10px 18px;
  border-radius: 999px;
  background: #1c1b19;
  color: #faf9f5;
  font-size: 13px;
  font-weight: 600;
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.25);
  animation: hcListRowEnter 160ms ease-out;
}

.hc-list-undo-banner-btn {
  padding: 5px 12px;
  border-radius: 999px;
  background: var(--hc-list-primary);
  color: #ffffff;
  font-size: 12.5px;
  font-weight: 800;
}

.hc-list-undo-banner-btn:hover {
  filter: brightness(1.08);
}

.hc-list-undo-banner-close {
  width: 24px;
  height: 24px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: rgba(250, 249, 245, 0.64);
  font-size: 14px;
  line-height: 1;
}

.hc-list-undo-banner-close:hover {
  background: rgba(255, 255, 255, 0.12);
  color: #ffffff;
}
`
