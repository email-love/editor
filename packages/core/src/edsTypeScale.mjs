// A design system's type scale: four heading levels, paragraph and small print, each a
// tokens.type style ({ size, line_height, weight, ... }) that is also an mj-class.
// Design systems made before H2 and H4 existed (or read from a file with fewer levels)
// get the missing ones worked out from the levels they have, so every system has the
// full scale without anything stored changing until it is saved.

/** The scale in order, with the names people see. Other styles (nav, say) follow it. */
export const TYPE_SCALE = [
  ['h1', 'Heading 1'],
  ['h2', 'Heading 2'],
  ['h3', 'Heading 3'],
  ['h4', 'Heading 4'],
  ['h5', 'Heading 5'],
  ['body', 'Paragraph'],
  ['small', 'Small print'],
]
const NAMES = { ...Object.fromEntries(TYPE_SCALE), nav: 'Navigation' }
/** The name people see: a custom style's own name, else the scale's, else the key written out. */
export const typeStyleName = (key, style) => (typeof style?.name === 'string' && style.name.trim()) || NAMES[key] || String(key).replace(/_/g, ' ').replace(/^./, first => first.toUpperCase())

// Heading 5 and custom text styles (Brand styles › Fonts and text). A design system has them only
// once someone adds one; Heading 1–4, paragraph, small print and navigation are always there and can't be removed.
export const FIXED_TYPE_STYLES = Object.freeze(['h1', 'h2', 'h3', 'h4', 'body', 'small', 'nav'])
export const MAX_TYPE_STYLES = 16
export const TYPE_NAME_MAX = 40
// The key a text style is stored and chosen by (an mj-class and an item's textStyle: edsLayoutOperations.mjs).
export const TYPE_STYLE_KEY = /^[a-z][a-z0-9_]{0,23}$/
const NOT_KEYS = new Set(['constructor', 'prototype', '__proto__', 'all', 'class'])
export const isTypeStyleKey = key => typeof key === 'string' && TYPE_STYLE_KEY.test(key) && !NOT_KEYS.has(key)
export const canRemoveTypeStyle = key => !FIXED_TYPE_STYLES.includes(key)

/** Heading 5 worked out from Heading 4: a step smaller, no smaller than 11px, in capitals, like a label. */
export function heading5Of(type = {}) {
  const full = withTypeScale(type)
  const size = Math.max(11, Math.min(full.h4.size - 2, full.body.size - 2))
  return { size, line_height: Math.round(size * 1.4), weight: Number(full.h4.weight) || 700, letter_spacing: 1, transform: 'uppercase', space_after: 0 }
}

/** A key for a new custom style called `name`: from its letters, never one the design system uses or a heading's. */
export function newTypeStyleKey(name, type = {}) {
  const base = (String(name || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '_').replace(/^[^a-z]+/, '').slice(0, 18).replace(/_+$/, '') || 'style').replace(/^h\d+$/, 'style')
  const taken = key => Object.hasOwn(type, key) || FIXED_TYPE_STYLES.includes(key) || /^h\d/.test(key) || !isTypeStyleKey(key)
  if (!taken(base)) return base
  for (let n = 2; n < 100; n++) if (!taken(`${base}_${n}`)) return `${base}_${n}`
  return `style_${Date.now().toString(36)}`.slice(0, 24)
}

/** A new custom style: the paragraph's look, in the body font, under its own name. */
export function newTypeStyle(name, type = {}) {
  const body = withTypeScale(type).body
  return { name: String(name || 'New style').slice(0, TYPE_NAME_MAX), font: 'body', size: body.size, line_height: body.line_height, weight: Number(body.weight) || 400, space_after: 0 }
}

const ok = s => s && Number.isFinite(Number(s.size)) && Number(s.size) > 0
const round = n => Math.round(n)
const style = (size, ratio, weight, from = {}) => ({ ...from, size: round(size), line_height: round(size * ratio), weight })

/** The styles in scale order, then any others the design system has. */
export function typeStyles(type = {}) {
  const keys = [...TYPE_SCALE.map(([key]) => key).filter(key => ok(type[key])), ...Object.keys(type).filter(key => !NAMES[key] || key === 'nav').filter(key => ok(type[key]))]
  return [...new Set(keys)].map(key => [key, type[key]])
}

/**
 * The full scale: the levels a design system has are kept as they are; a missing one sits
 * between its neighbours (H2 between H1 and H3, H4 between H3 and paragraph), in the
 * heading weight, never smaller than the level below it.
 */
export function withTypeScale(type = {}) {
  const out = { ...type }
  const body = ok(out.body) ? out.body : (out.body = { size: 16, line_height: 26, weight: 400, space_after: 0 })
  const h1 = ok(out.h1) ? out.h1 : (out.h1 = style(Math.max(body.size * 2, 28), 1.2, 700, { space_after: 0 }))
  const headingWeight = Math.min(Number(h1.weight) || 700, 700)
  if (!ok(out.h3)) out.h3 = style(Math.max(body.size + 4, h1.size * 0.62), 1.25, headingWeight, { space_after: 0 })
  if (!ok(out.h2)) out.h2 = style(Math.max(out.h3.size + 2, (h1.size + out.h3.size) / 2), 1.2, Number(h1.weight) || 700, { space_after: 0 })
  if (!ok(out.h4)) out.h4 = style(Math.max(body.size + 1, Math.min(out.h3.size - 2, (out.h3.size + body.size) / 2)), 1.3, headingWeight, { space_after: 0 })
  if (!ok(out.small)) out.small = style(Math.max(10, body.size - 4), 1.5, 400, { space_after: 0 })
  return out
}

const HEADINGS = ['h1', 'h2', 'h3', 'h4']
// An email's Heading 1 on desktop (phones get theirs from it, as every design system's do).
export const EMAIL_H1 = [28, 48]
const MIN_STEP = 2
const stepsDown = (type, body) => HEADINGS.every((key, i) => i === 0 || type[HEADINGS[i - 1]].size - type[key].size >= MIN_STEP) && type.h4.size > body
const restyle = (style, size, like) => ({ ...style, size, line_height: Math.round(size * Math.max(1.1, like.line_height / like.size || 1.2)) })

/**
 * Headings that get smaller in order: H1 > H2 > H3 > H4 > paragraph, each at least 2px smaller than the one above and
 * no heavier, H1 within EMAIL_H1. `found`: the heading levels read from the brand; the others are `base`'s (the
 * starter's), so they're worked out again from the brand's levels by the base's ratios. Levels still out of order are
 * sorted by size (then weight); a scale that still doesn't step down is the base's ratios on the brand's H1 size, fonts
 * and weights. Returns { type, adjusted }: adjusted when the brand's own levels had to change.
 */
export function orderTypeScale(type = {}, base = {}, found = []) {
  const scale = withTypeScale(base)
  const out = withTypeScale(type)
  const body = Number(out.body.size) || 16
  const brand = HEADINGS.filter(key => found.includes(key))
  // 1. The base's levels follow the brand's: the first level read sets the size the others are scaled to.
  if (brand.length && brand.length < HEADINGS.length) {
    const ratio = out[brand[0]].size / scale[brand[0]].size
    for (const key of HEADINGS) if (!brand.includes(key)) out[key] = restyle(out[key], Math.round(scale[key].size * ratio), scale[key])
  }
  const before = HEADINGS.map(key => `${out[key].size}/${out[key].weight}`).join()
  // 2. By size, not by name: the largest is H1, then H2… (the heavier first at the same size).
  const sorted = HEADINGS.map(key => out[key]).sort((a, b) => b.size - a.size || (Number(b.weight) || 400) - (Number(a.weight) || 400))
  HEADINGS.forEach((key, i) => { out[key] = sorted[i] })
  // 3. H1 in an email's range, then each level a step down; if they still don't step down, the base's ratios.
  const h1 = Math.max(body + 1 + MIN_STEP * (HEADINGS.length - 1), Math.min(EMAIL_H1[1], Math.max(EMAIL_H1[0], out.h1.size)))
  if (h1 !== out.h1.size) out.h1 = restyle(out.h1, h1, out.h1)
  if (!stepsDown(out, body)) {
    HEADINGS.forEach((key, i) => {
      if (i === 0) return
      // Never below the room the levels under it need: H4 a pixel over paragraph, each level above a step more.
      const floor = body + 1 + MIN_STEP * (HEADINGS.length - 1 - i)
      const size = Math.max(floor, Math.min(out[HEADINGS[i - 1]].size - MIN_STEP, Math.round(h1 * scale[key].size / scale.h1.size)))
      out[key] = restyle(out[key], size, scale[key])
    })
  }
  // 4. No level heavier than the one above it.
  HEADINGS.forEach((key, i) => { if (i) { const above = Number(out[HEADINGS[i - 1]].weight) || 400; if ((Number(out[key].weight) || 400) > above) out[key] = { ...out[key], weight: above } } })
  const after = HEADINGS.map(key => `${out[key].size}/${out[key].weight}`).join()
  return { type: out, adjusted: before !== after }
}
