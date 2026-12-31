// Material 3 柔和圆角矢量图标集合（统一 24×24 视窗，纯色继承 currentColor，零外部雪碧图依赖）。

function svg(body: string, size = 20): string {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`
}

function filledSvg(body: string, size = 20): string {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="currentColor" aria-hidden="true">${body}</svg>`
}

export const VP_ICONS = {
  play: (size = 20) =>
    filledSvg(
      '<path d="M8.5 5.6c0-1.15 1.25-1.86 2.24-1.26l8.65 5.26c.94.57.94 1.94 0 2.52l-8.65 5.26c-.99.6-2.24-.11-2.24-1.26V5.6z"/>',
      size,
    ),
  pause: (size = 20) =>
    filledSvg(
      '<rect x="6" y="5" width="4.4" height="14" rx="2"/><rect x="13.6" y="5" width="4.4" height="14" rx="2"/>',
      size,
    ),
  replay10: (size = 19) =>
    svg(
      '<path d="M12 5a7 7 0 1 1-6.6 9.3"/><path d="M12 5H8.5"/><path d="M10.5 2.5 8 5l2.5 2.5"/><path d="M9.6 14.5v-3.8l-1 .7"/><rect x="11.6" y="10.8" width="2.8" height="3.7" rx="1.2" stroke-width="1.7"/>',
      size,
    ),
  forward10: (size = 19) =>
    svg(
      '<path d="M12 5a7 7 0 1 0 6.6 9.3"/><path d="M12 5h3.5"/><path d="M13.5 2.5 16 5l-2.5 2.5"/><path d="M9.6 14.5v-3.8l-1 .7"/><rect x="11.6" y="10.8" width="2.8" height="3.7" rx="1.2" stroke-width="1.7"/>',
      size,
    ),
  volumeHigh: (size = 19) =>
    svg(
      '<path d="M11 5.5 6.8 9H4a1 1 0 0 0-1 1v4a1 1 0 0 0 1 1h2.8L11 18.5V5.5z" fill="currentColor" stroke="none"/><path d="M15.4 8.6a4.8 4.8 0 0 1 0 6.8"/><path d="M18.4 6a8.5 8.5 0 0 1 0 12"/>',
      size,
    ),
  volumeLow: (size = 19) =>
    svg(
      '<path d="M11 5.5 6.8 9H4a1 1 0 0 0-1 1v4a1 1 0 0 0 1 1h2.8L11 18.5V5.5z" fill="currentColor" stroke="none"/><path d="M15.4 8.8a4.5 4.5 0 0 1 0 6.4"/>',
      size,
    ),
  volumeMute: (size = 19) =>
    svg(
      '<path d="M11 5.5 6.8 9H4a1 1 0 0 0-1 1v4a1 1 0 0 0 1 1h2.8L11 18.5V5.5z" fill="currentColor" stroke="none"/><path d="m16 9.5 5 5"/><path d="m21 9.5-5 5"/>',
      size,
    ),
  tune: (size = 18) =>
    svg(
      '<line x1="4" y1="7" x2="11" y2="7"/><line x1="15" y1="7" x2="20" y2="7"/><circle cx="13" cy="7" r="2"/><line x1="4" y1="17" x2="8" y2="17"/><line x1="12" y1="17" x2="20" y2="17"/><circle cx="10" cy="17" r="2"/>',
      size,
    ),
  pip: (size = 18) =>
    svg(
      '<rect x="3" y="5" width="18" height="14" rx="3"/><rect x="11.5" y="11" width="7" height="5" rx="1.5" fill="currentColor" stroke="none"/>',
      size,
    ),
  fullscreenEnter: (size = 18) =>
    svg(
      '<path d="M8 4H5a1 1 0 0 0-1 1v3"/><path d="M16 4h3a1 1 0 0 1 1 1v3"/><path d="M20 16v3a1 1 0 0 1-1 1h-3"/><path d="M4 16v3a1 1 0 0 0 1 1h3"/>',
      size,
    ),
  fullscreenExit: (size = 18) =>
    svg(
      '<path d="M4 8h3a1 1 0 0 0 1-1V4"/><path d="M20 8h-3a1 1 0 0 1-1-1V4"/><path d="M16 20v-3a1 1 0 0 1 1-1h3"/><path d="M8 20v-3a1 1 0 0 0-1-1H4"/>',
      size,
    ),
  camera: (size = 17) =>
    svg(
      '<path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.7l1.3-1.6A1.5 1.5 0 0 1 10.6 4h2.8a1.5 1.5 0 0 1 1.1.4L15.8 6h1.7A2.5 2.5 0 0 1 20 8.5v8A2.5 2.5 0 0 1 17.5 19h-11A2.5 2.5 0 0 1 4 16.5v-8z"/><circle cx="12" cy="12.5" r="3"/>',
      size,
    ),
  stepBack: (size = 16) =>
    svg('<line x1="7" y1="6" x2="7" y2="18"/><polygon points="17,6 10,12 17,18" fill="currentColor" stroke="none"/>', size),
  stepForward: (size = 16) =>
    svg('<line x1="17" y1="6" x2="17" y2="18"/><polygon points="7,6 14,12 7,18" fill="currentColor" stroke="none"/>', size),
  loop: (size = 16) =>
    svg('<path d="M17 4l3 3-3 3"/><path d="M4 11V9a3 3 0 0 1 3-3h13"/><path d="M7 20l-3-3 3-3"/><path d="M20 13v2a3 3 0 0 1-3 3H4"/>', size),
  rotate: (size = 16) =>
    svg('<path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v5h-5"/>', size),
  aspect: (size = 16) =>
    svg('<rect x="3" y="6" width="18" height="12" rx="2.5"/><path d="M7 10h2v2"/><path d="M17 14h-2v-2"/>', size),
}
