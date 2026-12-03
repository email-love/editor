// Click and hold on the selected section, then move it (2026-11-14): after HOLD_MS with the pointer still (within
// HOLD_SLOP pixels), the press becomes a drag of the whole section, carried exactly as its move handle carries it
// (canvasRowDrag.js's start / targetAt / commit / clear). A press that moves sooner, or lets go sooner, stays an ordinary
// press: it places the caret or selects words, as before. A mouse press off the words (a picture, a button's edge, the
// section's own space) has nothing else to do when it moves, so it doesn't wait: moving it past HOLD_SLOP picks the section
// up straight away.
export const HOLD_MS = 300
export const HOLD_SLOP = 6

/**
 * handlers: start(id) → source | null, targetAt(point, source) → boundary | null, commit(source, boundary), clear(),
 * onActive(press) when the hold becomes a drag. Points are on the editor's page: { clientX, clientY }.
 * → { down(id, point, pointerId, { waits }), move(point, pointerId) → true while dragging, up(point, pointerId) → true if it
 *     was a drag (the click that follows is the drag's, not a press), cancel(), active() }
 * waits (the default): the press becomes a drag only once held; false: moving it past the slop picks the section up.
 */
export function canvasHoldDrag({ start, targetAt, commit, clear, onActive = () => {} }, { delay = HOLD_MS, slop = HOLD_SLOP, setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  let press = null
  const reset = () => { if (press?.timer) clearTimer(press.timer); press = null }
  const pickUp = held => {
    if (held.timer) clearTimer(held.timer)
    held.timer = null
    const source = start(held.id)
    if (!source) { press = null; return false }
    held.source = source
    onActive(held)
    targetAt(held.last, source)
    return true
  }
  return {
    down(id, point, pointerId, { waits = true } = {}) {
      reset()
      const held = { id, point, last: point, pointerId, waits, source: null, timer: null }
      held.timer = setTimer(() => { if (press === held) pickUp(held) }, delay)
      press = held
    },
    move(point, pointerId) {
      if (!press || press.pointerId !== pointerId) return false
      press.last = point
      if (!press.source) {
        if (Math.hypot(point.clientX - press.point.clientX, point.clientY - press.point.clientY) <= slop) return false
        if (press.waits) { reset(); return false }
        return pickUp(press)
      }
      targetAt(point, press.source)
      return true
    },
    up(point, pointerId) {
      if (!press || press.pointerId !== pointerId) return false
      const { source } = press
      reset()
      if (!source) return false
      const boundary = targetAt(point, source)
      clear()
      if (boundary !== null && boundary !== undefined) commit(source, boundary)
      return true
    },
    cancel() {
      const dragging = !!press?.source
      reset()
      if (dragging) clear()
    },
    active: () => !!press?.source,
  }
}
