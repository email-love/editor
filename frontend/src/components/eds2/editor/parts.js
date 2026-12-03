/**
 * Which parts of a component belong together, and filling them from a Mise product.
 *
 * A "part path" is a field key ("headline", "image_2") or a list item path
 * ("products[1].image"). Clicking a part on the email focuses its group:
 *   - a list item: that item
 *   - a flat field with a `group` (imported components record their column): fields in that group
 *   - otherwise, in a component with several images: the run of fields from the nearest image
 *     before it up to the next image (imports list fields column by column)
 *   - otherwise: no filtering (the whole component is one group)
 */
import { looksLikePrice, plainText, replaceInnerText } from '../../../utils/miseProductFill'

export function parsePath(path) {
  if (!path) return null
  const m = /^([^.[]+)(?:\[(\d+)\])?(?:\.(.+))?$/.exec(path)
  return m ? { key: m[1], index: m[2] !== undefined ? Number(m[2]) : null, sub: m[3] || null } : null
}

/** Field keys shown when `path` is focused, or null for "show everything". */
export function groupKeys(fields, path) {
  const p = parsePath(path)
  if (!p) return null
  const field = fields.find((f) => f.key === p.key)
  if (!field) return null
  if (field.type === 'list') return [field.key]
  if (field.group) return fields.filter((f) => f.group === field.group).map((f) => f.key)
  const images = fields.filter((f) => f.type === 'image')
  if (images.length < 2) return null
  const i = fields.indexOf(field)
  let start = i
  while (start > 0 && fields[start].type !== 'image') start--
  if (fields[start].type !== 'image') start = 0
  let end = start + 1
  while (end < fields.length && fields[end].type !== 'image') end++
  return fields.slice(start, end).map((f) => f.key)
}

const nameish = (f) => /name|title|headline|heading|product/i.test(`${f.key} ${f.label}`)
const priceish = (f) => /price|cost|amount/i.test(`${f.key} ${f.label}`)
const buttonish = (f) => /button/i.test(`${f.key} ${f.label}`) && f.type === 'text'
const linkish = (f) => f.type === 'link'

function fit(text, field) {
  const t = String(text)
  if (!field.max_length || t.length <= field.max_length) return t
  return t.slice(0, Math.max(1, field.max_length - 1)).trimEnd() + '…'
}

/**
 * The copy that goes with a Mise product image.
 * fields: the item fields (list) or the group's fields (flat), in order
 * values: their current values (same keys)
 * imageKey: the image that was picked
 * product: Mise asset.product { title, price, link, label, button }
 * Returns { patch: {key: value}, filled: [labels] }.
 */
export function productPatch(fields, values, imageKey, product) {
  const patch = {}
  const filled = []
  if (!product) return { patch, filled }
  const after = fields.slice(Math.max(0, fields.findIndex((f) => f.key === imageKey) + 1))
  const pool = after.length ? after : fields
  const texts = pool.filter((f) => (f.type === 'text' || f.type === 'rich_text') && !f.locked)
  const set = (f, text) => {
    const old = values[f.key]
    patch[f.key] = f.type === 'rich_text' ? replaceInnerText(old || '', fit(text, f)) : fit(text, f)
    filled.push(f.label || f.key)
  }
  // Price: a field named for it, else the last price-looking text (the first is often the "was" price)
  let price = texts.find(priceish)
  if (!price) {
    const looking = texts.filter((f) => looksLikePrice(values[f.key] || ''))
    price = looking.length > 1 ? looking[looking.length - 1] : looking[0]
  }
  if (product.price && price) {
    const p = String(product.price).trim()
    const old = plainText(values[price.key] || '')
    const symbol = /[£$€¥]/.test(p) ? '' : (old.match(/[£$€¥]/) || [''])[0]
    const lead = old.match(/^([^£$€¥\d]*)[£$€¥]?\s?\d/) // keep words like "Only "
    set(price, `${lead ? lead[1] : ''}${symbol}${p}`)
  }
  const title = texts.find((f) => f !== price && nameish(f) && !buttonish(f)) || texts.find((f) => f !== price && !buttonish(f) && !looksLikePrice(values[f.key] || '') && !/save|off|%/i.test(plainText(values[f.key] || '')))
  if (product.title && title) set(title, product.title)
  const button = texts.find(buttonish)
  if (product.button && button) set(button, product.button)
  const link = pool.find(linkish) || fields.find(linkish)
  if (product.link && link && !link.locked) {
    patch[link.key] = product.link
    filled.push(link.label || link.key)
  }
  return { patch, filled }
}
