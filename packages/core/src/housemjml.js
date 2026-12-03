/**
 * Email Love MJML: the one house format every Email Love generator writes.
 * Spec: "Email Love MJML spec" doc (19 Oct 2026); reference exports in
 * prototypes/eds-components/reference/.
 *
 *   toHouseFormat(mjml, opts)   any MJML (Builder templates, AI output, pasted
 *                               MJML, plugin exports) → house-format MJML
 *   readHouse(mjml)             house-format MJML → { settings, body } model
 *   generateHouse(model)        model → house-format MJML (the only writer)
 *   normaliseHashes(str)        replace element hashes with h0, h1… for comparisons
 *
 * What "house format" means, in short:
 *   - mj-body > mj-wrapper (one per module) > mj-section > [mj-group] > mj-column > elements
 *   - every attribute the plugin writes is written, in the plugin's order; no
 *     mj-attributes, no mj-class, nothing left to MJML defaults
 *   - every element's css-class starts with its hash (xyx-xx), then role tokens
 *   - text is <span class="text"> runs; links are <a class="link" …>; button
 *     labels are <span class="text-btn-HASH">
 *   - the head is the plugin's fixed CSS (mobile, dark mode, Outlook) plus one
 *     rule pair per column and any per-element overrides
 */
import { createRequire } from 'node:module'
import { decodeXML } from 'entities'
import { Parser } from 'htmlparser2'
import 'mjml' // registers the standard components for the parser
import { assertNoMjmlIncludes } from './safeMjml.js'
import { GLOBAL_CSS, OUTLINE_RAW, ROOT_RAW, COLOR_SCHEME_RAW, mobileRules, darkRules, darkButtonRules, isDefaultDarkButtonPair } from './housecss.js'
import { rowCell, pictureRow } from './rowCell.js'
import { SWAP, SWAPPED, swapRules } from './darkLogoSwap.js'
import { hex6, isLightGround, darkGround, darkInk, darkLine, darkButton, buttonInDark, outlineColor, isWhite, painted, darkSheet, colourLead, COLOUR_LEAD, DARK_GLYPH } from './darkByColour.js'
import { EMPTY_PART } from './edsOptionalParts.mjs'

const requireFromHere = createRequire(import.meta.url)
const requireFromMjml = createRequire(requireFromHere.resolve('mjml'))
const mjmlCorePkg = requireFromMjml('mjml-core')
const requireFromCore = createRequire(requireFromMjml.resolve('mjml-core'))
const mjmlParserPkg = requireFromCore('mjml-parser-xml')
const parseXML = mjmlParserPkg.default || mjmlParserPkg
const COMPONENTS = mjmlCorePkg.components || mjmlCorePkg.default?.components || {}

// Plugin defaults for the six dark-mode colours (Figma-plugin nodeJsonExtractor.ts)
export const DEFAULT_DARK = { page: '#000000', container: '#1f1f1f', text: '#ffffff', link: '#ffffff', buttonBg: '#ffffff', buttonText: '#000000' }

// ── Hashes ───────────────────────────────────────────────────────────────────

export const HASH_RE = /^[a-f][89ab][0-9a-f]-[0-9a-f]{2}$/
// A button whose width is the least it is (figmaButtonMinimum.js): a Figma button drawn at a fixed width, with a label people
// edit. Over BUTTON_MIN_PHONE px wide, it fits its label on phones instead, so it never runs past a phone's column.
export const BUTTON_MIN = 'eds-btn-min'
export const BUTTON_MIN_PHONE = 300
const HASH_ANYWHERE = /\b[a-f][89ab][0-9a-f]-[0-9a-f]{2}\b/g

/** Same pattern as the plugin's generateUUIDv4 (xyx-xx). Seeded for tests. */
export function makeHasher(seed = null) {
  let s = seed == null ? null : seed >>> 0
  const rand = () => {
    if (s == null) return Math.random()
    // mulberry32
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const used = new Set()
  const hex = () => Math.floor(rand() * 16).toString(16)
  const next = () => {
    for (;;) {
      const h = 'abcdef'[Math.floor(rand() * 6)] + '89ab'[Math.floor(rand() * 4)] + hex() + '-' + hex() + hex()
      if (!used.has(h)) {
        used.add(h)
        return h
      }
    }
  }
  next.reserve = (h) => used.add(h)
  return next
}

/** Replace every element hash with h0, h1… in order of first appearance. */
export function normaliseHashes(str) {
  const map = new Map()
  return String(str).replace(HASH_ANYWHERE, (h) => {
    if (!map.has(h)) map.set(h, `h${map.size}`)
    return map.get(h)
  })
}

// ── Parsing and writing ──────────────────────────────────────────────────────

/** MJML as the JSON tree the Figma plugin sends the Email Love backend ({ tagName, attributes, children, content }). */
export const mjmlJson = (mjml) => parse(mjml)

function parse(mjml) {
  const src = String(mjml || '').trim()
  assertNoMjmlIncludes(src)
  const doc = /^<mjml[\s>]/.test(src) ? src : `<mjml><mj-body>${src}</mj-body></mjml>`
  return strip(parseXML(doc, { keepComments: false, filePath: '.', ignoreIncludes: true, components: COMPONENTS }))
}
function strip(node) {
  return {
    tagName: node.tagName,
    attributes: { ...(node.attributes || {}) },
    ...(node.content !== undefined ? { content: node.content } : {}),
    children: (node.children || []).map(strip),
  }
}
// The plugin writes attribute values as they are (a raw & in a font URL stays raw); only quotes are escaped
const escAttr = (v) => String(v).replace(/"/g, '&quot;')

// MJML's parser leaves XML entities in attributes, then inserts font-family
// directly into an inline CSS declaration. Juice interprets the entity's `;`
// as a declaration separator and can crash the entire email. Decode only this
// CSS-valued attribute, preserving font names and fallback order. CSS escapes
// keep decoded markup/delimiters from escaping the generated style attribute.
function fontAttribute(value) {
  const source = String(value)
  if (!/"|&(?:apos|quot|amp|lt|gt|#\d+|#x[\da-f]+);/i.test(source)) return source
  const escapeCSS = text => text.replace(/["&<>;\x00-\x1f\x7f]/g, ch => `\\${ch.codePointAt(0).toString(16)} `)
  return decodeXML(source).replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^"']+/g, part => {
    if ((part[0] === '"' || part[0] === "'") && part.at(-1) === part[0]) {
      // Single quotes are safe inside MJML's double-quoted HTML attributes.
      const family = part.slice(1, -1).replace(/\\(["'])/g, '$1')
      return `'${escapeCSS(family).replace(/'/g, '\\27 ')}'`
    }
    return escapeCSS(part)
  })
}

/** The plugin's serialiser: attributes in insertion order, children joined by "\n", no indent. */
export function serialize(node) {
  const attrs = Object.entries(node.attributes || {})
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => ` ${k}="${escAttr(k === 'font-family' ? fontAttribute(v) : v)}"`)
    .join('')
  const inner = node.content !== undefined ? node.content : (node.children || []).map(serialize).join('\n')
  return `<${node.tagName}${attrs}>${inner}</${node.tagName}>`
}

// ── Attribute order and defaults (from the plugin's extractors and the reference) ──

const SIDES_A = ['padding-bottom', 'padding-top', 'padding-left', 'padding-right'] // wrapper, section, column
const SIDES_B = ['padding-top', 'padding-bottom', 'padding-left', 'padding-right'] // text, button, image, spacer
const SIDES_D = ['padding-bottom', 'padding-right', 'padding-left', 'padding-top'] // divider
const BORDERS = ['border-top', 'border-bottom', 'border-left', 'border-right']

const ORDER = {
  'mj-wrapper': ['padding', ...SIDES_A, 'border-radius', 'background-url', 'background-repeat', 'background-position', 'background-size', 'background-color', ...BORDERS, 'border', 'full-width', 'css-class'],
  'mj-section': ['padding', ...SIDES_A, 'border-radius', 'background-color', 'background-url', 'background-repeat', 'background-position', 'background-size', ...BORDERS, 'border', 'full-width', 'direction', 'css-class', 'text-align'],
  'mj-group': ['css-class', 'vertical-align', 'width', 'background-color', 'direction'],
  'mj-column': ['width', 'padding', ...SIDES_A, 'border-radius', 'background-color', 'inner-background-color', 'inner-border-radius', 'inner-border', 'border', ...BORDERS, 'css-class', 'vertical-align'],
  'mj-text': ['height', 'align', 'padding', ...SIDES_B, 'letter-spacing', 'font-family', 'font-style', 'font-size', 'font-weight', 'line-height', 'text-transform', 'color', 'text-decoration', 'container-background-color', 'css-class'],
  'mj-button': ['padding', ...SIDES_B, 'align', 'border-radius', 'border', 'border-bottom', 'border-left', 'border-right', 'border-top', 'font-family', 'line-height', 'font-style', 'font-size', 'font-weight', 'height', 'width', 'text-decoration', 'href', 'text-transform', 'text-align', 'inner-padding', 'color', 'background-color', 'container-background-color', 'rel', 'title', 'css-class'],
  'mj-image': ['width', 'height', 'padding', ...SIDES_B, 'border-radius', 'href', 'alt', 'fluid-on-mobile', 'src', 'align', 'rel', 'title', 'container-background-color', 'css-class'],
  'mj-divider': ['width', 'border-color', 'border-width', 'border-style', 'container-background-color', 'padding', ...SIDES_D, 'align', 'css-class'],
  'mj-spacer': ['height', ...SIDES_B, 'css-class', 'container-background-color'],
}

// Written even when the source left them out (value comes from MJML's default if not here)
const ALWAYS = {
  'mj-wrapper': { 'background-repeat': 'no-repeat', 'background-position': 'center center', 'background-size': 'cover' },
  'mj-section': { 'background-repeat': 'no-repeat', 'background-position': 'center center', 'background-size': 'cover', 'text-align': 'center' },
  'mj-column': { 'vertical-align': 'top' },
  'mj-text': { align: 'left', 'letter-spacing': '0px', 'font-style': 'normal', 'font-weight': '400', 'text-transform': 'none', 'text-decoration': 'none' },
  'mj-button': { align: 'center', 'border-radius': '0px', border: '0px', 'font-style': 'normal', 'font-weight': '400', 'text-decoration': 'none', href: '', 'text-transform': 'none', 'text-align': 'center' },
  'mj-image': { height: 'auto', 'border-radius': '0px', href: '', alt: '', align: 'center' },
  'mj-divider': {},
  'mj-spacer': {},
}
const RTL_LISTS = 'ul,ol{padding-left:0px !important;padding-right:25px !important;}'
// Attributes the house format never writes (the plugin doesn't; MJML defaults are fine or they're ours)
const DROP = new Set(['mj-class', 'target', 'vertical-align@mj-button', 'direction@mj-column', 'border@mj-image', 'font-size@mj-image', 'text-padding@mj-wrapper', 'text-padding@mj-section', 'direction@mj-wrapper', 'direction@mj-section'])

// eds-bgi marks a background image set in the editor; it stops here, and never reaches the HTML.
const ROLE_TOKENS = new Set(['r', 'f', 'mj-w', 'mj-s', 'mj-c', 'mj-g', 'mj-t', 'mj-b', 'mj-i', 'mj-di', 'mj-sp', 'nc', 'gc', 'sc', 'nf', 'lf', 'text', 'eds-gutter', 'eds-bgi'])
const BASE_ROLES = {
  'mj-wrapper': ['r', 'mj-w'],
  'mj-section': ['r', 'f', 'mj-s'],
  'mj-column': ['f', 'mj-c'],
  'mj-text': ['text', 'mj-t'],
  'mj-button': ['mj-b'],
  'mj-image': ['mj-i'],
  'mj-divider': ['mj-di'],
  'mj-spacer': ['mj-sp'],
}

const pxNum = (v) => {
  const n = parseFloat(String(v ?? '').replace('px', ''))
  return Number.isFinite(n) ? n : null
}
const toPx = (v) => {
  const s = String(v ?? '').trim()
  if (s === '') return '0px'
  if (/^-?\d+(\.\d+)?$/.test(s)) return `${s}px`
  return s
}
function expandBox(v) {
  const parts = String(v ?? '0').trim().split(/\s+/).map(toPx)
  const [t, r = t, b = t, l = r] = parts
  return { 'padding-top': t, 'padding-right': r, 'padding-bottom': b, 'padding-left': l }
}
const WEIGHTS = { normal: '400', bold: '700', lighter: '300', bolder: '800' }

// ── mj-attributes resolution (MJML's precedence: inline > mj-class > tag > mj-all > component default) ──

function readAttributeDefaults(head) {
  const tag = {}
  const cls = {}
  let all = {}
  for (const node of head?.children || []) {
    if (node.tagName !== 'mj-attributes') continue
    for (const c of node.children) {
      if (c.tagName === 'mj-all') all = { ...all, ...c.attributes }
      else if (c.tagName === 'mj-class') {
        const { name, ...rest } = c.attributes
        cls[name] = { ...(cls[name] || {}), ...rest }
      } else tag[c.tagName] = { ...(tag[c.tagName] || {}), ...c.attributes }
    }
  }
  return { tag, cls, all }
}

function resolved(node, defs) {
  const tagName = node.tagName
  const fromClasses = {}
  for (const name of String(node.attributes['mj-class'] || '').split(/\s+/).filter(Boolean)) Object.assign(fromClasses, defs.cls[name] || {})
  const comp = COMPONENTS[tagName]?.defaultAttributes || {}
  // mj-all applies to every tag that allows the attribute; font-family is the one Builder uses
  const allowed = COMPONENTS[tagName]?.allowedAttributes || {}
  const fromAll = Object.fromEntries(Object.entries(defs.all).filter(([k]) => k in allowed))
  return { ...comp, ...(ALWAYS[tagName] || {}), ...fromAll, ...(defs.tag[tagName] || {}), ...fromClasses, ...node.attributes }
}

/** Attributes the author actually set (inline, mj-class, mj-attributes): the only ones written outside ORDER. */
function authored(node, defs) {
  const fromClasses = {}
  for (const name of String(node.attributes['mj-class'] || '').split(/\s+/).filter(Boolean)) Object.assign(fromClasses, defs.cls[name] || {})
  return new Set([...Object.keys(defs.tag[node.tagName] || {}), ...Object.keys(fromClasses), ...Object.keys(node.attributes)])
}

// ── Normalising one node tree into house format ─────────────────────────────

const isHouse = (node) => {
  const tokens = String(node.attributes?.['css-class'] || '').split(/\s+/)
  const roles = BASE_ROLES[node.tagName]
  return HASH_RE.test(tokens[0] || '') && (!roles || roles.every((r) => tokens.includes(r)))
}

function classTokens(node) {
  return String(node.attributes['css-class'] || '').split(/\s+/).filter(Boolean)
}

/**
 * Turn any module tree into house format.
 * ctx: { defs, hash, width (available px), inGroup, colRules, extraMobile, inlineRules, gutterMobile }
 */
/** A hex colour light enough that white words on it can't be read. */
export function isLightColour(value) {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(value ?? '').trim())
  if (!m) return false
  const hex = m[1].length === 3 ? [...m[1]].map(c => c + c).join('') : m[1]
  const [r, g, b] = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4
}

// ── Dark mode by colour (darkByColour.js) ────────────────────────────────────
// ctx.colour: { dark, page, sheet } when the email's dark mode is worked out colour by colour (Builder's emails), else null
// and the plugin's fixed dark rules are written. ctx.groundDark: what the background behind this element became in dark
// mode, or null when it kept its colour (then nothing on it changes). ctx.nested: inside a background with its own colour.

/** An element's own background in dark mode. → { has, set, ground }: has one, what to set it to (null: keeps), what's behind its children. */
function ownGround(value, ctx) {
  const v = String(value ?? '').trim().toLowerCase()
  if (!v || v === 'transparent' || v === 'none') return { has: false, set: null, ground: ctx.groundDark, light: ctx.groundLight }
  const light = hex6(v)
  // The same colour as what it sits on (a band's colour repeated on its column) is the same surface in dark mode too.
  const set = light && light === ctx.groundLight && ctx.groundDark ? ctx.groundDark : darkGround(v, ctx.colour.dark, { page: ctx.nested ? null : ctx.colour.page, under: ctx.groundDark })
  return { has: true, set, ground: set, light }
}
const INLINE_INK = /<(?!a\b)[a-z][^>]*?\sstyle="(?:[^"]*?[;\s])?color\s*:\s*(#[0-9a-fA-F]{3,6})\b/g
/**
 * Words in an element with class h, on a background that went dark. light: that background's light-mode colour; nested:
 * whether it is inside a background with its own colour (ctx.nested, or the element's own).
 */
function colourWords(h, color, content, ground, ctx, { light = ctx.groundLight, nested = ctx.nested } = {}) {
  const { dark, sheet } = ctx.colour
  const ink = darkInk(color, ground, dark)
  if (ink) sheet.add([`.${h}`, `.${h} *`], 'color', ink)
  // A word with a colour of its own (a price in red) is answered on its own: kept when it still reads, lightened when not.
  const own = new Set()
  for (const m of String(content || '').matchAll(INLINE_INK)) own.add(m[1])
  for (const written of own) sheet.add(`.${h} [style*="${written}"]`, 'color', darkInk(written, ground, dark) || (ink ? written : null), { twin: false })
  if (/<a\b/i.test(String(content || ''))) sheet.add([`.${h} a[href]`, `.${h} a[href] *`], 'color', darkInk(null, ground, dark, { link: true }))
  // An icon list's cards (inline colours in its words): see-through on the dark background, their words light.
  if (/class="lc"/.test(String(content || ''))) {
    sheet.add(`.${h} .lc`, 'background-color', 'transparent')
    sheet.add([`.${h} .lc td`, `.${h} .lc td *`], 'color', dark.text)
  }
  colourBoxes(h, color, content, { dark: ground, light, nested }, ink, ctx)
}

// ── Backgrounds drawn in a text block's own HTML ─────────────────────────────
// An HTML block (or a component's code field, a nested section's button) can draw a background inside its words: a table
// or cell with an inline background-color, or a bgcolor. The words' rules above turn every word light, so a light box kept
// its light fill under light words (a HubSpot footer's white table went blank in the Dark mode preview
// and in Apple Mail). Each one is answered here as the email's own backgrounds are (darkByColour.js), with what is on it:
// a light one goes dark, its words and links with it; a saturated or dark one, or a picture, keeps its colour, and so does
// everything on it, as in light mode. The HTML is sent as written: its boxes are named by attribute selectors that match
// exactly the declaration someone wrote (the export's own steps leave what's inside a text block as written, lighterHtml.js).
// No Outlook.com twin: Outlook rewrites inline colours itself, so a selector on them can't follow (as with INLINE_INK).

const NAMED_FILL = { red: '#ff0000', blue: '#0000ff', green: '#008000', gray: '#808080', grey: '#808080' }
/** A colour written in someone's HTML, as #rrggbb; 'none' when it paints nothing; null when it can't be measured (a merge tag…). */
function measured(value) {
  const v = String(value ?? '').replace(/!\s*important\s*$/i, '').trim().toLowerCase()
  if (!v || /^(?:transparent|none|inherit|initial|unset|currentcolor)$/.test(v)) return 'none'
  const hex = hex6(v) || NAMED_FILL[v]
  if (hex) return hex
  const m = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*1(?:\.0*)?\s*)?\)$/.exec(v)
  return m && m.slice(1).every(n => Number(n) <= 255) ? `#${m.slice(1).map(n => Number(n).toString(16).padStart(2, '0')).join('')}` : null
}
const hexOf = value => { const m = measured(value); return m && m !== 'none' ? m : null }
// Text that can go between a selector's quotes, and a colour that can be written back as a rule's value.
const SAFE_SELECTOR_TEXT = /^[^"\\<>{}\n\r]*$/
const SAFE_VALUE = /^[#\w\s(),.%-]+$/
const writable = value => hexOf(value) || (SAFE_VALUE.test(String(value ?? '')) ? String(value).replace(/!\s*important\s*$/i, '').trim() : null)

/** A style attribute's declarations, each with an attribute selector that matches exactly that declaration as written (null if it can't). */
function declarations(value) {
  const style = String(value ?? ''), out = []
  let at = 0
  for (const part of style.split(';')) {
    const start = at, end = at + part.length
    at = end + 1
    const m = /^\s*([a-z-]+)\s*:([\s\S]*)$/i.exec(part)
    if (!m) continue
    const first = start === 0, last = end === style.length
    const text = `${first ? '' : ';'}${part}${last ? '' : ';'}`
    const sel = !SAFE_SELECTOR_TEXT.test(text) ? null : first && last ? `[style="${text}"]` : first ? `[style^="${text}"]` : last ? `[style$="${text}"]` : `[style*="${text}"]`
    out.push({ name: m[1].toLowerCase(), value: m[2].trim(), sel })
  }
  return out
}

/** The background an element of someone's HTML paints: { sel, fill } (fill null for a picture), or null for none or one that can't be measured. */
function boxOf(attribs) {
  const decls = declarations(attribs.style || '')
  const picture = decls.find(d => (d.name === 'background-image' || d.name === 'background') && /url\s*\(/i.test(d.value))
  if (picture) return picture.sel ? { sel: picture.sel, fill: null } : null
  if (String(attribs.background ?? '').trim()) return { sel: '[background]', fill: null }
  const css = decls.filter(d => d.name === 'background-color' || d.name === 'background').at(-1)
  if (css) {
    const written = css.name === 'background' ? /#[0-9a-f]{3,8}\b|rgba?\([^)]*\)|\b(?:white|black|red|blue|green|gray|grey|transparent|none)\b/i.exec(css.value)?.[0] : css.value
    const fill = measured(written)
    return fill && fill !== 'none' && css.sel ? { sel: css.sel, fill } : null
  }
  if (attribs.bgcolor === undefined) return null
  const fill = measured(attribs.bgcolor)
  return fill && fill !== 'none' && SAFE_SELECTOR_TEXT.test(attribs.bgcolor) ? { sel: `[bgcolor="${attribs.bgcolor}"]`, fill } : null
}

/**
 * The backgrounds someone's HTML paints among a text block's words, in the order they open: { sel, fill, ink, inks, links,
 * hasLinks, pictures, words, parent }. ink: the words' colour where it starts, as written (color, the text block's own,
 * when the HTML sets none); inks, links: the colours words and links inside it are written in, by the selector for each
 * declaration; pictures: it holds an image; words: it holds words that aren't a link's (one that holds only links is a
 * button); parent: the box it sits in. An icon list's cards have rules of their own (colourWords) and are passed over.
 */
function ownBoxes(content, color) {
  const boxes = [], stack = []
  const parser = new Parser({
    onopentag(name, attribs) {
      const above = stack.at(-1) || { ink: color, boxes: [] }
      if (above.skip || /(?:^|\s)lc(?:\s|$)/.test(attribs.class || '')) { stack.push({ ...above, skip: true }); return }
      const own = declarations(attribs.style || '').filter(d => d.name === 'color').at(-1)
      for (const i of above.boxes) {
        if (name === 'a') boxes[i].hasLinks = true
        if (name === 'img') boxes[i].pictures = true
        if (own?.sel) (name === 'a' ? boxes[i].links : boxes[i].inks).set(own.sel, own.value)
      }
      const ink = own ? own.value : above.ink
      const found = boxOf(attribs)
      let inside = above.boxes
      if (found) {
        let i = boxes.findIndex(b => b.sel === found.sel)
        if (i < 0) i = boxes.push({ ...found, ink, inks: new Map(), links: new Map(), hasLinks: false, pictures: false, words: false, parent: above.boxes.at(-1) ?? null }) - 1
        if (!inside.includes(i)) inside = [...inside, i]
      }
      stack.push({ ink, boxes: inside, link: above.link || name === 'a' })
    },
    ontext(text) {
      const here = stack.at(-1)
      if (here && !here.skip && !here.link && /[^\s\u00a0\u200b-\u200d\u2060\ufeff]/.test(text)) for (const i of here.boxes) boxes[i].words = true
    },
    onclosetag() { stack.pop() },
  }, { decodeEntities: true })
  parser.write(String(content ?? ''))
  parser.end()
  return boxes
}

/**
 * The boxes in a text block's own HTML (ownBoxes) in dark mode, after its words' rules (colourWords). h: the text block's
 * class; color: its words' colour; under: { dark, light, nested } for the background behind it; ink: what its words became
 * (null: they kept their colour).
 */
function colourBoxes(h, color, content, under, ink, ctx) {
  if (!/\b(?:bgcolor|background)/i.test(String(content || ''))) return
  const { dark, sheet } = ctx.colour
  const answered = []
  for (const box of ownBoxes(content, color)) {
    const around = box.parent === null ? { ...under, top: true } : answered[box.parent]
    const at = `.${h} ${box.sel}`
    const button = box.fill && box.hasLinks && !box.words
    // Inside a box that keeps its color, everything is as designed (below), and a button there says its fill again, as
    // one that keeps its color does (white as Apple Mail paints it). So does a white box: Apple Mail would darken it under
    // the words designed for it.
    if (around.kept) {
      answered.push({ kept: true })
      if (button || isWhite(box.fill)) sheet.add(at, 'background-color', painted(box.fill), { twin: false, last: true })
      continue
    }
    // A box that holds nothing but a link is a button, answered as a button is: it keeps its colour while it still stands out
    // from what's around it, else it takes the dark-mode button colours.
    if (button) {
      const to = darkButton(box.fill, [...box.links.values()].map(hexOf).find(Boolean) || hexOf(box.ink), around.dark, dark)
      if (to?.background) {
        answered.push({ kept: true })
        sheet.add(at, 'background-color', painted(to.background), { twin: false })
        sheet.add([at, `${at} *`, `${at} a[href]`, `${at} a[href] *`], 'color', to.color, { twin: false })
        continue
      }
      // It keeps its fill: said again, so Apple Mail paints a white one (darkByColour.js painted). Its label is answered
      // below with the box's other words, or is Button text's dark color when the design system set one.
      sheet.add(at, 'background-color', painted(box.fill), { twin: false, last: true })
      if (to?.color) {
        answered.push({ kept: true })
        sheet.add([at, `${at} *`, `${at} a[href]`, `${at} a[href] *`], 'color', to.color, { twin: false })
        continue
      }
    }
    // One that holds only pictures is their light ground, as the tile a picture gets on a background that went dark: it stays.
    const card = box.fill && (box.words || (!box.hasLinks && !box.pictures))
    const own = card ? ownGround(box.fill, { ...ctx, groundDark: around.dark, groundLight: around.light, nested: around.nested }) : null
    if (!own?.set) {
      // A saturated or dark box, a picture, a box of pictures or a button that still stands out keeps its colour, and so do
      // its words, links and any box in it: they read as they do in light mode. Each word the text block's rules changed is
      // its own colour again (every one, for a box inside another box). A white box of pictures says its white again, as
      // Apple Mail paints it: left to its inline white, Apple Mail darkens it behind them (a button said its fill above).
      answered.push({ kept: true })
      if (!button && isWhite(box.fill)) sheet.add(at, 'background-color', box.fill, { twin: false, last: true })
      const top = !!around.top, same = (a, b) => String(a ?? '').toLowerCase() === String(b ?? '').toLowerCase()
      const given = value => /^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i.test(String(value).trim()) ? darkInk(value, under.dark, dark) || value : ink || value
      const words = writable(box.ink)
      const again = !!words && box.words && !(top && (!ink || same(ink, words)))
      if (again) {
        sheet.add(at, 'color', words, { twin: false })
        sheet.add(`${at} *`, 'color', 'inherit', { twin: false })
      }
      for (const [sel, value] of box.inks) { const v = writable(value); if (v && (again || !top || !same(given(value), v))) sheet.add(`${at} ${sel}`, 'color', v, { twin: false }) }
      const link = darkInk(null, under.dark, dark, { link: true })
      for (const [sel, value] of box.links) { const v = writable(value); if (v && (!top || !same(link, v))) sheet.add([`${at} a${sel}`, `${at} a${sel} *`], 'color', v, { twin: false }) }
      continue
    }
    // A light box goes dark as a card does: the same surface as what it sits on when it's the same colour, else the module
    // colour (tinted with its own hue), a step lighter than a dark background under it.
    answered.push({ dark: own.set, light: box.fill, nested: true })
    sheet.add(at, 'background-color', own.set, { twin: false })
    // A picture in it keeps the box's light colour behind it (a photo hides it; a see-through logo stays readable on it).
    if (box.pictures) sheet.add(`${at} img`, 'background-color', box.fill, { twin: false })
    const light = hexOf(box.ink)
    const words = darkInk(light, own.set, dark) || light
    // On the same surface as the text block, with words the text block's rules already gave that colour: nothing more to say.
    if (around.top && own.set === under.dark && String(words).toLowerCase() === String(ink || light).toLowerCase()) continue
    sheet.add(at, 'color', words, { twin: false })
    sheet.add(`${at} *`, 'color', 'inherit', { twin: false })
    for (const [sel, value] of box.inks) { const hex = hexOf(value); if (hex) sheet.add(`${at} ${sel}`, 'color', darkInk(hex, own.set, dark) || hex, { twin: false }) }
    if (box.hasLinks) {
      sheet.add(`${at} a[href]`, 'color', darkInk(null, own.set, dark, { link: true }), { twin: false })
      sheet.add(`${at} a[href] *`, 'color', 'inherit', { twin: false })
    }
  }
}
/**
 * An mj-button's dark-mode rules (darkByColour.js buttonInDark), on the cell MJML paints and the link (or <p> without one)
 * it paints again. A fill that changes recolors all its words, as before. A fill it keeps is said again, in the shortest
 * selectors that name only this button's cell and link (the button's class holds just them: a few hundred bytes less
 * per button), with its label on the link only, so words in it with a color of their own keep theirs. A white fill is
 * written as Apple Mail paints it (painted).
 */
function buttonRules(h, a, ground, dark, sheet) {
  const to = buttonInDark(a['background-color'], a.color || '#ffffff', ground, dark, { border: outlineColor(a.border) })
  if (!to) return
  const cell = `.${h}>table>tbody>tr>td`
  if (to.kept) {
    sheet.add([`.${h} td`, `.${h} a`, `.${h} p`], 'background-color', painted(to.background), { last: true })
    sheet.add([`.${h} a`, `.${h} p`], 'color', to.color, { last: true })
    return
  }
  if (to.background) sheet.add([cell, `${cell}>a`, `${cell}>p`], 'background-color', painted(to.background))
  if (to.color) sheet.add([`${cell}>a`, `${cell}>p`, `${cell}>a *`, `${cell}>p *`], 'color', to.color)
  if (to.border) sheet.add(cell, 'border-color', to.border, { last: true })
}

/**
 * The boxes in a text block's own HTML (ownBoxes) where the block sits on a background that kept its color, so no other
 * rule touches them and its words are as designed. A button (a box that holds only a link) keeps its fill, said again
 * (white as painted), unless the design system set a dark Button or Button text color for it (darkButton), which it takes.
 * A white box says its white again, as Apple Mail paints it, so the words and pictures on it stay on white.
 * over: the block is over a picture, where nothing changes: only its white boxes are said again (white as painted).
 */
function keptBoxes(h, color, content, ctx, { over = false } = {}) {
  if (!/\b(?:bgcolor|background)/i.test(String(content || ''))) return
  const { dark, sheet } = ctx.colour
  for (const box of ownBoxes(content, color)) {
    if (!box.fill) continue
    const at = `.${h} ${box.sel}`
    if (over || !box.hasLinks || box.words) {
      if (isWhite(box.fill)) sheet.add(at, 'background-color', box.fill, { twin: false, last: true })
      continue
    }
    const to = dark.brand ? darkButton(box.fill, [...box.links.values()].map(hexOf).find(Boolean) || hexOf(box.ink), null, dark) : null
    sheet.add(at, 'background-color', painted(to?.background || box.fill), { twin: false, last: true })
    if (to?.color) sheet.add([at, `${at} *`, `${at} a[href]`, `${at} a[href] *`], 'color', to.color, { twin: false, last: true })
  }
}

/**
 * Over a picture nothing changes in dark mode, so a white that is part of the design there (a card's, a section's or a
 * block's own background, a white box in an HTML block) is said again, as Apple Mail paints it: left to its inline white,
 * Apple Mail darkens it under the words designed for it. The picture's own band color, which shows only where pictures
 * are off, is left as it is. No Outlook.com twin: Outlook darkens such a card and lightens its words together.
 */
function whiteOverPicture(h, t, a, content, ctx) {
  const say = (selectors, value) => { if (isWhite(value)) ctx.colour.sheet.add(selectors, 'background-color', value, { twin: false, last: true }) }
  if (t === 'mj-wrapper' || t === 'mj-section') {
    if (!a['background-url']) say([`.${h}`, `.${h}>table`, `.${h}>div>table`, `.${h}>div>div>table`], a['background-color'])
    return
  }
  // MJML paints a column's colour on its outer cell and its inner colour on the table inside it.
  if (t === 'mj-column') {
    say(`.${h}>table>tbody>tr>td`, a['background-color'])
    say(`.${h}>table>tbody>tr>td>table`, a['inner-background-color'])
    return
  }
  say(`.${h}`, a['container-background-color'])
  if (t === 'mj-text') keptBoxes(h, a.color || '#000000', content, ctx, { over: true })
}

/** Elements the house format writes as given (navbar links, accordion parts, social links, tables): their colours by a class of their own. */
function colourOther(node, ctx) {
  const a = node.attributes || {}
  const fill = a['background-color'] ?? a['container-background-color']
  if (a.color === undefined && fill === undefined && node.tagName !== 'mj-social') return node
  const own = ownGround(fill, ctx)
  const ink = own.ground ? darkInk(a.color ?? (node.tagName === 'mj-social' ? '#333333' : '#000000'), own.ground, ctx.colour.dark, { link: node.tagName === 'mj-navbar-link' }) : null
  if (!own.set && !ink) return node
  const h = ctx.hash()
  if (own.set) ctx.colour.sheet.add([`.${h}`, `.${h} td`], 'background-color', own.set)
  if (ink) ctx.colour.sheet.add([`.${h}`, `.${h} *`], 'color', ink)
  return { ...node, attributes: { ...a, 'css-class': [...classTokens(node), h].join(' ') } }
}

/**
 * The room round a logo on its dark-mode plate, inside the logo's own box (box-sizing: border-box), so the plate is the
 * logo's width in light mode and nothing beside it moves (the band is a few pixels taller): about a fourteenth of its
 * width at the sides, a twentieth above and below (at a set height, in its proportion, so the logo isn't squashed); a
 * round one (a small square) about a sixth all round. w, ht: the mj-image's width and height.
 */
export function logoPlatePad(w, ht) {
  if (!w) return '6px 10px'
  if (ht && w === ht && w <= 64) return `${Math.max(4, Math.round(w * 0.15))}px`
  const x = Math.max(8, Math.round(w * 0.07))
  const y = ht ? Math.max(2, Math.round((x * ht) / w)) : Math.max(6, Math.round(w * 0.05))
  return `${y}px ${x}px`
}

/**
 * An imported icon whose own artwork is dark on nothing (darkByColour.js DARK_GLYPH, marked when its pixels are read at
 * import) would be lost on a background that went dark: it gets that background's light colour behind it, as any picture
 * there has, round like any small square picture's. Every other social icon is as it was: one with a colour of its own
 * keeps it, MJML's own icon for a network keeps its tile, and a brand's own glyphs are untouched.
 */
function iconTile(node, ctx) {
  const a = node.attributes || {}, row = ctx.social || {}
  const own = String(a['background-color'] ?? '').trim().toLowerCase()
  if (a.name !== DARK_GLYPH || !a.src || (own && own !== 'transparent' && own !== 'none') || !ctx.groundDark || !ctx.groundLight) return node
  const h = ctx.hash(), w = pxNum(a['icon-size'] ?? row['icon-size']), ht = pxNum(a['icon-height'] ?? row['icon-height']) || w
  ctx.colour.sheet.add(`.${h} img`, 'background-color', ctx.groundLight)
  if (!pxNum(a['border-radius'] ?? row['border-radius'])) ctx.colour.sheet.add(`.${h} img`, 'border-radius', w === ht && (w || 0) <= 64 ? '50%' : '8px')
  return { ...node, attributes: { ...a, 'css-class': [...classTokens(node), h].join(' ') } }
}

/** The page in dark mode: the Page background when the email's page is light, else null (a dark or coloured page stays).
 * A color the design system set for its page background (darkColors.js, brand) is used as set. */
const pageDarkOf = (settings, brand = null) => (brand && hex6(settings.pageColor) && brand.ground(hex6(settings.pageColor), 'page')) || (isLightGround(settings.pageColor) ? settings.dark.page : null)

function normaliseNode(node, ctx) {
  const t = node.tagName
  const cm = ctx.colour && !ctx.picture ? ctx.colour : null
  if (!ORDER[t] && t !== 'mj-group') {
    // An accordion's words go white and its links take the link colour in dark mode like any others, unless what's behind them stays light.
    if ((t === 'mj-accordion-title' || t === 'mj-accordion-text') && node.content !== undefined) {
      const words = ctx.onLight || ctx.onImage ? node.content : houseText(node.content, ctx.linkColor || node.attributes.color)
      // MJML has no alignment for these, and they'd take the alignment of the column's first block.
      return { ...(cm ? colourOther(node, ctx) : node), content: `<div style="text-align:${ctx.rtl ? 'right' : 'left'};">${words}</div>`, children: [] }
    }
    // A social link's own colour is its icon's tile, a picture: only the row's words are answered (on mj-social).
    if (cm && t !== 'mj-raw' && t !== 'mj-social-element') node = colourOther(node, ctx)
    // But an imported icon that is dark on nothing sits on a light tile, as a picture there does (iconTile).
    if (cm && t === 'mj-social-element') node = iconTile(node, ctx)
    // A navbar's links take the link colour in dark mode as any other links, under the same condition.
    if (t === 'mj-navbar-link' && !ctx.onLight && !ctx.onImage) {
      return { ...node, attributes: { ...node.attributes, 'css-class': [...classTokens(node).filter(x => x !== 'link'), 'link'].join(' ') }, children: [] }
    }
    // mj-raw, mj-social, mj-hero, mj-table, mj-carousel…: written as given
    // Nothing over a picture (a hero's) changes.
    const inside = ctx.colour && t === 'mj-hero' && node.attributes['background-url'] ? { ...ctx, picture: true } : ctx.colour && t === 'mj-social' ? { ...ctx, social: node.attributes } : ctx
    return { ...node, children: node.children.map((c) => normaliseNode(c, inside)) }
  }
  const house = isHouse(node)
  const tokens = classTokens(node)
  const keepHash = HASH_RE.test(tokens[0] || '') ? tokens[0] : null
  if (keepHash) ctx.hash.reserve(keepHash)

  if (t === 'mj-group') {
    const houseGroup = tokens.includes('mj-g')
    const attrs = houseGroup
      ? { ...node.attributes }
      : ordered('mj-group', {
          'css-class': ['mj-g', ...tokens.filter((x) => x !== 'mj-g' && !HASH_RE.test(x))].join(' '),
          'vertical-align': node.attributes['vertical-align'] || 'top',
          width: node.attributes.width || '100%',
          'background-color': node.attributes['background-color'],
          // A right-to-left email's group keeps the direction it was rendered with (rightToLeft.js), as its rows do.
          direction: ctx.rtl ? node.attributes.direction : undefined,
        })
    let groupCtx = ctx
    if (cm) {
      const own = ownGround(attrs['background-color'], ctx)
      if (own.set) { const g = ctx.hash(); attrs['css-class'] = `${attrs['css-class'] || 'mj-g'} ${g}`; cm.sheet.add(`.${g}`, 'background-color', own.set) }
      if (own.has) groupCtx = { ...ctx, groundDark: own.ground, groundLight: own.light, nested: true }
    }
    const children = node.children.map((c) => normaliseNode(c, { ...groupCtx, inGroup: true, siblings: node.children.length }))
    return { tagName: t, attributes: attrs, children }
  }

  const h = keepHash || ctx.hash()
  const a = house ? { ...node.attributes } : resolved(node, ctx.defs)

  if (!house) {
    // Paddings: "padding=0px" plus all four sides
    const box = expandBox(a.padding)
    for (const side of Object.keys(box)) a[side] = node.attributes[side] !== undefined ? toPx(node.attributes[side]) : box[side]
    a.padding = '0px'
    if (t === 'mj-spacer') delete a.padding
    for (const [k, v] of Object.entries(ALWAYS[t] || {})) if (a[k] === undefined || a[k] === '') a[k] = v
    if (a['font-weight'] && WEIGHTS[a['font-weight']]) a['font-weight'] = WEIGHTS[a['font-weight']]
    if (t === 'mj-button') {
      a['inner-padding'] = Object.values(expandBox(a['inner-padding'] || '10px 25px')).join(' ').replace(/^(\S+) (\S+) (\S+) (\S+)$/, '$1 $2 $3 $4')
      const box2 = expandBox(a['inner-padding'])
      a['inner-padding'] = `${box2['padding-top']} ${box2['padding-right']} ${box2['padding-bottom']} ${box2['padding-left']}`
      if (a.border === 'none') a.border = '0px'
      a['border-radius'] = toPx(a['border-radius'])
    }
    if (t === 'mj-image') a['border-radius'] = toPx(a['border-radius'] || '0px')
    if (t === 'mj-text') {
      // A text whose spans carry their own decoration doesn't set one on the tag (plugin: mixed)
      if (/text-decoration\s*:/.test(node.content || '') && node.attributes['text-decoration'] === undefined) delete a['text-decoration']
      if (/^\d+(\.\d+)?$/.test(String(a['letter-spacing']))) a['letter-spacing'] = toPx(a['letter-spacing'])
      if (a['letter-spacing'] === 'none') a['letter-spacing'] = '0px'
    }
  }

  // A fixed width that is the least a button is (BUTTON_MIN): MJML gets no width, so a longer label widens the button
  // instead of wrapping onto a second line, and the label is at least the width's room inside its padding and border.
  // That is a rule MJML writes onto the label itself (block 5 is inlined), so it holds where an inbox or platform drops
  // the style sheet. Outlook for Windows reads no min-width: there the button fits its label.
  if (t === 'mj-button' && !house && tokens.includes(BUTTON_MIN) && pxNum(a.width) > 0 && !String(a.width).trim().endsWith('%')) {
    const box = expandBox(a['inner-padding'] || '10px 25px')
    const border = 2 * (Number(/^\s*(\d+(?:\.\d+)?)px\b/.exec(String(a.border || ''))?.[1]) || 0)
    const least = Math.round(pxNum(a.width) - (pxNum(box['padding-left']) || 0) - (pxNum(box['padding-right']) || 0) - border)
    if (least > 0) {
      ctx.inlineRules.push(`.text-btn-${h}{display:inline-block;min-width:${least}px;}`)
      if (pxNum(a.width) > BUTTON_MIN_PHONE) ctx.extraMobile.push(`.text-btn-${h}{min-width:0px !important;}`)
    }
    delete a.width
  }

  // Width bookkeeping for the image rule and column percentages
  let inner = ctx.width
  const sideL = pxNum(a['padding-left']) || 0
  const sideR = pxNum(a['padding-right']) || 0
  if (t === 'mj-wrapper' || t === 'mj-section') inner = ctx.width - sideL - sideR
  if (t === 'mj-column') {
    let w = a.width
    if (w === undefined || w === '') {
      const pct = Math.round((100 / (ctx.siblings || 1)) * 10000) / 10000
      w = `${pct}%`
    }
    a.width = w
    const colPx = String(w).endsWith('%') ? (parseFloat(w) / 100) * ctx.width : pxNum(w) || ctx.width
    inner = colPx - sideL - sideR
  }

  // Classes: hash, roles, then any tokens we keep (visibility, shared, custom)
  let roles = [...(BASE_ROLES[t] || [])]
  if (t === 'mj-column') roles.push(ctx.inGroup ? 'gc' : tokens.includes('sc') ? 'sc' : 'nc')
  if (t === 'mj-text' && tokens.includes('link')) roles = ['link', 'mj-t']
  if (t === 'mj-image' && !tokens.includes('if')) {
    const w = pxNum(a.width)
    const full = w == null || w >= Math.floor(inner * 100) / 100 - 0.01
    if (!house) {
      if (w == null) a.width = `${Math.round(inner)}px`
      if (full) a['fluid-on-mobile'] = 'true'
      else delete a['fluid-on-mobile']
    }
    roles.push(full ? 'nf' : 'lf')
  }
  if (t === 'mj-button' && String(a.width || '') === '100%' && !house) roles.push('mj-b-full')
  const extra = tokens.filter((x) => x !== keepHash && !ROLE_TOKENS.has(x) && !roles.includes(x))
  if (tokens.includes('eds-gutter') && ctx.gutterMobile != null) {
    ctx.extraMobile.push(`${rowCell(h, pictureRow(t, a))}{padding-left:${ctx.gutterMobile}px !important;padding-right:${ctx.gutterMobile}px !important;}`)
  }
  if (!house) a['css-class'] = [h, ...roles, ...extra].join(' ')

  // An icon list's light cards go dark with the email. Not on a column that stays light itself: that would be light words on a light colour.
  if (!ctx.colour && t === 'mj-text' && !house && !ctx.onLight && /class="lc"/.test(node.content || '')) ctx.listCards.push(h)

  // A card with a light colour of its own stays light in dark mode, and so its words have to stay dark. The dark rules turn every text
  // white, and nothing darkens a column's inner colour: left alone, white words on a cream card. Only an email with such a card gets this.
  // So do words on a background image: the image doesn't change in dark mode, so what was readable on it stays as designed.
  if (!ctx.colour && t === 'mj-text' && ((!house && ctx.onLight) || ctx.onImage)) {
    const color = a.color || '#000000'
    ctx.extraDark.push(`.mj-w .${h},.mj-w .${h}>div,.mj-w .${h} .text{color:${color} !important;}.mj-w .${h} .link{color:${color} !important;}`)
  }

  // Content
  let content = node.content
  if (t === 'mj-text' && !house) content = houseText(content, ctx.linkColor || a.color)
  if (t === 'mj-button' && content !== undefined) content = houseButtonLabel(content, h)

  // Column rules (block 5): radius + text alignment
  if (t === 'mj-column') {
    if (!ctx.colRules.has(h)) {
      const firstAlign = node.children.map((c) => c.attributes?.align ?? resolved(c, ctx.defs).align).find(Boolean) || 'left'
      ctx.colRules.set(h, `.${h}{border-radius:${toPx(a['border-radius'] || '0px')};}.${h}>table>tbody>tr>td{text-align:${firstAlign} !important;}`)
    }
  }
  if (!house) for (const k of Object.keys(a)) {
    // Canonical editor rows and reconstructed image/copy pairs use reversed DOM order for mobile and RTL section
    // flow to preserve desktop column order. Other component output is unchanged.
    if (k === 'direction' && t === 'mj-section' && (tokens.includes('eds-layout-reverse') || tokens.includes('figma-mobile-reverse')) && a[k] === 'rtl') continue
    // A right-to-left email's rows and columns keep the directions it was rendered with (rightToLeft.js rightToLeftBody).
    if (k === 'direction' && ctx.rtl) continue
    if (DROP.has(k) || DROP.has(`${k}@${t}`)) delete a[k]
  }
  if (!house && t === 'mj-column' && a['border-radius'] === '0px') delete a['border-radius']

  // Dark mode by colour: this element's own background, then what sits on it.
  let groundDark = ctx.groundDark, groundLight = ctx.groundLight, nested = ctx.nested
  const picture = ctx.picture || (!!ctx.colour && (t === 'mj-wrapper' || t === 'mj-section') && !!a['background-url'])
  if (cm && !picture) {
    const { dark, sheet } = cm
    if (t === 'mj-wrapper' || t === 'mj-section') {
      const own = ownGround(a['background-color'], ctx)
      if (own.set) sheet.add([`.${h}`, `.${h}>table`, `.${h}>div>table`, `.${h}>div>div>table`], 'background-color', own.set)
      if (own.has) { groundDark = own.ground; groundLight = own.light; nested = true }
    } else if (t === 'mj-column') {
      // MJML paints a column's colour on its outer cell and its inner colour on the table inside it.
      const own = ownGround(a['background-color'], ctx)
      if (own.set) sheet.add(`.${h}>table>tbody>tr>td`, 'background-color', own.set)
      if (own.has) { groundDark = own.ground; groundLight = own.light; nested = true }
      const inner = ownGround(a['inner-background-color'], { ...ctx, groundDark, groundLight, nested })
      if (inner.set) sheet.add(`.${h}>table>tbody>tr>td>table`, 'background-color', inner.set)
      if (inner.has) { groundDark = inner.ground; groundLight = inner.light; nested = true }
    } else {
      const own = ownGround(a['container-background-color'], ctx)
      if (own.set) sheet.add(`.${h}`, 'background-color', own.set)
      const ground = own.has ? own.ground : ctx.groundDark
      if (ground && t === 'mj-text') colourWords(h, a.color || '#000000', content, ground, ctx, own.has ? { light: own.light, nested: true } : {})
      // A picture on a background that went dark keeps that background's light colour behind it, as a tile with soft
      // corners: a photo covers it, a see-through icon or logo stays readable on it. No padding, nothing moves. A header
      // logo with a plate drawn into it (logoPlate.js, eds-plated) has its own. A header's logo an import marked (eds-logo,
      // logoPlate.js markLogo) gets, on a light band, a plate with room round its letters: a tile cut flush to them read
      // as a sticker. One saved before the mark keeps its tile, so emails already made export as they did.
      // The design system's logo, where it has a dark mode logo (darkLogoSwap.js): dark mode shows that one instead, so
      // this logo gets no tile or plate of its own (they'd sit behind the dark mode logo).
      if (ground && t === 'mj-image' && tokens.includes(SWAP)) {
        for (const [selector, property, value] of swapRules(h)) sheet.add(selector, property, value)
        a['css-class'] = `${a['css-class'] || h} ${SWAPPED}`
      } else if (ground && t === 'mj-image' && !tokens.includes('eds-plated')) {
        const light = own.has ? own.light : ctx.groundLight
        if (light) {
          const w = pxNum(a.width), ht = pxNum(a.height), round = w && ht && w === ht && w <= 64
          sheet.add(`.${h} img`, 'background-color', light)
          const plate = tokens.includes('eds-logo') && isLightGround(light) ? logoPlatePad(w, ht) : null
          if (plate) {
            sheet.add(`.${h} img`, 'padding', plate)
            sheet.add(`.${h} img`, 'box-sizing', 'border-box')
          }
          if (!pxNum(a['border-radius'])) sheet.add(`.${h} img`, 'border-radius', round ? '50%' : plate ? '12px' : '8px')
        }
      }
      if (ground && t === 'mj-divider') sheet.add(`.${h}>p`, 'border-color', darkLine(a['border-color'] || '#000000', ground, dark))
      // A button with no words yet is the editor's hidden placeholder (shared/edsOptionalParts.mjs): no rules for it.
      if (t === 'mj-button' && !tokens.includes(EMPTY_PART)) buttonRules(h, a, ground, dark, sheet)
      // An HTML block on a background that kept its color: its words are as designed, its buttons keep theirs, and its
      // white boxes their white.
      if (!ground && t === 'mj-text') keptBoxes(h, a.color || '#000000', content, ctx)
    }
  } else if (ctx.colour && picture && !(t === 'mj-button' && tokens.includes(EMPTY_PART))) {
    // Nothing over a picture changes: a button there keeps its colors by saying them again (buttonRules), and a white that
    // is part of the design there keeps its white (whiteOverPicture).
    if (t === 'mj-button') buttonRules(h, a, null, { ...ctx.colour.dark, brand: null }, ctx.colour.sheet)
    whiteOverPicture(h, t, a, content, ctx)
  }

  // Only its inner colour: the dark rules clear a column's background-color, so its words have to go light with everything else's.
  const onLight = ctx.onLight || (t === 'mj-column' && !house && isLightColour(a['inner-background-color']))
  const hasImage = (t === 'mj-wrapper' || t === 'mj-section') && !!a['background-url'] && tokens.includes('eds-bgi')
  if (house && tokens.includes('eds-bgi')) a['css-class'] = tokens.filter((x) => x !== 'eds-bgi').join(' ')
  // Where images don't load, its words sit on its own fallback colour, in dark mode too.
  if (ctx.colour) { /* answered above, colour by colour */ }
  else if (hasImage && /^#[0-9a-f]{3,8}$/i.test(a['background-color'] || '')) ctx.extraDark.push(`.${h},.${h}>table,.${h}>div>table,.${h}>div>div>table{background-color:${a['background-color']} !important;}`)
  // A transparent row (layoutStyle.js) has no colour of its own. The dark rules paint every row the dark container colour;
  // this one stays see-through, so the email's content area (dark container colour too) shows through it.
  else if (t === 'mj-wrapper' && tokens.includes('eds-clear') && !a['background-color']) ctx.extraDark.push(`.${h},.${h}>table,.${h}>div>table,.${h}>div>div>table{background-color:transparent !important;}`)
  const childCtx = { ...ctx, groundDark, groundLight, nested, picture, onLight: ctx.colour ? false : onLight, onImage: ctx.colour ? false : ctx.onImage || hasImage, width: inner, inGroup: t === 'mj-column' ? false : ctx.inGroup, siblings: node.children.filter((c) => c.tagName === 'mj-column').length || 1 }
  const children = node.children.map((c) => normaliseNode(c, childCtx))
  const out = { tagName: t, attributes: house ? a : ordered(t, a, authored(node, ctx.defs)) }
  if (content !== undefined) out.content = content
  out.children = content !== undefined ? [] : children
  return out
}

function ordered(tag, attrs, explicit = null) {
  const order = ORDER[tag] || []
  const out = {}
  for (const k of order) if (attrs[k] !== undefined && attrs[k] !== null) out[k] = attrs[k]
  // Anything else the author set goes just before css-class (never expected from the plugin);
  // MJML's own defaults for attributes outside ORDER are left to MJML
  const rest = Object.keys(attrs).filter((k) => !(k in out) && (!explicit || explicit.has(k)) && attrs[k] !== undefined)
  if (!rest.length) return out
  const final = {}
  for (const [k, v] of Object.entries(out)) {
    if (k === 'css-class') for (const r of rest) final[r] = attrs[r]
    final[k] = v
  }
  if (!('css-class' in out)) for (const r of rest) final[r] = attrs[r]
  return final
}

/** Text content as <span class="text"> runs, links as <a class="link" …>. */
export function houseText(html, color) {
  let s = String(html ?? '').trim()
  if (!s) return '<span style="" class="text"></span>'
  s = s.replace(/<br\s*\/?>/gi, '<br/>')
  s = s.replace(/<a\b([^>]*)>/gi, (m, attrs) => {
    if (/class\s*=\s*"[^"]*\blink\b/.test(attrs)) return m
    const href = /href\s*=\s*"([^"]*)"/i.exec(attrs)?.[1] ?? ''
    const style = /style\s*=\s*"([^"]*)"/i.exec(attrs)?.[1] ?? ''
    const linkColor = /color\s*:\s*([^;]+)/i.exec(style)?.[1]?.trim() || color || '#000000'
    const deco = /text-decoration\s*:\s*([^;]+)/i.exec(style)?.[1]?.trim() || 'underline'
    // Any other declarations on the link (white-space, font-weight…) are kept after the two the plugin writes
    const rest = style
      .split(';')
      .map((d) => d.trim())
      .filter((d) => d && !/^(color|text-decoration)\s*:/i.test(d))
      .map((d) => `;${d}`)
      .join('')
    return `<a class="link" style="color:${linkColor};text-decoration: ${deco}${rest}" target="_blank" href="${href}">`
  })
  if (/^<span\b[^>]*class="text"/.test(s)) return s
  return `<span style="" class="text">${s}</span>`
}

function houseButtonLabel(label, h) {
  const s = String(label ?? '').trim()
  if (/^<span class="text-btn-[^"]*">[\s\S]*<\/span>$/.test(s)) return s.replace(/class="text-btn-[^"]*"/, `class="text-btn-${h}"`)
  return `<span class="text-btn-${h}">${s}</span>`
}

// ── The head ─────────────────────────────────────────────────────────────────

/**
 * settings: { preheader, pageColor, breakpoint, bodyMobilePadding, dark: {…6}, fonts: [{name, href}],
 *             columnRules: [string], extraInline: [string], extraMobile: [string], extraDark: [string] }
 */
export function buildHead(settings) {
  const s = { ...defaultSettings(), ...settings, dark: { ...DEFAULT_DARK, ...(settings.dark || {}) } }
  const bp = s.breakpoint
  const named = [
    ['scheme', `<mj-raw>${COLOR_SCHEME_RAW}</mj-raw>`],
    ['bbg', `<mj-style inline="inline">.dhi { display: none !important; } .bBg { background-color: ${s.pageColor} !important }</mj-style>`],
    ...(s.title ? [['title', `<mj-title>${s.title}</mj-title>`]] : []),
    ['preview', `<mj-preview>${s.preheader || ''}</mj-preview>`],
    ['global', `<mj-style inline="inline">${GLOBAL_CSS}</mj-style>`],
    ['outline', `<mj-raw>${OUTLINE_RAW}</mj-raw>`],
    ['columns', `<mj-style inline="inline">${[...s.columnRules, ...s.extraInline].join('')} </mj-style>`],
    ['desktop', `<mj-raw><style type="text/css">@media only screen and (min-width: ${bp}px){.b{width:auto;}${s.extraDesktop.join('')}}</style></mj-raw>`],
    ['mobile', `<mj-raw><style type="text/css">@media only screen and (max-width: ${bp - 1}px){${MOBILE_LEAD}${s.mobileBefore.join('')}div.b{padding:${s.bodyMobilePadding} !important;}${s.extraMobile.join('')}}</style></mj-raw>`],
    ['root', `<mj-raw>${ROOT_RAW}</mj-raw>`],
    // Builder's emails: dark mode colour by colour (darkByColour.js), with its Outlook.com twins. Else the plugin's fixed rules.
    ['dark', `<mj-raw><style type="text/css">@media (prefers-color-scheme: dark){${s.darkStyle === 'colour' ? colourLead(s.darkPage || s.dark.page) : darkRules(s.dark)}${s.extraDark.join('')}}</style></mj-raw>`],
    ...(s.darkStyle === 'colour' && s.outlookDark?.length ? [['outlookDark', `<mj-raw><style type="text/css">${s.outlookDark.join('')}</style></mj-raw>`]] : []),
  ]
  // Blocks the plugin adds for particular layouts (equal-height groups etc.) sit after the block they followed
  const blocks = []
  for (const [name, html] of named) {
    blocks.push(html)
    for (const b of s.extraBlocks) if (b.after === name) blocks.push(b.raw)
  }
  blocks.push(...s.fonts.map((f) => `<mj-font name="${escAttr(f.name)}" href="${escAttr(f.href)}"></mj-font>`))
  for (const b of s.extraBlocks) if (b.after === 'fonts') blocks.push(b.raw)
  return `<mj-head>${blocks.join('\n')}</mj-head>`
}

function defaultSettings() {
  return {
    preheader: '',
    pageColor: '#ffffff',
    width: 640,
    breakpoint: 640,
    bodyMobilePadding: '0px 0px 0px 0px',
    dark: DEFAULT_DARK,
    fonts: [],
    columnRules: [],
    extraInline: [],
    extraDesktop: [],
    mobileBefore: [],
    extraMobile: [],
    extraDark: [],
    extraBlocks: [],
  }
}

// ── Model in, MJML out ───────────────────────────────────────────────────────

/** model: { settings, body: [house-format module nodes] } → MJML string */
export function generateHouse(model) {
  const s = { ...defaultSettings(), ...model.settings }
  const body = `<mj-body width="${s.width}px" css-class="b bBg" background-color="${s.pageColor}">${model.body.map(serialize).join('\n')}</mj-body>`
  const root = `<mjml${s.lang ? ` lang="${escAttr(s.lang)}"` : ''}${s.dir ? ` dir="${escAttr(s.dir)}"` : ''}>`
  return `${root}${buildHead(s)}\n${body}</mjml>`
}

/**
 * Any MJML → house format.
 * opts: { pageColor, dark, breakpoint, width, fonts, preheader, gutterMobile, linkColor, seed, hasher, darkByColour }
 * darkByColour: the email's dark mode is worked out from its own colours and opts.dark (darkByColour.js), not the fixed rules.
 * Values found in the source (mj-preview, mj-font, mj-body width/background) are used when opts don't set them.
 */
export function toHouseFormat(mjml, opts = {}) {
  const tree = parse(mjml)
  const head = tree.children.find((c) => c.tagName === 'mj-head')
  const body = tree.children.find((c) => c.tagName === 'mj-body') || { attributes: {}, children: [] }
  const defs = readAttributeDefaults(head)
  const fromHead = readHouseHead(head)
  const width = opts.width || pxNum(body.attributes.width) || 600
  const settings = {
    ...defaultSettings(),
    ...fromHead,
    width,
    breakpoint: opts.breakpoint || fromHead.breakpoint || width,
    pageColor: opts.pageColor || fromHead.pageColor || body.attributes['background-color'] || '#ffffff',
    preheader: opts.preheader ?? fromHead.preheader ?? '',
    dark: { ...DEFAULT_DARK, ...(fromHead.dark || {}), ...(opts.dark || {}) },
    fonts: opts.fonts || fromHead.fonts || [],
    // What the email already says, unless it's told otherwise: converting house format twice changes nothing.
    lang: opts.lang || tree.attributes?.lang || '',
    title: opts.title || '',
    dir: opts.dir || tree.attributes?.dir || '',
  }
  // darkBrand: the design system's own dark colors (darkColors.js darkBrand), read by darkByColour.js as dark.brand.
  const colour = opts.darkByColour ? { dark: opts.darkBrand ? { ...settings.dark, brand: opts.darkBrand } : settings.dark, page: settings.pageColor, sheet: darkSheet() } : null
  if (colour) {
    // The rules are worked out again from the email as it is now: any read from its head are replaced.
    settings.darkStyle = 'colour'
    settings.extraDark = []
    // A white page in dark mode (a color the design system set) is written as Apple Mail paints white, as every rule's is.
    settings.darkPage = painted(pageDarkOf(settings, opts.darkBrand) || (hex6(settings.pageColor) ? settings.pageColor : settings.dark.page))
    colour.sheet.outlook.push(`[data-ogsb] .b{background-color:${settings.darkPage} !important;}`)
  }
  const pageDark = colour ? pageDarkOf(settings, opts.darkBrand) : null
  const ctx = {
    defs,
    colour,
    groundDark: pageDark,
    groundLight: hex6(settings.pageColor),
    nested: false,
    picture: false,
    hash: opts.hasher || makeHasher(opts.seed ?? null),
    width,
    inGroup: false,
    colRules: new Map(Object.entries(fromHead.columnRuleMap || {})),
    extraMobile: [],
    inlineRules: [],
    extraDark: [],
    listCards: [],
    onLight: false,
    onImage: false,
    gutterMobile: opts.gutterMobile ?? null,
    linkColor: opts.linkColor || null,
    rtl: settings.dir === 'rtl',
  }
  // Every top-level module becomes an mj-wrapper
  const modules = body.children.map((m) => (m.tagName === 'mj-section' && !isHouse(m) ? wrapSection(m) : m))
  // The email's content area (render.js) is the background of the rows between its opening and closing tags.
  let area = null
  const out = modules.map((m) => {
    if (colour && m.tagName === 'mj-raw') {
      const opened = /class="eds-content" style="background-color:([^;"]+)/.exec(m.content || '')
      if (opened) {
        const set = darkGround(opened[1], colour.dark, { page: colour.page, under: pageDark })
        if (set) colour.sheet.add('.eds-content', 'background-color', set)
        area = { groundDark: set, groundLight: hex6(opened[1]), nested: true }
      } else if (/^<\/div>/.test(m.content || '')) area = null
    }
    return normaliseNode(m, area ? { ...ctx, ...area } : ctx)
  })
  // In the fixed rules it takes the dark container colour, as every row does.
  if (!colour && out.some((m) => m.tagName === 'mj-raw' && /class="eds-content"/.test(m.content || ''))) ctx.extraDark.push(`.eds-content{background-color:${settings.dark.container} !important;}`)

  // Column rules in document order; any rule the source had for other elements is kept after them
  const colRules = []
  const seen = new Set()
  const walkCols = (n) => {
    const h = classTokens({ attributes: n.attributes || {} })[0]
    const take = () => {
      if (h && ctx.colRules.has(h) && !seen.has(h)) {
        colRules.push(ctx.colRules.get(h))
        seen.add(h)
      }
    }
    // The plugin writes a column's rule before its contents and a group's rule after its columns
    if (n.tagName !== 'mj-group') take()
    ;(n.children || []).forEach(walkCols)
    if (n.tagName === 'mj-group') take()
  }
  out.forEach(walkCols)
  for (const [h, rule] of ctx.colRules) if (!seen.has(h)) colRules.push(rule)
  settings.columnRules = colRules
  // Rules for elements other than columns (BUTTON_MIN), after the ones the source had: house format read again keeps them.
  if (ctx.inlineRules.length) settings.extraInline = [...(settings.extraInline || []), ...ctx.inlineRules]
  // A right-to-left email's lists are indented on the right: after the global rule (GLOBAL_CSS), which indents them on the left.
  if (ctx.rtl && !(settings.extraInline || []).join('').includes(RTL_LISTS)) settings.extraInline = [...(settings.extraInline || []), RTL_LISTS]
  settings.extraMobile = [...(fromHead.extraMobile || []), ...ctx.extraMobile, ...(opts.extraMobile || [])]
  const cards = ctx.listCards.map(h => `.mj-w .${h} .lc{background-color:transparent !important;}.mj-w .${h} .lc td,.mj-w .${h} .lc td *{color:${settings.dark.text} !important;}.mj-w .${h} .lc a{color:${settings.dark.link} !important;}`)
  if (ctx.extraDark.length || cards.length) settings.extraDark = [...(settings.extraDark || []), ...ctx.extraDark, ...cards]
  if (colour) { colour.sheet.done(); settings.extraDark = colour.sheet.media; settings.outlookDark = colour.sheet.outlook }
  return generateHouse({ settings, body: out })
}

/** A bare top-level section becomes wrapper > section: the wrapper takes its padding and background. */
function wrapSection(section) {
  const a = { ...section.attributes }
  const wrapper = { padding: a.padding, background: a['background-color'] }
  const wAttrs = {}
  for (const k of ['padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'background-color', 'background-url', 'background-position', 'background-size', 'background-repeat', 'full-width']) {
    if (a[k] !== undefined) {
      wAttrs[k] = a[k]
      delete a[k]
    }
  }
  if (wrapper.padding === undefined && Object.keys(wAttrs).every((k) => !k.startsWith('padding'))) wAttrs.padding = '20px 0' // MJML's section default
  a.padding = '0px'
  const tokens = String(a['css-class'] || '').split(/\s+/).filter(Boolean)
  // The editor extracts the annotated module as one subtree. Its boundary must
  // travel with the background/padding, or bare imported sections lose those
  // styles on the editing canvas while the full preview/export stays correct.
  const wrapperToken = token => token === 'eds-gutter' || token === 'eds-bgi' || token === 'eds-block' || token.startsWith('eds-block-')
  const outerTokens = tokens.filter(wrapperToken)
  if (outerTokens.length) {
    wAttrs['css-class'] = outerTokens.join(' ')
    a['css-class'] = tokens.filter(token => !wrapperToken(token)).join(' ') || undefined
  }
  return { tagName: 'mj-wrapper', attributes: wAttrs, children: [{ ...section, attributes: a }] }
}

// ── Reading a house-format head back ─────────────────────────────────────────

const MOBILE_LEAD = mobileRules('\u0000').split('div.b{padding:')[0]
const COLUMN_RULE = /\.([a-f][89ab][0-9a-f]-[0-9a-f]{2})\{[^}]*\}(?:\.\1>table>tbody>tr>td\{[^}]*\})?/g

function readHouseHead(head) {
  const out = {}
  if (!head) return out
  let last = null
  const seen = new Set()
  const extra = (n) => (out.extraBlocks ||= []).push({ after: last || 'start', raw: serialize(n) })
  for (const n of head.children || []) {
    const txt = String(n.content ?? '')
    const t = n.tagName
    let name = null
    if (t === 'mj-preview' && !seen.has('preview')) {
      name = 'preview'
      out.preheader = txt
    } else if (t === 'mj-font') {
      ;(out.fonts ||= []).push({ name: n.attributes.name, href: n.attributes.href })
      name = 'fonts'
    } else if (t === 'mj-style' && /^\.dhi \{ display: none !important; \} \.bBg \{ background-color: ([^ ]+) !important \}$/.test(txt) && !seen.has('bbg')) {
      name = 'bbg'
      out.pageColor = /background-color: ([^ ]+) !important/.exec(txt)[1]
    } else if (t === 'mj-style' && txt.trim() === GLOBAL_CSS.trim() && !seen.has('global')) name = 'global'
    else if (t === 'mj-raw' && txt.trim() === OUTLINE_RAW.trim() && !seen.has('outline')) name = 'outline'
    else if (t === 'mj-raw' && txt.trim() === ROOT_RAW.trim() && !seen.has('root')) name = 'root'
    else if (t === 'mj-raw' && txt.trim() === COLOR_SCHEME_RAW && !seen.has('scheme')) name = 'scheme'
    else if (t === 'mj-style' && seen.has('outline') && !seen.has('columns')) {
      // Block 5: per-column rules (radius, alignment, sometimes overflow or padding), then anything else
      name = 'columns'
      const body = txt.trim()
      const map = {}
      let used = 0
      for (const m of body.matchAll(COLUMN_RULE)) {
        if (m.index !== used) break
        map[m[1]] = m[0]
        used = m.index + m[0].length
      }
      out.columnRuleMap = map
      if (used < body.length) out.extraInline = [body.slice(used)]
    } else if (t === 'mj-raw') {
      const desk = /^<style type="text\/css">@media only screen and \(min-width: (\d+)px\)\{\.b\{width:auto;\}([\s\S]*)\}<\/style>$/.exec(txt)
      const mob = /^<style type="text\/css">@media only screen and \(max-width: (\d+)px\)\{([\s\S]*)\}<\/style>$/.exec(txt)
      const dark = /^<style type="text\/css">@media \(prefers-color-scheme: dark\)\{([\s\S]*)\}<\/style>$/.exec(txt)
      const twins = /^<style type="text\/css">(\[data-ogs[bc]\][\s\S]*)<\/style>$/.exec(txt)
      if (desk && !seen.has('desktop')) {
        name = 'desktop'
        out.breakpoint = parseInt(desk[1], 10)
        if (desk[2]) out.extraDesktop = [desk[2]]
      } else if (mob && !seen.has('mobile') && /div\.b\{padding:/.test(mob[2]) && mob[2].startsWith('.dh{display:block !important;}')) {
        name = 'mobile'
        // lead (fixed rules) + per-element overrides + body padding + more overrides
        const lead = MOBILE_LEAD
        const padM = /div\.b\{padding:([^}]*?) !important;\}/.exec(mob[2])
        if (!mob[2].startsWith(lead) || !padM) name = null
        else {
          out.bodyMobilePadding = padM[1]
          const before = mob[2].slice(lead.length, padM.index)
          const after = mob[2].slice(padM.index + padM[0].length)
          if (before) out.mobileBefore = [before]
          if (after) out.extraMobile = [after]
        }
      } else if (twins && seen.has('dark') && out.darkStyle === 'colour' && !seen.has('outlookDark')) {
        name = 'outlookDark'
        out.outlookDark = [twins[1]]
      } else if (dark && !seen.has('dark')) {
        const d = dark[1]
        const pick = (re) => re.exec(d)?.[1]
        const dk = {
          page: pick(/\.b\{background-color:([^ ]+) !important;\}/),
          container: pick(/\.mj-w \.f \.mj-b\{background-color:([^ ]+) !important;\}/),
          text: pick(/ \.dt \.mj-nav-li\{color:([^ ]+) !important;\}/),
          link: pick(/\.mj-w \.link>div\{color:([^ ]+) !important;\}/),
          buttonBg: pick(/\.mj-b>table>tbody>tr>td\{background-color:([^ ]+) !important;\}/),
          buttonText: pick(/\.mj-b>table>tbody>tr>td>a\{color:([^ ]+) !important;\}/),
        }
        for (const k of Object.keys(dk)) if (!dk[k]) delete dk[k]
        const fixed = darkRules({ ...DEFAULT_DARK, ...dk })
        const byColour = COLOUR_LEAD.exec(d)
        if (byColour) {
          name = 'dark'
          out.darkStyle = 'colour'
          out.darkPage = byColour[1]
          if (d.length > byColour[0].length) out.extraDark = [d.slice(byColour[0].length)]
        } else if (d.startsWith(fixed)) {
          name = 'dark'
          out.dark = dk
          let rest = d.slice(fixed.length)
          // An export from before the dark-mode fix still has the default button pair's rules: drop them.
          const legacy = isDefaultDarkButtonPair(dk.buttonBg, dk.buttonText) ? darkButtonRules({ ...DEFAULT_DARK, ...dk }) : ''
          if (legacy && rest.startsWith(legacy)) rest = rest.slice(legacy.length)
          if (rest) out.extraDark = [rest]
        }
      }
    }
    if (name) {
      seen.add(name)
      last = name
    } else extra(n)
  }
  // A head that isn't the plugin's (Builder's legacy shell, AI or hand-written MJML) contributes only its
  // preview text and fonts: its mj-attributes are resolved onto elements and its CSS is replaced by ours
  out.isHouse = seen.has('global') && seen.has('desktop') && seen.has('mobile')
  if (!out.isHouse) delete out.extraBlocks
  return out
}

/** House-format MJML → model (settings + module nodes). generateHouse(readHouse(x)) === x for plugin exports. */
export function readHouse(mjml) {
  const tree = parse(mjml)
  const head = tree.children.find((c) => c.tagName === 'mj-head')
  const body = tree.children.find((c) => c.tagName === 'mj-body')
  const h = readHouseHead(head)
  const settings = {
    ...defaultSettings(),
    ...h,
    width: pxNum(body.attributes.width) || 640,
    pageColor: h.pageColor || body.attributes['background-color'] || '#ffffff',
    breakpoint: h.breakpoint || pxNum(body.attributes.width) || 640,
    columnRules: Object.values(h.columnRuleMap || {}),
    lang: tree.attributes?.lang || '',
    dir: tree.attributes?.dir || '',
  }
  delete settings.columnRuleMap
  delete settings.isHouse
  return { settings, body: body.children }
}

// ── Checks (spec section "Checks a generator must pass") ─────────────────────

/** Tag tree with attributes in order and content, hashes normalised, for a structural comparison. */
export function treeSignature(mjml) {
  const tree = parse(mjml)
  const lines = []
  const walk = (n, depth) => {
    lines.push(`${'  '.repeat(depth)}<${n.tagName}${Object.entries(n.attributes).map(([k, v]) => ` ${k}="${v}"`).join('')}>${n.content !== undefined ? String(n.content).replace(/\s+/g, ' ').trim() : ''}`)
    n.children.forEach((c) => walk(c, depth + 1))
  }
  tree.children.forEach((c) => walk(c, 0))
  return normaliseHashes(lines.join('\n'))
}

/** List every element missing its hash or roles, or carrying mj-class / mj-attributes. */
export function houseProblems(mjml) {
  const tree = parse(mjml)
  const problems = []
  const head = tree.children.find((c) => c.tagName === 'mj-head')
  if (head?.children.some((c) => c.tagName === 'mj-attributes')) problems.push('head has mj-attributes')
  const walk = (n) => {
    if (n.attributes['mj-class']) problems.push(`${n.tagName} uses mj-class`)
    if (BASE_ROLES[n.tagName] && !isHouse(n)) problems.push(`${n.tagName} missing hash or roles: "${n.attributes['css-class'] || ''}"`)
    if (n.tagName === 'mj-text' && !/^<span\b[^>]*class="text"/.test(String(n.content || '').trim())) problems.push('mj-text content not in span.text')
    if (n.tagName === 'mj-button' && !/^<span class="text-btn-/.test(String(n.content || '').trim())) problems.push('mj-button label not in span.text-btn')
    n.children.forEach(walk)
  }
  const body = tree.children.find((c) => c.tagName === 'mj-body')
  if (body) body.children.forEach(walk)
  if (body && body.children.some((c) => c.tagName !== 'mj-wrapper' && c.tagName !== 'mj-raw')) problems.push('top-level element that is not an mj-wrapper')
  return problems
}
