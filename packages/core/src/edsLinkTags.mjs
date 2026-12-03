/**
 * Links can hold ESP merge tags in any language Builder exports to, on their own, around a path or inside a real
 * address. This reads where those tags are, says whether a link is safe, and keeps a double quote inside a tag from
 * ending the HTML attribute the tag sits in. Used in the browser and on the server, so both read a link the same way.
 *
 * The languages, from services/eds2/personalize.js and shared/edsTagSyntax.mjs:
 *   {{ }} {{{ }}}  Liquid, Django, Jinja, HubL, Handlebars, ZML, Go templates; Braze nests ${...} inside them
 *   {% %}          Liquid, Django, Jinja, HubL, ZML
 *   %%= =%% %%[ ]%% %%x%%   AMPscript and personalization strings; Pardot and Acoustic use %%x%% too
 *   *| |*          Mailchimp          [[ ]]  Mailjet          [% %]  Netcore          <% %>  ERB-style
 *   {x} {if x}     Zephyr             {$x}   MailerLite       ${x}   Velocity
 *   %X%            ActiveCampaign     @X@ $X$  Dotdigital     #SPX   Acoustic's own links
 */

const WORD = /[A-Za-z0-9_]/
const closes = [
  ['%%=', '=%%'], ['%%[', ']%%'], ['{%', '%}'], ['*|', '|*'], ['[[', ']]'], ['[%', '%]'], ['<%', '%>'],
]

// All of this runs in linear time. A closing mark is looked for only if there is one further on, and finding it uses up
// everything up to it, so a value of '{{' repeated can't send every opening rescanning to the end.
let lastSeen = { text: null, marks: {} }
function closesAfter(text, mark, from) {
  if (lastSeen.text !== text) lastSeen = { text, marks: {} }
  if (lastSeen.marks[mark] === undefined) lastSeen.marks[mark] = text.lastIndexOf(mark)
  return lastSeen.marks[mark] >= from
}

// Where the closing mark is, past any quoted string in the tag. A stray apostrophe (Customer's Name) can't hide it.
function closeOf(text, from, mark) {
  if (!closesAfter(text, mark, from)) return -1
  let quote = null
  for (let i = from; i < text.length; i++) {
    const c = text[i]
    if (quote) { if (c === quote) quote = null; continue }
    if (c === '"' || c === "'") { quote = c; continue }
    if (text.startsWith(mark, i)) return i + mark.length
  }
  return text.indexOf(mark, from) + mark.length
}

// {{ }} and {{{ }}}, with Braze's ${...} held inside them: {{preference_center.${name}}}
function closeOfBraces(text, start) {
  if (!closesAfter(text, '}}', start + 2)) return -1
  let width = 2
  while (text[start + width] === '{') width++
  if (!closesAfter(text, '}}', start + width)) return -1
  const scan = strings => {
    let depth = 0, quote = null
    for (let i = start + width; i < text.length; i++) {
      const c = text[i]
      if (quote) { if (c === quote) quote = null; continue }
      if (strings && (c === '"' || c === "'")) { quote = c; continue }
      if (c === '$' && text[i + 1] === '{') { depth++; i++; continue }
      if (c === '}') {
        if (depth) { depth--; continue }
        if (text[i + 1] === '}') {
          let end = i + 2
          for (let more = width - 2; more > 0 && text[end] === '}'; more--) end++
          return end
        }
      }
    }
    return -1
  }
  const end = scan(true)
  if (end >= 0) return end
  const plain = scan(false)
  return plain >= 0 ? plain : text.indexOf('}}', start + width) + 2
}

// One brace is also how plain text might read, so it's a tag only if it can't be anything else: { and < stop it at once.
function closeOfOneBrace(text, from) {
  let quote = null
  for (let i = from; i < text.length; i++) {
    const c = text[i]
    if (c === '{' || c === '<' || c === '>') return -1
    if (quote) { if (c === quote) quote = null; continue }
    if (c === '"' || c === "'") { quote = c; continue }
    if (c === '}') return /\s[\w:-]+="/.test(text.slice(from, i)) ? -1 : i + 1
  }
  return -1
}

/** The merge tag starting at this position, as where it ends, or -1. */
export function tagEndAt(text, i) {
  const c = text[i], next = text[i + 1]
  if (c !== '{' && c !== '%' && c !== '*' && c !== '[' && c !== '<' && c !== '$' && c !== '@') return -1
  if (c === '{' && next === '{') return closeOfBraces(text, i)
  for (const [open, close] of closes) if (text.startsWith(open, i)) return closeOf(text, i + open.length, close)
  if (c === '%' && next === '%') {
    if (!closesAfter(text, '%%', i + 2)) return -1
    const end = text.indexOf('%%', i + 2)
    return end > i + 2 && !/[%<>"]/.test(text.slice(i + 2, end)) ? end + 2 : -1
  }
  if (c === '$' && next === '{') {
    if (!closesAfter(text, '}', i + 2)) return -1
    return text.indexOf('}', i + 2) + 1
  }
  if (c === '{' && (next === '$' || next === '/' || WORD.test(next || ''))) return closeOfOneBrace(text, i + 1)
  if (c === '%' || c === '@' || c === '$') {
    const match = (c === '%' ? /^%[A-Z][A-Z0-9_]*%/ : c === '@' ? /^@[A-Z][A-Z0-9_]*@/ : /^\$[A-Z][A-Z0-9_]*\$/).exec(text.slice(i, i + 80))
    return match ? i + match[0].length : -1
  }
  return -1
}

/** A value as its parts in order: { tag, text }. */
export function linkParts(value) {
  const text = String(value ?? ''), parts = []
  let last = 0
  for (let i = 0; i < text.length; i++) {
    const end = tagEndAt(text, i)
    if (end < 0) continue
    if (i > last) parts.push({ tag: false, text: text.slice(last, i) })
    parts.push({ tag: true, text: text.slice(i, end) })
    last = end
    i = end - 1
  }
  if (last < text.length) parts.push({ tag: false, text: text.slice(last) })
  return parts
}

const entities = text => text.replace(/&quot;|&#0*34;|&#x0*22;/gi, '"').replace(/&apos;|&#0*39;|&#x0*27;/gi, "'").replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&amp;/gi, '&')
const SCRIPT = /(?:javascript|vbscript)\s*:/i
const SAFE_START = /^(?:https?:\/\/|mailto:|tel:)/i, SAFE_IMAGE_START = /^https?:\/\//i
const STRING = /"([^"]*)"|'([^']*)'/g
const UNSAFE_STRING = /^\s*(?:data|file|blob|about)\s*:/i

/**
 * What's wrong with a link, in words to show at its field, or '' when it's fine. Nothing here guesses what a tag prints
 * when it sends, so what a person can read is what's checked: the text around the tags, and any address written in a tag.
 */
export function linkProblem(value, { image = false } = {}) {
  if (typeof value !== 'string') return 'Add a link.'
  const link = value.trim()
  if (!link) return 'Add a link.'
  if (/[\u0000-\u0008\u000e-\u001f\u007f]/.test(link)) return 'Take the line break out of this link.'
  if (!image && /^#SP[A-Z]+#?$/.test(link)) return ''
  const parts = linkParts(link)
  const tags = parts.filter(part => part.tag), texts = parts.filter(part => !part.tag)
  if (!tags.length && /[\u0009-\u000d]/.test(link)) return 'Take the line break out of this link.'
  const refused = 'That kind of link can’t be used. Use an https:// address or a merge tag.'
  // A script address in a tag, whole or built from its strings: {{ x | default: "javascript:..." }}, 'java' and 'script:...'
  for (const part of tags) {
    const tag = entities(part.text)
    const strings = [...tag.matchAll(STRING)].map(([, double, single]) => double ?? single)
    if (SCRIPT.test(tag.replace(/\s/g, '')) || SCRIPT.test(strings.join('').replace(/\s/g, '')) || strings.some(text => UNSAFE_STRING.test(text))) return refused
  }
  // Tags opened and not closed read as plain text, and they'd reach the ESP that way.
  if (texts.some(part => /\{\{|\{%|%%=|\*\||\[\[|\[%/.test(part.text))) return 'A merge tag in this link isn’t closed. Check its closing marks.'
  if (!tags.length) {
    if (/[<>]/.test(link)) return refused
    if (/\s/.test(link)) return 'Take the spaces out of this link. Only a merge tag can have spaces in it.'
    return (image ? SAFE_IMAGE_START : SAFE_START).test(link) ? '' : image ? 'Use an https:// address or a merge tag.' : 'Start it with https://, mailto: or tel:, or with a merge tag.'
  }
  for (const [index, part] of parts.entries()) {
    if (part.tag) continue
    // Space around a tag is how logic gets laid out, and browsers trim it from a link. Space in an address isn't.
    const text = part.text.trim()
    if (!text) continue
    if (/\s/.test(text)) return 'Take the spaces out of this link. Only a merge tag can have spaces in it.'
    if (/[<>]/.test(text)) return refused
    // After a tag anything can follow it as a path, but no other scheme, written plainly or hidden in an entity.
    if (/&(?!amp;)[#a-z0-9]+;/i.test(text)) return refused
    const scheme = /^[a-z][a-z0-9+.-]*:/i.exec(text)
    if (scheme && !(image ? SAFE_IMAGE_START : SAFE_START).test(text)) return refused
    if (index === 0 && !scheme) return 'Start it with https://, mailto: or tel:, or with a merge tag.'
    // A tag that prints "javascript" and then this.
    if (text.startsWith(':')) return refused
  }
  return ''
}

export const isSafeLink = (value, options) => linkProblem(value, options) === ''

/**
 * Walks HTML or MJML and hands each part of an attribute value that's a merge tag to change(). A double quote there would
 * end the attribute for anything reading it as HTML, so nothing can find the attribute's end without knowing where tags are.
 */
export function mapAttributeTags(markup, change) {
  const source = String(markup ?? '')
  if (!/[{%*[@$]/.test(source)) return source
  let out = '', last = 0, i = 0
  while ((i = source.indexOf('<', i)) >= 0) {
    if (source.startsWith('<!--', i)) { const end = source.indexOf('-->', i + 4); if (end < 0) break; i = end + 3; continue }
    if (!/[a-zA-Z]/.test(source[i + 1] || '')) { i++; continue }
    let at = i + 1
    while (at < source.length && !/[\s/>]/.test(source[at])) at++
    // Each attribute in this opening tag.
    while (at < source.length) {
      while (at < source.length && /[\s/]/.test(source[at])) at++
      if (source[at] === '>' || at >= source.length) break
      while (at < source.length && !/[\s=>/]/.test(source[at])) at++
      while (at < source.length && /\s/.test(source[at])) at++
      if (source[at] !== '=') continue
      at++
      while (at < source.length && /\s/.test(source[at])) at++
      const quote = source[at]
      if (quote !== '"' && quote !== "'") { while (at < source.length && !/[\s>]/.test(source[at])) at++; continue }
      at++
      while (at < source.length && source[at] !== quote) {
        const end = tagEndAt(source, at)
        if (end > at) {
          const tag = source.slice(at, end), changed = change(tag, quote)
          if (changed !== tag) { out += source.slice(last, at) + changed; last = end }
          at = end
        } else at++
      }
      at++
    }
    i = at
  }
  return last ? out + source.slice(last) : source
}

/** A double quote in a merge tag, in an attribute, written so the attribute holds. The export puts it back (linkTags.js). */
export const guardTagQuotes = markup => mapAttributeTags(markup, (tag, quote) => quote === '"' && tag.includes('"') ? tag.replace(/"/g, '&quot;') : tag)

/** Attributes as a regular expression can read them: what's in a merge tag can't end the attribute or the HTML tag. */
export const holdAttributeTags = markup => mapAttributeTags(markup, (tag, quote) => tag.replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(quote === '"' ? /"/g : /'/g, quote === '"' ? '&quot;' : '&#39;'))
/** An href as written in HTML, as the address it means. */
export const addressOf = href => String(href ?? '').replace(/&(?:amp|#0*38|#x0*26);/gi, '&')
  .replace(/&quot;|&#0*34;|&#x0*22;/gi, '"').replace(/&#0*39;|&apos;|&#x0*27;/gi, "'").replace(/&lt;/gi, '<').replace(/&gt;/gi, '>')
