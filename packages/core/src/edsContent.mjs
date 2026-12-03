import { productStyle, productPreview, renderProductPreview } from './edsProductFeed.mjs'
import { parseDocument } from 'htmlparser2'
import { isSafeLink, linkProblem } from './edsLinkTags.mjs'
import { ITEM_SIDE_PADDING, itemContentWidth } from './edsLayoutStyle.mjs'

export const BASIC_KINDS = ['text', 'image', 'button', 'divider', 'spacer']
export const ADVANCED_KINDS = ['social', 'table', 'nested', 'html', 'zembula', 'carousel', 'accordion', 'navbar', 'product_feed']
// MJML's own elements: they sit in a column as themselves, so they can't sit in a nested section's HTML.
export const MJML_ELEMENT_KINDS = ['carousel', 'accordion', 'navbar']
// Outlook doesn't wrap a navbar's links, so more than this could push the email wider.
export const NAVBAR_MAX_LINKS = 6
// Only a row's own column can hold these: a nested section is HTML, not MJML.
export const rowColumnOnly = kind => kind === 'nested' || kind === 'product_feed' || MJML_ELEMENT_KINDS.includes(kind)
export const CONTENT_KINDS = [...BASIC_KINDS, ...ADVANCED_KINDS]
export const CONTENT_LABELS = { text: 'Text', image: 'Image', button: 'Button', divider: 'Divider', spacer: 'Spacer', social: 'Social', table: 'Table', nested: 'Nested section', html: 'HTML', zembula: 'Zembula', carousel: 'Carousel', accordion: 'Accordion', navbar: 'Navbar', product_feed: 'Klaviyo Feed' }
const object = value => !!value && typeof value === 'object' && !Array.isArray(value)
const RESERVED_MARKS = /[\u2062-\u2064\u200b-\u200d\u2060]/g
const escape = value => String(value ?? '').replace(RESERVED_MARKS, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
const MERGE = /^(?:\{\{[\s\S]+\}\}|\{%[\s\S]+%\}|\*\|[\s\S]+\|\*|%%[\s\S]+%%|\[\[[\s\S]+\]\])$/
export function isSafeContentURL(value, image = false) {
  return isSafeLink(value, { image })
}
// A background's address goes into CSS too, so outside a merge tag it can't hold what would end the url().
export const isSafeBackgroundURL = value => isSafeContentURL(value, true) && !/['"()\\;]/.test(value.replace(/\{\{[\s\S]*?\}\}|\{%[\s\S]*?%\}|\*\|[\s\S]*?\|\*|%%[\s\S]*?%%|\[\[[\s\S]*?\]\]/g, ''))
const ALLOWED = new Set(['a', 'b', 'strong', 'i', 'em', 'u', 's', 'strike', 'br', 'hr', 'p', 'div', 'span', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'blockquote', 'sup', 'sub', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th', 'caption', 'img'])
const OMIT = new Set(['script', 'style', 'iframe', 'object', 'embed', 'svg', 'math', 'template', 'noscript', 'form', 'input', 'button', 'textarea', 'select', 'option', 'video', 'audio', 'source', 'link', 'meta', 'base'])
const VOID = new Set(['br', 'hr', 'img'])
const COLOR = /^(?:#[0-9a-f]{3,8}|transparent|black|white|red|blue|green|gray|grey|inherit|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\))$/i
const LENGTH = /^(?:0|\d{1,4}(?:\.\d{1,2})?(?:px|%|em|rem))$/
function safeCSS(css, dropped) {
  const out = []
  for (const part of String(css).split(';')) {
    if (!part.trim()) continue
    const m = /^\s*([a-z-]+)\s*:\s*(.*?)\s*$/i.exec(part)
    if (!m || /[\\{}<>@]|\/\*|!important/i.test(m[2])) { dropped.push('unsafe style'); continue }
    const name = m[1].toLowerCase(), value = m[2]
    let valid = false
    if (/^(?:color|background-color|border-color)$/.test(name)) valid = COLOR.test(value)
    else if (/^(?:width|max-width|min-width|height|max-height|min-height|font-size|letter-spacing)$/.test(name)) valid = LENGTH.test(value) || /^(auto|inherit)$/.test(value)
    else if (/^(?:padding|margin)(?:-(?:top|right|bottom|left))?$/.test(name)) valid = value.split(/\s+/).length <= 4 && value.split(/\s+/).every(v => LENGTH.test(v) || v === 'auto')
    else if (/^border(?:-(?:top|right|bottom|left))?$/.test(name)) valid = /^\d{1,2}px (?:solid|dashed|dotted) (?:#[0-9a-f]{3,8}|transparent|black|white)$/i.test(value) || value === '0' || value === 'none'
    else if (name === 'border-radius') valid = value.split(/\s+/).length <= 4 && value.split(/\s+/).every(v => LENGTH.test(v))
    else if (name === 'border-collapse') valid = /^(collapse|separate)$/.test(value)
    else if (name === 'border-spacing') valid = LENGTH.test(value)
    else if (name === 'font-family') valid = /^[a-z0-9 ,'-]{1,160}$/i.test(value)
    else if (name === 'font-weight') valid = /^(normal|bold|[1-9]00)$/.test(value)
    else if (name === 'font-style') valid = /^(normal|italic)$/.test(value)
    else if (name === 'line-height') valid = LENGTH.test(value) || /^(?:[1-3](?:\.\d{1,2})?|normal)$/.test(value)
    else if (name === 'text-align') valid = /^(left|center|right|justify)$/.test(value)
    else if (name === 'vertical-align') valid = /^(top|middle|bottom|baseline)$/.test(value)
    else if (name === 'text-decoration') valid = /^(none|underline|line-through)$/.test(value)
    else if (name === 'text-transform') valid = /^(none|uppercase|lowercase|capitalize)$/.test(value)
    else if (name === 'direction') valid = /^(ltr|rtl)$/.test(value)
    else if (name === 'display') valid = /^(block|inline|inline-block|table|table-row|table-cell)$/.test(value)
    else if (name === 'table-layout') valid = /^(auto|fixed)$/.test(value)
    else if (name === 'word-break') valid = /^(normal|break-all|keep-all)$/.test(value)
    if (valid) out.push(`${name}:${value}`)
    else dropped.push(`style ${name}`)
  }
  return out.join(';')
}
/** Strict email fragment sanitizer. User markup cannot create editor classes/IDs, stylesheets or executable elements. */
export function sanitizeContentHTML(input) {
  const dropped = []
  const source = String(input ?? '').slice(0, 50000)
  if (String(input ?? '').length > 50000) dropped.push('content over 50000 characters')
  const root = parseDocument(source, { decodeEntities: true })
  const visit = (node, depth = 0) => {
    if (depth > 40) { dropped.push('deep markup'); return '' }
    if (node.type === 'text') {
      if (/[\u2062-\u2064\u200b-\u200d\u2060]/.test(node.data)) dropped.push('reserved editor markers')
      return escape(node.data)
    }
    if (!node.name) return (node.children || []).map(n => visit(n, depth + 1)).join('')
    const tag = node.name.toLowerCase()
    if (OMIT.has(tag)) { dropped.push(tag); return '' }
    const children = () => (node.children || []).map(n => visit(n, depth + 1)).join('')
    if (!ALLOWED.has(tag)) { dropped.push(tag); return children() }
    const attrs = []
    for (const [key, raw] of Object.entries(node.attribs || {})) {
      const name = key.toLowerCase(), value = String(raw)
      let safe = null
      if (name === 'style') safe = safeCSS(value, dropped) || null
      else if (name === 'href' && tag === 'a' && isSafeContentURL(value)) safe = value.trim()
      else if (name === 'src' && tag === 'img' && isSafeContentURL(value, true)) safe = value.trim()
      else if (['alt', 'title'].includes(name)) safe = value.slice(0, 1000)
      else if (name === 'dir' && /^(ltr|rtl)$/.test(value)) safe = value
      else if (name === 'align' && /^(left|center|right)$/.test(value)) safe = value
      else if (name === 'valign' && /^(top|middle|bottom)$/.test(value)) safe = value
      else if (['width', 'height'].includes(name) && /^\d{1,4}%?$/.test(value)) safe = value
      else if (['colspan', 'rowspan'].includes(name) && /^(?:[1-9]|1\d|20)$/.test(value)) safe = value
      else if (['cellpadding', 'cellspacing', 'border'].includes(name) && /^\d{1,2}$/.test(value)) safe = value
      else if (name === 'role' && value === 'presentation') safe = value
      else if (name === 'scope' && tag === 'th' && /^(col|row)$/.test(value)) safe = value
      else if (name === 'bgcolor' && COLOR.test(value)) safe = value
      if (safe !== null) attrs.push(`${name}="${escape(safe)}"`)
      else dropped.push(`${tag}[${name}]`)
    }
    return `<${tag}${attrs.length ? ' ' + attrs.join(' ') : ''}>${VOID.has(tag) ? '' : children() + `</${tag}>`}`
  }
  return { html: root.children.map(node => visit(node)).join(''), dropped: [...new Set(dropped)] }
}

// Social icons Builder hosts: one PNG per network and style (backend/eds2-seed/social, 96px for
// sharp retina display). A link with a `network` uses the set; its own `icon` replaces it.
export const SOCIAL_NETWORKS = [
  { key: 'facebook', label: 'Facebook', example: 'https://facebook.com/yourbrand' },
  { key: 'instagram', label: 'Instagram', example: 'https://instagram.com/yourbrand' },
  { key: 'x', label: 'X', example: 'https://x.com/yourbrand' },
  { key: 'linkedin', label: 'LinkedIn', example: 'https://linkedin.com/company/yourbrand' },
  { key: 'tiktok', label: 'TikTok', example: 'https://tiktok.com/@yourbrand' },
  { key: 'youtube', label: 'YouTube', example: 'https://youtube.com/@yourbrand' },
  { key: 'pinterest', label: 'Pinterest', example: 'https://pinterest.com/yourbrand' },
  { key: 'threads', label: 'Threads', example: 'https://threads.net/@yourbrand' },
]
export const SOCIAL_STYLES = [['color', 'Color'], ['black', 'Black'], ['white', 'White'], ['plain', 'Plain']]
export const SOCIAL_DEFAULT_NETWORKS = ['facebook', 'instagram', 'x', 'linkedin', 'tiktok']
export const SOCIAL_ICON_ROUTE = '/eds2-assets/social'
const NETWORK_KEYS = SOCIAL_NETWORKS.map(network => network.key)
const STYLE_KEYS = SOCIAL_STYLES.map(([key]) => key)
/** The hosted icon for a network in a style, on this Builder's address (`assetBase`, e.g. https://app.emaillove.com). */
export const socialIconUrl = (assetBase, style, network) => assetBase && NETWORK_KEYS.includes(network) ? `${assetBase.replace(/\/$/, '')}${SOCIAL_ICON_ROUTE}/${STYLE_KEYS.includes(style) ? style : 'color'}/${network}.png` : ''
/** A new social link for a network, its icon in the block's style. */
export const socialLink = (network, style = 'color', assetBase = '') => ({ network, label: SOCIAL_NETWORKS.find(item => item.key === network)?.label || 'Social profile', url: '', icon: socialIconUrl(assetBase, style, network) })

export const INTERACTIVE_ICON_ROUTE = '/eds2-assets/ueds/icons'
export const interactiveIcon = (assetBase, name) => `${String(assetBase || '').replace(/\/$/, '')}${INTERACTIVE_ICON_ROUTE}/${name}.png`
const PLACEHOLDER_IMAGE = assetBase => `${String(assetBase || '').replace(/\/$/, '')}/eds2-assets/ueds/images/hero-placeholder.png`
export function createAdvancedContent(kind, idFactory = () => globalThis.crypto.randomUUID(), { assetBase = '' } = {}) {
  if (kind === 'product_feed') return { provider: 'klaviyo', accountId: '', sourceTemplateId: '', sourceBlockId: '', feed: '', columns: 2, rows: 1, showTitle: true, showPrice: true, showButton: true, buttonText: 'Shop now' }
  if (kind === 'carousel') return { images: [1, 2, 3].map(() => ({ id: idFactory(), src: PLACEHOLDER_IMAGE(assetBase), alt: 'Replace this placeholder image', href: '' })), previous: interactiveIcon(assetBase, 'carousel-previous'), next: interactiveIcon(assetBase, 'carousel-next') }
  if (kind === 'navbar') return { links: ['Shop', 'About', 'Contact'].map(label => ({ id: idFactory(), label, url: '' })), align: 'center', color: '', size: 16, bold: false, underline: false, gap: 20 }
  if (kind === 'accordion') return { rows: [1, 2].map(n => ({ id: idFactory(), title: `Question ${n}`, body: 'Add your answer here.' })), open: interactiveIcon(assetBase, 'accordion-open'), close: interactiveIcon(assetBase, 'accordion-close') }
  // Social starts with the usual networks, each with its icon, ready for their links.
  if (kind === 'social') return { style: 'color', links: SOCIAL_DEFAULT_NETWORKS.map(network => socialLink(network, 'color', assetBase)), align: 'center', size: 32, gap: 12 }
  if (kind === 'table') return { rows: [['Header 1', 'Header 2'], ['Cell', 'Cell']], header: true, borderColor: '#d4d4d8', cellPadding: 8 }
  if (kind === 'html') return { html: '' }
  if (kind === 'zembula') return { src: '', href: '', alt: '', previewSrc: '' }
  if (kind === 'nested') return { columns: [{ id: idFactory(), items: [] }, { id: idFactory(), items: [] }], stackOnMobile: true }
  return {}
}

export function normalizeContent(kind, raw, options = {}) {
  const errors = [], warnings = []
  if (!ADVANCED_KINDS.includes(kind)) return { value: {}, errors: ['Unsupported content type.'], warnings }
  if (!object(raw)) return { value: {}, errors: ['Content settings must be an object.'], warnings }
  const str = (value, label, max, fallback = '') => {
    if (value === undefined) return fallback
    if (typeof value !== 'string') { errors.push(`${label} must be text.`); return fallback }
    if (value.length > max) errors.push(`${label} allows at most ${max} characters.`)
    return value.slice(0, max)
  }
  const url = (value, label, image = false) => { const text = str(value, label, 4000).trim(); const problem = text ? linkProblem(text, { image }) : ''; if (problem) errors.push(`${label}: ${problem}`); return text }
  const num = (value, fallback, min, max, label) => { if (value === undefined) return fallback; if (!Number.isInteger(value) || value < min || value > max) { errors.push(`${label} must be between ${min} and ${max}.`); return fallback }; return value }
  const bool = (value, fallback, label) => { if (value === undefined) return fallback; if (typeof value !== 'boolean') { errors.push(`${label} must be true or false.`); return fallback }; return value }
  let value = {}
  if (kind === 'product_feed') {
    const keys = new Set(['provider', 'accountId', 'sourceTemplateId', 'sourceBlockId', 'feed', 'columns', 'rows', 'showTitle', 'showPrice', 'showButton', 'buttonText', 'style', 'preview'])
    if (Object.keys(raw).some(key => !keys.has(key))) errors.push('Unsupported product feed setting.')
    if (raw.provider !== 'klaviyo') errors.push('Product feeds require Klaviyo.')
    const accountId = str(raw.accountId, 'Klaviyo account', 32)
    const sourceTemplateId = str(raw.sourceTemplateId, 'Source template ID', 128)
    const sourceBlockId = str(raw.sourceBlockId, 'Source product block ID', 128)
    const feed = str(raw.feed, 'Product feed reference', 200)
    if (accountId && !/^[wa][1-9]\d{0,14}$/.test(accountId)) errors.push('Choose a connected Klaviyo account.')
    for (const [id, label] of [[sourceTemplateId, 'Source template'], [sourceBlockId, 'Source product block']]) if (id && !/^[A-Za-z0-9_-]{1,128}$/.test(id)) errors.push(`${label} ID is invalid.`)
    if (feed && /[\u0000-\u001f\u007f<>]/.test(feed)) errors.push('Product feed reference is invalid.')
    const bound = [accountId, sourceTemplateId, sourceBlockId, feed].filter(Boolean).length
    if (bound && bound !== 4) errors.push('Choose a product feed from an existing native Klaviyo template.')
    if (!bound) warnings.push('Choose a product feed for the Klaviyo Feed before exporting.')
    if (options.nested === true) errors.push('A product feed must sit in a row’s column, not a nested section.')
    value = { provider: 'klaviyo', accountId, sourceTemplateId, sourceBlockId, feed,
      columns: num(raw.columns, 2, 1, 3, 'Product columns'), rows: num(raw.rows, 1, 1, 6, 'Product rows'),
      showTitle: bool(raw.showTitle, true, 'Product titles'), showPrice: bool(raw.showPrice, true, 'Product prices'), showButton: bool(raw.showButton, true, 'Product buttons'), buttonText: str(raw.buttonText, 'Product button text', 80, 'Shop now') }
    if (raw.style !== undefined) value.style = productStyle(raw.style, errors)
    if (raw.preview !== undefined) { const preview = productPreview(raw.preview, value, errors); if (preview) value.preview = preview }
  } else if (kind === 'social') {
    if (!Array.isArray(raw.links) || raw.links.length > 12) errors.push('Social links must be a list of at most 12 links.')
    const links = (Array.isArray(raw.links) ? raw.links.slice(0, 12) : []).map(link => {
      if (!object(link)) { errors.push('Each social link must be an object.'); link = {} }
      if (link.network !== undefined && !NETWORK_KEYS.includes(link.network)) errors.push('Choose a supported social network.')
      return { ...(NETWORK_KEYS.includes(link.network) ? { network: link.network } : {}), label: str(link.label, 'Social label', 80), url: url(link.url, 'Social link'), icon: url(link.icon, 'Social icon', true), ...(link.customIcon === true ? { customIcon: true } : {}) }
    })
    if (raw.align !== undefined && !['left', 'center', 'right'].includes(raw.align)) errors.push('Social alignment must be left, center or right.')
    if (raw.style !== undefined && !STYLE_KEYS.includes(raw.style)) errors.push('Choose a supported icon style.')
    value = { ...(STYLE_KEYS.includes(raw.style) ? { style: raw.style } : {}), links, align: ['left', 'center', 'right'].includes(raw.align) ? raw.align : 'center', size: num(raw.size, 24, 12, 64, 'Icon size'), gap: num(raw.gap, 8, 0, 40, 'Social spacing') }
  } else if (kind === 'table') {
    if (!Array.isArray(raw.rows) || raw.rows.length < 1 || raw.rows.length > 20) errors.push('Tables need between 1 and 20 rows.')
    const rows = (Array.isArray(raw.rows) ? raw.rows.slice(0, 20) : []).map(row => {
      if (!Array.isArray(row) || row.length < 1 || row.length > 8) errors.push('Table rows need between 1 and 8 cells.')
      return (Array.isArray(row) ? row.slice(0, 8) : []).map(cell => str(cell, 'Table cell', 2000))
    })
    if (rows.some(row => row.length !== rows[0]?.length)) errors.push('Every table row must have the same number of cells.')
    if (raw.borderColor !== undefined && !/^#[0-9a-f]{6}$/i.test(raw.borderColor)) errors.push('Table border color must be a six-digit hex color.')
    value = { rows, header: bool(raw.header, true, 'Table header'), borderColor: /^#[0-9a-f]{6}$/i.test(raw.borderColor) ? raw.borderColor : '#d4d4d8', cellPadding: num(raw.cellPadding, 8, 0, 40, 'Cell padding') }
  } else if (kind === 'html') {
    const cleaned = sanitizeContentHTML(str(raw.html, 'HTML', 50000))
    if (cleaned.dropped.length) warnings.push(`Removed unsupported HTML: ${cleaned.dropped.join(', ')}.`)
    value = { html: cleaned.html }
  } else if (kind === 'carousel') {
    if (!Array.isArray(raw.images) || raw.images.length < 1 || raw.images.length > 8) errors.push('A carousel has between 1 and 8 images.')
    const images = (Array.isArray(raw.images) ? raw.images.slice(0, 8) : []).map(image => {
      if (!object(image)) { errors.push('Each carousel image must be an object.'); image = {} }
      return { id: str(image.id, 'Carousel image ID', 100), src: url(image.src, 'Carousel image', true), alt: str(image.alt, 'Carousel alt text', 500), href: url(image.href, 'Carousel link') }
    })
    value = { images, previous: url(raw.previous, 'Previous arrow', true), next: url(raw.next, 'Next arrow', true) }
  } else if (kind === 'accordion') {
    if (!Array.isArray(raw.rows) || raw.rows.length < 1 || raw.rows.length > 12) errors.push('An accordion has between 1 and 12 rows.')
    const rows = (Array.isArray(raw.rows) ? raw.rows.slice(0, 12) : []).map(row => {
      if (!object(row)) { errors.push('Each accordion row must be an object.'); row = {} }
      return { id: str(row.id, 'Accordion row ID', 100), title: str(row.title, 'Accordion title', 200), body: str(row.body, 'Accordion text', 5000) }
    })
    value = { rows, open: url(raw.open, 'Open icon', true), close: url(raw.close, 'Close icon', true) }
  } else if (kind === 'navbar') {
    if (!Array.isArray(raw.links) || raw.links.length < 1 || raw.links.length > NAVBAR_MAX_LINKS) errors.push(`A navbar has between 1 and ${NAVBAR_MAX_LINKS} links.`)
    const links = (Array.isArray(raw.links) ? raw.links.slice(0, NAVBAR_MAX_LINKS) : []).map(link => {
      if (!object(link)) { errors.push('Each navbar link must be an object.'); link = {} }
      return { id: str(link.id, 'Navbar link ID', 100), label: str(link.label, 'Navbar label', 80), url: url(link.url, 'Navbar link') }
    })
    if (raw.align !== undefined && !['left', 'center', 'right'].includes(raw.align)) errors.push('Navbar alignment must be left, center or right.')
    if (raw.color !== undefined && raw.color !== '' && !/^#[0-9a-f]{6}$/i.test(raw.color)) errors.push('Navbar color must be a six-digit hex color.')
    value = { links, align: ['left', 'center', 'right'].includes(raw.align) ? raw.align : 'center', color: /^#[0-9a-f]{6}$/i.test(raw.color) ? raw.color : '', size: num(raw.size, 16, 10, 40, 'Navbar text size'), bold: bool(raw.bold, false, 'Navbar bold'), underline: bool(raw.underline, false, 'Navbar underline'), gap: num(raw.gap, 20, 0, 80, 'Navbar spacing') }
  } else if (kind === 'zembula') value = { src: url(raw.src, 'Zembula image', true), href: url(raw.href, 'Zembula click-through'), alt: str(raw.alt, 'Zembula alt text', 500), previewSrc: url(raw.previewSrc, 'Zembula preview image', true) }
  else if (kind === 'nested') {
    if (options.nested === true) errors.push('Nested sections allow one level of nesting.')
    if (!Array.isArray(raw.columns) || raw.columns.length < 1 || raw.columns.length > 4) errors.push('Nested sections need between 1 and 4 columns.')
    const ids = new Set()
    const columns = (Array.isArray(raw.columns) ? raw.columns.slice(0, 4) : []).map(column => {
      if (!object(column)) { errors.push('Each nested column must be an object.'); column = {} }
      const id = str(column.id, 'Nested column ID', 100)
      if (!id || id !== id.trim() || ids.has(id)) errors.push('Nested columns need unique, nonempty IDs.')
      ids.add(id)
      if (!Array.isArray(column.items) || column.items.length > 12) errors.push('Nested columns allow at most 12 items.')
      const items = (Array.isArray(column.items) ? column.items.slice(0, 12) : []).map(item => {
        if (!object(item)) { errors.push('Each nested item must be an object.'); return {} }
        if (!CONTENT_KINDS.includes(item.kind) || item.kind === 'nested') errors.push('Nested sections allow content blocks, but cannot contain another nested section.')
        if (MJML_ELEMENT_KINDS.includes(item.kind)) errors.push('A carousel, accordion or navbar has to sit in a row’s column, not in a nested section.')
        const id = str(item.id, 'Content item ID', 100)
        if (!id || id !== id.trim() || ids.has(id)) errors.push('Nested content needs unique, nonempty IDs.')
        ids.add(id)
        const copy = { ...item, id }
        if (item.kind === 'text') copy.text = str(item.text, 'Nested text', 10000)
        if (item.kind === 'button') { copy.label = str(item.label, 'Button label', 80); copy.url = url(item.url, 'Button link') }
        if (item.kind === 'spacer') copy.height = num(item.height, 24, 0, 200, 'Spacer height')
        if (item.kind === 'image') {
          if (item.image !== undefined && !object(item.image)) errors.push('Image settings must be an object.')
          const image = object(item.image) ? item.image : {}
          copy.image = { src: url(image.src, 'Image source', true), alt: str(image.alt, 'Image alt text', 500), decorative: bool(image.decorative, false, 'Decorative image'), ...(image.preview_src !== undefined ? { preview_src: url(image.preview_src, 'Preview image', true) } : {}) }
        }
        if (ADVANCED_KINDS.includes(item.kind) && item.kind !== 'nested') {
          const cleaned = normalizeContent(item.kind, item.content, { nested: true }); copy.content = cleaned.value; errors.push(...cleaned.errors); warnings.push(...cleaned.warnings)
        }
        return copy
      })
      return { id, items }
    })
    value = { columns, stackOnMobile: bool(raw.stackOnMobile, true, 'Mobile stacking') }
  }
  return { value, errors: [...new Set(errors)], warnings: [...new Set(warnings)] }
}

/**
 * How many of a Social block's icons go on one line in `width` pixels: each takes its size plus half its spacing on
 * each side. All of them when the width isn't known; never fewer than one.
 */
export function socialIconsPerLine(content, width) {
  const count = content?.links?.length || 0
  if (!Number.isFinite(width) || !(width > 0)) return count
  const each = content.size + Math.floor(content.gap / 2) * 2
  return Math.max(1, Math.min(count, Math.floor(width / each)))
}

/**
 * The side padding a Social block keeps, and the room that leaves its icons. `width` is the room they have at the usual
 * padding (`left` and `right`, an item's 16 pixels unless the caller knows otherwise).
 * In a column too narrow for two icons a line at that padding, the padding gives way before the icons go one to a
 * line: only as far as two icons need, down to none, shared between the sides. Nothing changes when two or more
 * already fit, when two can't fit even with no padding, or when the width isn't known.
 */
export function socialFit(content, width, left = ITEM_SIDE_PADDING, right = ITEM_SIDE_PADDING) {
  const usual = { width, left, right }
  if (!Number.isFinite(width)) return usual
  const { value: c } = normalizeContent('social', content)
  const each = c.size + Math.floor(c.gap / 2) * 2, column = width + left + right
  if (!(c.links?.length >= 2) || !(each > 0) || width >= each * 2 || column < each * 2) return usual
  // What two icons leave for the sides, less a pixel: a mail app that rounds the column's width down still fits two.
  const room = Math.max(0, Math.floor(column - each * 2) - 1), half = Math.floor(room / 2)
  const keep = { left: Math.min(left, right < half ? room - right : half), right: Math.min(right, left < half ? room - left : half) }
  return { width: column - keep.left - keep.right, ...keep }
}
/** An item's padding as CSS: 12 pixels above and below, and its sides ("12px 16px" as every item has it by default). */
export const itemPadding = ({ left, right }) => left === right ? `12px ${left}px` : `12px ${right}px 12px ${left}px`

/**
 * An editor placeholder's colors (an empty Zembula image, a Klaviyo Feed, a nested section's empty image…), in previews
 * only: exports and test sends never hold one. A pale box with muted words, or a dark one in a dark mode preview: the
 * frame's color scheme picks (shared/edsFrameColorScheme.mjs). Dark mode's own rules turn an email's words light and
 * darken a light box drawn among them only when they can measure its color (backend/services/eds2/housemjml.js
 * colourBoxes); a light-dark() color is one they leave to the frame.
 */
export const PLACEHOLDER_COLORS = 'background-color:light-dark(#f8fafc,#27272a);color:light-dark(#64748b,#a1a1aa);'

/**
 * Safe HTML only; missing sources become preview placeholders and never synthetic images in export.
 * width: how many pixels across the content has on a desktop (shared/edsLayoutStyle.mjs itemContentWidth), when the
 * caller knows it. Only a Social block's icons use it, to wrap in a column too narrow for one line of them; the caller
 * draws the block's padding, so it passes the width socialFit leaves.
 */
export function renderContentHTML(kind, content, { tokens = {}, mode = 'preview', renderItem, path, width } = {}) {
  const { value: c } = normalizeContent(kind, content)
  const color = /^#[0-9a-f]{3,8}$/i.test(tokens.color?.link || '') ? tokens.color.link : '#1463bf'
  const placeholder = label => mode === 'preview' ? `<div style="padding:20px;text-align:center;${PLACEHOLDER_COLORS}border:1px dashed light-dark(#cbd5e1,#52525b);">${escape(label)}</div>` : ''
  if (kind === 'product_feed') return mode === 'preview'
    ? renderProductPreview(c) || placeholder(c.feed ? `Klaviyo Feed: ${c.columns} ${c.columns === 1 ? 'column' : 'columns'} × ${c.rows} ${c.rows === 1 ? 'row' : 'rows'}. Products are selected at send time; this is a placeholder.` : 'Klaviyo Feed: choose a product feed. Products are selected at send time; this is a placeholder.')
    : `<div data-el-product-feed="${escape(JSON.stringify(Object.fromEntries(Object.entries(c).filter(([key]) => key !== 'preview'))))}"></div>`
  if (kind === 'html') return c.html || placeholder('Add your HTML')
  if (kind === 'social') {
    if (!c.links?.length) return placeholder('Add social links')
    const around = Math.floor(c.gap / 2)
    const icons = c.links.map(link => {
      const label = escape(link.label || 'Social link'), icon = isSafeContentURL(link.icon, true) ? `<img src="${escape(link.icon)}" alt="${label}" width="${c.size}" height="${c.size}" style="display:block;border:0;">` : label
      return isSafeContentURL(link.url) ? `<a href="${escape(link.url)}" style="color:${color};text-decoration:underline;">${icon}</a>` : `<span>${icon}</span>`
    })
    const row = cells => `<table role="presentation" cellspacing="0" cellpadding="0" border="0"${cells.align ? ` align="${cells.align}"` : ''}><tr>${cells.icons.map(icon => `<td style="padding:${around}px;">${icon}</td>`).join('')}</tr></table>`
    // Every icon on one line, as long as the column has room for them (or its width isn't known).
    const perLine = socialIconsPerLine(c, width)
    if (perLine >= icons.length) return row({ icons, align: c.align })
    // A column too narrow for one line: the icons wrap inside it, at the size and spacing they were given. Mail apps
    // that lay out as a browser does wrap them themselves, to whatever width the column has (a column stacked on a
    // phone is as wide as the email). Outlook on Windows doesn't wrap, so it gets its own lines, as many icons on each
    // as the column has room for on a desktop.
    const lines = []
    for (let at = 0; at < icons.length; at += perLine) lines.push(icons.slice(at, at + perLine))
    return `<!--[if mso]><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%">${lines.map(line => `<tr><td align="${c.align}">${row({ icons: line })}</td></tr>`).join('')}</table><![endif]-->`
      + `<!--[if !mso]><!--><div style="text-align:${c.align};">${icons.map(icon => `<span style="display:inline-block;vertical-align:top;padding:${around}px;">${icon}</span>`).join('')}</div><!--<![endif]-->`
  }
  if (kind === 'table') return `<table cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;"><tbody>${(c.rows || []).map((row, i) => `<tr>${row.map(cell => { const tag = c.header && i === 0 ? 'th' : 'td'; return `<${tag}${tag === 'th' ? ' scope="col"' : ''} style="padding:${c.cellPadding}px;border:1px solid ${c.borderColor};text-align:left;">${escape(cell)}</${tag}>` }).join('')}</tr>`).join('')}</tbody></table>`
  // The canvas draws these still, as most mail apps show them. Previews and exports use MJML's own (layoutAdvancedContent.js).
  if (kind === 'carousel') {
    const shown = (c.images || []).filter(image => isSafeContentURL(image.src, true))
    if (!shown.length) return placeholder('Add carousel images')
    return `<img src="${escape(shown[0].src)}" alt="${escape(shown[0].alt)}" style="display:block;width:100%;max-width:100%;height:auto;border:0;"><div style="padding-top:8px;text-align:center;font-size:12px;line-height:16px;color:#64748b;">1 of ${shown.length}</div>`
  }
  if (kind === 'accordion') {
    if (!c.rows?.length) return placeholder('Add accordion rows')
    const border = /^#[0-9a-f]{3,8}$/i.test(tokens.color?.border || '') ? tokens.color.border : '#d4d4d8'
    return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;border-collapse:collapse;border:1px solid ${border};">${c.rows.map(row => `<tr><td style="padding:12px 16px;border-bottom:1px solid ${border};"><div style="font-weight:700;">${escape(row.title)}</div><div style="padding-top:8px;">${escape(row.body).replace(/\n/g, '<br>')}</div></td></tr>`).join('')}</table>`
  }
  if (kind === 'navbar') {
    if (!c.links?.length) return placeholder('Add navbar links')
    const linkColor = c.color || (/^#[0-9a-f]{3,8}$/i.test(tokens.color?.text || '') ? tokens.color.text : '#222222')
    return `<div style="text-align:${c.align};">${c.links.map(link => `<span style="display:inline-block;padding:8px ${Math.floor(c.gap / 2)}px;font-size:${c.size}px;font-weight:${c.bold ? 700 : 400};text-decoration:${c.underline ? 'underline' : 'none'};color:${linkColor};">${escape(link.label)}</span>`).join('')}</div>`
  }
  if (kind === 'zembula') {
    const source = mode === 'preview' && c.previewSrc ? c.previewSrc : c.src
    if (!isSafeContentURL(source, true) || (mode === 'preview' && MERGE.test(source))) return placeholder('Add a Zembula dynamic image')
    const img = `<img src="${escape(source)}" alt="${escape(c.alt)}" style="display:block;width:100%;max-width:100%;height:auto;border:0;">`
    return isSafeContentURL(c.href) ? `<a href="${escape(c.href)}">${img}</a>` : img
  }
  if (kind === 'nested') return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;table-layout:fixed;"><tr>${(c.columns || []).map((column, columnIndex) => {
    const columnPath = path ? `${path}.content.columns[${columnIndex}].items` : null
    return `<td${c.stackOnMobile ? ' class="eds-nested-stack"' : ''}${mode === 'preview' && columnPath ? ` data-eds-column-path="${escape(columnPath)}"` : ''} width="${100 / c.columns.length}%" valign="top" style="width:${100 / c.columns.length}%;vertical-align:top;">${column.items.length ? column.items.map((item, index) => {
      const itemPath = columnPath ? `${columnPath}[${index}]` : null
      const html = renderItem ? renderItem(item, index, columnIndex, itemPath, itemContentWidth(Number.isFinite(width) ? width + ITEM_SIDE_PADDING * 2 : null, c.columns.length)) : ''
      return mode === 'preview' && itemPath ? `<div class="eds-layout-item-nested" data-eds-item-path="${escape(itemPath)}" data-eds-item-id="${escape(item.id)}">${html}</div>` : html
    }).join('') : placeholder('Drop content here')}</td>`
  }).join('')}</tr></table>`
  return ''
}
