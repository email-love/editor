import { AsyncLocalStorage } from 'node:async_hooks'
import { performance } from 'node:perf_hooks'

const storage = new AsyncLocalStorage()
const names = ['db', 'engine', 'render', 'mjml']

/**
 * Measuring the renderer's steps (db, engine, render, mjml) for whoever is listening: the Builder adds them to its
 * answers' Server-Timing header (backend/utils/serverTiming.js). With no one listening, measuring does nothing.
 */
export const TIMING_NAMES = names

/** `run` with `timings` ({ db, engine, render, mjml }) collecting what it measures. */
export const withTimings = (timings, run) => storage.run(timings, run)

export function startTiming(name) {
  const timings = storage.getStore()
  if (!timings || !names.includes(name)) return () => {}
  const start = performance.now()
  let stopped = false
  return () => {
    if (!stopped) timings[name] += performance.now() - start
    stopped = true
  }
}

export function timed(name, run) {
  const stop = startTiming(name)
  try {
    const value = run()
    if (value?.then) return Promise.resolve(value).finally(stop)
    stop()
    return value
  } catch (error) { stop(); throw error }
}

/** Transfer only numeric worker timings into the requesting context. */
export function recordTimings(values) {
  const current = storage.getStore()
  if (!current) return
  for (const name of names) if (Number.isFinite(values?.[name]) && values[name] >= 0) current[name] += values[name]
}
export async function captureTimings(run) {
  const timings = Object.fromEntries(names.map(name => [name, 0]))
  return storage.run(timings, async () => ({ value: await run(), timings }))
}
