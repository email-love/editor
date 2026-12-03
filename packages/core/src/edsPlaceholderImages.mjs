/**
 * Placeholder pictures: a light grey and white checkerboard, like the transparency grid in a design tool, that says
 * "a picture goes here". The Assistant puts one in each picture of a section it adds (a hero, a product, a lifestyle
 * shot) instead of a picture copied from another email or template, and the email's checks warn about any still there
 * before it goes out.
 *
 * They're PNGs (mail apps don't show SVG), served with the Builder's other built-in pictures under /eds2-assets
 * (backend/eds2-seed/ueds/images/placeholders, drawn by backend/scripts/eds2-placeholder-images.mjs). Each comes in
 * three widths and nine shapes, so a slot gets the one closest to its own size. A file is twice the size it shows at,
 * for sharp retina display, and its squares show at 24px whatever the slot.
 *
 * A placeholder can carry a label saying what goes there and at what size ("Hero: product on model, 1200×800"), in
 * its file name: checker-600x400--Hero_3a-product-on-model_2c-1200_d7800.png. The name holds only letters, digits, '-'
 * and '_', so nothing on the way can cut it (an address with the label as ?label=… lost all but its first letter in the
 * live rerun, 2026-11-07). The label is data for the Builder (what AI images make, which product a brand photo is),
 * never what a person sees: the picture shows only the size to ask for, centred ("1200 × 800"), drawn by backend/services/eds2/placeholderLabels.js so it shows
 * wherever the email does. The description belongs in the picture's alt text (placeholderAlt).
 */
export const PLACEHOLDER_ROUTE = '/eds2-assets/ueds/images/placeholders'
export const PLACEHOLDER_ALT = 'Image placeholder'
// The widths a placeholder shows at, and its shapes as width:height.
export const PLACEHOLDER_WIDTHS = [150, 300, 600]
export const PLACEHOLDER_SHAPES = [[1, 1], [4, 3], [3, 2], [16, 9], [2, 1], [3, 1], [4, 5], [3, 4], [2, 3]]
export const PLACEHOLDER_COLOURS = { light: '#FAFAFA', dark: '#EBEBEB' }
export const PLACEHOLDER_SQUARE = 24
export const PLACEHOLDER_LABEL_MAX = 100

/** Every placeholder there is, as [width, height] at the size it shows at. */
export const placeholderSizes = () => PLACEHOLDER_WIDTHS.flatMap(width => PLACEHOLDER_SHAPES.map(([across, down]) => [width, Math.round(width * down / across)]))
export const placeholderFile = (width, height) => `checker-${width}x${height}.png`

/**
 * The placeholder for a slot `width` px wide and `height` px high as the email shows it. An unknown width is the
 * email's; an unknown height is 3:2 for a wide slot and square for a narrow one (a product, a thumbnail). `label`,
 * when given, says what goes there.
 */
export function placeholderImageUrl(assetBase, { width, height, label } = {}) {
  const { shown, down, across } = shapeOf({ width, height })
  const named = cleanLabel(label)
  const file = placeholderFile(shown, Math.round(shown * down / across))
  return `${String(assetBase || '').replace(/\/$/, '')}${PLACEHOLDER_ROUTE}/${named ? file.replace(/\.png$/, `--${labelSlug(named)}.png`) : file}`
}

/** A label as a file name's part: letters and digits as they are, a space as '-', anything else '_' and its code in hex
 * (':' → '_3a', '×' → '_d7', '_' → '_5f'), with a code over two digits written '_u' and four. A character past that
 * (an emoji) is a space. */
export function labelSlug(label) {
  return [...String(label)].map(c => {
    const code = c.codePointAt(0)
    return /[A-Za-z0-9]/.test(c) ? c : c === ' ' || code > 0xffff ? '-' : code < 256 ? `_${code.toString(16).padStart(2, '0')}` : `_u${code.toString(16).padStart(4, '0')}`
  }).join('')
}
/** The label a file name's part holds, or '' when it isn't one. */
export function slugLabel(slug) {
  if (!/^[A-Za-z0-9_-]{1,600}$/.test(String(slug || ''))) return ''
  return cleanLabel(String(slug).replace(/_u([0-9a-f]{4})|_([0-9a-f]{2})|-/g, (whole, wide, narrow) => wide ? String.fromCodePoint(parseInt(wide, 16)) : narrow ? String.fromCharCode(parseInt(narrow, 16)) : ' '))
}
/** A placeholder address as { file, label }: the checkerboard it shows and its label (in its name, or an older ?label=). */
export function placeholderParts(src) {
  const match = /\/(checker-\d{2,4}x\d{2,4})(?:--([A-Za-z0-9_-]{1,600}))?\.png(?:\?[^#\s]*)?$/.exec(String(src || '').trim())
  if (!match) return null
  return { file: `${match[1]}.png`, label: match[2] ? slugLabel(match[2]) : placeholderLabel(src) }
}

// The slot's width and the placeholder shape closest to it, and the file width that shows it sharply.
function shapeOf({ width, height } = {}) {
  const w = Number(width) > 0 ? Number(width) : 600
  const ratio = Number(height) > 0 ? w / Number(height) : w >= 400 ? 3 / 2 : 1
  const [across, down] = PLACEHOLDER_SHAPES.reduce((best, shape) => Math.abs(Math.log(shape[0] / shape[1] / ratio)) < Math.abs(Math.log(best[0] / best[1] / ratio)) ? shape : best)
  const shown = PLACEHOLDER_WIDTHS.find(size => size >= w) || PLACEHOLDER_WIDTHS.at(-1)
  return { width: w, across, down, shown }
}

/** The size to ask for a slot's picture: twice the slot's width, in the placeholder's shape, for retina screens ("1200×800"). */
export function placeholderPixels(slot = {}) {
  const { width, across, down } = shapeOf(slot)
  return `${Math.round(width * 2)}×${Math.round(width * 2 * down / across)}`
}

// A label is plain words on one line: no tags, no braces (merge tags), at most PLACEHOLDER_LABEL_MAX characters.
const cleanLabel = value => String(value ?? '').replace(/[<>{}\[\]]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, PLACEHOLDER_LABEL_MAX).trim()

/** A placeholder's label, or '' when it has none (or the address isn't a placeholder). */
export function placeholderLabel(src) {
  if (!isPlaceholderImage(src)) return ''
  const named = /\/checker-\d{2,4}x\d{2,4}--([A-Za-z0-9_-]{1,600})\.png/.exec(String(src))?.[1]
  if (named) return slugLabel(named)
  const query = /[?&]label=([^&#\s]*)/.exec(String(src))?.[1]
  if (!query) return ''
  try { return cleanLabel(decodeURIComponent(query.replace(/\+/g, ' '))) } catch { return '' }
}

// The Builder's own placeholders, on any of its addresses: these, and the starter design system's older ones (a grey
// picture of hills, a grey square, a grey avatar). Not the cart loop's preview picture: a cart's pictures come from the ESP.
const PLACEHOLDER_PATH = /\/eds2-assets\/ueds\/images\/(?:placeholders\/checker-\d{2,4}x\d{2,4}(?:--[A-Za-z0-9_-]{1,600})?|(?:hero|product|avatar)-placeholder(?:-dark)?|placeholder-\d{2,4}x\d{2,4})\.png(?:[?#][^\s]*)?$/i
/** Whether a picture's address is one of the Builder's placeholders, to be replaced before the email goes out. */
export const isPlaceholderImage = src => typeof src === 'string' && src.length < 2048 && PLACEHOLDER_PATH.test(src.trim())

/**
 * The size a placeholder shows, to ask for: the label's own ("…, 1104×1104"), else twice the size its checkerboard shows
 * at (checker-600x400 → 1200 × 800). parts: placeholderParts's { file, label }. → "1104 × 1104", or '' for neither.
 */
export function placeholderSize({ file = '', label = '' } = {}) {
  const asked = /(\d{2,5})\s*[×x]\s*(\d{2,5})\s*$/i.exec(String(label || '').trim())
  if (asked) return `${asked[1]} × ${asked[2]}`
  const shown = /checker-(\d{2,4})x(\d{2,4})/.exec(String(file || ''))
  return shown ? `${Number(shown[1]) * 2} × ${Number(shown[2]) * 2}` : ''
}

// A label's kind at its start ("Product photo: …", "Hero: …", "Optional illustration: …"), for the designer, not a reader.
// Only the Builder's own kinds: a product named "The Threat Level Midnight: Black Ball Hammock" keeps its whole name.
const KIND = /^(?:optional\s+)?(?:(?:product|hero|lifestyle|background|feature|recipe|founder|team)\s+)?(?:photo|shot|image|picture|illustration|graphic|icon|logo|hero|decoration|sticker|badge)(?:\s+\d{1,2})?:\s+/i
const LOOSE_END = /[\s,;:–—-]+(?:and|or|with|of|on|in|a|an|the|to|for|by|at)?$/i
/**
 * Alt text from a placeholder's description: what the picture will show, for people who can't see it. Without the kind
 * ("Product photo:") or the size, sentence-cased, at most `max` characters cut at a whole word (never "fish and,").
 * "Product photo: the Holiday Host Box, a kraft box printed with fish and bottles, 1104×1104" → "The Holiday Host Box, a
 * kraft box printed with fish and bottles". '' when nothing is left.
 */
export function placeholderAlt(description, { max = 125 } = {}) {
  // Plain words, as a label's, but not cut at a label's length: only at a whole word, below.
  let text = String(description ?? '').replace(/[<>{}\[\]]/g, ' ').replace(/\s+/g, ' ').trim().replace(/,?\s*\d{2,5}\s*[×x]\s*\d{2,5}\s*$/i, '').trim()
  text = text.replace(KIND, '').trim()
  // Too long: to the last whole phrase (a comma) when that keeps most of it, else the last whole word.
  if (text.length > max) {
    const words = text.slice(0, max + 1).replace(/\s+\S*$/, ''), phrase = words.lastIndexOf(',')
    text = phrase >= max * 0.6 ? words.slice(0, phrase) : words
  }
  // A description already cut short ("…printed with fish and,") ends on its last whole phrase.
  for (let before; before !== text;) { before = text; text = text.replace(LOOSE_END, '').trim() }
  text = text.replace(/[\s,;:–—-]+$/, '').trim()
  return text ? text[0].toUpperCase() + text.slice(1) : ''
}

/** Alt text a placeholder was given that says nothing (the Builder's own defaults): replaced by its description. */
export const SAYS_NOTHING = new Set(['', 'image placeholder', 'add alt text', 'picture', 'image', 'photo'])

/**
 * The alt text a placeholder shows: its description when what it has says nothing; a designer's note left in it ("Product
 * photo: …, 1104×1104", or longer than alt text should be) made into alt text; anything else, and anything with ESP code
 * in it, exactly as written. A decorative picture has none. → the alt, or null to leave it as it is.
 */
export function placeholderShownAlt({ alt, decorative, src } = {}) {
  if (decorative) return null
  const said = String(alt ?? '').trim()
  if (SAYS_NOTHING.has(said.toLowerCase())) return placeholderAlt(placeholderLabel(src)) || null
  if (/\{\{|\{%|\*\||\|\*|%%|\[\[/.test(said)) return null
  return KIND.test(said) || said.length > 125 || /\d{2,5}\s*[×x]\s*\d{2,5}\s*$/.test(said) ? placeholderAlt(said) || null : null
}

// What a placeholder's picture shows changed (its size only, 9 November): addresses carry ?v= so a browser or mail app
// that kept the old picture for its address fetches the new one. Raised whenever the drawing changes.
export const PLACEHOLDER_VERSION = '2'
/** A placeholder's address as an email shows it: with ?v=PLACEHOLDER_VERSION, before any #fragment. Anything else as it is. */
export function shownPlaceholder(src) {
  if (!isPlaceholderImage(src) || !/\/placeholders\/checker-/.test(String(src))) return src
  const [path, fragment = ''] = String(src).split(/(?=#)/)
  const [base, query = ''] = path.split('?')
  const params = query.split('&').filter(p => p && !/^v=/.test(p))
  return `${base}?${[...params, `v=${PLACEHOLDER_VERSION}`].join('&')}${fragment}`
}
