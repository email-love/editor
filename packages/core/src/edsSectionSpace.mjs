// Space between sections and corners (Brand styles › Layout), shared by the editor and the server.
//
// The design system sets the default (tokens.layout):
//   section_gap / section_gap_mobile: the space above each section after the first, in px (unset: none, as before)
//   (Not section_spacing: that's padding inside the sections whose component uses it, frontend layoutSettings.js.)
//   corners: 'square' | 'edge' (the email's outer corners rounded) | 'sections' (every section its own rounded card)
//   corner_radius: the corners' size, in px (12 unless set)
// A section can have its own space above it (block.spaceAbove: { desktop, phone }), which wins over the default.
// Rounded sections need a gap to read as cards: without a section space set, they get DEFAULT_CARD_SPACE.

export const SPACE_MAX = 120
export const RADIUS_MAX = 40
export const CORNERS = Object.freeze(['square', 'edge', 'sections'])
export const DEFAULT_RADIUS = 12
export const DEFAULT_CARD_SPACE = Object.freeze({ desktop: 16, phone: 12 })

const px = (value, max) => Number.isInteger(value) && value >= 0 && value <= max ? value : null

/** A section's own space above it, as stored: { desktop, phone? }, or null (it follows the design system). */
export function cleanSpaceAbove(value) {
  if (value === undefined || value === null) return { value: null }
  if (typeof value !== 'object' || Array.isArray(value)) return { value: null, error: 'Space above must be a number of pixels.' }
  const desktop = px(value.desktop, SPACE_MAX)
  if (desktop === null) return { value: null, error: `Space above must be a whole number of pixels from 0 to ${SPACE_MAX}.` }
  if (value.phone === undefined || value.phone === null) return { value: { desktop } }
  const phone = px(value.phone, SPACE_MAX)
  if (phone === null) return { value: null, error: `Space above on phones must be a whole number of pixels from 0 to ${SPACE_MAX}.` }
  return { value: { desktop, phone } }
}

/** The design system's section settings, filled in: { space: { desktop, phone } | null, corners, radius }. */
export function sectionStyle(tokens = {}) {
  const l = tokens.layout || {}
  const corners = CORNERS.includes(l.corners) ? l.corners : 'square'
  const desktop = px(l.section_gap, SPACE_MAX)
  const phone = px(l.section_gap_mobile, SPACE_MAX)
  const cards = corners === 'sections' ? DEFAULT_CARD_SPACE : null
  // A phone space set on its own counts too (Brand styles' "On phones" can be set alone): the desktop keeps its default.
  let space = desktop === null && phone === null ? null : { desktop: desktop ?? cards?.desktop ?? 0, phone: phone ?? desktop }
  if (!space && cards) space = { ...cards }
  const radius = px(l.corner_radius, RADIUS_MAX) ?? DEFAULT_RADIUS
  return { space, corners, radius }
}

/** How many of an email's sections set their own space above (block.spaceAbove), so don't follow the design system's.
 * The first never counts: nothing is drawn above it. */
export function ownSpaceSections(blocks) {
  return (Array.isArray(blocks) ? blocks : []).filter((block, index) => index > 0 && cleanSpaceAbove(block?.spaceAbove).value).length
}

/** The space above one section: its own, else the design system's; null for the first section or none at all. */
export function spaceAbove(block, index, style) {
  if (index === 0) return null
  const own = cleanSpaceAbove(block?.spaceAbove).value
  if (own) return { desktop: own.desktop, phone: own.phone ?? own.desktop }
  return style.space
}

// ── A section's padding ───────────────────
//
// block.padding: the sides a section sets for itself, { top?, right?, bottom?, left?, phone?: { top?, right?, bottom?,
// left? } }, each a whole number of px from 0 to SPACE_MAX. A side not set keeps the component's own. It's the padding of
// the section's outer row, inside the section, so it's drawn in the section's own color (backend sectionLayout.js
// withSectionPadding). Phones: a side set for phones; else the component's own phone padding for that side, where it has
// one; else the same as desktop.

export const PADDING_SIDES = Object.freeze(['top', 'right', 'bottom', 'left'])
const SIDE_CODE = Object.freeze({ top: 't', right: 'r', bottom: 'b', left: 'l' })
const capital = text => text.charAt(0).toUpperCase() + text.slice(1)

function paddingSides(from, label) {
  if (from === undefined || from === null) return { sides: {} }
  if (typeof from !== 'object' || Array.isArray(from)) return { error: `${capital(`${label}padding`)} must be a number of pixels for each side.` }
  const sides = {}
  for (const side of PADDING_SIDES) {
    if (from[side] === undefined || from[side] === null) continue
    const value = px(from[side], SPACE_MAX)
    if (value === null) return { error: `${capital(`${label}${side} padding`)} must be a whole number of pixels from 0 to ${SPACE_MAX}.` }
    sides[side] = value
  }
  return { sides }
}

/** A section's own padding, as stored: only the sides it sets, or null (all the component's own). → { value, error? } */
export function cleanPadding(value) {
  if (value === undefined || value === null) return { value: null }
  if (typeof value !== 'object' || Array.isArray(value)) return { value: null, error: 'Padding must be a number of pixels for each side.' }
  const desktop = paddingSides(value, '')
  if (desktop.error) return { value: null, error: desktop.error }
  const phone = paddingSides(value.phone, 'phone ')
  if (phone.error) return { value: null, error: phone.error }
  const kept = { ...desktop.sides, ...(Object.keys(phone.sides).length ? { phone: phone.sides } : {}) }
  return { value: Object.keys(kept).length ? kept : null }
}

const OUTER_ROW = /<mj-(?:wrapper|section)\b[^>]*>/
const attrValue = (tag, name) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1]
const pxValue = text => { const m = /^\s*(\d+(?:\.\d+)?)(?:px)?\s*$/.exec(text ?? ''); return m ? Math.round(Number(m[1])) : null }

// A design token in a template's attribute ({{tokens.layout.gutter}}), as the design system has it; else left as it is.
const withTokens = (tag, tokens) => tokens ? tag.replace(/\{\{\s*tokens\.([\w.]+)\s*\}\}/g, (ref, path) => {
  const value = path.split('.').reduce((at, key) => at?.[key], tokens)
  return typeof value === 'number' || (typeof value === 'string' && /^\d+(?:\.\d+)?(?:px)?$/.test(value)) ? String(value).replace(/px$/, '') : ref
}) : tag

/**
 * A section's outer row's own padding, read from its MJML (a component's template, or a section's render): { desktop,
 * phone } with each side in px, a side missing where it can't be read, or null when there's no row. A design token in it
 * is read from tokens (the design system's) when given. No padding written is 0 (the email's shell sets rows' padding to 0).
 */
export function outerPadding(mjml, tokens = null) {
  const found = OUTER_ROW.exec(String(mjml || ''))?.[0]
  if (!found) return null
  const tag = withTokens(found, tokens)
  const desktop = {}
  const short = attrValue(tag, 'padding')
  if (short === undefined) for (const side of PADDING_SIDES) desktop[side] = 0
  else {
    // CSS shorthand, one to four values; a value that can't be read leaves its sides out.
    const parts = short.trim().split(/\s+/).map(pxValue)
    if (parts.length >= 1 && parts.length <= 4) {
      const [top, right = top, bottom = top, left = right] = parts
      for (const [side, value] of Object.entries({ top, right, bottom, left })) if (value !== null) desktop[side] = value
    }
  }
  for (const side of PADDING_SIDES) {
    const raw = attrValue(tag, `padding-${side}`)
    if (raw === undefined) continue
    const value = pxValue(raw)
    if (value === null) delete desktop[side]
    else desktop[side] = value
  }
  const phone = {}
  for (const token of String(attrValue(tag, 'css-class') || '').split(/\s+/)) {
    const m = /^figma-mobile-p([trbl])-(\d+(?:\.\d+)?)$/.exec(token)
    if (m) phone[PADDING_SIDES.find(side => SIDE_CODE[side] === m[1])] = Math.round(Number(m[2]))
  }
  return { desktop, phone }
}

/** What a section's padding comes to, side by side, for the editor's fields: { desktop, phone } (a side unknown is null). */
export function sectionPadding(own, component, tokens = null) {
  const base = outerPadding(component, tokens) || { desktop: {}, phone: {} }
  const set = cleanPadding(own).value || {}
  const desktop = Object.fromEntries(PADDING_SIDES.map(side => [side, set[side] ?? base.desktop[side] ?? null]))
  const phone = Object.fromEntries(PADDING_SIDES.map(side => [side, set.phone?.[side] ?? base.phone[side] ?? desktop[side]]))
  return { desktop, phone }
}

export { SIDE_CODE as PADDING_SIDE_CODE }
