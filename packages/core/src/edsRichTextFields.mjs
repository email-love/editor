// Text fields that take links and basic formatting. A component's `text` field whose only use in the
// template is as the whole content of an <mj-text> behaves as rich text in the editor, in every
// component, with no change to the component and no version bump. Button labels and text used
// anywhere else (an attribute, inside a link) stay plain.
//
// A text field's saved value stays plain text, shown exactly as written: "AT&amp;T" or "Use <b> here"
// keep showing those characters. Only a value someone has formatted is HTML, and it says so by starting
// with FORMATTED; the rest is inline HTML the server sanitises on every render (validate.js). So nothing
// that writes plain text to a text field (the assistant, data feeds, imports, the side panel) has to
// change, and an email renders exactly as before until someone formats something.
//
// Translations keep the marker out of what translators see (translations.js).

import { templateElements, templateTags } from './edsOptionalParts.mjs'

export const FORMATTED = '<!--formatted-->'
export const isFormattedText = value => typeof value === 'string' && value.startsWith(FORMATTED)
/** A formatted value's inline HTML. */
export const formattedHtml = value => value.slice(FORMATTED.length)
export const markFormatted = html => FORMATTED + html

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'", nbsp: ' ' }
const decodeEntities = text => text.replace(/&(amp|lt|gt|quot|apos|#39|nbsp);/g, (_, name) => ENTITIES[name])

// text.replace(/<[^>]*>/g, ''), whose pattern rescans to the end from every '<' when no '>' follows:
// a value of '<' repeated would hold the event loop. Each index is visited once here.
function withoutTags(text) {
  let out = '', last = 0, open = text.indexOf('<')
  while (open !== -1) {
    const close = text.indexOf('>', open + 1)
    if (close === -1) break
    out += text.slice(last, open)
    last = close + 1
    open = text.indexOf('<', last)
  }
  return out + text.slice(last)
}

/** A formatted value's words, for where formatting can't show. */
export const formattedPlainText = value => decodeEntities(withoutTags(formattedHtml(value).replace(/<br\s*\/?>/gi, ' ')))

/** A saved value as the HTML the editor shows. */
export function inlineEditorHtml(value) {
  if (isFormattedText(value)) return formattedHtml(value)
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/** What to save for the HTML the editor has: plain text unless something in it is formatted. */
export function storedInlineText(html) {
  const value = String(html ?? '')
  if (!/<[a-z]/i.test(value)) return decodeEntities(value)
  // A browser leaves a <br> or empty marks behind when all the words are deleted.
  return decodeEntities(withoutTags(value)).trim() ? markFormatted(value) : ''
}

// ── Which fields ─────────────────────────────────────────────────────────────

const WHOLE_CONTENT = /^\s*(\{\{\s*([A-Za-z_]\w*)\s*\}\})\s*$/
const CLOSING = '</mj-text>'
const NO_SCAN = { source: '', uses: [], other: new Set() }

// Kept against each element scan, so these live and go with templateElements' cache and its byte limit.
const scans = new WeakMap()
/**
 * Where each name is the whole content of an <mj-text>, and the names the template uses any other way.
 * A template the element scan gave up on (too big, too much work) has neither: its fields stay plain.
 */
function scanTemplate(template) {
  const source = String(template ?? '')
  const elements = templateElements(source)
  if (elements.complete === false) return NO_SCAN
  const cached = scans.get(elements)
  if (cached) return cached
  const whole = new Map()
  for (const element of elements.elements) {
    if (element.tag !== 'mj-text') continue
    const closing = element.end - CLOSING.length
    if (closing < element.open) continue
    const match = WHOLE_CONTENT.exec(source.slice(element.open, closing))
    if (match) {
      const start = element.open + match[0].indexOf('{{')
      whole.set(start, { key: match[2], start, end: start + match[1].length })
    }
  }
  const uses = [], other = new Set()
  for (const tag of templateTags(source)) {
    const { inner, start } = tag
    if (inner.startsWith('!') || inner.startsWith('/') || inner === 'else') continue
    const raw = source.startsWith('{{{', start)
    if (!raw && whole.has(start)) { uses.push(whole.get(start)); continue }
    // A condition only asks whether there's any text, which formatting doesn't change.
    if (!raw && /^#(?:if|unless)\s+[A-Za-z_]\w*$/.test(inner)) continue
    for (const word of inner.replace(/^#\S+/, '').split(/\s+/)) {
      other.add(word.replace(/^(?:\.\.\/)+/, '').replace(/^this\./, '').split(/[.[]/)[0])
    }
  }
  const scan = { source, uses, other }
  scans.set(elements, scan)
  return scan
}

/** The standard layout rows: their row text is stored as HTML already (validate.js itemSchema). */
export const hasRichRowText = component => /^ueds_layout_[1-6]$/.test(component?.key || '')

const FIELD_LIMITS = { count: 4096, depth: 16 }
const NONE = new Set()
const plans = new WeakMap()
function planFor(component) {
  const fields = component?.fields
  if (!Array.isArray(fields) || !component.template) return { keys: NONE, component }
  const cached = plans.get(fields)
  if (cached?.template === component.template && cached.key === component.key) return cached
  const remember = (keys, promoted) => {
    const plan = { template: component.template, key: component.key, keys, component: promoted }
    plans.set(fields, plan)
    return plan
  }
  if (hasRichRowText(component)) return remember(NONE, component)
  const { source, uses, other } = scanTemplate(component.template)
  if (!uses.length) return remember(NONE, component)
  // A template's {{title}} can mean a list item's title or the section's, so a name counts only if
  // every field by that name is plain text.
  const text = new Set(), notText = new Set(), pending = [[fields, 0]]
  let count = 0
  while (pending.length) {
    const [list, depth] = pending.pop()
    for (const field of list) {
      if (++count > FIELD_LIMITS.count || depth > FIELD_LIMITS.depth) return remember(NONE, component)
      if (field?.type === 'text') text.add(field.key)
      else notText.add(field?.key)
      if (field?.type === 'list' && Array.isArray(field.item_fields)) pending.push([field.item_fields, depth + 1])
    }
  }
  const keys = new Set(uses.map(use => use.key).filter(key => !other.has(key) && text.has(key) && !notText.has(key)))
  if (!keys.size) return remember(NONE, component)
  let template = '', last = 0
  for (const use of uses) {
    if (!keys.has(use.key)) continue
    template += `${source.slice(last, use.start)}{{{${use.key}}}}`
    last = use.end
  }
  const promote = list => list.map(field => field?.type === 'text' && keys.has(field.key) ? { ...field, type: 'rich_text' } : field?.type === 'list' ? { ...field, item_fields: promote(field.item_fields || []) } : field)
  return remember(keys, { ...component, template: template + source.slice(last), fields: promote(fields) })
}

/** The names of the text fields that take formatting (in a list too: a template's {{title}} doesn't say which). */
export const richTextKeys = component => planFor(component).keys

/**
 * The component as it renders: those fields rich_text and printed raw, so their values have to be HTML.
 * The component itself when it has none. Never saved.
 */
export const richTextComponent = component => planFor(component).component
