// Where the two move handles sit on the board (screen px): they are drawn over the email, not in it, so the email's
// edge never clips them and they keep their size at any zoom.
//   a section's (a row or a pre-built component)   always on the left: just outside the email's left edge, at the
//                                                  section's middle, moving with it (24 Nov 2026: "it should be
//                                                  fixed to the left hand side of the component"); hidden while that
//                                                  spot is off the board, never pushed over the section's content
//   a content item's (inside a row)                always on the right: centered on the item's own right edge
// One on each side, so the two round arrows are never side by side.

export const ROW_HANDLE = 38
export const CONTENT_HANDLE = 30
const EDGE = 4 // how far a handle stays from the board's own edge

/** The section's handle: left of the email, so nothing in the email is under it. */
export const rowHandleLeft = left => left - 37

/** The section's handle's middle: the section's own middle, whatever part of it is in view. top, bottom: the section's. */
export const rowHandleTop = (top, bottom) => (top + bottom) / 2

/**
 * Whether the section's handle is on the board: all of it right of the board's left edge (the panel beside it), and its
 * middle in the board's height. Off it, it isn't drawn (it never slides over the section to stay in view).
 */
export const rowHandleShown = (left, middle, viewport) => !viewport
  || (left >= viewport.left + EDGE && middle >= viewport.top + ROW_HANDLE / 2 && middle <= viewport.bottom - ROW_HANDLE / 2)

/**
 * A content item's handle: centered on the item's right edge, half over the gap beside the item (the next column's
 * gutter, or the board beside the email). Where the board's right edge (the panel beside it) is closer than that, it
 * stays on the board, inside the item.
 *   right: the item's right edge; viewport: the board's visible area
 */
export const contentHandleLeft = (right, viewport) => Math.min((viewport?.right ?? Infinity) - EDGE - CONTENT_HANDLE, right - CONTENT_HANDLE / 2)

/**
 * The item handle's middle, moved off the selected item's chip (its "Row › Text" label and Duplicate/Delete, which
 * hang from the item's bottom right): on an item shorter than the handle, or on the short item under the selected
 * one, the two would meet. The handle steps above the chip, or below it when there is no room above (or the chip
 * itself is above the item, as it can be while typing).
 *   handle: { left, top } (top is its middle); chip: { left, right, top, height } or null; viewportTop: the board's top
 */
export function contentHandleTop(handle, chip, viewportTop = 0, gap = 2) {
  const half = CONTENT_HANDLE / 2
  if (!chip || chip.top == null) return handle.top
  const meets = handle.left < chip.right && handle.left + CONTENT_HANDLE > chip.left
    && handle.top + half > chip.top - gap && handle.top - half < chip.top + chip.height + gap
  if (!meets) return handle.top
  const above = chip.top - gap - half, below = chip.top + chip.height + gap + half
  // The side it is already nearer to, as long as that keeps it on the board.
  const wantsAbove = handle.top <= chip.top + chip.height / 2
  return wantsAbove && above - half >= viewportTop ? above : below
}
