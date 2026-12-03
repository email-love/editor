import { PRODUCT_STYLE } from './edsProductFeed.mjs'
import { normalizeLayoutStyle } from './edsLayoutStyle.mjs'
import { BASIC_KINDS, ADVANCED_KINDS, CONTENT_KINDS, createAdvancedContent, normalizeContent, rowColumnOnly } from './edsContent.mjs'
import { WEB_SAFE_FAMILIES, fontStack, isEmailFont, isWebSafeFont } from './edsFonts.mjs'
import { BUTTON_STYLE_KEY, buttonBorder, buttonStyleOf, outlineWidth } from './edsButtonStyles.mjs'
import { isColourReference, resolveColour } from './edsDynamicBranding.mjs'

// Web-safe families; any Google font is allowed too (shared/edsFonts.mjs), with a web-safe fontFallback.
export const LAYOUT_FONT_FAMILIES = WEB_SAFE_FAMILIES
const STYLE_OPTIONS = { fontWeight: ['normal', 'bold'], fontStyle: ['normal', 'italic'], textDecoration: ['none', 'underline'], textTransform: ['none', 'uppercase', 'lowercase', 'capitalize'], textAlign: ['left', 'center', 'right', 'justify'], direction: ['ltr', 'rtl'], buttonWidth: ['auto', 'full'] }
export const LAYOUT_PADDING_KEYS = ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft']
// The room inside a button, as far as Brand styles allows it. Its padding above is the space around it.
export const BUTTON_INNER_PADDING = { innerPaddingY: [4, 30], innerPaddingX: [0, 60] }
// A box drawn round a text's words (a coupon code's dashed border), tight to them, not the column's width.
export const TEXT_BOX_KEYS = ['boxBorderStyle', 'boxBorderWidth', 'boxBorderColor', 'boxPaddingY', 'boxPaddingX']
export const TEXT_BOX_STYLES = ['solid', 'dashed', 'dotted']
export const LAYOUT_TEXT_STYLE_KEYS = ['textStyle', 'buttonStyle', 'fontFamily', 'fontFallback', 'fontSize', 'color', 'linkColor', 'lineHeight', 'lineHeightPx', 'letterSpacing', 'borderRadius', 'imageWidth', ...TEXT_BOX_KEYS, ...LAYOUT_PADDING_KEYS, ...Object.keys(BUTTON_INNER_PADDING), ...Object.keys(STYLE_OPTIONS), 'phone', 'showOn']
// A picture's own settings in a row: where it sits across its column, how wide it is (px; none: its column's width), its
// corners, the space round it, and where it shows (rows get what components have, so a component can
// be detached into rows that look the same).
// plated: the picture has its own background drawn in (a Figma import's eds-plated), so dark mode puts no tile behind it.
export const LAYOUT_IMAGE_STYLE_KEYS = ['textAlign', 'imageWidth', 'borderRadius', ...LAYOUT_PADDING_KEYS, 'showOn', 'plated']
// Up to the widest email a design system can be (a 740px design system's 736px hero was capped at 640, 25 Nov 2026).
export const IMAGE_WIDTH = [16, 1200]
// What a phone may change on a text or button: only what differs from desktop.
export const PHONE_TEXT_KEYS = ['fontSize', 'lineHeight', 'textAlign', ...LAYOUT_PADDING_KEYS]
const validPhone = value => value !== null && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length > 0
  && Object.entries(value).every(([key, size]) => PHONE_TEXT_KEYS.includes(key) && validStyle(key, size))
// Mirrors backend/services/eds2/layoutTextStyle.js; the server stays authoritative.
const validStyle = (key, value) => key === 'phone' ? validPhone(value)
  : key === 'showOn' ? value === 'desktop' || value === 'phone'
  : key === 'plated' ? value === true
  : key === 'textStyle' ? typeof value === 'string' && /^[a-z][a-z0-9_]{0,23}$/.test(value)
  : key === 'buttonStyle' ? typeof value === 'string' && BUTTON_STYLE_KEY.test(value)
  : key === 'fontFamily' ? isEmailFont(value)
  : key === 'fontFallback' ? isWebSafeFont(value)
  : key === 'fontSize' ? Number.isInteger(value) && value >= 8 && value <= 72
  : ['color', 'linkColor', 'backgroundColor', 'borderColor'].includes(key) ? typeof value === 'string' && (/^#[0-9a-f]{6}$/i.test(value) || isColourReference(value))
  : key === 'borderRadius' ? Number.isInteger(value) && value >= 0 && value <= 100
  : key === 'imageWidth' ? Number.isInteger(value) && value >= IMAGE_WIDTH[0] && value <= IMAGE_WIDTH[1]
  : key === 'lineHeight' ? typeof value === 'number' && value >= 1 && value <= 3 && Math.abs(Math.round(value * 10) - value * 10) < 1e-9
  // A line height in whole pixels, exactly as a component drew it (32px on 22px type isn't 1.5); it wins over lineHeight.
  : key === 'lineHeightPx' ? Number.isInteger(value) && value >= 8 && value <= 160
  : key === 'boxBorderStyle' ? TEXT_BOX_STYLES.includes(value)
  : key === 'boxBorderWidth' ? Number.isInteger(value) && value >= 1 && value <= 8
  : key === 'boxBorderColor' ? typeof value === 'string' && (/^#[0-9a-f]{6}$/i.test(value) || isColourReference(value))
  : key === 'boxPaddingY' ? Number.isInteger(value) && value >= 0 && value <= 40
  : key === 'boxPaddingX' ? Number.isInteger(value) && value >= 0 && value <= 60
  : key === 'letterSpacing' ? Number.isInteger(value) && value >= -5 && value <= 20
  : LAYOUT_PADDING_KEYS.includes(key) ? Number.isInteger(value) && value >= 0 && value <= 80
  : Object.hasOwn(BUTTON_INNER_PADDING, key) ? Number.isInteger(value) && value >= BUTTON_INNER_PADDING[key][0] && value <= BUTTON_INNER_PADDING[key][1]
  : Object.hasOwn(STYLE_OPTIONS, key) && STYLE_OPTIONS[key].includes(value)

/**
 * A design-system text style as CSS, the way the server renders it: styles named h* use the
 * heading font. Null when the design system has no style by that name.
 */
export function textStyleCSS(tokens, name) {
  const s = tokens?.type?.[name]
  if (!s || typeof s !== 'object') return null
  const f = tokens.font?.[s.font || (/^h\d/.test(name) ? 'heading' : 'body')] || tokens.font?.body || {}
  const css = {}
  const stack = f.stack || [f.family, f.fallback].filter(Boolean).join(', ')
  if (stack) css.fontFamily = stack
  if (Number.isFinite(s.size)) css.fontSize = `${s.size}px`
  if (Number.isFinite(s.line_height)) css.lineHeight = `${s.line_height}px`
  if ((s.weight ?? f.weight) != null) css.fontWeight = String(s.weight ?? f.weight)
  if (Number.isFinite(s.letter_spacing)) css.letterSpacing = `${s.letter_spacing}px`
  if (typeof s.transform === 'string') css.textTransform = s.transform
  return css
}

/**
 * A text's box round its words, as CSS (the server's span, layoutTextStyle.js textBox, and the editor's canvas,
 * localLayoutProjection.js, draw the same): '' when it has none. Its border colour may be the design system's by reference;
 * else the text's own colour.
 */
export function textBoxCSS(style = {}, textColour = null, tokens = null) {
  if (!style.boxBorderStyle && style.boxPaddingY === undefined && style.boxPaddingX === undefined) return ''
  const colour = resolveColour(tokens, style.boxBorderColor) || textColour
  const border = style.boxBorderStyle ? `border:${style.boxBorderWidth ?? 1}px ${style.boxBorderStyle} ${/^#[0-9a-f]{6}$/i.test(colour || '') ? colour : 'currentColor'};` : ''
  return `display:inline-block;${border}padding:${style.boxPaddingY ?? 10}px ${style.boxPaddingX ?? 20}px;`
}

/** CSS declarations for a validated item style; link colour is applied to links separately. */
export function layoutTextCSS(style = {}, kind = 'text', tokens = null) {
  const css = { ...(style.textStyle ? textStyleCSS(tokens, style.textStyle) || {} : {}) }
  // One of the design system's button styles; the button's own text colour still wins.
  const button = kind === 'button' ? buttonStyleOf(tokens, style.buttonStyle) : null
  if (button) Object.assign(css, { backgroundColor: button.bg, color: button.text, border: buttonBorder(button) })
  for (const [key, value] of Object.entries(style)) {
    // Button padding is the space around the button, applied by its wrapper.
    if (key === 'textStyle' || key === 'buttonStyle' || key === 'linkColor' || key === 'phone' || key === 'showOn' || key === 'fontFallback' || key === 'buttonWidth' || Object.hasOwn(BUTTON_INNER_PADDING, key) || (kind !== 'text' && LAYOUT_PADDING_KEYS.includes(key))) continue
    // Colours may be a design-system colour by reference; a button's own fill and outline win over its style.
    if (key === 'color' || key === 'backgroundColor' || key === 'borderColor') {
      const colour = resolveColour(tokens, value)
      if (!/^#[0-9a-f]{6}$/i.test(colour || '') || (key !== 'color' && kind !== 'button')) continue
      if (key === 'borderColor') css.border = `${outlineWidth(button)}px solid ${colour}`
      else css[key] = colour
      continue
    }
    if (key === 'fontFamily') { css.fontFamily = fontStack(value, style.fontFallback) || String(value); continue }
    // The box is drawn round the words by the server (a span); the item itself has none. An exact line height wins.
    if (TEXT_BOX_KEYS.includes(key)) continue
    if (key === 'lineHeightPx') { css.lineHeight = `${value}px`; continue }
    if (key === 'lineHeight' && style.lineHeightPx !== undefined) continue
    if (key === 'borderRadius') { if (kind === 'button') css.borderRadius = `${value}px`; continue }
    css[key] = ['fontSize', 'letterSpacing', ...LAYOUT_PADDING_KEYS].includes(key) ? `${value}px` : String(value)
  }
  if (kind === 'text' && style.fontSize && style.lineHeight === undefined && style.lineHeightPx === undefined) css.lineHeight = '1.5'
  if (kind === 'button') {
    if (style.innerPaddingY !== undefined || style.innerPaddingX !== undefined) css.padding = `${style.innerPaddingY ?? tokens?.button?.padding_y ?? 12}px ${style.innerPaddingX ?? tokens?.button?.padding_x ?? 24}px`
    if (style.buttonWidth) { css.display = style.buttonWidth === 'full' ? 'block' : 'inline-block'; css.boxSizing = 'border-box' }
  }
  return css
}

/** Safe CSS overrides for a canonical text, button or picture item (a picture's own keys only). Missing values inherit brand tokens. */
export function normalizedLayoutTextStyle(item) {
  if (!item || !['text', 'button', 'image'].includes(item.kind) || !item.text_style || typeof item.text_style !== 'object' || Array.isArray(item.text_style)) return {}
  const kept = item.kind === 'image' ? ([key, value]) => LAYOUT_IMAGE_STYLE_KEYS.includes(key) && value !== 'justify' : () => true
  return Object.fromEntries(Object.entries(item.text_style).filter(entry => validStyle(...entry) && kept(entry)))
}

const KINDS = BASIC_KINDS
const ITEM_TYPES = { id: 'text', kind: 'select', text: 'text', image: 'image', label: 'text', url: 'link', height: 'number' }
const own = (object, key) => Object.prototype.hasOwnProperty.call(object, key)

// A colour written into a text's words (a span's or a link's own style) wins over its Text and Links colours, so
// choosing one of those takes it out: Text from the words, Links from the links. Other styling stays as it is.
export function withoutWrittenColours(html, { words = false, links = false } = {}) {
  return String(html ?? '').replace(/<(span|a)\b([^<>]*)>/gi, (tag, name, attributes) => {
    if (name.toLowerCase() === 'a' ? !links : !words) return tag
    const kept = attributes.replace(/\s+style\s*=\s*(?:"([^"]*)"|'([^']*)')/i, (_, double, single) => {
      const rest = String(double ?? single).split(';').map(declaration => declaration.trim()).filter(declaration => declaration && !/^color\s*:/i.test(declaration))
      return rest.length ? ` style="${rest.join(';')};"` : ''
    })
    return `<${name}${kept}>`
  })
}

/** A text that is all link: nothing but links once spaces are left out (a menu link, a "View online"). */
export function allLinkText(html) {
  const text = String(html ?? '')
  return /<a\b/i.test(text) && !text.replace(/<a\b[^>]*>[\s\S]*?<\/a>/gi, '').replace(/<[^>]+>/g, '').replace(/&nbsp;|&#160;|\s/g, '')
}
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const clone = value => structuredClone(value)
const fail = (fields, error) => ({ fields, error })
const indexIn = (index, length, append = false) => Number.isSafeInteger(index) && index >= 0 && index < length + (append ? 1 : 0)

function columnSchema(component) {
  const count = /^ueds_layout_([1-6])$/.exec(component?.key || '')?.[1]
  if (!count || !Array.isArray(component.fields)) return []
  const columns = component.fields.filter(field => /^column_\d+$/.test(field?.key || ''))
  if (columns.length !== Number(count)) return []
  const ordered = Array.from({ length: Number(count) }, (_, i) => columns.find(field => field.key === `column_${i + 1}`))
  if (ordered.some(field => {
    if (!field || field.type !== 'list' || field.max_items !== 12 || !Array.isArray(field.item_fields)) return true
    if (Object.entries(ITEM_TYPES).some(([key, type]) => field.item_fields.filter(item => item.key === key && item.type === type).length !== 1)) return true
    const options = field.item_fields.find(item => item.key === 'kind').options
    const kinds = Array.isArray(options) ? options.map(option => typeof option === 'object' ? option?.value : option) : []
    return kinds.length !== KINDS.length || KINDS.some(kind => !kinds.includes(kind))
  })) return []
  return ordered
}

/** Key alone cannot opt a custom module into structural editing. */
export function isLayoutComponent(component) {
  return columnSchema(component).length > 0
}

/** Resolve only canonical addresses; never walk arbitrary user-controlled object paths. */
export function layoutPathInfo(path) {
  const match = /^(column_[1-6](?:\[\d+\]\.content\.columns\[\d+\]\.items)?)(?:\[(\d+)\])?(?:\.([a-zA-Z_][\w]*))?$/.exec(path || '')
  return match ? { column: match[1], ...(match[2] !== undefined ? { index: Number(match[2]) } : {}), ...(match[3] ? { sub: match[3] } : {}) } : null
}

/** Read a column from saved fields, or from the editor's effective-column map. */
export function layoutColumnItems(fields, address) {
  if (own(fields || {}, address)) return fields[address]
  const match = /^(column_[1-6])\[(\d+)\]\.content\.columns\[(\d+)\]\.items$/.exec(address || '')
  return match ? fields?.[match[1]]?.[Number(match[2])]?.content?.columns?.[Number(match[3])]?.items : undefined
}

/** Effective column values: an explicit empty list overrides defaults. Invalid data is never erased. */
export function layoutColumns(component, fields = {}) {
  const schema = columnSchema(component)
  if (!schema.length || !record(fields)) return []
  const columns = [], identities = new Set()
  const identity = id => {
    if (typeof id !== 'string' || !id.trim() || id.length > 100 || id !== id.trim() || identities.has(id)) return false
    identities.add(id)
    return true
  }
  const validItems = (items, nested = false) => Array.isArray(items) && items.length <= 12 && items.every(item => {
    if (!record(item) || !CONTENT_KINDS.includes(item.kind) || !identity(item.id)) return false
    if (!ADVANCED_KINDS.includes(item.kind)) return true
    if (nested && rowColumnOnly(item.kind)) return false
    const checked = normalizeContent(item.kind, item.content)
    if (checked.errors.length) return false
    return item.kind !== 'nested' || item.content.columns.every(column => identity(column.id) && validItems(column.items, true))
  })
  for (const field of schema) {
    const items = own(fields, field.key) && fields[field.key] !== undefined ? fields[field.key] : field.default ?? []
    if (!validItems(items)) return []
    columns.push({ key: field.key, field, items: clone(items) })
  }
  return columns
}

function flattenColumns(columns) {
  return columns.flatMap(column => [
    { ...column, rootKey: column.key, nested: false },
    ...column.items.flatMap((item, index) => item.kind !== 'nested' ? [] : item.content.columns.map((child, childIndex) => ({
      key: `${column.key}[${index}].content.columns[${childIndex}].items`,
      rootKey: column.key, nested: true, parentItemId: item.id, columnId: child.id,
      field: { ...column.field, label: `${column.field.label || column.key.replace('_', ' ')} · Nested column ${childIndex + 1}` },
      items: child.items,
    }))),
  ])
}

/** Columns share one cloned tree, so nested operations retain their containing section. */
export function layoutContentColumns(component, fields = {}) {
  return flattenColumns(layoutColumns(component, fields))
}

/** Plain field data only; the server's versioned component owns the MJML. */
export function createLayoutItem(kind, { assetBase = '' } = {}) {
  if (!CONTENT_KINDS.includes(kind)) return null
  return {
    id: crypto.randomUUID(), kind,
    text: kind === 'text' ? 'Write your text here.' : '',
    image: { src: '', alt: '', decorative: false },
    label: kind === 'button' ? 'Add your CTA' : '',
    url: '', height: 24,
    ...(ADVANCED_KINDS.includes(kind) ? { content: createAdvancedContent(kind, () => crypto.randomUUID(), { assetBase }) } : {}),
  }
}

function duplicateItem(item) {
  const copy = clone(item)
  copy.id = crypto.randomUUID()
  if (copy.kind === 'nested') copy.content.columns = copy.content.columns.map(column => ({
    ...column, id: crypto.randomUUID(), items: column.items.map(duplicateItem),
  }))
  return copy
}

/**
 * insert {column,index?,kind}; move {fromColumn,fromIndex,toColumn,toIndex};
 * duplicate/remove {column,index}; update {column,index,patch}. Same-column move uses the final destination
 * index after removal. Optional expectedFields/expectedItem reject stale drags.
 * Server permissions remain authoritative; callers pass editor capabilities.
 */
export function editLayoutFields(component, fields = {}, operation, {
  canChangeLayout = true,
  canEditField = field => !field.locked,
  layoutWidth,
  assetBase = '', // where Builder's hosted images live (new social icons)
} = {}) {
  if (!record(operation)) return fail(fields, 'Choose a layout operation.')
  if (operation.type !== 'update' && canChangeLayout !== true) return fail(fields, 'This email does not allow layout changes.')
  if (own(operation, 'expectedFields') && operation.expectedFields !== fields) return fail(fields, 'The layout changed. Select the block again.')
  const roots = layoutColumns(component, fields)
  const columns = flattenColumns(roots)
  const finish = (...changed) => ({ fields: { ...fields, ...Object.fromEntries(roots.filter(root => changed.some(column => column.rootKey === root.key)).map(root => [root.key, root.items])) }, error: '' })
  if (!columns.length) return fail(fields, 'This component does not have an editable row layout, or its saved content needs repair.')
  const find = key => columns.find(column => column.key === key)
  const editable = column => column && typeof canEditField === 'function' && canEditField(column.field) === true
  if (operation.type === 'configure') {
    if (!own(operation, 'style') || operation.style === undefined) return fail(fields, 'Choose the row settings to apply.')
    if (component.localLayoutSupported !== true) return fail(fields, 'Row settings are unavailable for this component version.')
    if (!columns.every(editable)) return fail(fields, 'This row contains locked or view-only columns.')
    const current = normalizeLayoutStyle(fields.layout_style, roots.length, layoutWidth)
    if (current.errors.length) return fail(fields, 'This row’s saved settings need repair before they can be changed.')
    const result = normalizeLayoutStyle(operation.style, roots.length, layoutWidth)
    if (result.errors.length) return fail(fields, result.errors[0])
    if (JSON.stringify(result.value) === JSON.stringify(current.value)) return { fields, error: '' }
    return { fields: { ...fields, layout_style: result.value }, error: '' }
  }
  const source = find(operation.type === 'move' ? operation.fromColumn : operation.column)
  if (!source) return fail(fields, 'Select a column in this row.')
  if (!editable(source)) return fail(fields, 'This column is locked or view only.')
  if (operation.type === 'insert') {
    const item = createLayoutItem(operation.kind, { assetBase })
    if (!item) return fail(fields, 'Choose a supported content block.')
    if (ADVANCED_KINDS.includes(item.kind) && component.localLayoutSupported !== true) return fail(fields, 'This component version does not support advanced content blocks.')
    if (source.nested && rowColumnOnly(item.kind)) return fail(fields, item.kind === 'nested' ? 'Nested sections can be added to a row column, but not inside another nested section.' : 'A carousel, accordion or navbar has to sit in a row’s column, not in a nested section.')
    const index = operation.index === undefined ? source.items.length : operation.index
    if (!indexIn(index, source.items.length, true)) return fail(fields, 'That position changed. Select the column again.')
    if (source.items.length >= 12) return fail(fields, 'Each column allows up to 12 blocks.')
    source.items.splice(index, 0, item)
    return finish(source)
  }
  if (!['move', 'duplicate', 'remove', 'update', 'style', 'configureNested'].includes(operation.type)) return fail(fields, 'Choose a valid layout operation.')
  const index = operation.type === 'move' ? operation.fromIndex : operation.index
  if (!indexIn(index, source.items.length)) return fail(fields, 'That block changed. Select it again.')
  if (own(operation, 'expectedItem') && JSON.stringify(operation.expectedItem) !== JSON.stringify(source.items[index])) return fail(fields, 'That block changed. Select it again.')
  if (operation.type === 'configureNested') {
    const item = source.items[index]
    if (item.kind !== 'nested' || component.localLayoutSupported !== true) return fail(fields, 'Select a nested section to change its columns.')
    const count = operation.columnCount ?? item.content.columns.length
    if (!Number.isInteger(count) || count < 1 || count > 4 || (own(operation, 'stackOnMobile') && typeof operation.stackOnMobile !== 'boolean')) return fail(fields, 'Choose one to four columns and a mobile stacking setting.')
    if (item.content.columns.slice(count).some(column => column.items.length)) return fail(fields, 'Move or remove content from the trailing columns before removing those columns.')
    const children = item.content.columns.slice(0, count)
    while (children.length < count) children.push({ id: crypto.randomUUID(), items: [] })
    source.items[index] = { ...item, content: { ...item.content, columns: children, stackOnMobile: operation.stackOnMobile ?? item.content.stackOnMobile } }
    return finish(source)
  }
  if (operation.type === 'style') {
    const item = source.items[index]
    const content = source.field.item_fields.find(field => field.key === ({ button: 'label', image: 'image' }[item.kind] || 'text'))
    const styleField = source.field.item_fields.find(field => field.key === 'text_style')
    if (!['text', 'button', 'image'].includes(item.kind) || !content || canEditField(content) !== true || (styleField && canEditField(styleField) !== true)) return fail(fields, 'This content does not allow text styling.')
    if (!record(operation.patch) || Object.entries(operation.patch).some(([key, value]) => value === null ? !LAYOUT_TEXT_STYLE_KEYS.includes(key) : !validStyle(key, value))) return fail(fields, 'Choose a supported font, size, color or text style.')
    // A box is a text's only (a button has its own fill and outline).
    if (item.kind !== 'text' && Object.keys(operation.patch).some(key => TEXT_BOX_KEYS.includes(key))) return fail(fields, 'Only text can have a box round it.')
    // A picture has a picture's settings only.
    if (item.kind === 'image' && Object.keys(operation.patch).some(key => !LAYOUT_IMAGE_STYLE_KEYS.includes(key) || (key === 'textAlign' && operation.patch[key] === 'justify'))) return fail(fields, 'Choose where the picture sits, its width, corners or padding.')
    const style = { ...normalizedLayoutTextStyle(item) }
    for (const [key, value] of Object.entries(operation.patch)) {
      if (value === null) delete style[key]
      else style[key] = value
    }
    // The colour chosen is the one that shows: colours written into the words give way to it, and
    // a text that is all link takes its Text colour in the link too.
    let text = item.text
    if (item.kind === 'text' && typeof item.text === 'string' && (own(operation.patch, 'color') || own(operation.patch, 'linkColor'))) {
      const followsText = own(operation.patch, 'color') && !own(operation.patch, 'linkColor') && allLinkText(item.text)
      if (followsText && operation.patch.color === null) delete style.linkColor
      else if (followsText) style.linkColor = operation.patch.color
      text = withoutWrittenColours(item.text, { words: own(operation.patch, 'color'), links: own(operation.patch, 'linkColor') || followsText })
    }
    source.items[index] = { ...item, ...(text !== item.text ? { text } : {}), text_style: style }
    return finish(source)
  }
  if (operation.type === 'update') {
    const item = source.items[index]
    const allowed = ADVANCED_KINDS.includes(item.kind) && item.kind !== 'nested' ? ['content'] : { text: ['text'], image: ['image', 'url'], button: ['label', 'url'], divider: [], spacer: ['height'], nested: [] }[item.kind]
    const patch = record(operation.patch) ? clone(operation.patch) : operation.patch
    if (!record(patch) || Object.keys(patch).some(key => !allowed.includes(key))) return fail(fields, 'Only this block’s content can be edited. Its type and layout stay unchanged.')
    for (const [key, value] of Object.entries(patch)) {
      const subfield = key === 'content' ? source.field : source.field.item_fields.find(field => field.key === key)
      if (!subfield || canEditField(subfield) !== true) return fail(fields, 'This content field is locked or view only.')
      if (key === 'content') {
        if (component.localLayoutSupported !== true) return fail(fields, 'This component version does not support advanced content blocks.')
        const checked = normalizeContent(item.kind, value)
        if (checked.errors.length) return fail(fields, checked.errors[0])
        if (canChangeLayout !== true) {
          const before = normalizeContent(item.kind, item.content).value, after = checked.value
          const structure = content => item.kind === 'table' ? [content.rows.map(row => row.length), content.header, content.borderColor, content.cellPadding]
            : item.kind === 'social' ? [content.links.length, content.align, content.size, content.gap, content.style ?? null]
            : item.kind === 'product_feed' ? [content.columns, content.rows, content.showTitle, content.showPrice, content.showButton, content.style || PRODUCT_STYLE]
            : item.kind === 'html' ? content.html
            : item.kind === 'carousel' ? content.images.length
            : item.kind === 'accordion' ? content.rows.length
            : item.kind === 'navbar' ? [content.links.length, content.align, content.color, content.size, content.bold, content.underline, content.gap] : null
          if (JSON.stringify(structure(before)) !== JSON.stringify(structure(after))) return fail(fields, 'This template’s layout and styling are fixed. Edit the content or ask a design system owner to change the template.')
        }
        patch.content = checked.value
      } else if (key === 'image') {
        if (!record(value) || Object.keys(value).some(name => !['src', 'alt', 'decorative'].includes(name))
          || Object.entries(value).some(([name, val]) => typeof val !== (name === 'decorative' ? 'boolean' : 'string'))) return fail(fields, 'Choose an image URL, alt text and decorative setting.')
      } else if (key === 'height') {
        if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 200) return fail(fields, 'Spacer height must be between 0 and 200 pixels.')
      } else if (typeof value !== 'string') return fail(fields, 'Enter text for this content field.')
    }
    if (!Object.keys(patch).length) return { fields, error: '' }
    source.items[index] = { ...item, ...patch, ...(own(patch, 'image') ? { image: { src: '', alt: '', decorative: false, ...item.image, ...patch.image } } : {}) }
    return finish(source)
  }
  if (operation.type === 'remove') {
    source.items.splice(index, 1)
    return finish(source)
  }
  if (operation.type === 'duplicate') {
    if (source.items.length >= 12) return fail(fields, 'Each column allows up to 12 blocks.')
    source.items.splice(index + 1, 0, duplicateItem(source.items[index]))
    return finish(source)
  }
  const destination = find(operation.toColumn)
  if (!destination) return fail(fields, 'Select a destination column in this row.')
  if (!editable(destination)) return fail(fields, 'The destination column is locked or view only.')
  if (destination.nested && rowColumnOnly(source.items[index].kind)) return fail(fields, source.items[index].kind === 'nested' ? 'Nested sections cannot be placed inside another nested section.' : 'A carousel, accordion or navbar has to sit in a row’s column, not in a nested section.')
  const same = source.key === destination.key
  if (!indexIn(operation.toIndex, destination.items.length, !same)) return fail(fields, 'That destination changed. Select it again.')
  if (!same && destination.items.length >= 12) return fail(fields, 'Each column allows up to 12 blocks.')
  if (same && index === operation.toIndex) return { fields, error: '' }
  const [item] = source.items.splice(index, 1)
  destination.items.splice(operation.toIndex, 0, item)
  return finish(source, destination)
}
