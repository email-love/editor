// Swapping an icon as Figma swaps an instance: a component's icon pictures, and the icons its design system already has to
// choose from. Pure, so the panel (IconSwap.jsx) and the tests share it.

// Drawn this wide or narrower, a picture is an icon (the converter's own rule for naming one "Icon"), unless it's a photo:
// a small JPEG is a headshot or a thumbnail, and so is a picture whose words, or whose component, say it's a photo
// ("Photo of Sam" in "Photo, name and role" was a PNG, 14 Nov). Figma imports name every picture "Image", icons included.
export const ICON_MAX_WIDTH = 96
const PHOTO = /\.jpe?g(?:[?#]|$)/i
const PHOTO_WORDS = /\b(photos?|photographs?|portraits?|headshots?|avatars?|selfies?|picture of|image of)\b/i
const ICON_WORDS = /\bicons?\b/i
/** Its words or its component say it's a photo of someone or something, not an icon. */
const saysPhoto = (field, component) => PHOTO_WORDS.test(String(field.default?.alt || '')) || PHOTO_WORDS.test(String(field.label || ''))
  || (PHOTO_WORDS.test(String(component?.name || '')) && !ICON_WORDS.test(String(component?.name || '')))
const escape = text => String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** How wide the component's template draws the picture field `key` (its mj-image's width), or null. */
export function pictureWidth(template, key) {
  const src = new RegExp(`\\{\\{\\s*${escape(key)}\\.src\\s*\\}\\}`)
  for (const tag of String(template || '').match(/<mj-image\b[^>]*>/gi) || []) {
    if (!src.test(tag)) continue
    const width = /\swidth\s*=\s*["']?\s*(\d+(?:\.\d+)?)\s*(?:px)?\s*["']?/i.exec(tag)
    return width ? Number(width[1]) : null
  }
  return null
}
/** A picture field that is an icon: named so ("Icon", "Icon 2", "row_icon"), or drawn small and not a photo. */
export function isIconField(field, component) {
  if (field?.type !== 'image' || field.background) return false
  if (/(^|[_-])icons?([_-]|\d|$)/i.test(String(field.key || '')) || /\bicons?\b/i.test(String(field.label || ''))) return true
  const width = component ? pictureWidth(component.template, field.key) : null
  return width !== null && width <= ICON_MAX_WIDTH && !PHOTO.test(String(field.default?.src || '')) && !saysPhoto(field, component)
}

// A picture the list can show: a real address, not a merge tag or a brand setting, which only have a value when it sends.
const usable = src => typeof src === 'string' && /^(https?:)?\/\//i.test(src.trim())

/** The icons a design system has: its own icon set first (Design system › Icons, read from a Figma file), then every
 * icon picture in its components (their starting pictures, and the ones in their lists' starting rows), then `extra`
 * (the section's own), the same picture once, and once per name too: an import often stores the same icon twice, under
 * two addresses with the same words ("Badge with tick icon"), and an email's rows can each hold their own copy ("Food
 * bowl icon" three times on Butternut's welcome email). The picker marks the current one by its words when its own copy
 * isn't listed (currentIcon). → [{ src, alt, name }] */
export function designSystemIcons(components = [], extra = [], library = []) {
  const found = new Map(), seenNames = new Set()
  const add = (value, name) => {
    const src = value?.src
    if (!usable(src) || found.has(src)) return
    const alt = String(value.alt || '').trim()
    if (alt && seenNames.has(alt.toLowerCase())) return
    if (alt) seenNames.add(alt.toLowerCase())
    found.set(src, { src, alt, name: alt || name })
  }
  // The set's own names are what Figma calls them ("Icon / Circle / Bank"); an icon's words in an email are its last part.
  for (const icon of library || []) if (usable(icon?.src) && !found.has(icon.src)) found.set(icon.src, { src: icon.src, alt: String(icon.name || '').split('/').pop().trim(), name: String(icon.name || 'Icon') })
  for (const component of components || []) {
    for (const field of component?.fields || []) {
      const named = `${component.name || 'Component'} · ${field.label || field.key}`
      if (isIconField(field, component)) add(field.default, named)
      if (field.type === 'list' && Array.isArray(field.default)) {
        const itemIcons = (field.fields || field.item_fields || []).filter(isIconField)
        for (const item of field.default) for (const sub of itemIcons) add(item?.[sub.key], `${component.name || 'Component'} · ${sub.label || sub.key}`)
      }
    }
  }
  for (const { value, name } of extra || []) add(value, name)
  return [...found.values()]
}

/** Which listed icon is the picture now in the field: the same address, else (its copy wasn't listed) the same words. */
export function currentIcon(icons, value) {
  const alt = String(value?.alt || '').trim().toLowerCase()
  return icons.find(icon => icon.src === value?.src) || (alt ? icons.find(icon => icon.alt.toLowerCase() === alt) : null) || null
}

/** The icons whose name has every word searched for. */
export function searchIcons(icons, query) {
  const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean)
  return words.length ? icons.filter(icon => words.every(word => icon.name.toLowerCase().includes(word))) : icons
}

/** The picture after choosing `icon`: its address, and its words unless the picture is decorative. Anything else the
 * field holds (its link, its size) stays. */
export const withIcon = (value, icon) => ({ ...(value || {}), src: icon.src, alt: value?.decorative ? '' : icon.alt || value?.alt || '' })
