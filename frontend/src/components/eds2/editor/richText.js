// String-level twin of sanitizeRichText in backend/services/eds2/validate.js, used to draw
// row text on the local canvas before the server render returns. The server stays
// authoritative; this only has to be at least as strict and produce the same markup.

import { addressOf, holdAttributeTags, isSafeLink } from '../../../../../shared/edsLinkTags.mjs'

const ALLOWED = new Set(['b', 'strong', 'i', 'em', 'u', 's', 'strike', 'br', 'a', 'sup', 'sub', 'span'])
const COLOR_VALUE = /^(#[0-9a-f]{3}|#[0-9a-f]{6}|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\))$/i
const escapeAttr = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const escapeText = text => text.replace(/&(?!(?:[a-zA-Z]+|#\d+|#x[0-9a-fA-F]+);)/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export const isRowLink = value => isSafeLink(value)

export function safeSpanStyle(style) {
  return String(style || '').split(';').map(declaration => {
    const match = /^\s*(color|background-color)\s*:\s*(.+?)\s*$/i.exec(declaration)
    return match && COLOR_VALUE.test(match[2]) ? `${match[1].toLowerCase()}:${match[2].replace(/\s+/g, '')}` : null
  }).filter(Boolean).join(';')
}

export function sanitizeRowHTML(input) {
  const html = holdAttributeTags(String(input ?? ''))
  const tagRe = /<\/?([a-zA-Z0-9]+)\b([^<>]*)>/g
  let out = '', last = 0, m
  while ((m = tagRe.exec(html))) {
    out += escapeText(html.slice(last, m.index))
    last = tagRe.lastIndex
    const tag = m[1].toLowerCase()
    if (!ALLOWED.has(tag)) continue
    const name = tag === 'strike' ? 's' : tag
    const style = /style\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(m[2])
    if (tag === 'br') out += '<br />'
    else if (m[0].startsWith('</')) out += `</${name}>`
    else if (tag === 'span') {
      const safe = safeSpanStyle(style ? style[1] ?? style[2] : '')
      out += safe ? `<span style="${safe};">` : '<span>'
    } else if (tag === 'a') {
      const href = /href\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(m[2])
      const url = addressOf(href ? href[1] ?? href[2] : '')
      const safeStyle = (style ? style[1] ?? style[2] : '').split(';').map(d => d.trim())
        .filter(d => /^(color|text-decoration|font-weight|font-style)\s*:\s*[#a-z0-9 ,.()%-]+$/i.test(d)).join(';')
      out += isRowLink(url) ? `<a href="${escapeAttr(url)}"${safeStyle ? ` style="${safeStyle};"` : ''}>` : '<a>'
    } else out += `<${name}>`
  }
  return out + escapeText(html.slice(last))
}

/** Plain characters only, for labels such as the layer list. */
export const rowTextPlain = html => String(html ?? '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '')
  .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
