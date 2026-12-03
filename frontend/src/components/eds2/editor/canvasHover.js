// Draw hover feedback inside the row itself. A viewport-fixed rectangle can lag
// behind compositor scrolling and end up spanning unrelated rows.
export const ROW_HOVER_STYLE = `
.eds-canvas-module[data-eds-row-hover]::after {
  content:""; position:absolute; inset:0; z-index:4; pointer-events:none;
  box-shadow:inset 0 0 0 2px #18A0FB; background:rgba(24,160,251,.05);
}
.eds-canvas-module[data-eds-row-hover="label"]::before {
  content:attr(data-eds-label); position:absolute; left:0; top:0; z-index:5; pointer-events:none;
  /* Same size as the selected label outside the frame: --eds-ui undoes the board zoom (set by the canvas). */
  box-sizing:border-box; height:calc(22px * var(--eds-ui, 1)); max-width:min(calc(380px * var(--eds-ui, 1)), 100%); padding:0 calc(9px * var(--eds-ui, 1));
  overflow:hidden; white-space:nowrap; text-overflow:ellipsis; border-radius:0 0 calc(5px * var(--eds-ui, 1)) 0; background:#18A0FB;
  color:white; font:600 calc(12px * var(--eds-ui, 1))/calc(22px * var(--eds-ui, 1)) Inter, system-ui, sans-serif;
}
.eds-canvas-module[data-eds-component][data-eds-row-hover]::after { box-shadow:inset 0 0 0 2px #9747FF; background:rgba(151,71,255,.07); }
`

/** Resolve the row now under a stationary pointer after the canvas scrolls. */
export function rowAtCanvasPoint(point, frame, clientWidth, viewport, rows) {
  if (!point || !frame || !viewport || !clientWidth || !frame.width ||
      point.x < viewport.left || point.x > viewport.right ||
      point.y < viewport.top || point.y >= viewport.bottom) return null
  const scale = frame.width / clientWidth
  const y = (point.y - frame.top) / scale
  return rows.find(row => row.rect && row.rect.height > 0 && y >= row.rect.top && y < row.rect.bottom)?.id || null
}
