/**
 * The renderer's worker: renders the editor's preview (previewRender.js) off the page's thread, so typing and dragging
 * never wait for MJML. Messages (render/localPreview.js createRenderClient):
 *   { type: 'context', contextId, ds, pinned, checkContext }   the design system as the editor holds it, and what the
 *                                                checks read (the open's checkContext, tags, utmDefaults); kept until a newer one comes
 *   { type: 'render', id, contextId, document, appearance, forceLight } → { id, result, ms } | { id, error } | { id, skipped }
 *   { type: 'mjml', id, source, options } → { id, result: { html, errors }, ms } | { id, error }
 * Renders run one at a time, and only the newest waiting one: an older draft still waiting is answered `skipped`.
 * MJML jobs (render/mjml.js: thumbnails, previews, the older editor's exports) each get their answer, in order.
 */
import { renderPreview } from './previewRender.js'
import { mjml2html } from './browserRenderer.js'

const contexts = new Map()
let waiting = null, running = false

async function next() {
  if (running || !waiting) return
  running = true
  const job = waiting
  waiting = null
  const started = performance.now()
  try {
    const context = contexts.get(job.contextId)
    if (!context) throw new Error('The renderer has no design system for this draft.')
    const result = await renderPreview({ ...context, document: job.document, appearance: job.appearance, forceLight: job.forceLight ?? undefined })
    self.postMessage({ id: job.id, result, ms: Math.round(performance.now() - started) })
  } catch (error) {
    self.postMessage({ id: job.id, error: String(error?.message || error) })
  } finally {
    running = false
    next()
  }
}

// The server's MJML (safeMjml.js: includes refused, unminified, its body preset), one job after another.
let mjmlChain = Promise.resolve()
const mjmlJob = job => {
  mjmlChain = mjmlChain.then(async () => {
    const started = performance.now()
    try {
      const { html, errors } = await mjml2html(job.source, job.options || {})
      self.postMessage({ id: job.id, result: { html, errors }, ms: Math.round(performance.now() - started) })
    } catch (error) {
      self.postMessage({ id: job.id, error: String(error?.message || error) })
    }
  })
}

self.onmessage = ({ data }) => {
  if (data?.type === 'mjml') return mjmlJob(data)
  if (data?.type === 'context') {
    contexts.set(data.contextId, { ds: data.ds, pinned: data.pinned, checkContext: data.checkContext || null })
    // Only the newest few: an editor switching emails doesn't pile up design systems.
    for (const id of [...contexts.keys()].slice(0, -3)) contexts.delete(id)
    return
  }
  if (data?.type !== 'render') return
  if (waiting) self.postMessage({ id: waiting.id, skipped: true })
  waiting = data
  next()
}
