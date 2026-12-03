/**
 * What an editor's canvas draws: one render of a draft as the Builder's editor previews it (POST /emails/:id/preview,
 * preview.js combinedPreview), from the design system as the editor holds it. The Builder's editor runs this in its
 * renderer's worker (frontend/src/render/renderWorker.js), or in the page where there is no worker.
 */
import { renderEmail as render } from './render.js'
import { forceLightFor } from './forceLight.js'
import { previewChecks } from './previewChecks.js'
import { defaultTeamRules } from './teamChecks.js'
import { darkFrameHtml } from './edsFrameColorScheme.mjs'
import mjml2html from './safeMjml.js'
import { createDesignSystem } from './designSystem.js'
import { cleanDocument } from './document.js'

/**
 * `{ ok, html, fieldMap, errors, warnings, mjmlErrors, forceLight }`, and given `checkContext` (what the email's sends
 * use: teamPolicy, voiceWords, knownProducts, siteFacts, tags, utmDefaults) the same `checks` and `teamChecks` the
 * Builder's preview gives. With no teamPolicy, the Builder's default rules for a new team. `appearance: 'dark'` gives the HTML in a dark frame.
 *
 * The draft is cleaned first, as the Builder cleans every draft it previews: its blocks also seed the email's class
 * names, so this is part of rendering the same.
 */
export async function renderPreview({ ds, pinned, document, appearance = 'light', forceLight, checkContext = null }) {
  document = cleanDocument(document)
  const lightOnly = forceLightFor({ forceLight }, ds, document)
  const engine = createDesignSystem(ds, pinned)
  let validation
  const r = await render(engine, { ...document, forceLight: lightOnly }, { mjml2html, mode: 'preview', annotate: true, placeholders: true, onValidated: value => { validation = value } })
  const context = checkContext && { teamPolicy: { version: 0, rules: defaultTeamRules() }, ...checkContext }
  const checked = context && validation ? previewChecks({ ...context, ds, engine }, document, validation, r.html) : {}
  return { ok: r.ok, html: appearance === 'dark' ? darkFrameHtml(r.html || '') : r.html, fieldMap: r.fieldMap, errors: r.errors, warnings: r.warnings, mjmlErrors: r.mjmlErrors, forceLight: lightOnly, ...checked }
}
