// While something is dragged, holding it near the top or bottom of the board moves the board,
// like Figma: slowly at the start of the edge band, at full speed at the edge and beyond it.
export const EDGE_BAND = 72 // px inside the board's top and bottom edges
export const MAX_SPEED = 1400 // px per second at the edge

/** Signed scroll speed (px/s) for a pointer: negative moves the board to show what is above. */
export function edgeScrollSpeed(point, rect, { band = EDGE_BAND, max = MAX_SPEED } = {}) {
  if (!point || !rect || !Number.isFinite(point.y) || rect.height <= 0) return 0
  // Over the library or the inspector beside the board, nothing scrolls.
  if (Number.isFinite(point.x) && (point.x < rect.left || point.x > rect.right)) return 0
  const zone = Math.min(band, rect.height / 4)
  const speed = depth => Math.round(max * Math.min(1, depth / zone) ** 2)
  if (point.y < rect.top + zone) return -speed(rect.top + zone - point.y)
  if (point.y > rect.bottom - zone) return speed(point.y - (rect.bottom - zone))
  return 0
}

/**
 * One scroller per canvas. follow(point, retarget) on every drag move; stop() when the drag ends.
 * Each frame it re-runs retarget at the last point (the email moves under a still pointer, so the
 * drop line must be measured again), then moves the board by pan(dy) while canPan(direction) allows.
 */
export function createAutoScroll({ viewport, pan, canPan = () => true, frame = globalThis.requestAnimationFrame?.bind(globalThis), cancel = globalThis.cancelAnimationFrame?.bind(globalThis), now = () => globalThis.performance?.now?.() ?? Date.now() }) {
  let point = null, retarget = null, id = null, last = 0, moved = false, settling = false
  const tick = time => {
    id = null
    const speed = edgeScrollSpeed(point, viewport())
    if (!speed || !canPan(Math.sign(speed))) {
      // Measured once more where the board came to rest, so the drop line matches it.
      last = 0
      if (moved) { moved = false; settling = true; retarget?.(point); settling = false }
      return
    }
    // Booked before retarget, which may call follow() again with the same point.
    id = frame(tick)
    const at = time ?? now()
    const dt = last ? Math.min(0.05, Math.max(0, (at - last) / 1000)) : 1 / 60
    last = at
    retarget?.(point)
    pan(speed * dt)
    moved = true
  }
  return {
    follow(next, again) {
      point = next || null
      retarget = again || null
      if (id === null && point && !settling) { last = 0; id = frame(tick) }
    },
    stop() {
      point = null; retarget = null; last = 0; moved = false
      if (id !== null) { cancel?.(id); id = null }
    },
    get running() { return id !== null },
  }
}
