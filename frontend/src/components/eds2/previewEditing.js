import { layoutTextCSS } from './editor/layoutContent.js'
import { resolveColour } from '../../../../shared/edsDynamicBranding.mjs'
import { buttonPart } from './editor/canvasSelection.js'
import { hasDesignSlot, sampleHtml } from '../../../../shared/edsDesignSlots.mjs'
import { isSafeLink, linkParts, linkProblem } from '../../../../shared/edsLinkTags.mjs'

// Toolbar glyphs (lucide outlines), inlined because the toolbar lives in the canvas iframe.
const svg = inner => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`
const ICONS = {
  bold: svg('<path d="M14 12a4 4 0 0 0 0-8H6v8"/><path d="M15 20a4 4 0 0 0 0-8H6v8Z"/>'),
  italic: svg('<line x1="19" x2="10" y1="4" y2="4"/><line x1="14" x2="5" y1="20" y2="20"/><line x1="15" x2="9" y1="4" y2="20"/>'),
  underline: svg('<path d="M6 4v6a6 6 0 0 0 12 0V4"/><line x1="4" x2="20" y1="20" y2="20"/>'),
  strike: svg('<path d="M16 4H9a3 3 0 0 0-2.83 4"/><path d="M14 12a4 4 0 0 1 0 8H6"/><line x1="4" x2="20" y1="12" y2="12"/>'),
  color: svg('<path d="m6 16 6-12 6 12"/><path d="M8 12h8"/>'),
  highlight: svg('<path d="m9 11-6 6v3h9l3-3"/><path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4"/>'),
  sup: svg('<path d="m4 19 8-8"/><path d="m12 19-8-8"/><path d="M20 12h-4c0-1.5.442-2 1.5-2.5S20 8.334 20 7.002c0-.472-.17-.93-.484-1.29a2.105 2.105 0 0 0-2.617-.436c-.42.239-.738.614-.899 1.06"/>'),
  sub: svg('<path d="m4 5 8 8"/><path d="m12 5-8 8"/><path d="M20 19h-4c0-1.5.44-2 1.5-2.5S20 15.33 20 14c0-.47-.17-.93-.48-1.29a2.11 2.11 0 0 0-2.62-.44c-.42.24-.74.62-.9 1.07"/>'),
  clear: svg('<path d="M4 7V4h16v3"/><path d="M5 20h6"/><path d="M13 4 8 20"/><path d="m15 15 5 5"/><path d="m20 15-5 5"/>'),
  space: svg('<path d="M22 17v1c0 .5-.5 1-1 1H3c-.5 0-1-.5-1-1v-1"/>'),
  emoji: svg('<circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><line x1="9" x2="9.01" y1="9" y2="9"/><line x1="15" x2="15.01" y1="9" y2="9"/>'),
  compact: svg('<polyline points="4 14 10 14 10 20"/><polyline points="20 10 14 10 14 4"/><line x1="14" x2="21" y1="10" y2="3"/><line x1="3" x2="10" y1="21" y2="14"/>'),
  expand: svg('<polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" x2="14" y1="3" y2="10"/><line x1="3" x2="10" y1="21" y2="14"/>'),
  link: svg('<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>'),
  unlink: svg('<path d="m18.84 12.25 1.72-1.71h-.02a5.004 5.004 0 0 0-.12-7.07 5.006 5.006 0 0 0-6.95 0l-1.72 1.71"/><path d="m5.17 11.75-1.71 1.71a5.004 5.004 0 0 0 .12 7.07 5.006 5.006 0 0 0 6.95 0l1.71-1.71"/><line x1="8" x2="8" y1="2" y2="5"/><line x1="2" x2="5" y1="8" y2="8"/><line x1="16" x2="16" y1="19" y2="22"/><line x1="19" x2="22" y1="16" y2="16"/>'),
  chevron: svg('<path d="m6 9 6 6 6-6"/>'),
}
const SPECIAL_CHARACTERS = ['©', '®', '™', '€', '£', '¥', '¢', '§', '¶', '†', '•', '…', '–', '—', '«', '»', '“', '”', '‘', '’', '°', '±', '×', '÷', '½', '¼', '¾', '→', '←', '↑', '↓', '✓', '★', '♥', '✉', '☎']
const EMOJI = ['😀', '😂', '😍', '🥰', '😎', '🤩', '🙌', '👏', '👍', '🙏', '💪', '👉', '🎉', '🎁', '🔥', '✨', '⭐', '💯', '❤️', '💙', '💚', '💛', '🛍️', '🛒', '💰', '🏷️', '📣', '📦', '🚚', '⏰', '📅', '✅', '❗', '❓', '☀️', '🌟', '🌸', '🍂', '❄️', '🎄']
const escapeMarkup = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
let compactToolbar = false

/**
 * Editing straight on the email preview (EDS v2 campaign editor).
 *
 * The server wraps each text part in invisible characters as it renders the preview
 * (backend/services/eds2/render.js, MARK): START, the part's index in base 4, SEP,
 * the value, END. setupPreview() turns those into editable spans, strips any that
 * landed in attributes (alt, title…), tags blocks for selection and adds the styles.
 *
 *   setupPreview(doc, fieldMap, { canEdit(field), onInput(field, value), onFocusField(field),
 *                                 onBlurField(field), onSelectBlock(id), selectedBlock, readOnly })
 *
 * Text parts are plain text (Enter is ignored); formatted text keeps bold, italic and
 * links, and Enter adds a line break. The server sanitises whatever comes back.
 */
const START = '\u2063'
const SEP = '\u2064'
const END = '\u2062'
const DIGITS = ['\u200b', '\u200c', '\u200d', '\u2060']
const ALL_MARKS = /[\u2062\u2063\u2064\u200b\u200c\u200d\u2060]/g
const HAS_MARK = /[\u2062\u2063\u2064\u200b\u200c\u200d\u2060]/
/** The wire format above, for a preview whose values are marked before they reach the server (Component Studio). */
export const INLINE_MARKS = { start: START, sep: SEP, end: END, digits: DIGITS }

const STYLE = `
.eds-part { outline: 1px dashed transparent; outline-offset: 2px; border-radius: 0; cursor: text; transition: outline-color .12s; }
/* Text that fills its block is outlined as one straight box, like a Figma text layer, not line by line. */
.eds-part.eds-part-whole { display: inline-block; width: 100%; vertical-align: top; }
.eds-part[contenteditable]:empty { display:inline-block; min-width:2ch; min-height:1em; }
.eds-part[contenteditable]:hover { outline-color: rgba(30,167,253,.7); }
.eds-part[contenteditable]:focus { outline: 2px solid #1ea7fd; background: rgba(30,167,253,.06); }
.eds-part.eds-locked { cursor: not-allowed; }
.eds-part.eds-locked:hover { outline-color: rgba(113,113,122,.6); }
.eds-part.eds-over { outline: 2px solid #dc2626 !important; }
.eds-block { position: relative; }
.eds-block.eds-selected { box-shadow: inset 0 0 0 2px #1ea7fd; }
.eds-block:hover:not(.eds-selected) { box-shadow: inset 0 0 0 1px rgba(30,167,253,.45); }
img.eds-image { cursor: pointer; outline: 1px dashed transparent; outline-offset: 2px; transition: outline-color .12s; }
img.eds-image:hover { outline-color: rgba(30,167,253,.8); }
img.eds-image.eds-image-on { outline: 2px solid #1ea7fd; }
img.eds-image.eds-locked { cursor: not-allowed; }
a { cursor: text; }
[data-eds-link-color] a { color: var(--eds-link); }
/* A part that's switched on with nothing in it (the server classes it eds-empty-part and hides it): shown only where it
   can be filled in, as a quiet placeholder with the real part's spacing. Typing in it makes it the real part. */
.eds-empty-part { display: none !important; }
td.eds-empty-part.eds-empty-on { display: table-cell !important; }
span.eds-empty-part.eds-empty-on { display: inline !important; }
.eds-empty-on:not(.eds-empty-filled) .eds-part::before { content: attr(data-eds-placeholder); opacity: .55; font-style: normal; cursor: text; }
.eds-empty-button.eds-empty-on:not(.eds-empty-filled) td { background: rgba(255,255,255,.82) !important; outline: 1.5px dashed #52525b; outline-offset: -1.5px; cursor: text; }
.eds-empty-button.eds-empty-on:not(.eds-empty-filled) td > a, .eds-empty-button.eds-empty-on:not(.eds-empty-filled) td > p { background: transparent !important; color: #52525b !important; font-weight: 400 !important; }
.eds-empty-button.eds-empty-on:not(.eds-empty-filled) .eds-part::before { opacity: 1; }
`
/** What an empty part's placeholder says. */
export const EMPTY_PART_WORDS = { button: 'Add button text', text: 'Add text' }

function decodeIndex(s) {
  let n = 0
  for (const ch of s) {
    const d = DIGITS.indexOf(ch)
    if (d < 0) return -1
    n = n * 4 + d
  }
  return n
}

function textNodes(root) {
  const out = []
  const walker = root.ownerDocument.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */)
  for (let n = walker.nextNode(); n; n = walker.nextNode()) out.push(n)
  return out
}

/** Find the next START…SEP prefix in document order; returns { node, index } with the prefix removed. */
function takeStart(root) {
  for (const node of textNodes(root)) {
    const at = node.nodeValue.indexOf(START)
    if (at === -1) continue
    const sep = node.nodeValue.indexOf(SEP, at)
    if (sep === -1) {
      node.nodeValue = node.nodeValue.replace(START, '')
      continue
    }
    const index = decodeIndex(node.nodeValue.slice(at + 1, sep))
    const after = at > 0 ? node.splitText(at) : node
    after.nodeValue = after.nodeValue.slice(sep - at + 1)
    return { node: after, index }
  }
  return null
}

/** The END marker after `from`; returns the text node holding the value's last part. */
function takeEnd(from, root) {
  const all = textNodes(root)
  for (let i = all.indexOf(from); i < all.length; i++) {
    const node = all[i]
    const at = node.nodeValue.indexOf(END)
    if (at === -1) continue
    if (at < node.nodeValue.length - 1) node.splitText(at + 1)
    node.nodeValue = node.nodeValue.slice(0, at)
    return node
  }
  return null
}

const IMG_MARK = /#eds-img-(\d+)/

/** Images marked with #eds-img-<n>: strip the mark, remember the part. */
function takeImages(root, fieldMap) {
  const found = []
  for (const img of root.querySelectorAll('img')) {
    const src = img.getAttribute('src') || ''
    const m = IMG_MARK.exec(src)
    if (!m) continue
    img.setAttribute('src', src.replace(IMG_MARK, ''))
    const field = fieldMap[Number(m[1])]
    if (field) found.push({ img, field })
  }
  // Background images (style or background attribute) only need the mark removed
  for (const el of root.querySelectorAll('[style*="#eds-img-"], [background*="#eds-img-"]')) {
    if (el.hasAttribute('style')) el.setAttribute('style', el.getAttribute('style').replace(/#eds-img-\d+/g, ''))
    if (el.hasAttribute('background')) el.setAttribute('background', el.getAttribute('background').replace(/#eds-img-\d+/g, ''))
  }
  // Outlook VML copies of background images
  for (const el of root.querySelectorAll('*')) {
    for (const a of [...el.attributes]) if (a.value.includes('#eds-img-')) el.setAttribute(a.name, a.value.replace(/#eds-img-\d+/g, ''))
  }
  return found
}

function stripAttributes(root) {
  for (const el of root.querySelectorAll('*')) {
    for (const a of [...el.attributes]) if (HAS_MARK.test(a.value)) el.setAttribute(a.name, a.value.replace(ALL_MARKS, ''))
  }
  if (root === root.ownerDocument.body) root.ownerDocument.title = root.ownerDocument.title.replace(ALL_MARKS, '')
}

// A designed email's coupon code, date or address shows as a sample and is one thing to edit around. Reading a field gives
// back the slot, so typing the words next to it can't turn the sample into the email's real copy (shared/edsDesignSlots.mjs).
function withSlots(span) {
  if (!span.querySelector?.('[data-eds-slot]')) return span
  const copy = span.cloneNode(true)
  for (const chip of copy.querySelectorAll('[data-eds-slot]')) chip.replaceWith(span.ownerDocument.createTextNode(`{{@@${chip.getAttribute('data-eds-slot')}@@}}`))
  return copy
}
/**
 * How many characters a field holds, as its limit means them. A coupon, date or address shows as a sample in the editor
 * ("Company name, street address, city, state, ZIP") but is filled in when the email sends, so the sample doesn't count.
 */
export function ownLength(span) {
  if (!span.querySelector?.('[data-eds-slot]')) return span.textContent.length
  const copy = span.cloneNode(true)
  for (const chip of copy.querySelectorAll('[data-eds-slot]')) chip.remove()
  return copy.textContent.length
}
/** Words past a field's limit are outlined, with a tooltip that says why (only a title this set is ever taken away). */
function markOver(binding) {
  const { span, field } = binding
  const length = field.max ? ownLength(span) : 0
  const over = !!field.max && length > field.max
  span.classList.toggle('eds-over', over)
  // A locked field keeps its own title ("set by the template").
  if (over && (!span.title || span.dataset.edsOverTitle)) { span.title = `${length} characters. ${field.label || 'This field'} fits up to ${field.max}.`; span.dataset.edsOverTitle = '1' }
  else if (span.dataset?.edsOverTitle) { span.removeAttribute('title'); delete span.dataset.edsOverTitle }
}
const showText = (span, value) => { if (hasDesignSlot(value)) span.innerHTML = sampleHtml(escapeMarkup(value)); else span.textContent = value }
const showRich = (span, value) => { span.innerHTML = sampleHtml(value) }

/** Match render.js's boldInLightText after saved rich text replaces rendered HTML. */
export function normalizeInlineBold(span) {
  const view = span.ownerDocument?.defaultView
  if (!view?.getComputedStyle) return
  const baseWeight = Number(view.getComputedStyle(span).fontWeight)
  if (!(baseWeight > 0 && baseWeight < 400)) return
  for (const el of span.querySelectorAll('b, strong')) {
    // Explicit typography belongs to the design. Only repair implicit bolder,
    // which browsers resolve from a light 300 to an almost indistinguishable 400.
    if (el.style.fontWeight) continue
    const weight = Number(view.getComputedStyle(el).fontWeight)
    if (weight > 0 && weight < 600) el.style.fontWeight = '700'
  }
}

/** Only navigable links are allowed in a rich-text edit; no executable or relative URLs. */
export function safeInlineLink(value) {
  const href = String(value || '').trim()
  if (!href) return null
  // With a merge tag in it, it can't be parsed as an address until it sends.
  if (linkParts(href).some(part => part.tag)) return isSafeLink(href) ? href : null
  if (/[\u0000-\u0020\u007f]/.test(href)) return null
  if (!/^(https?:\/\/|mailto:.+|tel:.+)/i.test(href)) return null
  try {
    const parsed = new URL(href)
    return ['http:', 'https:', 'mailto:', 'tel:'].includes(parsed.protocol) ? href : null
  } catch { return null }
}

/**
 * The colour the renderer gave links that have none of their own. The saved value's links pair
 * with the rendered ones in order; a count mismatch means they can't be matched.
 */
export function renderedLinkColor(renderedColors, savedStyles) {
  if (!renderedColors.length || renderedColors.length !== savedStyles.length) return null
  const index = savedStyles.findIndex(style => !/(^|;)\s*color\s*:/i.test(style || ''))
  return index < 0 ? null : renderedColors[index] || null
}

/** A design system's link colour, when it is a plain hex value. */
export const tokenLinkColor = tokens => /^#[\da-f]{3}(?:[\da-f]{3})?$/i.test(tokens?.color?.link || '') ? tokens.color.link : null

/** Preserve the same limited link styling accepted by the server sanitizer. */
export function safeInlineLinkStyle(value) {
  return String(value || '').split(';').map(part => part.trim())
    .filter(part => /^(color|text-decoration|font-weight|font-style)\s*:\s*[#a-z0-9 ,.()%-]+$/i.test(part) && !/\b(?:expression|url)\s*\(/i.test(part))
    .join(';')
}

export function isInlineComposition(event) {
  return !!event.isComposing || event.keyCode === 229
}

/** Native Edit-menu undo must use the same history as keyboard and toolbar undo. */
export function handleInlineHistory(event, onHistory) {
  if (isInlineComposition(event)) return false
  const direction = event.inputType === 'historyUndo' ? 'undo' : event.inputType === 'historyRedo' ? 'redo' : null
  if (!direction || typeof onHistory !== 'function') return false
  event.preventDefault()
  event.stopPropagation()
  onHistory(direction)
  return true
}

const SPAN_COLOR = /^(#[0-9a-f]{3}|#[0-9a-f]{6}|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\))$/i

/** Text and highlight colours only, written the way the server sanitizer writes them. */
export function safeInlineSpanStyle(value) {
  return String(value || '').split(';').map(part => {
    const match = /^\s*(color|background-color)\s*:\s*(.+?)\s*$/i.exec(part)
    return match && SPAN_COLOR.test(match[2]) ? `${match[1].toLowerCase()}:${match[2].replace(/\s+/g, '')}` : null
  }).filter(Boolean).join(';')
}

/**
 * A link as an email's own HTML holds it (#, /relative, [unsubscribe], sms:, merge tags): anything but a script or
 * data: address, which never stays. For the legacy translation editor (emailLinks below).
 */
export function emailLink(value) {
  const href = String(value ?? '').trim()
  if (!href) return null
  return /^(?:javascript|vbscript|livescript|data):/i.test(href.replace(/[\u0000-\u0020\u007f-\u009f]/g, '')) ? null : href
}
// What a link in an email's own HTML keeps besides its address and colour, shown on this page, under the app's own CSS:
// class only as "link" (the house dark-mode CSS targets .link; any other class could be one of the app's, e.g.
// "fixed inset-0"), target only _blank.
const EMAIL_LINK_ATTRIBUTES = {
  class: value => value.split(/\s+/).includes('link') ? 'link' : null,
  target: value => value === '_blank' ? value : null,
  rel: value => /^[\w\s-]{1,100}$/.test(value) ? value : null,
  clicktracking: value => /^(?:on|off)$/i.test(value) ? value : null,
  title: value => /^[\s\S]{1,300}$/.test(value) ? value : null,
}

/**
 * Match the editor's supported marks, discarding attributes and active content.
 * preserve: also keep what the server sanitizer keeps and the marks don't cover (lists, plain
 * spans), so editing one word of imported text leaves the rest of its markup as it was.
 * blocks: also keep paragraphs, headings and lists, without their attributes, for text that is a
 * whole mj-text's HTML (the legacy translation editor), so its lines don't run together.
 * emailLinks: links as an email holds them (emailLink), keeping class="link", target="_blank", rel,
 * clicktracking and title, for that same editor.
 */
export function cleanInlineHTML(doc, html, { preserve = false, blocks = false, emailLinks = false } = {}) {
  const source = doc.createElement('template')
  source.innerHTML = String(html ?? '')
  const output = doc.createElement('div')
  const append = (node, parent) => {
    if (node.nodeType === 3) { parent.appendChild(doc.createTextNode(node.nodeValue)); return }
    if (node.nodeType !== 1) return
    const tag = node.tagName.toLowerCase()
    if (['script', 'style', 'iframe', 'object', 'embed', 'svg', 'math', 'img', 'input'].includes(tag)) return
    const allowed = ['b', 'strong', 'i', 'em', 'u', 's', 'strike', 'sup', 'sub', 'br', 'a', 'span', 'font'].includes(tag) || ((preserve || blocks) && ['ul', 'ol', 'li'].includes(tag))
      || (blocks && ['p', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote'].includes(tag))
    const rawHref = node.getAttribute('href') || ''
    // ESP merge links remain opaque data. The preview blocks navigation.
    const href = tag === 'a' ? (emailLinks ? emailLink(rawHref) : safeInlineLink(rawHref)) : null
    // Colour spans keep only text and highlight colour; a span with nothing safe unwraps.
    const spanStyle = tag === 'span' ? safeInlineSpanStyle(node.getAttribute('style'))
      : tag === 'font' && node.getAttribute('color') ? safeInlineSpanStyle(`color:${node.getAttribute('color')}`) : ''
    const keep = allowed && (tag === 'a' ? !!href : ['span', 'font'].includes(tag) ? !!spanStyle || (preserve && tag === 'span') : true)
    let target = keep ? doc.createElement(tag === 'strike' ? 's' : tag === 'font' ? 'span' : tag) : parent
    if (target !== parent) {
      if (spanStyle) target.setAttribute('style', `${spanStyle};`)
      if (tag === 'ol' && /^\d{1,5}$/.test(node.getAttribute('start') || '')) target.setAttribute('start', node.getAttribute('start'))
      if (href) {
        target.setAttribute('href', href)
        const style = safeInlineLinkStyle(node.getAttribute('style'))
        if (style) target.setAttribute('style', `${style};`)
        if (emailLinks) for (const [name, allowed] of Object.entries(EMAIL_LINK_ATTRIBUTES)) {
          const value = node.getAttribute(name)
          const kept = value == null ? null : allowed(value.trim())
          if (kept) target.setAttribute(name, kept)
        }
      }
      parent.appendChild(target)
      // The browser puts a colour on the bold or italic it was applied to; only a span keeps one.
      const markStyle = preserve && !['a', 'br'].includes(tag) && !spanStyle ? safeInlineSpanStyle(node.getAttribute('style')) : ''
      if (markStyle) {
        const colored = doc.createElement('span')
        colored.setAttribute('style', `${markStyle};`)
        target.appendChild(colored)
        target = colored
      }
    }
    for (const child of [...node.childNodes]) append(child, target)
  }
  for (const child of [...source.content.childNodes]) append(child, output)
  return output.innerHTML
}

export function setupPreview(doc, fieldMap = [], handlers = {}) {
  const noop = { select() {}, focusField: () => false, editableFields: () => [], patch() {}, reposition() {}, destroy() {}, isEditing: () => false }
  if (!doc?.body) return noop
  const root = handlers.root || doc.body
  const clean = html => cleanInlineHTML(doc, html, handlers.cleanOptions)
  const style = doc.createElement('style')
  style.textContent = STYLE + `
.eds-inline-toolbar { position:fixed; z-index:2147483647; display:flex; flex-direction:column; gap:2px; max-width:calc(100vw - 16px); box-sizing:border-box; padding:6px; border:0; border-radius:10px; background:#1c1c21; box-shadow:0 10px 30px rgba(0,0,0,.28), 0 1px 3px rgba(0,0,0,.2); font:13px/1.2 Inter,Arial,sans-serif; color:#fafafa; }
.eds-inline-toolbar[hidden] { display:none; }
.eds-inline-toolbar [hidden] { display:none !important; }
.eds-inline-toolbar[data-compact=true] [data-extended] { display:none !important; }
.eds-inline-row { display:flex; align-items:center; gap:2px; min-width:0; }
.eds-inline-group { display:flex; align-items:center; gap:2px; }
.eds-inline-group + .eds-inline-group { margin-left:4px; padding-left:6px; border-left:1px solid #ffffff1f; }
.eds-inline-spacer { flex:1; min-width:10px; }
.eds-inline-toolbar button { position:relative; min-width:32px; height:32px; padding:0 8px; display:inline-flex; gap:3px; align-items:center; justify-content:center; border:0; border-radius:6px; background:transparent; color:#fafafa; cursor:pointer; font:inherit; font-size:13px; white-space:nowrap; }
.eds-inline-toolbar button:hover { background:#ffffff1f; }
.eds-inline-toolbar button[aria-pressed=true] { background:#18A0FB; color:#fff; }
.eds-inline-toolbar svg { width:16px; height:16px; display:block; flex:none; }
.eds-inline-caret svg { width:11px; height:11px; opacity:.7; }
.eds-inline-glyph { font-size:16px !important; font-weight:600; }
.eds-inline-color svg:first-child { margin-bottom:3px; }
.eds-inline-colorbar { position:absolute; left:8px; width:16px; bottom:5px; height:3px; border-radius:2px; background:#fafafa; box-shadow:0 0 0 1px #ffffff40; }
.eds-inline-toolbar-context { padding:6px 9px; color:#d4d4d8; font-size:12px; white-space:nowrap; }
.eds-inline-popover { position:absolute; top:calc(100% + 6px); left:0; z-index:1; width:max-content; max-width:300px; box-sizing:border-box; padding:10px; border-radius:10px; background:#1c1c21; box-shadow:0 10px 30px rgba(0,0,0,.3); }
.eds-inline-popover.is-above { top:auto; bottom:calc(100% + 6px); }
.eds-inline-popover-title { margin:0 0 8px; font-size:10px; font-weight:600; letter-spacing:.07em; text-transform:uppercase; color:#a1a1aa; }
.eds-inline-popover-empty { margin:0; max-width:240px; font-size:12px; line-height:1.45; color:#d4d4d8; }
.eds-inline-swatches { display:grid; grid-template-columns:repeat(8, 24px); gap:6px; }
.eds-inline-swatches button { min-width:0; width:24px; height:24px; padding:0; border-radius:50%; box-shadow:inset 0 0 0 1px #ffffff40; font-size:0; }
.eds-inline-swatches button:hover { box-shadow:inset 0 0 0 1px #ffffff40, 0 0 0 2px #18A0FB; background-clip:padding-box; }
.eds-inline-popover-footer { display:flex; align-items:center; justify-content:space-between; gap:8px; margin-top:10px; padding-top:8px; border-top:1px solid #ffffff1a; }
.eds-inline-custom { position:relative; display:inline-flex; align-items:center; gap:6px; font-size:12px; color:#d4d4d8; cursor:pointer; }
.eds-inline-custom input[type=color] { width:26px; height:26px; padding:0; border:1px solid #3f3f46; border-radius:6px; background:none; cursor:pointer; }
.eds-inline-toolbar .eds-inline-text-button { height:26px; padding:0 8px; font-size:12px; color:#d4d4d8; }
.eds-inline-grid { display:grid; grid-template-columns:repeat(8, 32px); gap:2px; }
.eds-inline-grid button { min-width:0; width:32px; padding:0; font-size:16px; }
.eds-inline-menu { display:flex; flex-direction:column; min-width:200px; }
.eds-inline-menu button { justify-content:space-between; gap:16px; width:100%; padding:0 8px; }
.eds-inline-menu small { color:#a1a1aa; font-size:11px; }
.eds-inline-linkbox { display:flex; flex:1 1 100%; flex-wrap:wrap; gap:4px; align-items:center; min-width:0; padding-top:4px; }
.eds-inline-linkbox[hidden] { display:none; }
.eds-inline-toolbar input[type=url] { flex:1 1 150px; min-width:0; max-width:100%; box-sizing:border-box; width:190px; height:32px; padding:6px 8px; border:1px solid #3f3f46; border-radius:6px; background:#2a2a31; color:#fafafa; font:inherit; }
[data-eds-slot] { border-bottom:1px dashed currentColor; cursor:default; }
.eds-inline-toolbar [role=alert] { flex:1 1 100%; max-width:100%; color:#fca5a5; font-size:12px; }
`
  doc.head.appendChild(style)
  const disposers = []
  const listen = (el, event, fn) => {
    el.addEventListener(event, fn)
    disposers.push(() => el.removeEventListener(event, fn))
  }
  const images = takeImages(root, fieldMap)
  stripAttributes(root)
  const spans = []
  for (let guard = 0; guard < 2000; guard++) {
    const start = takeStart(root)
    if (!start) break
    const field = fieldMap[start.index]
    const endNode = takeEnd(start.node, root)
    if (!field || !endNode) continue
    const span = doc.createElement('span')
    span.className = 'eds-part'
    span.dataset.part = String(start.index)
    const range = doc.createRange()
    // A marker may be split across strong/em/link wrappers by the renderer.
    // Include complete inline ancestors at the boundary so their styles stay
    // inside the editable value rather than accidentally styling the entire span.
    const inline = /^(B|STRONG|I|EM|U|S|SUP|SUB|A|SPAN)$/
    let first = start.node
    let last = endNode
    if (field.type === 'rich_text' && first.parentNode !== last.parentNode) {
      while (first.parentNode !== root && inline.test(first.parentNode?.nodeName) && first === first.parentNode.firstChild) first = first.parentNode
      while (last.parentNode !== root && inline.test(last.parentNode?.nodeName) && last === last.parentNode.lastChild) last = last.parentNode
    }
    range.setStartBefore(first)
    range.setEndAfter(last)
    try {
      span.appendChild(range.extractContents())
      range.insertNode(span)
    } catch { continue }
    const value = () => field.type === 'text' ? withSlots(span).textContent : clean(withSlots(span).innerHTML)
    // A part left empty: its element (a button's cell, or the span the server put round the empty words).
    const emptyHost = span.closest('.eds-empty-part')
    if (emptyHost) span.dataset.edsPlaceholder = EMPTY_PART_WORDS[emptyHost.classList.contains('eds-empty-button') ? 'button' : 'text']
    spans.push({ span, field, value, lastValue: value(), available: true, ...(emptyHost ? { emptyHost } : {}) })
    if (field.type !== 'text') normalizeInlineBold(span)
  }
  for (const n of textNodes(root)) if (HAS_MARK.test(n.nodeValue)) n.nodeValue = n.nodeValue.replace(ALL_MARKS, '')
  // A field that is all of its block (a paragraph, a table cell) gets one box around it instead of an outline per line,
  // also through the styled inline wrappers most components put text in (<div><span style>…</span></div>): the whole
  // text section is outlined, to select and delete or change it as one block.
  const aloneIn = (parent, child) => [...parent.childNodes].every(node => node === child || (node.nodeType === 3 && !node.nodeValue.trim()) || node.nodeName === 'BR')
  for (const { span } of spans) {
    let child = span
    let parent = span.parentNode
    while (parent && parent.nodeType === 1 && parent !== root && aloneIn(parent, child)) {
      const display = doc.defaultView?.getComputedStyle?.(parent)?.display || ''
      if (/^(block|table-cell|list-item|flex|grid|flow-root)$/.test(display)) { span.classList.add('eds-part-whole'); break }
      if (display !== 'inline') break
      child = parent
      parent = parent.parentNode
    }
  }

  let active = null
  let savedRange = null
  let destroyed = false
  let blurTimer = null
  const toolbar = doc.createElement('div')
  toolbar.className = 'eds-inline-toolbar'
  toolbar.setAttribute('data-eds-inline-toolbar', '')
  toolbar.setAttribute('role', 'toolbar')
  toolbar.setAttribute('aria-label', 'Text formatting')
  toolbar.dataset.compact = String(compactToolbar)
  toolbar.hidden = true
  doc.body.appendChild(toolbar)
  const permitted = binding => !!binding && binding.available && !handlers.readOnly && (handlers.canEdit ? handlers.canEdit(binding.field) : !binding.field.locked)
  const visible = binding => permitted(binding) && [...binding.span.getClientRects()].some(rect => rect.width > 0 && rect.height > 0) && !['hidden', 'collapse'].includes(doc.defaultView.getComputedStyle(binding.span).visibility)
  const selection = () => doc.defaultView.getSelection()
  const stateButtons = []
  const query = (fn, name) => { try { return doc[fn](name) } catch { return null } }
  const refreshStates = () => {
    if (!active || active.field.type !== 'rich_text') return
    for (const [el, name] of stateButtons) el.setAttribute('aria-pressed', String(!!query('queryCommandState', name)))
    colorBar.style.background = query('queryCommandValue', 'foreColor') || '#fafafa'
  }
  const remember = () => {
    const sel = selection()
    if (active && sel.rangeCount && active.span.contains(sel.anchorNode) && active.span.contains(sel.focusNode)) { savedRange = sel.getRangeAt(0).cloneRange(); refreshStates() }
  }
  const editing = () => !!active && (active.span === doc.activeElement || active.span.contains(doc.activeElement) || toolbar.contains(doc.activeElement))
  const finishBlur = () => {
    clearTimeout(blurTimer)
    blurTimer = setTimeout(() => {
      if (destroyed || editing()) return
      const previous = active
      active = null
      savedRange = null
      toolbar.hidden = true
      popover.hidden = true
      if (previous) handlers.onBlurField?.(previous.field)
    }, 0)
  }
  const emit = binding => {
    if (!permitted(binding)) {
      if (binding.field.type === 'text') showText(binding.span, binding.lastValue)
      else { showRich(binding.span, clean(binding.lastValue)); normalizeInlineBold(binding.span) }
      binding.span.removeAttribute('contenteditable')
      toolbar.hidden = true
      return
    }
    const next = binding.value()
    binding.lastValue = next
    markOver(binding)
    handlers.onInput?.(binding.field, next)
  }
  const restore = () => {
    if (!permitted(active)) return false
    const previousRange = savedRange
    active.span.focus()
    savedRange = previousRange
    if (savedRange && active.span.contains(savedRange.commonAncestorContainer)) {
      const sel = selection(); sel.removeAllRanges(); sel.addRange(savedRange)
    }
    return true
  }
  const settle = () => {
    remember()
    // Browsers normally emit input for execCommand. Explicitly emit only when
    // they did not, keeping one canonical history action per formatting command.
    if (active.value() !== active.lastValue) emit(active)
  }
  // QA L3-BUG-02, 25 Nov 2026: a browser draws <b> one step bolder than its words, which from a light weight (300) is only
  // 400 and looks the same. Here it's 700, as the email draws it (backend render.js boldInLightText); the saved text stays <b>.
  const showBold = () => {
    normalizeInlineBold(active.span)
  }
  const command = (name, value) => {
    if (!restore()) return
    doc.execCommand(name, false, value)
    if (name === 'bold') showBold()
    settle()
  }
  // Colours are written as inline CSS spans; every other mark stays a plain tag.
  const colorCommand = (name, value) => {
    if (!restore()) return
    doc.execCommand('styleWithCSS', false, true)
    doc.execCommand(name, false, value)
    doc.execCommand('styleWithCSS', false, false)
    settle()
  }
  const removeColor = property => {
    if (!restore()) return
    for (const el of [...active.span.querySelectorAll('span[style]')]) {
      if (savedRange && !savedRange.intersectsNode(el)) continue
      el.style.removeProperty(property)
      if (!el.getAttribute('style')?.trim()) el.replaceWith(...el.childNodes)
    }
    emit(active)
  }
  // handlers.linkAtCaret: a caret inside a link stands for that link. Browsers ignore unlink on a
  // bare caret and createLink would insert the address as new text inside the link.
  const caretLink = () => {
    if (!handlers.linkAtCaret || !savedRange?.collapsed) return null
    const node = savedRange.startContainer
    const anchor = (node.nodeType === 1 ? node : node.parentElement)?.closest('a')
    return anchor && active?.span.contains(anchor) ? anchor : null
  }
  const applyLink = href => {
    const anchor = caretLink()
    if (!anchor) { command('createLink', href); return }
    if (!restore()) return
    anchor.setAttribute('href', href)
    emit(active)
  }
  const removeLink = () => {
    const anchor = caretLink()
    if (anchor) {
      savedRange = doc.createRange()
      savedRange.selectNodeContents(anchor)
    }
    command('unlink')
  }
  const insertLink = (href, label) => {
    if (!restore()) return
    const sel = selection()
    if (sel.rangeCount && !sel.getRangeAt(0).collapsed) doc.execCommand('createLink', false, href)
    else doc.execCommand('insertHTML', false, `<a href="${escapeMarkup(href)}">${escapeMarkup(label)}</a>`)
    settle()
  }
  const element = (tag, className, parent) => {
    const el = doc.createElement(tag)
    if (className) el.className = className
    parent?.appendChild(el)
    return el
  }
  const button = (label, fn, parent = toolbar, icon = null) => {
    const el = doc.createElement('button')
    el.type = 'button'; el.setAttribute('aria-label', label); el.title = label
    if (icon) el.innerHTML = icon
    else el.textContent = label
    listen(el, 'mousedown', e => { e.preventDefault(); remember() })
    listen(el, 'click', e => { e.preventDefault(); e.stopPropagation(); fn() })
    parent.appendChild(el)
    return el
  }
  const textStyle = () => active && permitted(active) ? handlers.getTextStyle?.(active.field) : null
  const styleChange = patch => {
    if (textStyle() == null) return
    handlers.onTextStyle?.(active.field, patch)
  }
  const effectiveBold = () => active && (doc.defaultView.getComputedStyle(active.span).fontWeight === 'bold' || Number(doc.defaultView.getComputedStyle(active.span).fontWeight) >= 600)
  // Plain component fields show what they are instead of formatting controls,
  // so every focused text gets the same anchored feedback bar.
  const contextChip = element('span', 'eds-inline-toolbar-context', toolbar)
  contextChip.hidden = true
  const formatRow = element('div', 'eds-inline-row', toolbar)
  const linkRow = element('div', 'eds-inline-row', toolbar)
  const group = (row, extended = false) => {
    const el = element('div', 'eds-inline-group', row)
    if (extended) el.setAttribute('data-extended', '')
    return el
  }
  const popover = element('div', 'eds-inline-popover', toolbar)
  popover.hidden = true
  let openMenu = null
  const closeMenu = () => { popover.hidden = true; popover.replaceChildren(); openMenu = null }
  const menu = (name, anchor, build) => {
    if (openMenu === name) { closeMenu(); return }
    closeMenu(); openMenu = name
    build(popover)
    popover.hidden = false
    popover.style.left = `${Math.max(0, Math.min(anchor.offsetLeft, toolbar.clientWidth - popover.offsetWidth))}px`
    // Open away from the text being edited so the menu never covers it.
    const bar = toolbar.getBoundingClientRect(), text = active?.span.getBoundingClientRect()
    const upward = !!text && bar.top < text.top && bar.top - popover.offsetHeight - 6 >= 4
    popover.classList.toggle('is-above', upward)
  }
  const choice = (parent, label, fn, className = '') => {
    const el = button(label, () => { closeMenu(); fn() }, parent)
    if (className) el.className = className
    return el
  }
  const caret = el => { el.insertAdjacentHTML('beforeend', `<span class="eds-inline-caret">${ICONS.chevron}</span>`); return el }

  const marks = group(formatRow)
  // Bold and italic also serve button labels, where they set the whole label's style.
  const bold = button('Bold', () => textStyle() != null && active.field.type !== 'rich_text' ? styleChange({ fontWeight: effectiveBold() ? 'normal' : 'bold' }) : command('bold'), marks, ICONS.bold)
  const italic = button('Italic', () => textStyle() != null && active.field.type !== 'rich_text' ? styleChange({ fontStyle: textStyle().fontStyle === 'italic' ? null : 'italic' }) : command('italic'), marks, ICONS.italic)
  const underline = button('Underline', () => command('underline'), marks, ICONS.underline)
  const strike = button('Strikethrough', () => command('strikeThrough'), marks, ICONS.strike)
  stateButtons.push([bold, 'bold'], [italic, 'italic'], [underline, 'underline'], [strike, 'strikeThrough'])
  const palette = (parent, title, apply, remove, removeLabel) => {
    element('p', 'eds-inline-popover-title', parent).textContent = title
    const swatches = element('div', 'eds-inline-swatches', parent)
    const brand = [...new Set((handlers.getBrandColors?.() || []).map(value => String(value).toLowerCase()))]
    for (const value of [...brand, ...['#000000', '#ffffff'].filter(value => !brand.includes(value))].slice(0, 16)) {
      const swatch = choice(swatches, `Use ${value}`, () => apply(value))
      swatch.style.background = value
    }
    const footer = element('div', 'eds-inline-popover-footer', parent)
    const custom = element('label', 'eds-inline-custom', footer)
    custom.textContent = 'Custom'
    const picker = element('input', '', custom)
    picker.type = 'color'; picker.setAttribute('aria-label', `Custom ${title.toLowerCase()}`)
    listen(picker, 'change', () => { apply(picker.value); closeMenu() })
    choice(footer, removeLabel, remove, 'eds-inline-text-button')
  }
  const colors = group(formatRow)
  const textColor = caret(button('Text color', () => menu('color', textColor, parent => palette(parent, 'Text color', value => colorCommand('foreColor', value), () => removeColor('color'), 'Remove color')), colors, ICONS.color))
  textColor.classList.add('eds-inline-color')
  const colorBar = element('span', 'eds-inline-colorbar', textColor)
  const highlight = caret(button('Highlight', () => menu('highlight', highlight, parent => palette(parent, 'Highlight', value => colorCommand('hiliteColor', value), () => removeColor('background-color'), 'No highlight')), colors, ICONS.highlight))
  const scripts = group(formatRow, true)
  stateButtons.push([button('Superscript', () => command('superscript'), scripts, ICONS.sup), 'superscript'], [button('Subscript', () => command('subscript'), scripts, ICONS.sub), 'subscript'])
  const inserts = group(formatRow, true)
  const grid = (list, label) => parent => {
    element('p', 'eds-inline-popover-title', parent).textContent = label
    const cells = element('div', 'eds-inline-grid', parent)
    for (const value of list) choice(cells, value, () => command('insertText', value))
  }
  const characters = button('Special characters', () => menu('characters', characters, grid(SPECIAL_CHARACTERS, 'Special characters')), inserts)
  characters.textContent = 'Ω'; characters.classList.add('eds-inline-glyph')
  button('Clear formatting', () => { command('removeFormat'); removeColor('color'); removeColor('background-color') }, inserts, ICONS.clear)
  button('Non-breaking space', () => command('insertText', ' '), inserts, ICONS.space)
  const emoji = button('Emoji', () => menu('emoji', emoji, grid(EMOJI, 'Emoji')), inserts, ICONS.emoji)
  element('span', 'eds-inline-spacer', formatRow)
  const compact = button('Fewer options', () => {
    compactToolbar = !compactToolbar
    toolbar.dataset.compact = String(compactToolbar)
    compact.innerHTML = compactToolbar ? ICONS.expand : ICONS.compact
    compact.title = compactToolbar ? 'More options' : 'Fewer options'
    compact.setAttribute('aria-label', compact.title)
    closeMenu(); positionToolbar()
  }, formatRow, compactToolbar ? ICONS.expand : ICONS.compact)

  const links = group(linkRow)
  const linkBox = doc.createElement('span')
  linkBox.className = 'eds-inline-linkbox'
  linkBox.hidden = true
  const linkInput = doc.createElement('input')
  linkInput.type = 'text'; linkInput.placeholder = 'https://… or a merge tag'; linkInput.setAttribute('aria-label', 'Link URL')
  const linkError = doc.createElement('span')
  linkError.setAttribute('role', 'alert')
  const linkButton = button('Link', () => {
    remember(); closeMenu(); linkBox.hidden = false; linkError.textContent = ''
    const anchor = selection()?.anchorNode?.parentElement?.closest('a')
    linkInput.value = active?.span.contains(anchor) ? anchor.getAttribute('href') || '' : ''
    linkInput.focus()
    positionToolbar()
  }, links, ICONS.link)
  button('Remove link', removeLink, links, ICONS.unlink)
  const specials = group(linkRow, true)
  const specialLinks = caret(button('Special links', () => menu('special', specialLinks, parent => {
    const list = handlers.getSpecialLinks?.() || []
    element('p', 'eds-inline-popover-title', parent).textContent = 'Special links'
    if (!list.length) { element('p', 'eds-inline-popover-empty', parent).textContent = 'Special links are unavailable for this email.'; return }
    const items = element('div', 'eds-inline-menu', parent)
    for (const { label, href } of list) choice(items, label, () => insertLink(href, label))
  }), specials))
  const mergeTags = caret(button('Merge tags', () => menu('merge', mergeTags, parent => {
    const tags = handlers.getMergeTags?.() || []
    element('p', 'eds-inline-popover-title', parent).textContent = 'Merge tags'
    if (!tags.length) { element('p', 'eds-inline-popover-empty', parent).textContent = handlers.mergeTagsNote || 'No merge tags in this workspace yet. Add them in workspace settings.'; return }
    const items = element('div', 'eds-inline-menu', parent)
    for (const tag of tags) {
      const item = choice(items, tag.label, () => command('insertText', `{{@${tag.label}@}}`))
      if (tag.example_value || tag.fallback_value) item.insertAdjacentHTML('beforeend', `<small>${escapeMarkup(tag.example_value || tag.fallback_value)}</small>`)
    }
  }), specials))
  toolbar.appendChild(linkBox); linkBox.appendChild(linkInput)
  const apply = button('Apply link', () => {
    const href = safeInlineLink(linkInput.value)
    if (!href) { linkError.textContent = linkProblem(linkInput.value.trim()) || 'Use an https, http, mailto or tel link.'; positionToolbar(); return }
    applyLink(href); linkBox.hidden = true; positionToolbar()
  }, linkBox)
  const remove = button('Remove link', () => { removeLink(); linkBox.hidden = true; positionToolbar() }, linkBox)
  linkBox.appendChild(linkError)
  const richOnly = [underline, strike, colors, scripts, inserts, compact]
  listen(toolbar, 'focusout', finishBlur)
  listen(toolbar, 'keydown', e => { if (e.key === 'Escape' && !popover.hidden) { e.preventDefault(); closeMenu(); restore() } })
  listen(linkInput, 'keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); apply.click() }
    if (e.key === 'Escape') { e.preventDefault(); restore(); linkBox.hidden = true; positionToolbar() }
  })
  const positionToolbar = () => {
    const styles = textStyle()
    if (!active || !permitted(active)) { toolbar.hidden = true; return }
    // rich: the full formatting bar. styled: a button label, styled as a whole.
    // plain: text the component can't show formatting in (a button label, words inside its own link).
    const mode = active.field.type === 'rich_text' ? 'rich' : styles != null ? 'styled' : 'plain'
    contextChip.hidden = mode !== 'plain'
    if (mode === 'plain') contextChip.textContent = `${active.field.label || 'Text'} · styled by the component`
    formatRow.hidden = mode === 'plain'
    linkRow.hidden = mode !== 'rich'
    for (const el of richOnly) el.hidden = mode !== 'rich'
    if (mode !== 'rich') popover.hidden = true
    if (mode === 'styled') {
      bold.setAttribute('aria-pressed', String(!!effectiveBold()))
      italic.setAttribute('aria-pressed', String(styles.fontStyle === 'italic'))
    }
    toolbar.hidden = false
    toolbar.style.width = linkBox.hidden ? '' : `${Math.max(0, Math.min(560, doc.defaultView.innerWidth - 16))}px`
    const rect = active.span.getBoundingClientRect()
    // Fixed to the text (24 Nov 2026: "The text styling bar should also be fixed", as the section's move handle is):
    // above it, from its left edge, moving with it as the board scrolls. Under it only for text at the very top of the
    // email, where nothing is above. Kept inside the canvas frame, never slid along to stay on the visible part of the board.
    const left = Math.max(8, Math.min(rect.left, doc.defaultView.innerWidth - toolbar.offsetWidth - 8))
    toolbar.style.left = `${left}px`
    const above = rect.top - toolbar.offsetHeight - 10
    let preferred = above >= 8 ? above : rect.bottom + 10
    // Under the text, it steps below the selected block's own bar (Row › Text, Duplicate, Delete) where they would meet,
    // so that bar keeps its place under the block (editor/selectionBar.js).
    const bar = preferred > rect.top ? handlers.getBarSpace?.(active.span) : null
    if (bar && left < bar.right && left + toolbar.offsetWidth > bar.left && preferred < bar.bottom + 6) preferred = bar.bottom + 6
    toolbar.style.top = `${preferred}px`
  }
  listen(doc, 'selectionchange', remember)
  listen(doc.defaultView, 'scroll', positionToolbar)
  listen(doc.defaultView, 'resize', positionToolbar)

  // An empty part's placeholder: there for whoever can fill it in, and the real part once it has words.
  const syncEmpty = binding => {
    if (!binding.emptyHost) return
    binding.emptyHost.classList.toggle('eds-empty-on', permitted(binding))
    binding.emptyHost.classList.toggle('eds-empty-filled', !!binding.span.textContent.trim())
  }
  const setPermission = binding => {
    const { span, field } = binding
    const allowed = permitted(binding)
    syncEmpty(binding)
    if (allowed) span.setAttribute('contenteditable', field.type === 'text' ? 'plaintext-only' : 'true')
    else span.removeAttribute('contenteditable')
    span.classList.toggle('eds-locked', !allowed && !handlers.readOnly)
    // Native hover tooltips cover formatting controls while typing. Keep the
    // field name accessible without painting another label over the toolbar.
    span.setAttribute('aria-label', field.label || 'Text')
    if (allowed) span.removeAttribute('title')
    else span.title = `${field.label}: set by the template`
  }
  for (const binding of spans) {
    const { span, field } = binding
    if (handlers.readOnly) { span.className = ''; continue }
    setPermission(binding)
    span.spellcheck = true
    listen(span, 'focus', () => {
      if (!permitted(binding)) { span.blur(); return }
      // Moving between fields in one module must not release a held server
      // render between blur and focus and tear down the newly focused field.
      active = binding; savedRange = null; linkBox.hidden = true
      handlers.onFocusField?.(field)
      handlers.onPickPart?.({ block: field.block, path: field.path, type: field.type })
      positionToolbar()
    })
    listen(span, 'blur', finishBlur)
    listen(span, 'beforeinput', e => {
      if (!permitted(binding)) { e.preventDefault(); return }
      handleInlineHistory(e, handlers.onHistory)
    })
    listen(span, 'input', () => { syncEmpty(binding); emit(binding) })
    listen(span, 'keydown', e => {
      if (isInlineComposition(e)) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && handlers.onHistory) {
        e.preventDefault(); e.stopPropagation(); handlers.onHistory(e.shiftKey ? 'redo' : 'undo'); return
      }
      if ((e.ctrlKey || e.metaKey) && ['b', 'i'].includes(e.key.toLowerCase()) && (field.type === 'rich_text' || textStyle() != null)) {
        e.preventDefault(); remember(); (e.key.toLowerCase() === 'b' ? bold : italic).click(); return
      }
      if (e.key === 'Enter') { e.preventDefault(); if (field.type === 'rich_text' && permitted(binding)) doc.execCommand('insertLineBreak') }
      if (e.key === 'Escape') span.blur()
    })
    listen(span, 'paste', e => {
      e.preventDefault()
      if (permitted(binding)) doc.execCommand('insertText', false, e.clipboardData?.getData('text/plain') || '')
    })
    listen(span, 'drop', e => { e.preventDefault() }) // prevent browser-native HTML/file insertion
  }
  for (const { img, field } of images) {
    if (handlers.readOnly) continue
    img.classList.add('eds-image')
    const editable = handlers.canEdit ? handlers.canEdit(field) : !field.locked
    if (!editable) img.classList.add('eds-locked')
    img.title = editable ? `${field.label}: click to change` : `${field.label}: set by the template`
    img.dataset.edsPath = field.path; img.dataset.edsBlock = field.block
  }
  listen(doc, 'click', e => {
    if (!root.contains(e.target) || toolbar.contains(e.target)) return
    if (e.target.closest?.('a')) e.preventDefault()
    const image = e.target.closest?.('img.eds-image')
    if (image) {
      for (const el of root.querySelectorAll('img.eds-image-on')) el.classList.remove('eds-image-on')
      image.classList.add('eds-image-on')
      handlers.onPickPart?.({ block: image.dataset.edsBlock, path: image.dataset.edsPath, type: 'image' }); return
    }
    // An empty part's placeholder: a click anywhere on it puts the cursor in it (and so opens its field in the panel).
    const emptyHost = e.target.closest?.('.eds-empty-on:not(.eds-empty-filled)')
    const toFill = emptyHost && spans.find(binding => binding.emptyHost === emptyHost && permitted(binding))
    if (toFill && !toFill.span.contains(e.target)) { toFill.span.focus(); return }
    // A button's edge (around its words) selects the button, like a picture.
    const button = buttonPart(e.target)
    const pressed = button && fieldMap[Number(button.dataset.part)]
    if (pressed) {
      for (const el of root.querySelectorAll('img.eds-image-on')) el.classList.remove('eds-image-on')
      handlers.onSelectBlock?.(pressed.block)
      handlers.onPickPart?.({ block: pressed.block, path: pressed.path, type: 'button' }); return
    }
    const part = e.target.closest?.('.eds-part')
    const block = e.target.closest?.('.eds-block')
    const id = part ? fieldMap[Number(part.dataset.part)]?.block : block ? [...block.classList].find(c => c.startsWith('eds-block-'))?.slice(10) : null
    if (id) handlers.onSelectBlock?.(id)
    if (!part) {
      for (const el of root.querySelectorAll('img.eds-image-on')) el.classList.remove('eds-image-on')
      handlers.onPickPart?.(null)
    }
  })
  const select = id => {
    const blocks = [...root.querySelectorAll('.eds-block'), ...(root.matches?.('.eds-block') ? [root] : [])]
    for (const el of blocks) el.classList.toggle('eds-selected', !!id && el.classList.contains(`eds-block-${id}`))
  }
  select(handlers.selectedBlock)
  return {
    select,
    editableFields: () => spans.filter(visible).map(({ field }) => ({ block: field.block, path: field.path, type: field.type })),
    focusField(block, path) {
      const binding = spans.find(s => s.field.block === block && s.field.path === path && visible(s))
      if (!binding) return false
      binding.span.focus()
      return doc.activeElement === binding.span
    },
    isEditing: editing,
    reposition: positionToolbar,
    activeField: () => active?.field || null,
    patch(readValue) {
      for (const binding of spans) {
        const next = readValue(binding.field)
        binding.available = next !== undefined
        setPermission(binding)
        if (next === undefined) continue
        const value = binding.field.type === 'text' ? String(next ?? '') : clean(next)
        // The renderer colours links that have no colour of their own; the saved value doesn't
        // carry that colour, so the text keeps it for them (a link's own colour still wins).
        if (binding.field.type !== 'text' && !binding.linkColor) {
          const saved = doc.createElement('template')
          saved.innerHTML = value
          binding.linkColor = renderedLinkColor([...binding.span.querySelectorAll('a')].map(a => a.style.color), [...saved.content.querySelectorAll('a')].map(a => a.getAttribute('style')))
          if (binding.linkColor) { binding.span.setAttribute('data-eds-link-color', ''); binding.span.style.setProperty('--eds-link', binding.linkColor) }
        }
        if (binding.value() !== value) {
          const sel = selection()
          let offset = null
          if (doc.activeElement === binding.span && sel.rangeCount && binding.span.contains(sel.focusNode)) {
            const before = doc.createRange()
            before.selectNodeContents(binding.span)
            before.setEnd(sel.focusNode, sel.focusOffset)
            offset = before.toString().length
          }
          if (binding.field.type === 'text') showText(binding.span, value)
          else showRich(binding.span, value)
          if (offset !== null) {
            const caret = doc.createRange()
            caret.selectNodeContents(binding.span); caret.collapse(false)
            for (const node of textNodes(binding.span)) {
              if (offset <= node.nodeValue.length) { caret.setStart(node, offset); caret.collapse(true); break }
              offset -= node.nodeValue.length
            }
            sel.removeAllRanges(); sel.addRange(caret); savedRange = caret.cloneRange()
          }
        }
        const styleHost = binding.span.closest('[data-eds-text-base]')
        const styles = handlers.getTextStyle?.(binding.field)
        if (styleHost && styles != null) {
          const isButton = styleHost.hasAttribute('data-eds-local-button')
          styleHost.style.cssText = styleHost.getAttribute('data-eds-text-base')
          for (const [key, val] of Object.entries(layoutTextCSS(styles, isButton ? 'button' : 'text', handlers.getTokens?.()))) styleHost.style[key] = val
          if (isButton) {
            styleHost.parentElement.style.textAlign = styles.textAlign || 'left'
            styleHost.parentElement.style.padding = ['Top', 'Right', 'Bottom', 'Left'].map((side, i) => `${styles[`padding${side}`] ?? (i % 2 ? 16 : 12)}px`).join(' ')
          } else {
            // The link colour may be a brand colour by reference ($tokens.color.link), drawn as its colour now.
            const link = resolveColour(handlers.getTokens?.(), styles.linkColor) || tokenLinkColor(handlers.getTokens?.())
            styleHost.toggleAttribute('data-eds-link-color', !!link)
            if (link) styleHost.style.setProperty('--eds-link', link)
          }
        }
        // Imported translations, inspector edits and undo/redo all patch saved
        // markup without the renderer's presentation-only bold style. Apply it
        // after any text-style update, without changing the value saved below.
        if (binding.field.type !== 'text') normalizeInlineBold(binding.span)
        binding.lastValue = value
        syncEmpty(binding)
        markOver(binding)
      }
      positionToolbar()
    },
    destroy() {
      destroyed = true; clearTimeout(blurTimer)
      disposers.forEach(dispose => dispose())
      for (const { span } of spans) span.removeAttribute('contenteditable')
      toolbar.remove(); style.remove()
    },
  }
}

/**
 * Text colour against the background behind it, for every piece of visible text.
 * Returns [{ block, ratio, text }] for text under the WCAG AA threshold.
 */
export function contrastProblems(doc) {
  if (!doc?.body) return []
  const win = doc.defaultView
  const parse = (c) => {
    const m = /rgba?\(([^)]+)\)/.exec(c || '')
    if (!m) return null
    const [r, g, b, a = 1] = m[1].split(',').map((x) => parseFloat(x))
    return { r, g, b, a }
  }
  const lum = ({ r, g, b }) => {
    const f = (v) => {
      v /= 255
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
    }
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
  }
  const background = (el) => {
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
      const cs = win.getComputedStyle(e)
      if (cs.backgroundImage && cs.backgroundImage !== 'none') return null // can't judge text on images
      const c = parse(cs.backgroundColor)
      if (c && c.a > 0.5) return c
      const attr = e.getAttribute('bgcolor')
      if (attr && /^#[0-9a-f]{6}$/i.test(attr)) return { r: parseInt(attr.slice(1, 3), 16), g: parseInt(attr.slice(3, 5), 16), b: parseInt(attr.slice(5, 7), 16), a: 1 }
    }
    return { r: 255, g: 255, b: 255, a: 1 }
  }
  const seen = new Map()
  for (const node of textNodes(doc.body)) {
    const text = node.nodeValue.trim()
    if (text.length < 2) continue
    const el = node.parentElement
    if (!el || el.closest('style,script,title')) continue
    const cs = win.getComputedStyle(el)
    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.fontSize) === 0) continue
    const fg = parse(cs.color)
    const bg = background(el)
    if (!fg || !bg) continue
    const [l1, l2] = [lum(fg), lum(bg)].sort((a, b) => b - a)
    const ratio = (l1 + 0.05) / (l2 + 0.05)
    const large = parseFloat(cs.fontSize) >= 24 || (parseFloat(cs.fontSize) >= 18.66 && parseInt(cs.fontWeight, 10) >= 700)
    if (ratio >= (large ? 3 : 4.5)) continue
    const blockEl = el.closest('.eds-block')
    const block = blockEl ? [...blockEl.classList].find((c) => c.startsWith('eds-block-'))?.slice(10) : null
    const key = `${block}|${text.slice(0, 40)}`
    if (!seen.has(key)) seen.set(key, { block, ratio: Math.round(ratio * 10) / 10, text: text.slice(0, 60) })
  }
  return [...seen.values()]
}
