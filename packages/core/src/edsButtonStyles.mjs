// Extra button styles a design system offers beside its main button (color.button_bg / button_text).
// Stored as tokens.button_styles; a button picks one by key in its text_style.buttonStyle.
// A style's outline is `border` (its colour, or null for none) and `border_width` (2–4px; left out
// for 1px, so a style saved before widths existed is stored and rendered exactly as before).
// A colour can also be a design-system colour by reference ($tokens.color.button_bg), so a style follows a dynamic
// brand colour; buttonStyleOf gives it resolved, which in an export is the colour the platform fills in.
import { isColourReference, resolveColour } from './edsDynamicBranding.mjs'
const HEX = /^#[0-9a-f]{6}$/i
// A button people can tap (designChecks.js BUTTON_SIZE). Below these, what was read for it isn't its padding: its box was sized some
// other way. The sides worked out from a fixed-width box stop short of it, as a design system's button holds other labels too.
export const BUTTON_LEAST_HEIGHT = 44
// A button's sides: never under 24px, or 1.5 times its top and bottom padding when that is more, so its words keep clear of a pill's
// rounded ends. The starter library's buttons have 24–40px sides on 12–15px; email guides give 1.5–2 times the top and bottom.
export const BUTTON_LEAST_SIDES = 24
export const leastButtonSides = (y = 0) => Math.max(BUTTON_LEAST_SIDES, Math.ceil(1.5 * (Number(y) > 0 ? Number(y) : 0)))
const LEAST_READ = { y: 4, x: 6 }, DEFAULT_PADDING = { y: 12, x: 24 }, SIDES_FROM_BOX = { least: 12, most: 40 }
const LABEL_BELOW = 36 // no link and shorter than this: a label in a pill, kept small

/**
 * Padding for a button read from somewhere else (an email's HTML, a Figma frame, an AI's reading of a picture): what was read if it's
 * real, else worked out from its measured box, else the defaults, never under BUTTON_LEAST_HEIGHT tall and never with sides under
 * leastButtonSides. y, x: what was read. height, width: its measured box. chars: its label's length. Whole pixels.
 */
export function usableButtonPadding({ y = null, x = null, size = 16, lineHeight = null, height = null, width = null, chars = 0 } = {}) {
  const line = lineHeight > 0 ? lineHeight : size * 1.2
  const fromHeight = height > line ? (height - line) / 2 : null
  const top = y >= LEAST_READ.y ? y : fromHeight >= 1 ? fromHeight : DEFAULT_PADDING.y
  const fromWidth = width > 0 && chars > 0 ? Math.min(SIDES_FROM_BOX.most, Math.max(SIDES_FROM_BOX.least, (width - chars * size * 0.55) / 2)) : null
  const side = x >= LEAST_READ.x ? x : fromWidth ?? DEFAULT_PADDING.x
  const outY = Math.max(Math.round(top), Math.ceil((BUTTON_LEAST_HEIGHT - line) / 2))
  return { y: outY, x: Math.max(Math.round(side), leastButtonSides(outY)) }
}

/** The same for one in an email's content: a small label with no link stays a label, with room round its words. */
export function usableReadButton({ y = 0, x = 0, size = 16, lineHeight = null, href = null, ...box } = {}) {
  if (!href && y * 2 + (lineHeight > 0 ? lineHeight : size * 1.3) < LABEL_BELOW) return { y: y < 2 ? LEAST_READ.y : y, x: x < LEAST_READ.x ? 8 : x }
  return usableButtonPadding({ y, x, size, lineHeight, ...box })
}

const colourOrReference = value => HEX.test(value || '') || isColourReference(value)
const stored = value => HEX.test(value || '') ? value.toUpperCase() : value
export const BUTTON_STYLE_KEY = /^[a-z][a-z0-9_]{0,23}$/
export const MAX_BUTTON_STYLES = 8
export const OUTLINE_WIDTHS = [1, 2, 3, 4]

/** A style's outline width in px: 1 unless it has a 2–4px one. */
export const outlineWidth = style => OUTLINE_WIDTHS.includes(style?.border_width) ? style.border_width : 1

/** A style's outline as a CSS or MJML border ("2px solid #C8102E"), or 'none'. Exports, the
 * editor canvas and the Outlook button (its stroke) all read it from here. */
export const buttonBorder = style => HEX.test(style?.border || '') ? `${outlineWidth(style)}px solid ${style.border}` : 'none'
// A whole section's buttons: stored beside its fields (like layout_style), unless the component declares a field by that name.
export const SECTION_BUTTON_STYLE = 'button_style'
export const declaresButtonStyleField = component => (component?.fields || []).some(field => field.key === SECTION_BUTTON_STYLE)

/** A design system's button style by key, with any colour reference resolved in these tokens, or null: an unknown or
 * deleted style, or one whose colour can't be resolved, falls back to the main button. */
export function buttonStyleOf(tokens, key) {
  if (typeof key !== 'string' || !Array.isArray(tokens?.button_styles)) return null
  const found = tokens.button_styles.find(candidate => candidate?.key === key)
  if (!found) return null
  const style = { ...found, bg: resolveColour(tokens, found.bg), text: resolveColour(tokens, found.text), border: found.border ? resolveColour(tokens, found.border) : found.border }
  return HEX.test(style.bg) && HEX.test(style.text) ? style : null
}

/** Button styles safe to store: named, unique keys, hex colours (or design-system colours by reference), an optional outline colour and width. */
export function normalizeButtonStyles(input) {
  if (!Array.isArray(input)) return []
  const seen = new Set()
  const out = []
  for (const style of input) {
    if (out.length >= MAX_BUTTON_STYLES) break
    if (!style || typeof style !== 'object') continue
    const key = typeof style.key === 'string' && BUTTON_STYLE_KEY.test(style.key) && style.key !== 'main' ? style.key : null
    const name = String(style.name ?? '').replace(/[<>"]/g, '').trim().slice(0, 30)
    if (!key || seen.has(key) || !name || !colourOrReference(style.bg) || !colourOrReference(style.text)) continue
    seen.add(key)
    const border = colourOrReference(style.border) ? stored(style.border) : null
    out.push({ key, name, bg: stored(style.bg), text: stored(style.text), border, ...(border && outlineWidth(style) > 1 ? { border_width: style.border_width } : {}) })
  }
  return out
}

/** A key for a new style from its name, unique among the styles already there. */
export function buttonStyleKey(name, styles = []) {
  const base = String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^[^a-z]+|_+$/g, '').slice(0, 20) || 'style'
  const taken = new Set(styles.map(style => style?.key))
  if (base !== 'main' && !taken.has(base)) return base
  for (let n = 2; ; n++) if (!taken.has(`${base}_${n}`)) return `${base}_${n}`
}

const luminance = hex => {
  const n = parseInt(hex.slice(1), 16)
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a, b) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05) }
/** WCAG contrast between two #RRGGBB colours, 1 to 21. */
export const contrastRatio = contrast

/**
 * The main button on a background it would vanish into (a black button on a black
 * hero) is drawn reversed: the button text colour as its fill, the button colour as its
 * label. Null when the main button already stands out.
 */
export function readableButton(tokens, background) {
  const fill = tokens?.color?.button_bg
  const label = tokens?.color?.button_text
  if (!HEX.test(background || '') || !HEX.test(fill || '') || !HEX.test(label || '') || contrast(fill, background) >= 2) return null
  if (contrast(label, background) >= 2) return { bg: label, text: fill }
  return contrast('#FFFFFF', background) >= contrast('#000000', background) ? { bg: '#FFFFFF', text: '#000000' } : { bg: '#000000', text: '#FFFFFF' }
}
