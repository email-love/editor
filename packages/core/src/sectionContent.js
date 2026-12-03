/** What a section is (header, footer, hero, content) and the pictures it holds, for the email’s checks. */
import { placeOf } from './sectionPlace.js'
import { resolveTokenRefs } from './validate.js'
import { templateElements } from './edsOptionalParts.mjs'
import { isPlaceholderImage } from './edsPlaceholderImages.mjs'
import { NAV_LABEL_MAX, SOCIAL_NAMES, footerEvidence, isFooterLike, isLogoAndLinks, isWholeFooter } from './edsFooterParts.mjs'

const MERGE = /\{\{|\{%|%%|\*\||\[\[/
const LOGO_WORDS = /logo|wordmark|brand ?mark/i
// The Builder's own icons and starter pictures that aren't placeholders: social icons, carousel and accordion arrows.
const BUILT_IN = /\/eds2-assets\/(?:social\/|ueds\/icons\/|ueds\/images\/(?:heart|icon-48|logo-dark|logo-light|social-[a-z]+)\.png)/i
const ICON_WIDTH = 64
const LOGO_WIDTH = 400
const BUTTON = /button|cta/i

export const record = value => !!value && typeof value === 'object' && !Array.isArray(value)
// Tags as spaces. A tag ends at a '>', so none starts after the last one: replacing only up to it keeps each unclosed
// '<' from rescanning to the end (as checks.js tagsAsSpaces).
export const words = value => {
  const text = String(value ?? '').slice(0, 20000)
  const end = text.lastIndexOf('>') + 1
  return (text.slice(0, end).replace(/<[^>]+>/g, ' ') + text.slice(end)).replace(/&nbsp;|&#160;/gi, ' ').replace(/&copy;|&#169;/gi, '©').replace(/&amp;/gi, '&').replace(/\s+/g, ' ').trim()
}
export const locked = component => component?.editing?.locked === true

/** The section's values: its own, over its component's defaults. */
export function sectionValues(component, fields, tokens) {
  const defaults = Object.fromEntries((component?.fields || []).filter(f => f.default !== undefined).map(f => [f.key, resolveTokenRefs(structuredClone(f.default), tokens)]))
  return { ...defaults, ...(record(fields) ? fields : {}) }
}

// ── Pictures ─────────────────────────────────────────────────────────────────

const attribute = (tag, name) => new RegExp(`\\s${name}="([^"]*)"`, 'i').exec(tag)?.[1]
/** A length in px from an attribute: "560px", "560", or "{{logo_width}}px" read from the section's values. */
function px(raw, values) {
  if (raw == null) return null
  const plain = /^\s*(\d+(?:\.\d+)?)\s*(?:px)?\s*$/i.exec(raw)
  if (plain) return Number(plain[1]) || null
  const field = /^\s*\{\{\s*([\w]+)\s*\}\}\s*px\s*$/i.exec(raw)
  const value = field && Number(values?.[field[1]])
  return value > 0 ? value : null
}

/**
 * Every picture in a section: [{ field, value, put(next), width, height, list, slot, item, index, background }]. width
 * and height are the slot's at email size: the picture's own, else its column's (null where neither is known); a
 * background picture is the email's width, and a list's pictures share it. slot names the picture for the model
 * ("image", "products.1.photo"); item and index are its list item's.
 */
export function sectionPictures(component, values, tokens) {
  const template = String(component?.template || '')
  const emailWidth = Number(tokens?.layout?.width) > 0 ? Number(tokens.layout.width) : 600
  // A picture with no width of its own fills its column: the column's width, or its share of the section's columns.
  const columnWidth = at => {
    const column = template.lastIndexOf('<mj-column', at), section = template.lastIndexOf('<mj-section', at)
    if (column < 0 || column < section) return null
    const own = attribute(template.slice(column, template.indexOf('>', column) + 1), 'width')
    if (own && /%\s*$/.test(own)) return Math.round(emailWidth * parseFloat(own) / 100) || null
    if (own) return px(own, values)
    const end = template.indexOf('</mj-section>', at)
    const across = (template.slice(Math.max(section, 0), end < 0 ? undefined : end).match(/<mj-column\b/g) || []).length
    return across > 1 ? Math.round(emailWidth / across) : null
  }
  const images = templateElements(template).elements.filter(element => element.tag === 'mj-image').map(element => ({ keys: element.keys, tag: template.slice(element.start, element.open), start: element.start }))
  const size = (keys, fallback) => {
    const image = images.find(item => keys.every(key => item.keys.includes(key))) || images.find(item => item.keys.includes(keys.at(-1)))
    const width = image ? px(attribute(image.tag, 'width'), values) ?? columnWidth(image.start) : null
    return { width: width ?? fallback ?? null, height: image ? px(attribute(image.tag, 'height'), values) : null }
  }
  const background = key => new RegExp(`background-url="\\{\\{\\{?\\s*${String(key).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.src\\s*\\}?\\}\\}"`).test(template)
  const out = []
  const add = (field, value, put, size, list = null, where = {}) => { if (record(value) && typeof value.src === 'string' && value.src.trim()) out.push({ field, value, put, ...size, list, slot: where.slot || field.key, item: where.item || null, index: where.index ?? null, background: !!where.background }) }
  // A standard layout's columns share the email's width.
  const columns = (component?.fields || []).filter(f => f.type === 'list' && /^column_\d$/.test(f.key)).length
  for (const field of component?.fields || []) {
    const value = values?.[field.key]
    if (field.type === 'image') {
      add(field, value, next => { values[field.key] = next }, background(field.key) ? { width: emailWidth, height: null } : size([field.key]), null, { background: background(field.key) })
    } else if (field.type === 'list' && Array.isArray(value)) {
      const across = columns > 1 && /^column_\d$/.test(field.key) ? columns : Math.min(Math.max(value.length, 1), 3)
      const share = Math.round(emailWidth / across)
      value.forEach((item, index) => {
        if (!record(item)) return
        for (const sub of field.item_fields || []) {
          if (sub.type !== 'image' || (item.kind && item.kind !== 'image')) continue
          add({ ...sub, locked: field.locked || sub.locked }, item[sub.key], next => { item[sub.key] = next }, size([field.key, sub.key], share), field, { slot: `${field.key}.${index}.${sub.key}`, item, index })
        }
        // A nested section's pictures and a carousel's, in a layout's row.
        if (item.kind === 'nested' && Array.isArray(item.content?.columns)) {
          for (const column of item.content.columns) for (const child of Array.isArray(column?.items) ? column.items : []) {
            if (record(child) && child.kind === 'image') add({ key: 'image', type: 'image', locked: field.locked }, child.image, next => { child.image = next }, { width: Math.round(share / item.content.columns.length), height: null }, field, { slot: `${field.key}.${index}.image`, index })
          }
        }
        if (item.kind === 'carousel' && Array.isArray(item.content?.images)) {
          for (const image of item.content.images) if (record(image)) add({ key: 'images', type: 'image', locked: field.locked }, image, next => { for (const key of Object.keys(image)) if (!(key in next)) delete image[key]; Object.assign(image, next) }, { width: share, height: null }, field, { slot: `${field.key}.${index}.images`, index })
        }
      })
    }
  }
  return out
}

const logoAddresses = tokens => new Set(['logo', 'logo_on_dark'].map(key => tokens?.[key]?.src).filter(src => typeof src === 'string' && src.trim()).map(src => src.trim()))
/** Whether a picture is the brand's logo: the design system's own, one named or described as the logo, at a logo's size. */
export function isLogoPicture(picture, tokens) {
  const { field, value, width } = picture
  if (typeof field?.default?.src === 'string' && /^\$tokens\.logo/.test(field.default.src)) return true
  if (logoAddresses(tokens).has(String(value?.src || '').trim())) return true
  if (LOGO_WORDS.test(`${field?.key || ''} ${field?.label || ''}`)) return true
  // Its description says so only at a logo's size: a full-width picture with the logo in it, its alt the brand or
  // "Acme logo and sale", is a picture.
  if (width == null || width > LOGO_WIDTH) return false
  const alt = String(value?.alt || '').trim().toLowerCase(), brand = String(tokens?.logo?.alt || '').trim().toLowerCase()
  return LOGO_WORDS.test(alt) || (brand.length > 1 && alt === brand)
}

/** Whether a picture stays as it is in a new body section: anything that isn't a picture of the email's own content. */
export function keepsPicture(picture, tokens) {
  const src = String(picture.value?.src || '').trim()
  if (!src || MERGE.test(src) || picture.field?.locked) return true
  if (isPlaceholderImage(src)) return false
  return BUILT_IN.test(src) || isLogoPicture(picture, tokens) || (picture.width != null && picture.width <= ICON_WIDTH)
}
export const plain = value => words(value).replace(/[<>{}\[\]]/g, ' ').replace(/\s+/g, ' ').trim()

/** The pictures of a component that would be placeholders in a section the Assistant adds: [{ slot, width, height }]. */
export function pictureSlots(component, tokens) {
  if (!component || locked(component)) return []
  const values = sectionValues(component, {}, tokens)
  if (sectionRole(component, values, tokens).chrome) return []
  return sectionPictures(component, values, tokens).filter(picture => !keepsPicture(picture, tokens) && !picture.background)
    .map(picture => ({ slot: picture.slot, ...(picture.width ? { width: picture.width } : {}), ...(picture.height ? { height: picture.height } : {}) }))
}

// ── What a section is ────────────────────────────────────────────────────────

// A short link's or pill's words, from rich text, without rescanning: an unclosed <a> stops the scan.
function anchorWords(html) {
  const out = [], text = String(html ?? '').slice(0, 20000), lower = text.toLowerCase()
  for (let at = 0; out.length < 50;) {
    const open = lower.indexOf('<a', at)
    if (open < 0) break
    const end = text.indexOf('>', open), close = end < 0 ? -1 : lower.indexOf('</a>', end)
    if (close < 0) break
    out.push(words(text.slice(end + 1, close)))
    at = close + 4
  }
  return out
}
// A picture of a word or two, as a pill or a link: its words in its alt, short and wide.
const wordPicture = picture => {
  const alt = String(picture.value?.alt || '').trim()
  return alt.length > 0 && alt.length <= NAV_LABEL_MAX && picture.height != null && picture.height <= 80 && (picture.width == null || picture.width >= picture.height * 2)
}
// A strip: a band of words or pills as one picture, not a picture of the email's content.
const strip = picture => picture.height != null && picture.height <= 100 && picture.width != null && picture.width >= picture.height * 4

/** What a section shows that tells a footer, as shared/edsFooterParts.mjs reads it, and its buttons and words. */
function sectionEvidence(component, values, tokens, pictures) {
  let text = '', buttons = 0, headline = false, social = false
  const navLabels = []
  const visit = (fields, item) => {
    for (const field of fields || []) {
      const value = item?.[field.key]
      const named = `${field.key} ${field.label || ''}`
      if ((field.type === 'text' || field.type === 'rich_text') && typeof value === 'string') {
        const shown = words(value)
        text += ` ${shown}`
        navLabels.push(...anchorWords(value))
        if (BUTTON.test(named) && shown) { buttons++; navLabels.push(shown) }
        if (/head|title/i.test(named) && shown) headline = true
      } else if (field.type === 'link' && typeof value === 'string') {
        if (/\{\{@@(?:unsubscribe|preferences)@@\}\}/.test(value)) text += ' unsubscribe'
        if (SOCIAL_NAMES.test(`${named} ${value}`)) social = true
      } else if (field.type === 'image' && SOCIAL_NAMES.test(`${named} ${value?.alt || ''}`)) social = true
      else if (field.type === 'list' && Array.isArray(value)) value.slice(0, 50).forEach(entry => {
        if (!record(entry)) return
        if (entry.kind === 'social') social = true
        if (entry.kind === 'button' && String(entry.label || '').trim()) { buttons++; navLabels.push(String(entry.label)) }
        visit(field.item_fields, entry)
      })
    }
  }
  visit(component?.fields, values)
  // Words the template holds itself (a footer's fixed legal line), without its tags and fields.
  const own = String(component?.template || '').slice(0, 50000).replace(/\{\{[^{}]*\}\}\}?/g, ' ')
  text += ` ${words(own)}`
  navLabels.push(...anchorWords(own))
  if (/<mj-social\b/i.test(own)) social = true
  if (/<mj-button\b/i.test(own)) buttons++
  // Pictures' words count too: a footer read from pictures keeps its words in their alt text.
  let contentPictures = 0
  for (const picture of pictures) {
    const alt = words(picture.value?.alt)
    if (alt) text += ` ${alt}`
    if (SOCIAL_NAMES.test(alt)) social = true
    if (isLogoPicture(picture, tokens) || (picture.width != null && picture.width <= ICON_WIDTH)) continue
    if (wordPicture(picture)) navLabels.push(picture.value.alt)
    else if (!strip(picture)) contentPictures++
  }
  return { text: text.replace(/\s+/g, ' ').trim(), navLabels, buttons, social, headline, contentPictures }
}
/**
 * What a section is in an email: { header, footer, footerPart, run, logoAndLinks, thin, logo, chrome }.
 *   header: it belongs at the top (its category or zone says so, its name starts "Header", "Logo" or "Pre-header"),
 *     or it's the logo with a few words and nothing else (no other picture, no button)
 *   run: it goes in the email's footer, at the end: filed as a footer or a footer part (its place, its name, its
 *     setup), or it shows what a footer does (shared/edsFooterParts.mjs), whatever it's filed as. One brand's dark band
 *     with the logo and pill links, and its pills with the small print, are; so is a social row on its own.
 *   footer: a whole footer by itself, the legal line with the logo, links or social icons: two of these are two footers
 *   footerPart: in the footer's run, not a whole one (a design system can split its footer, as several
 *     brands' do)
 *   logoAndLinks: the logo with a row of links and nothing else, a header at the top and a footer part lower down
 *   thin: a line of words and nothing else (a pre-header), which doesn't end the top of the email
 *   logo: it shows the brand's logo
 *   chrome: a header or part of the footer: its pictures are the brand's, not a campaign's
 */
export function sectionRole(component, values, tokens) {
  const name = String(component?.name || '')
  const place = placeOf(component)
  const pictures = sectionPictures(component, values, tokens)
  const marked = [component?.source?.role, component?.source?.emails?.kind]
  const headerish = place === 'header' || /^\s*(?:header|logo|masthead|pre-?header)\b/i.test(name) || marked.includes('header')
  // A header's logo is the picture named as the logo, or else its first picture (edsOptionalParts.mjs automaticParts).
  const logo = pictures.some(picture => isLogoPicture(picture, tokens)) || /\{\{\{?\s*tokens\.logo/.test(String(component?.template || '')) || (headerish && pictures.some(picture => !picture.list))
  const shown = sectionEvidence(component, values, tokens, pictures)
  const evidence = footerEvidence({ ...shown, logo })
  const named = /^\s*footer\b/i.test(name) || marked.includes('footer')
  const filed = named || place === 'footer' || marked.includes('footer_part')
  const run = !headerish && (filed || isFooterLike(evidence))
  const logoAndLinks = !headerish && !run && isLogoAndLinks(evidence)
  const footer = run && !marked.includes('footer_part') && isWholeFooter(evidence)
  // The logo with a few words and nothing else is a header too: no picture but the logo and icons, no button.
  const logoOnly = logo && pictures.every(picture => isLogoPicture(picture, tokens) || (picture.width != null && picture.width <= ICON_WIDTH))
  const header = !run && !logoAndLinks && (headerish || (logoOnly && !shown.buttons && shown.text.length <= 160))
  const thin = !pictures.length && !shown.buttons && shown.text.length <= 160
  return { header, footer, footerPart: run && !footer, run, logoAndLinks, thin, logo, chrome: header || run || logoAndLinks,
    strength: named ? 2 : place === 'footer' ? 1 : 0 }
}
