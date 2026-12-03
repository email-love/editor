// A field's character limit (max_length) is a rule only when a person set it in Component Studio. A limit that an import
// or an AI build wrote (the converter's "twice the words it found", a website build's 60-character headline) is a guide,
// marked max_length_enforced: false. The AI still writes to fit it, but the canvas doesn't outline it in red and nothing
// is refused for going past it (a 220-character paragraph blocked an export because an import had
// set its limit to 180). A field without the mark keeps its limit as a rule, as before.

const positive = value => { const n = Number(value); return Number.isFinite(n) && n > 0 ? n : null }

/** The limit a field holds people to, or null when it has none or only a guide. */
export function enforcedMaxLength(field) {
  if (!field || field.max_length_enforced === false) return null
  return positive(field.max_length)
}

/** A field's own limit is only a guide (written by a build, not by a person). */
export const isLengthGuide = field => !!field && field.max_length_enforced === false && positive(field.max_length) != null

/** Fields made by an import or an AI build: each limit becomes a guide, in a list's item fields too. A field already
 *  marked either way keeps its mark. Returns new objects; the ones given aren't changed. */
export function limitsAsGuides(fields) {
  if (!Array.isArray(fields)) return fields
  return fields.map(field => {
    if (!field || typeof field !== 'object') return field
    let next = field
    if (positive(field.max_length) != null && field.max_length_enforced === undefined) next = { ...next, max_length_enforced: false }
    if (Array.isArray(field.item_fields)) next = { ...next, item_fields: limitsAsGuides(field.item_fields) }
    return next
  })
}

/** A component made by an import or an AI build, with its limits as guides. */
export const componentLimitsAsGuides = component => component && Array.isArray(component.fields) ? { ...component, fields: limitsAsGuides(component.fields) } : component
