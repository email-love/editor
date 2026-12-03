/**
 * Where an email can be going (a saved email's `esp`), the UTM keys it may carry and the merge tags it names: names
 * only, so what checks a document (cleanDocument.js, the preview's checks, and through them Email Love Core) doesn't
 * load the export steps. personalize.js re-exports them for everything else.
 */

// Dotdigital is HTML to paste in, as the plugin exports it (its "Dotdigital::Html"): no push.
const BUILT_IN = ['braze', 'iterable', 'sfmc', 'customerio', 'marketo', 'beehiiv', 'dotdigital', 'html']
// The Builder's ESP connectors, in its catalog's order (backend/services/espConnectors/catalog.js; emailLoveCore.test.js
// fails when the two differ). Ids only: what a connector does is the Builder's.
const CONNECTOR_IDS = ['klaviyo', 'mailchimp', 'hubspot', 'customerio', 'sendgrid', 'brevo', 'activecampaign', 'moengage', 'mailjet', 'postmark', 'pardot',
  'airship', 'sailthru', 'emarsys', 'mailerlite', 'mailerliteclassic', 'blueshift', 'netcore', 'sendx', 'onesignal', 'acoustic', 'zeta', 'insider']
// Where an email can be going: the built-in platforms and every ESP connector (Copy HTML and Download target them too).
export const ESPS = [...BUILT_IN, ...CONNECTOR_IDS.filter(id => !BUILT_IN.includes(id))]
export const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content']

/** A merge tag as an email holds it before export: {{@label@}}. */
export const PLACEHOLDER = /\{\{@([^@{}]+)@\}\}/g

/** Labels used in a document or HTML that the workspace has no tag for. */
export function unknownTags(text, tags = []) {
  const known = new Set(tags.map((t) => t.label))
  return [...new Set([...String(text || '').matchAll(PLACEHOLDER)].map((m) => m[1]))].filter((l) => !known.has(l))
}

/** Workspace defaults with the campaign's own values on top (an empty value means "none"). */
export function effectiveUtm(defaults = {}, overrides = {}) {
  const out = {}
  for (const k of UTM_KEYS) {
    const v = overrides && k in overrides ? overrides[k] : defaults?.[k]
    if (v != null && String(v).trim()) out[k] = String(v).trim()
  }
  return out
}
