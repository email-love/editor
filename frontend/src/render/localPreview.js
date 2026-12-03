/**
 * The editor's preview of a draft, rendered in this browser: what POST /emails/:id/preview renders (preview.js
 * combinedPreview), from what the editor already holds (previewRender.js). It draws the canvas while the server's
 * preview is on its way; the server's answer, with its checks, still replaces it, and the two are compared.
 *
 * The render runs in a worker (renderWorker.js), so typing and dragging never wait for MJML. Where a worker can't
 * start (no Worker, or the script can't load), nothing is rendered here and the server's preview is used, as before.
 *
 * On by default. ?localRender=0 in the editor's address turns it off in this browser (it stays off), ?localRender=1
 * turns it back on. The server's preview runs either way and is what the editor keeps.
 */
const FLAG = 'eds2-local-render'

/** On in this browser? On unless turned off here; reads (and remembers) ?localRender=0 / ?localRender=1. */
export function localRenderOn(win = globalThis.window) {
  try {
    const asked = new URLSearchParams(win?.location?.search || '').get('localRender')
    if (asked === '0') win.localStorage.setItem(FLAG, 'off')
    if (asked === '1') win.localStorage.removeItem(FLAG)
    return win?.localStorage?.getItem(FLAG) !== 'off'
  } catch { return true }
}

export { localEngine } from './localEngine.js'

// Plain data to the worker: what the editor holds may carry things a worker can't receive (functions, React state).
const plain = value => JSON.parse(JSON.stringify(value ?? null))

/** A render the worker dropped because a newer one was asked for: nothing has gone wrong. */
export const SUPERSEDED = 'RENDER_SUPERSEDED'
const superseded = () => Object.assign(new Error('A newer draft is being rendered.'), { code: SUPERSEDED })

/**
 * The client for the renderer's worker. The design system is sent once (and again only when the editor's changes), each
 * render then sends only the draft. createWorker is the browser's Worker by default; tests pass a stand-in.
 */
// Editor previews have no in-page fallback: the server's preview always runs and is what's kept, so without a worker the
// canvas simply waits for it, as it did before. (An in-page copy also shares modules with the editor, and Rollup's
// small-chunk merging then made the editor load parts of unrelated pages.) MJML jobs keep theirs: older screens need them.
const noWorker = () => Promise.reject(Object.assign(new Error('No renderer worker here: the server’s preview is used.'), { code: NO_WORKER }))
export const NO_WORKER = 'RENDER_NO_WORKER'

export function createRenderClient({ createWorker, renderInPage = noWorker,
  mjmlInPage = async (source, options) => (await import('./browserRenderer.js')).mjml2html(source, options) } = {}) {
  let worker = null, broken = false, nextId = 1, nextContext = 1, sent = null
  const pending = new Map()
  const failAll = error => { for (const { reject } of pending.values()) reject(error); pending.clear() }
  const start = () => {
    if (worker || broken) return worker
    try {
      worker = createWorker()
      if (!worker) { broken = true; return null }
      worker.onmessage = ({ data }) => {
        const waiting = pending.get(data?.id)
        if (!waiting) return
        pending.delete(data.id)
        if (data.skipped) waiting.reject(superseded())
        else if (data.error) waiting.reject(new Error(data.error))
        else waiting.resolve({ ...data.result, inWorker: true, ms: data.ms })
      }
      // The worker couldn't load (or broke): from now on renders run in the page, starting with what was waiting.
      worker.onerror = event => {
        event?.preventDefault?.()
        broken = true; worker?.terminate?.(); worker = null; sent = null
        const waiting = [...pending.values()]
        pending.clear()
        for (const { args, mjml, resolve, reject } of waiting) (mjml ? mjmlInPage(mjml.source, mjml.options) : renderInPage(args)).then(resolve, reject)
      }
    } catch { broken = true; worker = null }
    return worker
  }
  return {
    async render({ ds, pinned, document, appearance = 'light', forceLight, checkContext = null }) {
      const w = start()
      if (!w) return renderInPage({ ds, pinned, document, appearance, forceLight, checkContext })
      if (!sent || sent.ds !== ds || sent.pinned !== pinned || sent.checkContext !== checkContext) {
        sent = { ds, pinned, checkContext, id: nextContext++ }
        w.postMessage({ type: 'context', contextId: sent.id, ds: plain(ds), pinned: plain(pinned || {}), checkContext: plain(checkContext) })
      }
      const id = nextId++
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject, args: { ds, pinned, document, appearance, forceLight, checkContext } })
        w.postMessage({ type: 'render', id, contextId: sent.id, document: plain(document), appearance, forceLight: typeof forceLight === 'boolean' ? forceLight : null })
      })
    },
    /** The server's MJML (safeMjml.js) on one MJML document: { html, errors }. Every call gets its own answer. */
    async mjml(source, options = {}) {
      const w = start()
      if (!w) return mjmlInPage(source, options)
      const id = nextId++
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject, mjml: { source, options } })
        w.postMessage({ type: 'mjml', id, source: String(source ?? ''), options: plain(options) })
      })
    },
    get inWorker() { return !!worker && !broken },
    stop() { worker?.terminate?.(); worker = null; sent = null; failAll(superseded()) },
  }
}

// The renderer's worker, same origin as the page (the CSP allows script-src 'self'). A build that serves its scripts from
// another origin can't start one (workers must be same-origin): renders then run in the page.
const browserWorker = () => {
  if (typeof Worker === 'undefined') return null
  // Built next to this file: served from where this file is.
  if (globalThis.location && new URL(import.meta.url).origin !== globalThis.location.origin) return null
  return new Worker(new URL('./renderWorker.js', import.meta.url), { type: 'module', name: 'email-renderer' })
}

let client = null
/** The one renderer client for the page: the editor's previews and render/mjml.js share its worker. */
export const renderClient = () => (client ||= createRenderClient({ createWorker: browserWorker }))

/** The draft rendered as the server's preview renders it, in the renderer's worker: html, fieldMap, ok, errors, warnings, mjmlErrors. */
export function renderLocalPreview(args) {
  return renderClient().render(args)
}

/** Where two renders first differ, for the comparison's note (a few characters either side). */
export function firstDifference(a = '', b = '') {
  let i = 0
  while (i < a.length && i < b.length && a[i] === b[i]) i++
  if (i === a.length && i === b.length) return null
  return { at: i, local: a.slice(Math.max(0, i - 40), i + 80), server: b.slice(Math.max(0, i - 40), i + 80), localLength: a.length, serverLength: b.length }
}
