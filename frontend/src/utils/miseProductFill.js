// ============================================
// Fill a product component from a Mise product
// ============================================
// When a Mise *product* is picked into an image, the rest of that product's
// component should follow: name, price, label and button. "The component" is
// the mj-column the image sits in (one product per column, the usual grid).
//
// Which text is which:
//   1. Explicit markers win, on mj-text / mj-button:
//        data-mise-field="title|price|label|button"
//      or a css-class token  mise-title | mise-price | mise-label | mise-button
//   2. Otherwise a best guess, looking only at elements after the image:
//        price  = first text that looks like a price (£9.99, 99.00, 88p…),
//                 skipping a struck-through "was" price if there's another
//        title  = first other non-empty text
//        button = first button
//      (label is only filled when marked — too easy to guess wrong)
//
// Only the words change. Wrapping HTML, inline styles, fonts and spacing stay.
// Text limits (data-max-chars) are respected by trimming with an ellipsis.

const FIELD_RE = /^(title|price|label|button)$/

const attrRe = (name) => new RegExp(`(^|\\s)${name.replace(/-/g, '\\-')}=("[^"]*"|'[^']*')`, 'i')
const getAttr = (attrs, name) => {
  const m = attrs.match(attrRe(name))
  return m ? m[2].slice(1, -1) : null
}
const setAttr = (attrs, name, value) => {
  const v = `${name}="${String(value).replace(/"/g, '&quot;')}"`
  const re = attrRe(name)
  return re.test(attrs) ? attrs.replace(re, (_, lead) => `${lead}${v}`) : `${attrs} ${v}`
}
const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const ENTITIES = { '&pound;': '£', '&euro;': '€', '&dollar;': '$', '&yen;': '¥', '&#163;': '£', '&#8364;': '€', '&nbsp;': ' ', '&amp;': '&' }
export function plainText(html) {
  return String(html)
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[#a-z0-9]+;/gi, (e) => ENTITIES[e.toLowerCase()] ?? ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function looksLikePrice(text) {
  const t = plainText(text)
  if (!t || t.length > 30) return false
  return /[£$€¥]\s?\d|\d\s?[£$€¥]|\b\d+[.,]\d{2}\b|\b\d+p\b/i.test(t)
}

// Put `text` into the first text node of `html`, empty the other text nodes,
// keep every tag (and so every style) as it was.
export function replaceInnerText(html, text) {
  const parts = String(html).split(/(<[^>]+>)/)
  let placed = false
  for (let i = 0; i < parts.length; i++) {
    const seg = parts[i]
    if (seg.startsWith('<') || !seg.trim()) continue
    if (!placed) {
      const lead = seg.match(/^\s*/)[0]
      const trail = seg.match(/\s*$/)[0]
      parts[i] = `${lead}${esc(text)}${trail}`
      placed = true
    } else {
      parts[i] = seg.replace(/\S[\s\S]*\S|\S/, '')
    }
  }
  return placed ? parts.join('') : esc(text)
}

function fitToLimit(text, attrs) {
  const max = parseInt(getAttr(attrs, 'data-max-chars') || '', 10)
  if (!max || text.length <= max) return text
  return max > 1 ? text.slice(0, max - 1).trimEnd() + '…' : text.slice(0, max)
}

// Mise may send a bare number ("99.00"). Keep the template's currency symbol.
function formatPrice(misePrice, oldHtml) {
  const p = String(misePrice).trim()
  if (/[£$€¥]|[a-z]{3}/i.test(p)) return p
  const old = plainText(oldHtml)
  const lead = old.match(/^[^\d]*?([£$€¥])\s?\d/)
  if (lead) return `${lead[1]}${p}`
  const trail = old.match(/\d\s?([£$€¥])\s*$/)
  if (trail) return `${p}${trail[1]}`
  const code = old.match(/\d\s?([A-Z]{3})\s*$/)
  if (code) return `${p} ${code[1]}`
  return p
}

function markerOf(attrs) {
  const f = (getAttr(attrs, 'data-mise-field') || '').toLowerCase()
  if (FIELD_RE.test(f)) return f
  const cls = getAttr(attrs, 'css-class') || ''
  const m = cls.match(/(?:^|\s)mise-(title|price|label|button)(?:\s|$)/)
  return m ? m[1] : null
}

/**
 * @param {string} sectionMjml   the section's MJML (image already replaced)
 * @param {number} imageIndex    which mj-image in the section was edited (0-based)
 * @param {object} product       Mise asset.product: { title, price, link, label, button }
 * @returns {{ mjml: string, filled: string[] }}
 */
export function fillProductComponent(sectionMjml, imageIndex, product) {
  if (!product) return { mjml: sectionMjml, filled: [] }

  // Locate the image, then its column
  const imgRe = /<mj-image\b/gi
  let m, n = 0, imgPos = -1
  while ((m = imgRe.exec(sectionMjml))) {
    if (n++ === imageIndex) { imgPos = m.index; break }
  }
  if (imgPos < 0) return { mjml: sectionMjml, filled: [] }
  const colStart = sectionMjml.lastIndexOf('<mj-column', imgPos)
  const colEnd = sectionMjml.indexOf('</mj-column>', imgPos)
  if (colStart < 0 || colEnd < 0) return { mjml: sectionMjml, filled: [] }
  if (sectionMjml.slice(colStart, imgPos).includes('</mj-column>')) return { mjml: sectionMjml, filled: [] }

  const col = sectionMjml.slice(colStart, colEnd)
  const imgInCol = imgPos - colStart

  // Collect texts and buttons in the column
  const els = []
  const elRe = /<(mj-text|mj-button)\b([^>]*)>([\s\S]*?)<\/\1>/gi
  while ((m = elRe.exec(col))) {
    els.push({ tag: m[1].toLowerCase(), attrs: m[2], inner: m[3], start: m.index, end: m.index + m[0].length, marker: markerOf(m[2]) })
  }

  const assign = new Map() // el -> field
  const anyMarked = (f) => els.some((e) => e.marker === f)
  for (const e of els) if (e.marker) assign.set(e, e.marker)

  const after = els.filter((e) => e.start > imgInCol && !assign.has(e))
  if (!anyMarked('price')) {
    // Prefer the current price over a struck-through "was" price
    const prices = after.filter((x) => x.tag === 'mj-text' && looksLikePrice(x.inner))
    const e = prices.find((x) => !/line-through|<s>|<del>|<strike>/i.test(x.inner + x.attrs)) || prices[0]
    if (e) assign.set(e, 'price')
  }
  if (!anyMarked('title')) {
    const e = after.find((x) => x.tag === 'mj-text' && !assign.has(x) && plainText(x.inner))
    if (e) assign.set(e, 'title')
  }
  if (!anyMarked('button')) {
    const e = after.find((x) => x.tag === 'mj-button') || els.find((x) => x.tag === 'mj-button' && !assign.has(x))
    if (e) assign.set(e, 'button')
  }

  // Apply, last first so earlier offsets stay valid
  let out = col
  const filled = []
  for (const e of [...assign.keys()].sort((a, b) => b.start - a.start)) {
    const field = assign.get(e)
    let attrs = e.attrs
    let inner = e.inner
    if (field === 'title' && product.title) inner = replaceInnerText(inner, fitToLimit(product.title, attrs))
    else if (field === 'price' && product.price) inner = replaceInnerText(inner, fitToLimit(formatPrice(product.price, inner), attrs))
    else if (field === 'label' && product.label) inner = replaceInnerText(inner, fitToLimit(product.label, attrs))
    else if (field === 'button') {
      if (product.button) inner = replaceInnerText(inner, fitToLimit(product.button, attrs))
      if (product.link) attrs = setAttr(attrs, 'href', product.link)
    } else continue
    if (inner === e.inner && attrs === e.attrs) continue
    out = out.slice(0, e.start) + `<${e.tag}${attrs}>${inner}</${e.tag}>` + out.slice(e.end)
    filled.push(field)
  }

  return { mjml: sectionMjml.slice(0, colStart) + out + sectionMjml.slice(colEnd), filled }
}
