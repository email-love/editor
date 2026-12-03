import { sanitizeRichText } from './validate.js'
import { normalizeLayoutTextStyle, textBox } from './layoutTextStyle.js'
import { resolveColour } from './edsDynamicBranding.mjs'

const HEX = /^#[0-9a-f]{6}$/i

export function colorLinks(html, color) {
  if (!HEX.test(color || '')) return html
  return html.replace(/<a href="([^"]*)"(?: style="([^"]*)")?>/g, (full, href, style = '') =>
    /(^|;)\s*color\s*:/i.test(style) ? full : `<a href="${href}" style="color:${color};${style}">`)
}

/**
 * Canonical row text items store sanitized inline HTML, but frozen row templates print
 * `{{text}}` escaped. Swap each text item's body for its sanitized markup, keeping the
 * editor's invisible edit markers that wrap the value in preview renders.
 */
export function applyLayoutRichText(mjml, columns, values, tokens = null) {
  if (!columns) return mjml
  const bodies = new Map()
  columns.forEach((column, columnIndex) => {
    for (const [index, item] of (values[column.key] || []).entries()) {
      if (item.kind !== 'text' || typeof item.text !== 'string') continue
      const style = normalizeLayoutTextStyle(item.text_style).value
      // A link colour may be a dynamic design-system colour by reference: in an export, its marker.
      let html = colorLinks(sanitizeRichText(item.text).html, resolveColour(tokens, style.linkColor))
      if (style.direction === 'rtl') html = `<div dir="rtl" style="direction:rtl;">${html}</div>`
      else if (style.direction === 'ltr') html = `<div dir="ltr" style="direction:ltr;">${html}</div>`
      bodies.set(`eds-layout-item-${columnIndex + 1}-${index}`, { html, style })
    }
  })
  if (!bodies.size) return mjml
  return mjml.replace(/<mj-text\b([^>]*)>([\s\S]*?)<\/mj-text>/g, (full, attributes) => {
    const classes = /\bcss-class="([^"]*)"/.exec(attributes)?.[1]?.split(/\s+/) || []
    const key = classes.find(name => bodies.has(name))
    if (!key) return full
    // A box round the words, in the text's own colour unless it has one (layoutTextStyle.js textBox).
    const { html, style } = bodies.get(key)
    return `<mj-text${attributes}>${textBox(html, style, /\scolor="(#[0-9a-f]{6})"/i.exec(attributes)?.[1], tokens)}</mj-text>`
  })
}
