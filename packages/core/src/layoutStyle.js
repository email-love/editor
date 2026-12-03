import { isDeepStrictEqual } from 'node:util'
import { supportsLocalLayout } from './localLayoutSupport.js'
import { isSafeBackgroundURL } from './edsContent.mjs'
import { BACKGROUND_POSITIONS, BACKGROUND_SIZES, TRANSPARENT, isTransparentRow, paddingMax } from './edsLayoutStyle.mjs'

const PADDING = ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft']
const ALIGN = ['top', 'middle', 'bottom']
// Phones keep only what differs from desktop (Framer's breakpoint model), never a copy.
export const SHOW_ON = ['desktop', 'phone']
const phoneClass = id => `eds-ph-${String(id).replace(/[^\w-]/g, '')}`
// The Figma plugin's visibility classes: mh hides on phones, dh + dhi show only on phones.
const VISIBILITY = { desktop: 'mh', phone: 'dh dhi' }
export function addCssClass(opening, tokens) {
  if (!tokens) return opening
  return /\scss-class\s*=\s*(["'])(.*?)\1/.test(opening)
    ? opening.replace(/\scss-class\s*=\s*(["'])(.*?)\1/, (m, quote, existing) => ` css-class=${quote}${[existing, tokens].filter(Boolean).join(' ')}${quote}`)
    : opening.replace(/\s*(\/?)>$/, ` css-class="${tokens}"$1>`)
}
const plain = value => !!value && typeof value === 'object' && !Array.isArray(value)
export { isTransparentRow }
const color = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
const integer = value => Number.isInteger(value) && value >= 0 && value <= 100
// A row's or column's left and right padding can be as wide as the email (shared/edsLayoutStyle.mjs paddingMax); the rest 100.
const padded = (key, value, emailWidth) => Number.isInteger(value) && value >= 0 && value <= paddingMax(key, emailWidth)
const columnKeys = component => (component?.fields || []).map(field => field.key)
export const declaresLayoutStyleField = component => (component?.fields || []).some(field => field.key === 'layout_style')

/** Bounded editor metadata. Supply the effective email width for geometry checks at render/save boundaries. */
export function normalizeLayoutStyle(raw, component, emailWidth) {
  if (raw === undefined) return { value: {}, errors: [] }
  // A custom module may already own this name as ordinary fillable content.
  // Its declared schema, not the canonical-row metadata validator, handles it.
  if (declaresLayoutStyleField(component)) return { value: {}, errors: [] }
  if (!supportsLocalLayout(component)) return { value: {}, errors: ['This component does not support row and column styling.'] }
  if (!plain(raw)) return { value: {}, errors: ['Row and column styling must be an object.'] }
  const value = {}, errors = []
  for (const [key, candidate] of Object.entries(raw)) {
    if (key === 'columns') {
      if (!plain(candidate)) { errors.push('Column styling must be an object.'); continue }
      const columns = {}
      for (const [column, style] of Object.entries(candidate)) {
        if (!columnKeys(component).includes(column) || !plain(style)) { errors.push(`Unsupported column styling: ${column}.`); continue }
        const attributes = {}
        for (const [name, input] of Object.entries(style)) {
          const valid = name === 'width' ? typeof input === 'number' && Number.isFinite(input) && input >= 10 && input <= 100 && Math.abs(input * 100 - Math.round(input * 100)) < 0.000001
            : name === 'backgroundColor' || name === 'cardColor' ? color(input)
            : name === 'borderRadius' ? Number.isInteger(input) && input >= 0 && input <= 100
            : name === 'verticalAlign' ? ALIGN.includes(input)
            : name === 'phone' ? plain(input) && Object.keys(input).length > 0 && Object.entries(input).every(([side, size]) => PADDING.includes(side) && integer(size))
            : PADDING.includes(name) && padded(name, input, emailWidth)
          if (!valid) errors.push(`Unsupported column styling: ${column}.${name}.`)
          else attributes[name] = input
        }
        if (Object.keys(attributes).length) columns[column] = attributes
      }
      const widths = columnKeys(component).map(key => columns[key]?.width)
      if (widths.some(width => width !== undefined) && (widths.some(width => width === undefined) || Math.abs(widths.reduce((sum, width) => sum + width, 0) - 100) > 0.001)) errors.push('Set every column width and make their total 100%.')
      if (Object.keys(columns).length) value.columns = columns
      continue
    }
    if (key === 'phone') {
      if (!plain(candidate)) { errors.push('Phone styling must be an object.'); continue }
      const phone = {}
      for (const [name, input] of Object.entries(candidate)) {
        if (!PADDING.includes(name) || !integer(input)) errors.push(`Unsupported phone styling: ${name}.`)
        else phone[name] = input
      }
      if (Object.keys(phone).length) value.phone = phone
      continue
    }
    if (key === 'backgroundImage') {
      if (!plain(candidate) || Object.keys(candidate).some(name => !['src', 'position', 'size'].includes(name))) errors.push('Unsupported row styling: backgroundImage.')
      else if (typeof candidate.src !== 'string' || !candidate.src.trim() || !isSafeBackgroundURL(candidate.src)) errors.push('Choose a background image with a safe address.')
      else if (candidate.position !== undefined && !BACKGROUND_POSITIONS.includes(candidate.position)) errors.push('Choose a supported background position.')
      else if (candidate.size !== undefined && !BACKGROUND_SIZES.includes(candidate.size)) errors.push('Choose how the background fills the row.')
      else value[key] = candidate
      continue
    }
    // A row or its content area can have no colour at all (new rows start that way); a column with none is just unset.
    const valid = ['backgroundColor', 'contentBackgroundColor'].includes(key) ? color(candidate) || candidate === TRANSPARENT
      : key === 'verticalAlign' ? ALIGN.includes(candidate)
      : ['stackOnMobile', 'reverseOnMobile', 'fluid'].includes(key) ? typeof candidate === 'boolean'
      : key === 'showOn' ? SHOW_ON.includes(candidate)
      : PADDING.includes(key) && padded(key, candidate, emailWidth)
    if (!valid) errors.push(`Unsupported row styling: ${key}.`)
    else value[key] = candidate
  }
  if (!errors.length && emailWidth !== undefined) {
    if (typeof emailWidth !== 'number' || !Number.isFinite(emailWidth) || emailWidth <= 0) errors.push('The email width is unavailable. Reload before changing row and column styling.')
    else {
      const keys = columnKeys(component)
      const rowWidth = emailWidth - (value.paddingLeft || 0) - (value.paddingRight || 0)
      for (const key of keys) {
        const column = value.columns?.[key] || {}
        // Canonical leaves all reserve 16px on each side. Leave at least one
        // rendered pixel after section, percentage and column padding, including
        // empty columns that may receive images later. Never guess a brand width.
        const contentWidth = rowWidth * (column.width ?? 100 / keys.length) / 100 - (column.paddingLeft || 0) - (column.paddingRight || 0) - 32
        if (contentWidth < 1) errors.push(`${component.fields.find(field => field.key === key)?.label || key} is too narrow for its padding. Reduce row or column padding, or increase this column's width.`)
      }
    }
  }
  return { value, errors }
}

/** Campaign policy also checks non-layout components, so injected metadata is never silently retained. */
export function layoutStyleProblems(block, component, baseline, fixed = false) {
  const next = normalizeLayoutStyle(block.fields?.layout_style, component)
  if (next.errors.length) return next.errors
  if (fixed && !isDeepStrictEqual(next.value, normalizeLayoutStyle(baseline?.fields?.layout_style, component).value)) return ["This template's row and column styling is fixed. Ask a design system owner to change it."]
  return []
}

const ATTRS = { backgroundColor: 'background-color', paddingTop: 'padding-top', paddingRight: 'padding-right', paddingBottom: 'padding-bottom', paddingLeft: 'padding-left', verticalAlign: 'vertical-align', width: 'width',
  // A column's card: its colour inside the column's padding, and its corners (the column's and the card's).
  cardColor: 'inner-background-color', borderRadius: ['border-radius', 'inner-border-radius'] }
function attributes(opening, style) {
  let next = opening
  for (const [key, value] of Object.entries(style)) {
    if (!Object.hasOwn(ATTRS, key)) continue
    const output = key === 'width' ? `${value}%` : PADDING.includes(key) || key === 'borderRadius' ? `${value}px` : value
    for (const attr of [ATTRS[key]].flat()) next = next.replace(new RegExp(`\\s${attr}="[^"]*"`, 'g'), '').replace(/>$/, ` ${attr}="${output}">`)
  }
  return next
}

const setBackground = (opening, image) => {
  const attrs = { 'background-url': image.src, 'background-position': image.position || 'center center', 'background-size': image.size || 'cover', 'background-repeat': image.size === 'auto' ? 'repeat' : 'no-repeat' }
  return Object.entries(attrs).reduce((next, [name, value]) => next.replace(new RegExp(`\\s${name}="[^"]*"`, 'g'), '').replace(/>$/, ` ${name}="${String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;')}">`), opening)
}

// MJML's own breakpoint: its columns take their desktop widths from 480px up (in the head's media query).
const COLUMN_BREAKPOINT = 480
/**
 * A fluid row's columns (layout_style.fluid): side by side on a desktop and stacked on a phone without the email's head CSS,
 * which some ESP editors take out (Customer.io's Design Studio). Each column keeps MJML's own style and adds a least
 * width (its desktop width), a most width (the row) and a width worked out from the space it's in ("Fab Four": wider than
 * 480px, below its least width so it takes that; narrower, more than the row so it takes all of it). Where the head CSS
 * is there, it still sets the desktop widths; Outlook keeps its own table. The style goes on through MJML's
 * mj-html-attributes, by a class of this row's own (htmlAttributes collects them for the email's head).
 */
export function applyFluidColumns(mjml, raw, component, emailWidth, id, htmlAttributes) {
  if (!Array.isArray(htmlAttributes)) return mjml
  const checked = normalizeLayoutStyle(raw, component, emailWidth)
  const style = checked.value
  const width = Number(emailWidth)
  if (checked.errors.length || style.fluid !== true || style.stackOnMobile === false || !(width > 0)) return mjml
  const keys = columnKeys(component)
  const row = width - (style.paddingLeft || 0) - (style.paddingRight || 0)
  const tag = `eds-fl-${String(id || component?.key || '').replace(/^b-/, '').replace(/[^a-z0-9]/gi, '').slice(0, 8)}`
  return mjml.replace(/<mj-column\b[^>]*>/g, opening => {
    const number = /\beds-layout-column-(\d+)\b/.exec(opening)?.[1]
    if (!number || !keys.length) return opening
    const share = style.columns?.[`column_${number}`]?.width ?? 100 / keys.length
    const least = Math.floor(row * share / 100)
    const align = /\svertical-align="(top|middle|bottom)"/.exec(opening)?.[1] || 'top'
    const own = `${tag}-${number}`
    htmlAttributes.push({ path: `.${own}`, name: 'style', value: `font-size:0px;text-align:left;direction:ltr;display:inline-block;vertical-align:${align};width:100%;min-width:${least}px;max-width:100%;width:calc((${COLUMN_BREAKPOINT}px - 100%) * ${COLUMN_BREAKPOINT});` })
    return addCssClass(opening, own)
  })
}

/** An email head's mj-html-attributes for what htmlAttributes collected (applyFluidColumns, applyLayoutButtonNames). */
export function htmlAttributesHead(htmlAttributes = []) {
  if (!htmlAttributes.length) return ''
  const escape = value => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const paths = new Map()
  for (const { path, name, value } of htmlAttributes) paths.set(path, [...(paths.get(path) || []), [name, value]])
  return `<mj-html-attributes>${[...paths].map(([path, attributes]) => `<mj-selector path="${escape(path)}">${attributes.map(([name, value]) => `<mj-html-attribute name="${name}">${escape(value)}</mj-html-attribute>`).join('')}</mj-selector>`).join('')}</mj-html-attributes>`
}

/** CSS for the email's one phone media query: the row's phone padding, by its own class. */
export function rowPhoneRule(cls, phone) {
  const sides = PADDING.filter(key => phone?.[key] !== undefined)
  return sides.length ? `.${cls}>table>tbody>tr>td{${sides.map(key => `padding-${key.slice(7).toLowerCase()}:${phone[key]}px !important;`).join('')}}` : ''
}

/**
 * Apply only validated metadata to the known seed structure; never alter the frozen component definition.
 * `phone` ({ id, rules }) collects this row's phone-only CSS for the email's mobile media query.
 */
export function applyLayoutStyle(mjml, raw, component, emailWidth, phone = null) {
  const checked = normalizeLayoutStyle(raw, component, emailWidth)
  if (checked.errors.length || !Object.keys(checked.value).length) return mjml
  const style = checked.value
  const image = style.backgroundImage
  const hexOf = value => value === TRANSPARENT ? undefined : value
  // Transparent: the row writes no colour of its own (not even the template's Content background), so the email's content
  // area (render.js) shows through it, in Outlook too. Marked so dark mode leaves it see-through as well (housemjml.js).
  const clear = style.backgroundColor === TRANSPARENT || (style.backgroundColor === undefined && style.contentBackgroundColor === TRANSPARENT)
  // A background image goes on the wrapper, with the row's colour as what shows where images don't load: MJML says a colour on
  // the wrapper paints over an image on its section in Outlook.
  const fallback = image && hexOf(style.backgroundColor ?? style.contentBackgroundColor)
  // A row background is the full-bleed band behind the row, as in Beefree; the
  // content background stays the email-width area inside it.
  let body = mjml.replace(/<mj-wrapper\b[^>]*>/, opening => {
    let next = addCssClass(attributes(clear ? opening.replace(/\sbackground-color="[^"]*"/g, '') : opening, { ...(hexOf(style.backgroundColor) ? { backgroundColor: style.backgroundColor } : {}), ...(fallback ? { backgroundColor: fallback } : {}) }), [VISIBILITY[style.showOn], clear ? 'eds-clear' : ''].filter(Boolean).join(' '))
    if (image) next = addCssClass(setBackground(next, image), 'eds-bgi')
    // A transparent band is no band: the row stays at email width, on the email's content area, unless a picture fills it.
    const band = hexOf(style.backgroundColor) || (style.backgroundColor === TRANSPARENT && image)
    return band && !/\sfull-width=/.test(next) ? next.replace(/>$/, ' full-width="full-width">') : next
  })
  const phoneRule = phone && rowPhoneRule(phoneClass(phone.id), style.phone)
  if (phoneRule) phone.rules.push(phoneRule)
  body = body.replace(/<mj-section\b[^>]*>/, opening => addCssClass(attributes(opening, {
    ...(hexOf(style.contentBackgroundColor) && !image ? { backgroundColor: style.contentBackgroundColor } : {}),
    ...Object.fromEntries(PADDING.filter(key => style[key] !== undefined).map(key => [key, style[key]])),
  }), phoneRule ? phoneClass(phone.id) : ''))
  body = body.replace(/<mj-column\b[^>]*>/g, opening => {
    const number = /\beds-layout-column-(\d+)\b/.exec(opening)?.[1]
    if (!number) return opening
    const own = style.columns?.[`column_${number}`] || {}
    // Its padding on phones: a rule for its cell in the email's phone CSS, as a row's (rowPhoneRule).
    const columnRule = phone && own.phone && rowPhoneRule(`${phoneClass(phone.id)}-c${number}`, own.phone)
    if (columnRule) phone.rules.push(columnRule)
    const next = attributes(opening, { ...(style.verticalAlign ? { verticalAlign: style.verticalAlign } : {}), ...own })
    return columnRule ? addCssClass(next, `${phoneClass(phone.id)}-c${number}`) : next
  })
  const columns = body.match(/<mj-column\b[\s\S]*?<\/mj-column>/g) || []
  if (columns.length < 2) return body
  if (style.stackOnMobile === false) {
    // A standard MJML group preserves percentage widths on small screens.
    return body.replace(/(<mj-section\b[^>]*>)([\s\S]*?)(<\/mj-section>)/, '$1<mj-group width="100%" css-class="eds-layout-no-stack">$2</mj-group>$3')
  }
  if (style.reverseOnMobile) {
    // DOM order becomes mobile reading order. The RTL desktop section reverses
    // visual column order back; each MJML column still emits direction:ltr.
    body = body.replace(/<mj-section\b[^>]*>/, opening => addCssClass(opening.replace(/\sdirection="[^"]*"/g, '').replace(/>$/, ' direction="rtl">'), 'eds-layout-reverse'))
    let index = columns.length
    body = body.replace(/<mj-column\b[\s\S]*?<\/mj-column>/g, () => columns[--index])
  }
  return body
}
