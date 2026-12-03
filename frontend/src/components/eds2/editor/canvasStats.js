// Counters for the local canvas speed benchmark (frontend/qa/canvas-speed.mjs) and nothing else. They count only
// when the page has put an object on globalThis.__edsCanvasStats (the benchmark does, before the editor loads);
// everywhere else each call is one lookup that finds nothing.
//   documentSyncs / documentSyncMs  the full-document sync: how often it ran, and for how long in all
//   documentSyncMaxMs               the longest one
//   parses                          the email's HTML parsed and sanitized
//   selectionSyncs                  a selection or focus change shown on its own (no document work)
export function countCanvas(name, by = 1) {
  const stats = globalThis.__edsCanvasStats
  if (stats) stats[name] = (stats[name] || 0) + by
}

/** Time fn() into `${name}Ms` (and the longest into `${name}MaxMs`), and count it under `${name}s`. */
export function timeCanvas(name, fn) {
  const stats = globalThis.__edsCanvasStats
  if (!stats) return fn()
  const started = globalThis.performance?.now?.() ?? Date.now()
  try { return fn() } finally {
    const took = (globalThis.performance?.now?.() ?? Date.now()) - started
    stats[`${name}s`] = (stats[`${name}s`] || 0) + 1
    stats[`${name}Ms`] = (stats[`${name}Ms`] || 0) + took
    stats[`${name}MaxMs`] = Math.max(stats[`${name}MaxMs`] || 0, took)
  }
}
