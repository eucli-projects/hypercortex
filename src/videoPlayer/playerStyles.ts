const STYLE_ID = 'hc-material-video-player-css'

/**
 * Material 3 Expressive 悬浮灵动岛视频播放器样式：
 * - 纯色无线条 + 半透明毛玻璃圆角岛，严禁任何渐变；
 * - 全部强调色实时联动应用配色预设（var(--hc-primary) 等）；
 * - 纯 GPU 合成动效（弹簧形变、悬浮淡入淡出、双侧快进涟漪、瞬态 HUD），零 JS 定时器。
 */
export const MATERIAL_VIDEO_PLAYER_CSS = `
.hc-video-player{
  width:100%;
  max-width:100%;
  margin:0 auto;
  container-type:inline-size;
  container-name:hc-vp;
}

.hc-vp-root{
  position:relative;
  width:100%;
  aspect-ratio:16 / 9;
  max-height:var(--hc-vp-max-height, none);
  border-radius:22px;
  overflow:hidden;
  transform:translateZ(0);
  background:#0b0b0e;
  box-shadow:0 20px 50px var(--hc-shadow);
  outline:none;
  user-select:none;
  -webkit-user-select:none;
  font-family:'PingFang SC','Microsoft YaHei',system-ui,-apple-system,'Segoe UI',sans-serif;
  line-height:1.3;
  white-space:normal;
  color:#f5f3ef;
  isolation:isolate;
}
.hc-vp-root:focus-visible{
  box-shadow:0 0 0 3px var(--hc-primary), 0 20px 50px var(--hc-shadow);
}
.hc-vp-root:fullscreen,
.hc-vp-root:-webkit-full-screen{
  width:100vw;
  height:100vh;
  max-height:none;
  aspect-ratio:auto;
  border-radius:0;
}
.hc-vp-root:fullscreen .hc-vp-island,
.hc-vp-root:-webkit-full-screen .hc-vp-island{
  border-radius:0;
}

/* 视频舞台与平滑旋转/比例切换 */
.hc-vp-stage{
  position:absolute;
  inset:0;
  display:flex;
  align-items:center;
  justify-content:center;
  overflow:hidden;
  cursor:pointer;
}
.hc-vp-root[data-playing="1"][data-idle="1"] .hc-vp-stage{
  cursor:none;
}
.hc-vp-video{
  width:100%;
  height:100%;
  display:block;
  object-fit:contain;
  background:#0b0b0e;
  transition:transform 360ms cubic-bezier(0.32, 0.72, 0, 1);
}
.hc-vp-root[data-fit="cover"] .hc-vp-video{
  object-fit:cover;
}
.hc-vp-root[data-rotation="90"] .hc-vp-video{transform:rotate(90deg) scale(0.5625);}
.hc-vp-root[data-rotation="180"] .hc-vp-video{transform:rotate(180deg);}
.hc-vp-root[data-rotation="270"] .hc-vp-video{transform:rotate(270deg) scale(0.5625);}

/* 纯 CSS 动画时钟（零 JS 定时器）：静止自动隐藏与长按 2x 门控 */
@keyframes hcVpIdleClock{
  from{opacity:0.99;}
  to{opacity:1;}
}
.hc-vp-idle-clock{
  position:absolute;
  width:1px;
  height:1px;
  pointer-events:none;
  opacity:0;
}
.hc-vp-root[data-playing="1"][data-idle="0"][data-menu-open="0"][data-scrubbing="0"] .hc-vp-idle-clock[data-tick="a"]{
  animation:hcVpIdleClock 2.8s linear 1 forwards;
}
.hc-vp-root[data-playing="1"][data-idle="0"][data-menu-open="0"][data-scrubbing="0"] .hc-vp-idle-clock[data-tick="b"]{
  animation:hcVpIdleClock 2.8s linear 1 forwards;
}

@keyframes hcVpHoldClock{
  from{opacity:0.99;}
  to{opacity:1;}
}
.hc-vp-hold-clock{
  position:absolute;
  width:1px;
  height:1px;
  pointer-events:none;
  opacity:0;
}
.hc-vp-root[data-holding="1"] .hc-vp-hold-clock{
  animation:hcVpHoldClock 360ms linear 1 forwards;
}

/* 顶部悬浮信息岛与快捷动作岛 */
.hc-vp-top{
  position:absolute;
  top:14px;
  left:14px;
  right:14px;
  z-index:4;
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:10px;
  pointer-events:none;
  transition:opacity 300ms cubic-bezier(0.32, 0.72, 0, 1), transform 340ms cubic-bezier(0.32, 0.72, 0, 1);
}
.hc-vp-root[data-playing="1"][data-idle="1"][data-menu-open="0"][data-scrubbing="0"] .hc-vp-top{
  opacity:0;
  transform:translate3d(0, -10px, 0);
}
.hc-vp-top-left{
  display:flex;
  align-items:center;
  gap:8px;
  min-width:0;
  pointer-events:auto;
}
.hc-vp-title{
  max-width:340px;
  padding:7px 14px;
  border-radius:999px;
  background:rgba(18, 18, 22, 0.78);
  backdrop-filter:blur(18px) saturate(1.2);
  -webkit-backdrop-filter:blur(18px) saturate(1.2);
  color:#f5f3ef;
  font-size:12.5px;
  font-weight:700;
  letter-spacing:0.01em;
  white-space:nowrap;
  overflow:hidden;
  text-overflow:ellipsis;
  box-shadow:0 8px 24px rgba(0, 0, 0, 0.28);
}
.hc-vp-title:empty{display:none;}
.hc-vp-badge-chip{
  display:none;
  align-items:center;
  gap:5px;
  padding:6px 11px;
  border:0;
  border-radius:999px;
  background:var(--hc-primary);
  color:var(--hc-surface);
  font-size:11.5px;
  font-weight:800;
  cursor:pointer;
  box-shadow:0 8px 20px rgba(0, 0, 0, 0.26);
  transition:transform 200ms cubic-bezier(0.32, 0.72, 0, 1);
}
.hc-vp-badge-chip:hover{transform:scale(1.04);}
.hc-vp-badge-chip:active{transform:scale(0.95);}
.hc-vp-root[data-ab-active="1"] .hc-vp-badge-chip--ab{display:inline-flex;}
.hc-vp-top-right{
  display:flex;
  align-items:center;
  gap:4px;
  padding:4px;
  border-radius:999px;
  background:rgba(18, 18, 22, 0.78);
  backdrop-filter:blur(18px) saturate(1.2);
  -webkit-backdrop-filter:blur(18px) saturate(1.2);
  box-shadow:0 8px 24px rgba(0, 0, 0, 0.28);
  pointer-events:auto;
}

/* 中央 Material 3 Expressive 大播放按钮（暂停态展现，弹性形变） */
.hc-vp-center-play{
  position:absolute;
  top:50%;
  left:50%;
  z-index:3;
  width:66px;
  height:66px;
  border:0;
  border-radius:50%;
  display:inline-flex;
  align-items:center;
  justify-content:center;
  background:var(--hc-primary);
  color:var(--hc-surface);
  cursor:pointer;
  box-shadow:0 16px 40px rgba(0, 0, 0, 0.36);
  transform:translate3d(-50%, -50%, 0) scale(1);
  transition:
    transform 340ms cubic-bezier(0.34, 1.56, 0.64, 1),
    opacity 240ms cubic-bezier(0.32, 0.72, 0, 1),
    border-radius 340ms cubic-bezier(0.34, 1.56, 0.64, 1);
}
.hc-vp-center-play:hover{
  transform:translate3d(-50%, -50%, 0) scale(1.09);
  border-radius:24px;
}
.hc-vp-center-play:active{
  transform:translate3d(-50%, -50%, 0) scale(0.93);
}
.hc-vp-root[data-playing="1"] .hc-vp-center-play{
  opacity:0;
  pointer-events:none;
  transform:translate3d(-50%, -50%, 0) scale(0.76);
}

/* 顶部左侧瞬态 HUD 提示胶囊与 2x 长按徽标（避开右侧弹层与中央播放按钮） */
@keyframes hcVpHudPop{
  0%{opacity:0;transform:translate3d(0, -6px, 0) scale(0.92);}
  14%{opacity:1;transform:translate3d(0, 0, 0) scale(1);}
  82%{opacity:1;transform:translate3d(0, 0, 0) scale(1);}
  100%{opacity:0;transform:translate3d(0, -4px, 0) scale(0.95);}
}
.hc-vp-hud{
  position:absolute;
  top:56px;
  left:14px;
  z-index:5;
  padding:6px 13px;
  border-radius:999px;
  background:rgba(18, 18, 22, 0.88);
  backdrop-filter:blur(18px);
  -webkit-backdrop-filter:blur(18px);
  color:#f5f3ef;
  font-size:12px;
  font-weight:700;
  letter-spacing:0.01em;
  pointer-events:none;
  opacity:0;
  transform:translate3d(0, 0, 0);
  box-shadow:0 10px 28px rgba(0, 0, 0, 0.32);
  white-space:nowrap;
}
.hc-vp-hud[data-show="a"],
.hc-vp-hud[data-show="b"]{
  animation:hcVpHudPop 1.25s cubic-bezier(0.32, 0.72, 0, 1) 1 forwards;
}

.hc-vp-boost-pill{
  position:absolute;
  top:18px;
  left:50%;
  z-index:6;
  padding:7px 16px;
  border-radius:999px;
  background:var(--hc-primary);
  color:var(--hc-surface);
  font-size:12.5px;
  font-weight:800;
  pointer-events:none;
  opacity:0;
  transform:translate3d(-50%, -8px, 0) scale(0.92);
  transition:opacity 200ms cubic-bezier(0.32, 0.72, 0, 1), transform 260ms cubic-bezier(0.34, 1.56, 0.64, 1);
  box-shadow:0 10px 28px rgba(0, 0, 0, 0.34);
}
.hc-vp-root[data-boost="1"] .hc-vp-boost-pill{
  opacity:1;
  transform:translate3d(-50%, 0, 0) scale(1);
}

/* 双击左右快进/快退半圆柔波提示 */
@keyframes hcVpSeekWave{
  0%{opacity:0;transform:scale(0.84);}
  22%{opacity:1;transform:scale(1);}
  78%{opacity:1;transform:scale(1);}
  100%{opacity:0;transform:scale(1.04);}
}
.hc-vp-seek-ripple{
  position:absolute;
  top:0;
  bottom:0;
  width:38%;
  z-index:3;
  display:flex;
  align-items:center;
  justify-content:center;
  pointer-events:none;
  opacity:0;
  background:rgba(255, 255, 255, 0.12);
}
.hc-vp-seek-ripple--left{
  left:0;
  border-radius:0 999px 999px 0;
}
.hc-vp-seek-ripple--right{
  right:0;
  border-radius:999px 0 0 999px;
}
.hc-vp-seek-ripple[data-fire="a"],
.hc-vp-seek-ripple[data-fire="b"]{
  animation:hcVpSeekWave 580ms cubic-bezier(0.32, 0.72, 0, 1) 1 forwards;
}
.hc-vp-seek-ripple-label{
  padding:8px 14px;
  border-radius:999px;
  background:rgba(18, 18, 22, 0.82);
  color:#f5f3ef;
  font-size:13px;
  font-weight:800;
  letter-spacing:0.02em;
}

/* 底部贴底 Material 3 Expressive 控制栏（纯色毛玻璃、严禁渐变、播放静止时向下平滑收起） */
.hc-vp-island{
  position:absolute;
  left:0;
  right:0;
  bottom:0;
  z-index:7;
  padding:8px 16px 12px;
  border-radius:0 0 22px 22px;
  background:rgba(16, 16, 20, 0.86);
  backdrop-filter:blur(22px) saturate(1.2);
  -webkit-backdrop-filter:blur(22px) saturate(1.2);
  display:flex;
  flex-direction:column;
  gap:8px;
  transition:opacity 280ms cubic-bezier(0.32, 0.72, 0, 1), transform 340ms cubic-bezier(0.32, 0.72, 0, 1);
}
.hc-vp-root[data-playing="1"][data-idle="1"][data-menu-open="0"][data-scrubbing="0"] .hc-vp-island{
  opacity:0;
  pointer-events:none;
  transform:translate3d(0, 100%, 0);
}

/* 进度条轨道与 M3 竖向胶囊手柄 */
.hc-vp-scrubber{
  position:relative;
  z-index:1;
  height:18px;
  display:flex;
  align-items:center;
  cursor:pointer;
  touch-action:none;
}
.hc-vp-track{
  position:relative;
  width:100%;
  height:5px;
  border-radius:999px;
  background:rgba(255, 255, 255, 0.2);
  overflow:visible;
  pointer-events:none;
  transition:height 220ms cubic-bezier(0.32, 0.72, 0, 1);
}
.hc-vp-scrubber:hover .hc-vp-track,
.hc-vp-root[data-scrubbing="1"] .hc-vp-track{
  height:8px;
}
.hc-vp-buffered,
.hc-vp-played{
  position:absolute;
  top:0;
  bottom:0;
  left:0;
  border-radius:999px;
  pointer-events:none;
}
.hc-vp-buffered{
  background:rgba(255, 255, 255, 0.28);
  width:0%;
}
.hc-vp-played{
  background:var(--hc-primary);
  width:0%;
}
.hc-vp-ab-range{
  position:absolute;
  top:-1px;
  bottom:-1px;
  border-radius:999px;
  background:var(--hc-accent-butter, #eab308);
  opacity:0;
  pointer-events:none;
}
.hc-vp-root[data-ab-active="1"] .hc-vp-ab-range{
  opacity:0.78;
}
.hc-vp-thumb{
  position:absolute;
  top:50%;
  left:0%;
  width:4px;
  height:15px;
  border-radius:999px;
  background:#fff;
  box-shadow:0 0 0 2px var(--hc-primary), 0 4px 10px rgba(0, 0, 0, 0.35);
  transform:translate3d(-50%, -50%, 0) scaleY(0.86);
  pointer-events:none;
  transition:transform 200ms cubic-bezier(0.34, 1.56, 0.64, 1);
}
.hc-vp-scrubber:hover .hc-vp-thumb,
.hc-vp-root[data-scrubbing="1"] .hc-vp-thumb{
  transform:translate3d(-50%, -50%, 0) scale(1.22, 1.15);
}

/* 悬停缩略图与时间预览浮卡 */
.hc-vp-preview{
  position:absolute;
  bottom:24px;
  left:0;
  z-index:8;
  padding:5px;
  border-radius:14px;
  background:rgba(18, 18, 22, 0.94);
  box-shadow:0 12px 30px rgba(0, 0, 0, 0.42);
  display:flex;
  flex-direction:column;
  align-items:center;
  gap:4px;
  pointer-events:none;
  opacity:0;
  transform:translate3d(-50%, 6px, 0) scale(0.95);
  transition:opacity 160ms cubic-bezier(0.32, 0.72, 0, 1), transform 180ms cubic-bezier(0.32, 0.72, 0, 1);
}
.hc-vp-preview[data-visible="1"]{
  opacity:1;
  transform:translate3d(-50%, 0, 0) scale(1);
}
.hc-vp-preview-canvas{
  display:none;
  width:152px;
  height:86px;
  border-radius:9px;
  background:#050507;
}
.hc-vp-preview[data-has-frame="1"] .hc-vp-preview-canvas{
  display:block;
}
.hc-vp-preview-time{
  font-size:11.5px;
  font-weight:700;
  font-variant-numeric:tabular-nums;
  color:#f5f3ef;
  padding:0 6px 1px;
}

/* 底部操控行 */
.hc-vp-row{
  position:relative;
  z-index:2;
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:8px;
}
.hc-vp-group{
  display:flex;
  align-items:center;
  gap:4px;
  min-width:0;
}

/* M3 Expressive 招牌主按钮：暂停正圆 ↔ 播放圆角方（Squircle）弹簧形变 */
.hc-vp-play-btn{
  width:38px;
  height:38px;
  border:0;
  border-radius:50%;
  display:inline-flex;
  align-items:center;
  justify-content:center;
  background:var(--hc-primary);
  color:var(--hc-surface);
  cursor:pointer;
  flex-shrink:0;
  transition:
    border-radius 360ms cubic-bezier(0.34, 1.56, 0.64, 1),
    transform 200ms cubic-bezier(0.32, 0.72, 0, 1),
    background-color 200ms ease;
}
.hc-vp-root[data-playing="1"] .hc-vp-play-btn{
  border-radius:12px;
}
.hc-vp-play-btn:hover{transform:scale(1.06);}
.hc-vp-play-btn:active{transform:scale(0.92);}

.hc-vp-icon-btn{
  width:34px;
  height:34px;
  border:0;
  border-radius:999px;
  display:inline-flex;
  align-items:center;
  justify-content:center;
  background:transparent;
  color:rgba(245, 243, 239, 0.9);
  cursor:pointer;
  flex-shrink:0;
  transition:background-color 180ms ease, color 180ms ease, transform 180ms cubic-bezier(0.32, 0.72, 0, 1);
}
.hc-vp-icon-btn:hover{
  background:rgba(255, 255, 255, 0.14);
  color:#fff;
}
.hc-vp-icon-btn:active{transform:scale(0.9);}
.hc-vp-icon-btn[data-active="1"]{
  background:var(--hc-primary);
  color:var(--hc-surface);
}

.hc-vp-pill-btn{
  height:32px;
  padding:0 11px;
  border:0;
  border-radius:999px;
  display:inline-flex;
  align-items:center;
  justify-content:center;
  gap:4px;
  background:rgba(255, 255, 255, 0.1);
  color:#f5f3ef;
  font-size:12px;
  font-weight:700;
  font-variant-numeric:tabular-nums;
  cursor:pointer;
  white-space:nowrap;
  flex-shrink:0;
  transition:background-color 180ms ease, color 180ms ease, transform 180ms cubic-bezier(0.32, 0.72, 0, 1);
}
.hc-vp-pill-btn:hover{background:rgba(255, 255, 255, 0.18);}
.hc-vp-pill-btn:active{transform:scale(0.95);}
.hc-vp-pill-btn[data-active="1"]{
  background:var(--hc-primary);
  color:var(--hc-surface);
}

.hc-vp-time-btn{
  height:32px;
  padding:0 8px;
  border:0;
  border-radius:999px;
  background:transparent;
  color:rgba(245, 243, 239, 0.9);
  font-size:12px;
  font-weight:600;
  font-variant-numeric:tabular-nums;
  cursor:pointer;
  white-space:nowrap;
  flex-shrink:0;
  transition:background-color 180ms ease;
}
.hc-vp-time-btn:hover{background:rgba(255, 255, 255, 0.12);}
.hc-vp-time-sep{opacity:0.45;margin:0 3px;}
.hc-vp-time-dur{opacity:0.7;}

/* 悬停平滑展开的音量胶囊滑条 */
.hc-vp-volume{
  display:inline-flex;
  align-items:center;
  gap:2px;
}
.hc-vp-volume-wrap{
  width:0;
  overflow:hidden;
  display:inline-flex;
  align-items:center;
  opacity:0;
  transition:width 240ms cubic-bezier(0.32, 0.72, 0, 1), opacity 200ms ease, margin 240ms cubic-bezier(0.32, 0.72, 0, 1);
}
.hc-vp-volume:hover .hc-vp-volume-wrap,
.hc-vp-volume:focus-within .hc-vp-volume-wrap{
  width:72px;
  opacity:1;
  margin-right:4px;
}
.hc-vp-volume-slider{
  width:68px;
  height:4px;
  accent-color:var(--hc-primary);
  cursor:pointer;
}

/* 悬浮倍速弹层与专业工具浮层 */
.hc-vp-popover-anchor{
  position:relative;
  display:inline-flex;
}
.hc-vp-popover{
  position:absolute;
  bottom:44px;
  right:0;
  z-index:9;
  padding:8px 9px;
  border-radius:18px;
  background:rgba(20, 20, 24, 0.94);
  backdrop-filter:blur(22px);
  -webkit-backdrop-filter:blur(22px);
  box-shadow:0 16px 40px rgba(0, 0, 0, 0.45);
  display:none;
  flex-direction:column;
  gap:5px;
  min-width:214px;
}
.hc-vp-popover[data-vp-popover="speed"]{
  min-width:248px;
  max-width:296px;
}
.hc-vp-popover[data-vp-popover="tools"]{
  min-width:258px;
}
.hc-vp-popover[data-open="1"]{
  display:flex;
  animation:hcVpPopIn 220ms cubic-bezier(0.34, 1.56, 0.64, 1) 1 forwards;
}
@keyframes hcVpPopIn{
  from{opacity:0;transform:translate3d(0, 8px, 0) scale(0.95);}
  to{opacity:1;transform:translate3d(0, 0, 0) scale(1);}
}
.hc-vp-popover-title{
  padding:1px 5px 0;
  font-size:10.5px;
  font-weight:700;
  letter-spacing:0.04em;
  color:rgba(245, 243, 239, 0.56);
}
.hc-vp-popover-head{
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:6px;
}
.hc-vp-mini-btn{
  height:22px;
  padding:0 8px;
  border:0;
  border-radius:999px;
  background:rgba(255, 255, 255, 0.1);
  color:#f5f3ef;
  font-size:11px;
  font-weight:700;
  cursor:pointer;
  white-space:nowrap;
  transition:background-color 150ms ease, transform 150ms ease;
}
.hc-vp-mini-btn:hover{background:rgba(255, 255, 255, 0.2);}
.hc-vp-mini-btn:active{transform:scale(0.94);}
.hc-vp-preset-chips{
  display:flex;
  flex-wrap:wrap;
  gap:5px;
}
.hc-vp-preset-chip{
  height:30px;
  padding:0 9px;
  border:0;
  border-radius:999px;
  background:rgba(255, 255, 255, 0.11);
  color:#f5f3ef;
  font-size:12px;
  font-weight:700;
  font-variant-numeric:tabular-nums;
  cursor:pointer;
  display:inline-flex;
  align-items:center;
  gap:6px;
  transition:background-color 160ms ease, color 160ms ease, transform 160ms cubic-bezier(0.32, 0.72, 0, 1);
}
.hc-vp-preset-chip:hover{background:rgba(255, 255, 255, 0.2);}
.hc-vp-preset-chip:active{transform:scale(0.94);}
.hc-vp-preset-chip[data-active="1"]{
  background:var(--hc-primary);
  color:var(--hc-surface);
}
.hc-vp-keycap{
  padding:1px 6px;
  border-radius:6px;
  background:rgba(0, 0, 0, 0.34);
  color:rgba(245, 243, 239, 0.92);
  font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
  font-size:10.5px;
  font-weight:800;
  line-height:1.4;
}
.hc-vp-preset-chip[data-active="1"] .hc-vp-keycap{
  background:rgba(0, 0, 0, 0.22);
  color:var(--hc-surface);
}
.hc-vp-keycap--empty{
  opacity:0.55;
  font-weight:600;
}
.hc-vp-preset-empty{
  padding:8px 6px;
  border-radius:10px;
  background:rgba(255, 255, 255, 0.06);
  color:rgba(245, 243, 239, 0.62);
  font-size:11.5px;
  text-align:center;
}
.hc-vp-preset-list{
  display:flex;
  flex-direction:column;
  gap:5px;
  max-height:142px;
  overflow-y:auto;
  padding-right:2px;
}
.hc-vp-preset-row{
  display:flex;
  align-items:center;
  gap:5px;
}
.hc-vp-rate-box{
  display:inline-flex;
  align-items:center;
  gap:2px;
  height:28px;
  padding:0 8px;
  border-radius:999px;
  background:rgba(255, 255, 255, 0.1);
}
.hc-vp-rate-input{
  width:46px;
  border:0;
  outline:none;
  background:transparent;
  color:#f5f3ef;
  font-size:12px;
  font-weight:800;
  font-variant-numeric:tabular-nums;
  text-align:right;
}
.hc-vp-rate-unit{
  font-size:11px;
  font-weight:700;
  color:rgba(245, 243, 239, 0.65);
}
.hc-vp-record-btn{
  flex:1 1 0;
  min-width:74px;
  height:28px;
  padding:0 8px;
  border:0;
  border-radius:999px;
  background:rgba(255, 255, 255, 0.1);
  color:#f5f3ef;
  font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
  font-size:11.5px;
  font-weight:700;
  cursor:pointer;
  white-space:nowrap;
  overflow:hidden;
  text-overflow:ellipsis;
  transition:background-color 150ms ease, color 150ms ease;
}
.hc-vp-record-btn:hover{background:rgba(255, 255, 255, 0.18);}
.hc-vp-record-btn[data-recording="1"]{
  background:var(--hc-primary);
  color:var(--hc-surface);
}
.hc-vp-del-btn{
  width:26px;
  height:26px;
  border:0;
  border-radius:999px;
  background:rgba(255, 255, 255, 0.08);
  color:rgba(245, 243, 239, 0.72);
  font-size:14px;
  line-height:1;
  cursor:pointer;
  flex-shrink:0;
}
.hc-vp-del-btn:hover{
  background:var(--hc-danger, #dc2626);
  color:#fff;
}
.hc-vp-preset-add-btn{
  width:100%;
  margin-top:2px;
}
.hc-vp-speed-grid{
  display:grid;
  grid-template-columns:repeat(4, minmax(0, 1fr));
  gap:5px;
}
.hc-vp-tools-grid{
  display:grid;
  grid-template-columns:repeat(4, minmax(0, 1fr));
  gap:4px;
}
.hc-vp-chip{
  height:28px;
  padding:0 7px;
  border:0;
  border-radius:999px;
  background:rgba(255, 255, 255, 0.09);
  color:#f5f3ef;
  font-size:11.5px;
  font-weight:700;
  font-variant-numeric:tabular-nums;
  cursor:pointer;
  display:inline-flex;
  align-items:center;
  justify-content:center;
  gap:4px;
  white-space:nowrap;
  transition:background-color 160ms ease, color 160ms ease, transform 160ms cubic-bezier(0.32, 0.72, 0, 1);
}
.hc-vp-chip:hover{background:rgba(255, 255, 255, 0.18);}
.hc-vp-chip:active{transform:scale(0.94);}
.hc-vp-chip[data-active="1"]{
  background:var(--hc-primary);
  color:var(--hc-surface);
}
.hc-vp-tools-row{
  display:flex;
  align-items:center;
  gap:5px;
}
.hc-vp-tools-row > .hc-vp-chip{
  flex:1 1 0;
  white-space:nowrap;
}

/* 容器级响应式精简：从 320px 笔记内嵌到全屏都干净单行不折行 */
@container hc-vp (max-width: 440px){
  .hc-vp-island{left:0;right:0;bottom:0;padding:6px 10px 10px;border-radius:0 0 22px 22px;gap:6px;}
  .hc-vp-top{top:8px;left:8px;right:8px;}
  .hc-vp-skip-btn{display:none;}
}
@container hc-vp (max-width: 340px){
  .hc-vp-time-sep,
  .hc-vp-time-dur,
  .hc-vp-volume-wrap,
  .hc-vp-top-right,
  [data-vp-act="pip"]{display:none;}
  .hc-vp-title{max-width:190px;font-size:11.5px;padding:5px 10px;}
}
`

export function ensureMaterialVideoPlayerStyles() {
  if (typeof document === 'undefined') return
  const existing = document.getElementById(STYLE_ID)
  if (existing) {
    if (existing.textContent !== MATERIAL_VIDEO_PLAYER_CSS) existing.textContent = MATERIAL_VIDEO_PLAYER_CSS
    return
  }
  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = MATERIAL_VIDEO_PLAYER_CSS
  document.head.appendChild(style)
}
