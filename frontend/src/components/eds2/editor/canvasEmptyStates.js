// What an empty column and a picture with no image yet look like on the editing canvas (Beefree's empty
// states, in the Builder's blue). Canvas only: the editor's frame draws them from the row's content.
// Previews, thumbnails, test sends and exports are rendered from the saved email on the server and never
// contain this markup or its classes.

// lucide's CirclePlus, filled, and Image, drawn inline: the canvas frame is plain HTML, not React.
const PLUS = '<svg class="eds-empty-icon" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="11" fill="#18A0FB"/><path d="M8 12h8M12 8v8" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round"/></svg>'
const PICTURE = '<svg class="eds-empty-image-icon" viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="#A1A1AA" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></svg>'

/** An empty column's prompt. `n` is the row's column number; nested columns have none. */
export const emptyColumnHTML = (n = '') => `<div class="eds-layout-empty-${n || 'nested'} eds-empty-column" data-eds-column-empty>${PLUS}<span class="eds-empty-label"><span class="eds-empty-long">Drop content here</span><span class="eds-empty-short" aria-hidden="true">Drop here</span></span></div>`

/** A picture block with no image yet. Its Upload button and a file dropped on it use the editor's own upload. */
export const emptyImageHTML = () => `<div class="eds-empty-image" data-eds-image-empty>${PICTURE}<span class="eds-empty-image-title">Image</span><span class="eds-empty-image-hint">Drop your file here</span><button type="button" class="eds-empty-image-upload" data-eds-image-upload>Upload</button></div>`

// Container queries keep both readable in a narrow column (five or six across): the words shorten, nothing overflows.
export const EMPTY_STATE_STYLE = ' [data-eds-column-empty].eds-empty-column { box-sizing:border-box; margin:8px; min-height:72px; padding:12px 6px; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:6px; overflow:hidden; container-type:inline-size;'
  + ' border:1px dashed #8CCFFD; border-radius:8px; background:#EEF7FF; color:#0A79CC; font:600 12px/16px Inter,system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif; letter-spacing:0; text-align:center; transition:background-color .12s ease, border-color .12s ease; }'
  + ' [data-eds-column-empty] .eds-empty-icon { display:block; flex:none; width:22px; height:22px; }'
  // Colours on the words themselves: a server-rendered cell's own text rules (dark mode's white words) reach only the box.
  + ' [data-eds-column-empty] .eds-empty-label { display:block; max-width:100%; overflow-wrap:anywhere; color:#0A79CC; }'
  + ' [data-eds-column-empty] .eds-empty-short { display:none; }'
  + ' @container (max-width: 116px) { [data-eds-column-empty] .eds-empty-long { display:none; } [data-eds-column-empty] .eds-empty-short { display:inline; } }'
  + ' [data-eds-column-empty][data-eds-drop-over] { background:#D9EEFE; border-style:solid; border-color:#18A0FB; }'
  // The server render of an empty column (shown before a row can be drawn locally, and in dark mode) holds the same prompt.
  + ' td[class*="eds-layout-empty-"]:has(> [data-eds-column-empty]) { padding:0 !important; }'
  + ' [data-eds-image-empty].eds-empty-image { box-sizing:border-box; min-height:120px; padding:14px 8px; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:2px; overflow:hidden; container-type:inline-size;'
  + ' border:1px dashed #D4D4D8; border-radius:8px; background:#F4F4F5; color:#71717A; font:400 12px/16px Inter,system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif; letter-spacing:0; text-align:center; transition:background-color .12s ease, border-color .12s ease; }'
  + ' [data-eds-image-empty] .eds-empty-image-icon { display:block; flex:none; width:28px; height:28px; margin-bottom:4px; }'
  + ' [data-eds-image-empty] .eds-empty-image-title { display:block; max-width:100%; font-weight:700; font-size:13px; color:#3F3F46; overflow-wrap:anywhere; }'
  + ' [data-eds-image-empty] .eds-empty-image-hint { display:block; max-width:100%; overflow-wrap:anywhere; color:#71717A; }'
  + ' [data-eds-image-empty] .eds-empty-image-upload { box-sizing:border-box; max-width:100%; height:26px; margin-top:8px; padding:0 10px; border:1px solid #D4D4D8; border-radius:6px; background:#FFFFFF; color:#18181B; font:600 12px/24px Inter,system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; cursor:pointer; }'
  + ' [data-eds-image-empty] .eds-empty-image-upload:hover { border-color:#18A0FB; color:#0A79CC; }'
  + ' [data-eds-image-empty] .eds-empty-image-upload:focus-visible { outline:2px solid #18A0FB; outline-offset:1px; }'
  + ' @container (max-width: 150px) { [data-eds-image-empty] .eds-empty-image-hint { display:none; } [data-eds-image-empty] .eds-empty-image-upload { padding:0 6px; } }'
  + ' [data-eds-image-empty][data-eds-drop-over] { background:#EEF7FF; border-style:solid; border-color:#18A0FB; }'

/**
 * Server-rendered empty columns (the row template's "Drop content here" text) get the same prompt as the
 * locally drawn ones. Only the canvas's copy of the render is changed.
 */
export function decorateEmptyStates(root) {
  for (const cell of root.querySelectorAll('[class*="eds-layout-empty-"]:not([data-eds-column-empty])')) {
    if (cell.querySelector('[data-eds-column-empty]')) continue
    const number = /(?:^|\s)eds-layout-empty-(\d)(?:\s|$)/.exec(cell.className)?.[1] || ''
    cell.innerHTML = emptyColumnHTML(number).replace(/class="eds-layout-empty-[^ "]+ /, 'class="')
  }
}
