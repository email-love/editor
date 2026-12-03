/**
 * Big words that don't fit their column. MJML writes every text with word-break:break-word, so a word wider than its column
 * is cut mid-word ("UNDERWEA / R" in a 32px pair headline). A text set at 20px or
 * more whose longest word is wider than its column is set smaller, just enough for that word, and the other texts in the
 * section written at the same size and font go down with it, so a pair of headlines stays a pair. Smaller text, never a word
 * cut: nothing else about the section changes, and text that fits is left as it is.
 *
 * Widths are worked out, not measured: Helvetica Bold's (Arial Bold's) advance widths, regular Helvetica's for text that
 * isn't bold, a tenth wider for Georgia, and a little room to spare. The column's width comes from the section's own MJML
 * (wrapper, section, column and text padding, the column's share) and the email's width.
 */

import { PHONE_TYPE_FLOOR, STACK_GAP } from './spacingRule.js'

// Advance widths in thousandths of an em for the characters from ' ' (32) to '~' (126).
const BOLD = [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975,
  722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333,
  556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584]
const REGULAR = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015,
  667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333,
  556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584]
const LEAST = 20 // px: headlines and display text, not body copy
const SPARE = 0.96 // room for a font a little wider than worked out
const SMALLEST = 0.6 // never below this share of the size it was written at

/** A word's width in px at `size`. */
export function wordWidth(word, { size, bold = true, serif = 1 } = {}) {
  const table = bold ? BOLD : REGULAR
  let units = 0
  for (const ch of String(word)) {
    const code = ch.codePointAt(0)
    units += code >= 32 && code <= 126 ? table[code - 32] : ch === '®' || ch === '©' || ch === '™' ? 737 : 600
  }
  return units / 1000 * size * serif
}

const attribute = (tag, name) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1]
const px = value => { const n = parseFloat(value); return Number.isFinite(n) && /^\s*-?[\d.]+\s*(px)?\s*$/.test(String(value)) ? n : null }
/** Left plus right padding from an element's padding or padding-left/padding-right. */
function sides(tag) {
  const all = attribute(tag, 'padding')
  let left = 0, right = 0
  if (all) {
    const parts = all.trim().split(/\s+/).map(px)
    if (parts.every(part => part !== null)) {
      right = parts.length === 1 ? parts[0] : parts[1]
      left = parts.length === 1 ? parts[0] : parts.length < 4 ? parts[1] : parts[3]
    }
  }
  const l = px(attribute(tag, 'padding-left')), r = px(attribute(tag, 'padding-right'))
  return (l ?? left) + (r ?? right)
}
const openTag = (mjml, at) => mjml.slice(at, mjml.indexOf('>', at) + 1)
/** The innermost open element of this name around `at`, as its opening tag and where it starts, or null. */
function around(mjml, name, at) {
  let depth = 0
  for (let i = at; i > 0;) {
    const close = mjml.lastIndexOf(`</${name}>`, i), open = mjml.lastIndexOf(`<${name}`, i)
    if (open < 0) return null
    if (close > open) { depth++; i = close - 1; continue }
    if (depth) { depth--; i = open - 1; continue }
    return { at: open, tag: openTag(mjml, open) }
  }
  return null
}

/** The width in px the words of the mj-text at `at` have, or null when it can't be worked out. */
function textWidth(mjml, at, tag, emailWidth) {
  const column = around(mjml, 'mj-column', at)
  if (!column) return null
  const section = around(mjml, 'mj-section', column.at)
  const wrapper = section && around(mjml, 'mj-wrapper', section.at)
  const group = around(mjml, 'mj-group', at)
  if (group && group.at > (section?.at ?? -1)) return null
  let box = emailWidth - (wrapper ? sides(wrapper.tag) : 0) - (section ? sides(section.tag) : 0)
  const width = attribute(column.tag, 'width')
  if (width && /%$/.test(width)) box = box * parseFloat(width) / 100
  else if (width && px(width) !== null) box = px(width)
  else if (section) {
    const end = mjml.indexOf('</mj-section>', section.at)
    const count = (mjml.slice(section.at, end < 0 ? undefined : end).match(/<mj-column\b/g) || []).length || 1
    box = box / count
  }
  const room = box - sides(column.tag) - sides(tag)
  return room > 0 ? room : null
}

// Editor marks, heading marks and tags out; entities in.
const visible = html => String(html)
  .replace(/⁣[​-‍⁠]*⁤/g, '').replace(/[⁢-⁤​-‍⁠]/g, '')
  .replace(/[12]?|/g, '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, '')
  .replace(/&nbsp;|&#160;|&#xa0;/gi, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
  .replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (m, n) => String.fromCodePoint(parseInt(n, 16)))
// Words as a browser may break them: at spaces, and after a hyphen.
const wordsOf = text => text.split(/[\s ]+/).flatMap(word => word.split(/(?<=-)/)).filter(Boolean)

/**
 * A section's MJML with its big texts set small enough for their longest words. emailWidth: the design system's width.
 */
export function fitLongWords(mjml, emailWidth) {
  const width = Number(emailWidth)
  if (!(width > 0) || !String(mjml).includes('<mj-text')) return mjml
  const source = String(mjml)
  const texts = []
  for (const match of source.matchAll(/<mj-text\b[^>]*>([\s\S]*?)<\/mj-text>/g)) {
    const tag = openTag(source, match.index)
    const size = px(attribute(tag, 'font-size'))
    if (!size || size < LEAST) continue
    const family = String(attribute(tag, 'font-family') || '')
    const weight = String(attribute(tag, 'font-weight') || '')
    const bold = !/^(?:normal|[1-5]00)$/.test(weight) || !weight
    const upper = attribute(tag, 'text-transform') === 'uppercase'
    const words = wordsOf(visible(match[1])).map(word => upper ? word.toUpperCase() : word)
    if (!words.length) continue
    const serif = /^\s*['"]?georgia/i.test(family) ? 1.1 : 1
    const widest = Math.max(...words.map(word => wordWidth(word, { size, bold, serif })))
    const room = textWidth(source, match.index, tag, width)
    texts.push({ at: match.index, tag, size, group: `${size}|${family}|${weight}`, need: room && widest > room * SPARE ? Math.max(Math.ceil(size * SMALLEST), Math.floor(size * room * SPARE / widest)) : null })
  }
  // The smallest size each group needs: the same size and font in a section stay the same.
  const sizes = new Map()
  for (const text of texts) if (text.need) sizes.set(text.group, Math.min(sizes.get(text.group) ?? Infinity, text.need))
  if (!sizes.size) return mjml
  let out = '', last = 0
  for (const text of texts) {
    const size = sizes.get(text.group)
    if (!size) continue
    let tag = text.tag.replace(/\sfont-size="[^"]*"/, ` font-size="${size}px"`)
    const line = attribute(tag, 'line-height')
    if (line && px(line) !== null) tag = tag.replace(/\sline-height="[^"]*"/, ` line-height="${Math.round(px(line) * size / text.size)}px"`)
    out += source.slice(last, text.at) + tag
    last = text.at + text.tag.length
  }
  return out + source.slice(last)
}

// ── On a phone ──────────────────────────────────────────────────────────────
/** On a row's mj-group, in its template: no word of its columns is cut on a phone (fitPhoneWords). The starter's stats row. */
export const FIT_WORDS = 'eds-fit-words'
const PHONE = 360 // a narrower phone's width: what fits there fits 375 too
const PHONE_SPARE = 0.85 // room for a heading font wider than worked out (Montserrat's bold is about a seventh wider)
const FIT_GROUP = new RegExp(`<mj-group\\b[^>]*\\scss-class="[^"]*\\b${FIT_WORDS}\\b[^"]*"[^>]*>([\\s\\S]*?)<\\/mj-group>`, 'g')
const classList = tag => (attribute(tag, 'css-class') || '').split(/\s+/).filter(Boolean)
const withClasses = (tag, classes) => {
  const bare = tag.replace(/\scss-class="[^"]*"/, '')
  return classes.length ? bare.replace(/(\s*\/?>)$/, ` css-class="${classes.join(' ')}"$1`) : bare
}
/** A text's type on a phone: its own (a Mobile setting or an import's class), else what it's written at, else its text style's. */
function phoneType(tag, type) {
  const name = (attribute(tag, 'mj-class') || '').split(/\s+/).filter(Boolean).pop(), style = type?.[name] || {}
  const own = classList(tag).map(c => /^(?:eds|figma)-mobile-fs-(\d+(?:\.\d+)?)$/.exec(c)?.[1]).find(Boolean)
  const weight = String(attribute(tag, 'font-weight') ?? style.weight ?? (/^h\d/.test(name || '') ? 700 : 400))
  return { size: Number(own) || px(attribute(tag, 'font-size')) || Number(style.size) || 16, line: px(attribute(tag, 'line-height')) ?? (Number(style.line_height) || null),
    written: px(attribute(tag, 'font-size')) || Number(style.size) || 16, bold: !/^(?:normal|[1-5]00)$/.test(weight),
    upper: (attribute(tag, 'text-transform') ?? style.transform) === 'uppercase', tracking: Math.max(0, px(attribute(tag, 'letter-spacing')) ?? (Number(style.letter_spacing) || 0)) }
}
/**
 * A row of columns side by side on a phone whose group asks for it (FIT_WORDS), with no word cut there: "Wochen" in a
 * third of a phone's row broke before its last letter, and "[distance]" in a quarter of one broke in two (2 Dec 2026).
 * As a rebuilt row is fitted (figmaPhoneFit.js wordRows, importLayoutLint.js fitNarrowRows):
 *   - texts of one size come down together on phones, just enough for the longest word, never under PHONE_TYPE_FLOOR or
 *     SMALLEST of their size (a number set smaller than that is no longer the row's big number);
 *   - where a word doesn't fit even there, three columns or more go two to a row (one left over takes the row);
 *   - where that is too narrow as well, the columns stack.
 * Only phone classes are written (figma-mobile-…, figmaResponsive.js): the email's width is as it was. The class is the
 * template's own: a row without it, and so every component saved before it, renders as it did.
 */
export function fitPhoneWords(mjml, tokens) {
  const source = String(mjml)
  if (!source.includes(FIT_WORDS)) return mjml
  const across = PHONE - 2 * (Number(tokens?.layout?.gutter_mobile) || 20)
  return source.replace(FIT_GROUP, (whole, inner) => {
    const open = openTag(whole, 0), columns = [...inner.matchAll(/<mj-column\b[^>]*>[\s\S]*?<\/mj-column>/g)].map(match => match[0])
    const bare = withClasses(open, classList(open).filter(c => c !== FIT_WORDS))
    const texts = columns.flatMap((column, at) => [...column.matchAll(/<mj-text\b[^>]*>([\s\S]*?)<\/mj-text>/g)].map(match => {
      const tag = openTag(match[0], 0), type = phoneType(tag, tokens?.type)
      const words = wordsOf(visible(match[1]).replace(/\{\{[^}]*\}\}|\{%[^%]*%\}/g, 'Field')).map(word => (type.upper ? word.toUpperCase() : word))
      const widest = Math.max(0, ...words.map(word => wordWidth(word, { size: 1, bold: type.bold })))
      const longest = Math.max(0, ...words.map(word => [...word].length))
      return { at, type, widest, tracking: type.tracking * longest, pad: sides(openTag(column, 0)) + sides(tag), key: `${type.size}|${type.bold}` }
    }))
    // Each size's size on a phone with the columns `count` to a row (a column left over takes its row), or null where a word doesn't fit.
    const fit = count => {
      const sizes = new Map()
      for (const t of texts) {
        const left = columns.length % count && t.at >= columns.length - columns.length % count ? columns.length % count : count
        const room = (across / left - t.pad) * PHONE_SPARE - t.tracking
        const need = t.widest ? Math.min(t.type.size, Math.floor(room / t.widest)) : t.type.size
        sizes.set(t.key, Math.min(sizes.get(t.key) ?? Infinity, need))
      }
      return texts.every(t => sizes.get(t.key) >= Math.min(t.type.size, Math.max(PHONE_TYPE_FLOOR, Math.ceil(t.type.size * SMALLEST)))) ? sizes : null
    }
    const count = [columns.length, ...(columns.length > 2 ? [2] : []), 1].find(n => fit(n)) ?? 1
    const sizes = fit(count) || new Map()
    let index = 0
    const body = inner.replace(/<mj-column\b[^>]*>[\s\S]*?<\/mj-column>/g, column => {
      const at = index++, over = columns.length % count
      const tag = openTag(column, 0), share = over === 1 && at === columns.length - 1 ? 100 : 100 / count
      const placed = count === columns.length ? tag : withClasses(tag, [...classList(tag), `figma-mobile-w-${share}`, ...(at >= count ? [`figma-mobile-pt-${STACK_GAP}`] : [])])
      return placed + column.slice(tag.length).replace(/<mj-text\b[^>]*>/g, text => {
        const type = phoneType(text, tokens?.type), size = sizes.get(`${type.size}|${type.bold}`)
        if (!size || size >= type.size) return text
        const kept = classList(text).filter(c => !/^(?:eds|figma)-mobile-fs-|^figma-mobile-lh-/.test(c))
        return withClasses(text, [...kept, `figma-mobile-fs-${size}`, ...(type.line && !kept.some(c => /^eds-mobile-lh-/.test(c)) ? [`figma-mobile-lh-${Math.round(type.line * size / type.written)}`] : [])])
      })
    })
    return `${bare}${body}</mj-group>`
  })
}
