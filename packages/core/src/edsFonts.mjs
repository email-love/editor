// Fonts for email text, shared by the server render and the editor: web-safe families with their
// stacks, and every Google Font, which always carries a web-safe fallback for inboxes that block
// web fonts (Outlook on Windows, many Gmail views).
import { GOOGLE_FONT_ENTRIES } from './edsGoogleFonts.mjs'

export const WEB_SAFE_FONTS = {
  Arial: 'Arial, Helvetica, sans-serif',
  Helvetica: 'Helvetica, Arial, sans-serif',
  Verdana: 'Verdana, Geneva, sans-serif',
  Tahoma: 'Tahoma, Verdana, sans-serif',
  'Trebuchet MS': "'Trebuchet MS', Helvetica, sans-serif",
  Georgia: "Georgia, 'Times New Roman', serif",
  'Times New Roman': "'Times New Roman', Times, serif",
  'Courier New': "'Courier New', Courier, monospace",
}
export const WEB_SAFE_FAMILIES = Object.keys(WEB_SAFE_FONTS)

const CATEGORY = { s: 'Sans serif', r: 'Serif', d: 'Display', h: 'Handwriting', m: 'Monospace' }
// The web-safe face nearest in feel when a Google font can't load.
const CATEGORY_FALLBACK = { s: 'Arial', r: 'Georgia', d: 'Arial', h: 'Georgia', m: 'Courier New' }

let families
const google = () => families ||= new Map(GOOGLE_FONT_ENTRIES.map((entry, rank) => {
  const [family, category, weights] = entry.split('|')
  return [family, { family, category: CATEGORY[category], fallback: CATEGORY_FALLBACK[category], weights: [...weights].map(digit => Number(digit) * 100), rank }]
}))

/** { family, category, fallback, weights, rank } for a Google font, or null. */
export const googleFont = family => google().get(family) || null
/** Every Google font, most popular first. */
export const googleFonts = () => [...google().values()]
/** Google fonts for a search: names starting with it, then names containing it (or that category), most popular first. */
export function searchGoogleFonts(query = '', limit = 100) {
  const q = String(query).trim().toLowerCase()
  const all = googleFonts()
  if (!q) return all.slice(0, 80)
  const starts = [], contains = []
  for (const font of all) {
    const name = font.family.toLowerCase()
    if (name.startsWith(q)) starts.push(font)
    else if (name.includes(q) || font.category.toLowerCase() === q) contains.push(font)
  }
  return [...starts, ...contains].slice(0, limit)
}
export const isWebSafeFont = family => Object.hasOwn(WEB_SAFE_FONTS, family)

// What a font stack can fall back to, after its own family: the web-safe faces, ones most phones
// and computers have, and CSS's generic families (which belong last).
export const FALLBACK_FAMILIES = ['Helvetica', 'Arial', 'Helvetica Neue', 'Arial Black', 'Impact', 'Verdana', 'Tahoma', 'Trebuchet MS', 'Segoe UI', 'Roboto', 'Geneva', 'Georgia', 'Times New Roman', 'Times', 'Courier New', 'Courier', 'sans-serif', 'serif', 'monospace', 'system-ui']
export const GENERIC_FAMILIES = ['sans-serif', 'serif', 'monospace', 'system-ui']
export const MAX_FALLBACKS = 6
const FALLBACK_BY_NAME = new Map(FALLBACK_FAMILIES.map(name => [name.toLowerCase(), name]))
/** A font's fallbacks, in order: known families only, each once, not the font itself, generic families last. Takes the
 * stored text or a list. */
export function fallbackList(value, family = '') {
  const own = String(family || '').trim().toLowerCase()
  const names = (Array.isArray(value) ? value : String(value ?? '').split(','))
    .map(name => FALLBACK_BY_NAME.get(String(name).trim().replace(/^['"]|['"]$/g, '').toLowerCase()))
    .filter(name => name && name.toLowerCase() !== own)
  const list = [...new Set(names)].slice(0, MAX_FALLBACKS)
  // QA L2-BUG-05, 25 Nov 2026: a generic family matches a font on every device, so a mail app never tries one after it
  // ("Georgia, sans-serif, Arial" never reaches Arial).
  return [...list.filter(name => !GENERIC_FAMILIES.includes(name)), ...list.filter(name => GENERIC_FAMILIES.includes(name))]
}
/** The fallbacks as stored on a font: "Helvetica, Arial, sans-serif". */
export const fallbackText = list => list.join(', ')
/** The whole stack inboxes are given: the font, then its fallbacks. */
export const fontStackText = (family, fallback) => [String(family || '').trim(), ...fallbackList(fallback, family)].filter(Boolean).join(', ')
export const isEmailFont = family => typeof family === 'string' && (isWebSafeFont(family) || !!googleFont(family))

const quote = family => /^[A-Za-z][A-Za-z0-9-]*$/.test(family) ? family : `'${family}'`

/** The CSS font-family for a chosen font: its web-safe stack, or the Google font then a web-safe stack. Null if unknown. */
export function fontStack(family, fallback) {
  if (isWebSafeFont(family)) return WEB_SAFE_FONTS[family]
  const font = googleFont(family)
  if (!font) return null
  return `${quote(family)}, ${WEB_SAFE_FONTS[isWebSafeFont(fallback) ? fallback : font.fallback]}`
}

/** The Google Fonts stylesheet for a family, asking only for weights it has: regular and bold, or the nearest. */
export function googleFontHref(family, wanted = [400, 700]) {
  const font = googleFont(family)
  if (!font) return null
  const nearest = weight => font.weights.reduce((best, candidate) => Math.abs(candidate - weight) < Math.abs(best - weight) ? candidate : best, font.weights[0])
  const weights = [...new Set(wanted.map(nearest))].sort((a, b) => a - b)
  return `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family).replace(/%20/g, '+')}:wght@${weights.join(';')}&display=swap`
}

/** Google fonts chosen anywhere in an email's content, in first-use order. */
export function documentGoogleFonts(document) {
  const found = new Set()
  const walk = value => {
    if (!value || typeof value !== 'object') return
    if (Array.isArray(value)) { value.forEach(walk); return }
    const family = value.text_style?.fontFamily
    if (typeof family === 'string' && googleFont(family)) found.add(family)
    for (const child of Object.values(value)) if (child && typeof child === 'object') walk(child)
  }
  for (const block of document?.blocks || []) walk(block.fields)
  return [...found]
}
