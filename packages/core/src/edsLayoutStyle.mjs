const record = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const own = (value, key) => Object.prototype.hasOwnProperty.call(value, key)
const colors = ['backgroundColor', 'contentBackgroundColor']
const padding = ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft']
// A row's or column's left and right padding can be as wide as the email: the Figma setup places a lone picture with them
// (a 110px logo in a 650px email has 540 on one side). Top and bottom, and phone padding, keep 100.
const sides = ['paddingRight', 'paddingLeft']
export const PADDING_MAX = 100
// The widest an email can be (brand.js keeps layout.width from 480 to 800): the side limit when the email's width isn't known.
export const WIDEST_EMAIL = 800
/** How wide a row's or column's left or right padding can be, in whole pixels: the email's width, or the widest email. */
export const sidePaddingMax = emailWidth => typeof emailWidth === 'number' && Number.isFinite(emailWidth) && emailWidth > 0 ? Math.floor(emailWidth) : WIDEST_EMAIL
/** The most a padding setting can be: `key` is paddingTop, paddingRight… */
export const paddingMax = (key, emailWidth) => sides.includes(key) ? sidePaddingMax(emailWidth) : PADDING_MAX
// fluid: its columns sit side by side and stack on phones without the email's head CSS (backend layoutStyle.js applyFluidColumns).
const rowKeys = [...colors, ...padding, 'verticalAlign', 'stackOnMobile', 'reverseOnMobile', 'fluid', 'columns', 'phone', 'showOn', 'backgroundImage']
export const BACKGROUND_POSITIONS = ['top left', 'top center', 'top right', 'center left', 'center center', 'center right', 'bottom left', 'bottom center', 'bottom right']
// auto is the image at its own size, tiled.
export const BACKGROUND_SIZES = ['cover', 'contain', 'auto']
const SAFE_IMAGE = /^(?:https:\/\/|http:\/\/|\/|\{\{|\{%|\*\||%%|\[\[)/i
// Phones keep only what differs from desktop; showOn limits a row to one of them.
export const SHOW_ON = ['desktop', 'phone']
// A column's card (rows get what components have): cardColor fills the column inside its padding, and
// borderRadius rounds the column and its card. Padding is then the space round the card.
// A column's phone padding too: a component's columns carry it (eds-mobile-pb-32, figma-mobile-pl-0), so a detached one keeps it.
const columnKeys = ['width', 'backgroundColor', 'cardColor', 'borderRadius', ...padding, 'verticalAlign', 'phone']
// A row's background with no colour of its own, as Beefree's rows start: nothing is written on the row, so the email's
// content background (Email settings) shows through it. Only a row or its content area can say so; a column with no
// colour is simply unset.
export const TRANSPARENT = 'transparent'
/** What a newly added row starts with. Rows saved without it keep the design system's Content background. */
export const newRowStyle = () => ({ contentBackgroundColor: TRANSPARENT })
export const isTransparent = value => value === TRANSPARENT
/** A row whose band or content area is transparent: the email's content area is drawn behind it. */
export const isTransparentRow = style => isTransparent(style?.backgroundColor) || isTransparent(style?.contentBackgroundColor)
/**
 * An email's own Content background (Email settings), or null to follow its design system's Content background
 * (the surface colour), so brand changes carry through.
 */
export const emailContentBackground = email => /^#[0-9a-f]{6}$/i.test(email?.contentBackground || '') ? email.contentBackground : null
/** Whether an email draws its content area: it has a transparent row, or a Content background of its own. */
export const drawsContentArea = (email, styleOf = block => block?.fields?.layout_style) => !!emailContentBackground(email) || (email?.blocks || []).some(block => isTransparentRow(styleOf(block)))

/** Validate additive row metadata. Invalid or unknown values are never silently discarded. */
export function normalizeLayoutStyle(input, count, emailWidth) {
  const errors = []
  if (!Number.isInteger(count) || count < 1 || count > 6) return { value: undefined, errors: ['Choose a supported row layout.'] }
  if (input === undefined) input = {}
  if (!record(input)) return { value: undefined, errors: ['Row settings must be an object.'] }
  const validate = (style, keys, label) => {
    for (const [key, value] of Object.entries(style)) {
      if (!keys.includes(key)) errors.push(`${label}: unsupported setting ${key}.`)
      else if ((colors.includes(key) || key === 'cardColor') && (typeof value !== 'string' || !(/^#[0-9a-f]{6}$/i.test(value) || (label === 'Row' && value === TRANSPARENT)))) errors.push(`${label}: use a six-digit hex color.`)
      else if (key === 'borderRadius' && (!Number.isInteger(value) || value < 0 || value > 100)) errors.push(`${label}: corners must be a whole number from 0 to 100.`)
      else if (padding.includes(key) && (!Number.isInteger(value) || value < 0 || value > paddingMax(key, emailWidth))) errors.push(`${label}: ${sides.includes(key) ? 'left and right ' : ''}padding must be a whole number from 0 to ${paddingMax(key, emailWidth)} pixels.`)
      else if (key === 'verticalAlign' && !['top', 'middle', 'bottom'].includes(value)) errors.push(`${label}: choose top, middle or bottom alignment.`)
      else if (key === 'backgroundImage' && (!record(value) || typeof value.src !== 'string' || !SAFE_IMAGE.test(value.src.trim()) || (value.position !== undefined && !BACKGROUND_POSITIONS.includes(value.position)) || (value.size !== undefined && !BACKGROUND_SIZES.includes(value.size)))) errors.push(`${label}: choose a background image with a safe address.`)
      else if (['stackOnMobile', 'reverseOnMobile', 'fluid'].includes(key) && typeof value !== 'boolean') errors.push(`${label}: mobile settings must be on or off.`)
      else if (key === 'showOn' && !SHOW_ON.includes(value)) errors.push(`${label}: show it on desktop, phone or both.`)
      else if (key === 'phone' && (!record(value) || Object.entries(value).some(([name, size]) => !padding.includes(name) || !Number.isInteger(size) || size < 0 || size > 100))) errors.push(`${label}: phone padding must be whole numbers from 0 to 100 pixels.`)
      else if (key === 'width' && (typeof value !== 'number' || !Number.isFinite(value) || value < 10 || value > 100 || Math.abs(value * 100 - Math.round(value * 100)) > 0.000001)) errors.push(`${label}: widths must be between 10% and 100%, with at most two decimal places.`)
    }
  }
  validate(input, rowKeys, 'Row')
  if (own(input, 'columns')) {
    if (!record(input.columns)) errors.push('Column settings must be an object.')
    else {
      const keys = Array.from({ length: count }, (_, i) => `column_${i + 1}`)
      for (const [key, column] of Object.entries(input.columns)) {
        if (!keys.includes(key)) errors.push(`Unknown column: ${key}.`)
        else if (!record(column)) errors.push(`${key}: settings must be an object.`)
        else validate(column, columnKeys, `Column ${key.slice(-1)}`)
      }
      const widths = keys.map(key => record(input.columns[key]) && own(input.columns[key], 'width') ? input.columns[key].width : undefined)
      if (widths.some(width => width !== undefined)) {
        if (widths.some(width => width === undefined)) errors.push('Set a width for every column, or use equal widths.')
        else if (widths.every(width => typeof width === 'number' && Number.isFinite(width)) && Math.abs(widths.reduce((sum, width) => sum + width, 0) - 100) > 0.001) errors.push('Column widths must add up to 100%.')
      }
    }
  }
  if (!errors.length && emailWidth !== undefined) {
    if (typeof emailWidth !== 'number' || !Number.isFinite(emailWidth) || emailWidth <= 0) errors.push('The email width must be a positive number.')
    else {
      const innerWidth = emailWidth - (input.paddingLeft || 0) - (input.paddingRight || 0)
      if (innerWidth <= 0) errors.push('Row padding leaves no room for columns. Reduce the left and right padding.')
      else layoutColumnWidths(input, count).forEach((ratio, index) => {
        const column = input.columns?.[`column_${index + 1}`] || {}
        // Standard row leaves have 16px on each side in the pinned templates.
        const contentWidth = innerWidth * ratio / 100 - (column.paddingLeft || 0) - (column.paddingRight || 0) - 32
        if (contentWidth < 1) errors.push(`Column ${index + 1}: padding leaves no room for content. Reduce padding or choose a wider column.`)
      })
    }
  }
  return { value: errors.length ? undefined : structuredClone(input), errors }
}

/** Equal thirds keep full precision until a user deliberately chooses a distribution. */
export function layoutColumnWidths(style, count) {
  return Array.from({ length: count }, (_, i) => style?.columns?.[`column_${i + 1}`]?.width ?? 100 / count)
}

// Every item in a row's column has 16px on each side (the pinned row templates; the canvas draws the same).
export const ITEM_SIDE_PADDING = 16
// A nested section sits 8px in from its column on each side.
export const NESTED_SIDE_PADDING = 8
/**
 * How many pixels across each column's items have on a desktop: the email's width less the row's side padding, the
 * column's share of that, less the column's own side padding. Not yet less the item's own 16px each side
 * (itemContentWidth). null for a column when the email's width isn't known.
 */
export function layoutColumnInnerWidths(style, count, emailWidth) {
  const width = Number(emailWidth)
  if (!(width > 0) || !Number.isInteger(count) || count < 1) return Array.from({ length: Math.max(0, count | 0) }, () => null)
  const row = width - (style?.paddingLeft || 0) - (style?.paddingRight || 0)
  return layoutColumnWidths(style, count).map((share, index) => {
    const column = style?.columns?.[`column_${index + 1}`] || {}
    return row * share / 100 - (column.paddingLeft || 0) - (column.paddingRight || 0)
  })
}
/** The room an item's own content has in a column that wide; in a nested section's column, when `nestedColumns` is its count. */
export function itemContentWidth(columnInnerWidth, nestedColumns = 0) {
  if (!Number.isFinite(columnInnerWidth)) return null
  const inner = nestedColumns > 0 ? (columnInnerWidth - NESTED_SIDE_PADDING * 2) / nestedColumns : columnInnerWidth
  return inner - ITEM_SIDE_PADDING * 2
}
