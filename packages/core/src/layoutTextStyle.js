import { WEB_SAFE_FAMILIES, fontStack, isEmailFont, isWebSafeFont } from './edsFonts.mjs'
import { isSafeContentURL } from './edsContent.mjs'
import { BUTTON_STYLE_KEY, buttonBorder, buttonStyleOf, outlineWidth, readableButton } from './edsButtonStyles.mjs'
import { isColourReference, resolveColour } from './edsDynamicBranding.mjs'
import { IMAGE_WIDTH, textBoxCSS } from './edsLayoutOperations.mjs'

// Web-safe families; any Google font is allowed too, always rendered with a web-safe fallback stack.
export const LAYOUT_FONT_FAMILIES = WEB_SAFE_FAMILIES
const OPTIONS = {
  fontWeight: ['normal', 'bold'],
  fontStyle: ['normal', 'italic'],
  textDecoration: ['none', 'underline'],
  // Capitals drawn by the style, not typed (a Figma import's PRODUCT NAME): kept when a component is detached.
  textTransform: ['none', 'uppercase', 'lowercase', 'capitalize'],
  textAlign: ['left', 'center', 'right', 'justify'],
  direction: ['ltr', 'rtl'],
  buttonWidth: ['auto', 'full'],
}
// The room inside a button, as far as Brand styles allows it (brand.js). Its padding above is the space around it.
const INNER_PADDING = { innerPaddingY: [4, 30], innerPaddingX: [0, 60] }
const PADDING_KEYS = ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft']
const HEX = /^#[0-9a-f]{6}$/i
// A design-system text style by name (h1, h3, body, small…); the design system defines it.
const TEXT_STYLE_NAME = /^[a-z][a-z0-9_]{0,23}$/

// Phone overrides on a text or button: only what differs from desktop.
export const PHONE_TEXT_KEYS = ['fontSize', 'lineHeight', 'textAlign', ...PADDING_KEYS]
const VISIBILITY = { desktop: 'mh', phone: 'dh dhi' }
function validPhone(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || !Object.keys(value).length) return false
  return Object.entries(value).every(([key, candidate]) => PHONE_TEXT_KEYS.includes(key) && validValue(key, candidate))
}

function validValue(key, value) {
  if (key === 'phone') return validPhone(value)
  if (key === 'showOn') return value === 'desktop' || value === 'phone'
  // A picture with its own background drawn in: no dark mode tile behind it (housemjml.js, eds-plated).
  if (key === 'plated') return value === true
  if (key === 'textStyle') return typeof value === 'string' && TEXT_STYLE_NAME.test(value)
  if (key === 'buttonStyle') return typeof value === 'string' && BUTTON_STYLE_KEY.test(value)
  if (key === 'fontFamily') return isEmailFont(value)
  if (key === 'fontFallback') return isWebSafeFont(value)
  if (key === 'fontSize') return Number.isInteger(value) && value >= 8 && value <= 72
  // A colour is hex, or a design-system colour by reference ($tokens.color.button_bg) so it follows a dynamic brand colour.
  // A button's own fill and outline (backgroundColor, borderColor) are colours too.
  if (['color', 'linkColor', 'backgroundColor', 'borderColor'].includes(key)) return typeof value === 'string' && (HEX.test(value) || isColourReference(value))
  // A button's own corners, in px (a design system whose buttons aren't its main button's shape: run 6's product row).
  if (key === 'borderRadius') return Number.isInteger(value) && value >= 0 && value <= 100
  // A picture's own width in a row, px (shared/edsLayoutOperations.mjs IMAGE_WIDTH); none: its column's width.
  if (key === 'imageWidth') return Number.isInteger(value) && value >= IMAGE_WIDTH[0] && value <= IMAGE_WIDTH[1]
  if (key === 'lineHeight') return typeof value === 'number' && value >= 1 && value <= 3 && Math.abs(Math.round(value * 10) - value * 10) < 1e-9
  // Exact line height in px (wins over lineHeight); a box round a text's words (shared/edsLayoutOperations.mjs TEXT_BOX_KEYS).
  if (key === 'lineHeightPx') return Number.isInteger(value) && value >= 8 && value <= 160
  if (key === 'boxBorderStyle') return ['solid', 'dashed', 'dotted'].includes(value)
  if (key === 'boxBorderWidth') return Number.isInteger(value) && value >= 1 && value <= 8
  if (key === 'boxBorderColor') return typeof value === 'string' && (HEX.test(value) || isColourReference(value))
  if (key === 'boxPaddingY') return Number.isInteger(value) && value >= 0 && value <= 40
  if (key === 'boxPaddingX') return Number.isInteger(value) && value >= 0 && value <= 60
  if (key === 'letterSpacing') return Number.isInteger(value) && value >= -5 && value <= 20
  if (PADDING_KEYS.includes(key)) return Number.isInteger(value) && value >= 0 && value <= 80
  if (Object.hasOwn(INNER_PADDING, key)) return Number.isInteger(value) && value >= INNER_PADDING[key][0] && value <= INNER_PADDING[key][1]
  return Object.hasOwn(OPTIONS, key) && OPTIONS[key].includes(value)
}

/** An optional per-item override, never arbitrary CSS or HTML. Missing keys inherit the design system. */
export function normalizeLayoutTextStyle(value) {
  if (value === undefined || value === null) return { value: {}, errors: [] }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { value: {}, errors: ['Text styling must be an object.'] }
  const out = {}, errors = []
  for (const [key, candidate] of Object.entries(value)) {
    if (!validValue(key, candidate)) errors.push(`Unsupported text styling: ${key}.`)
    else out[key] = candidate
  }
  return { value: out, errors }
}

/** The phone media-query CSS for one text or button item, by its own class. */
export function itemPhoneRules(cls, phone, tag) {
  if (!phone) return ''
  const pad = PADDING_KEYS.filter(key => phone[key] !== undefined).map(key => `padding-${key.slice(7).toLowerCase()}:${phone[key]}px !important;`).join('')
  const type = [phone.fontSize !== undefined && `font-size:${phone.fontSize}px !important;`, phone.lineHeight !== undefined && `line-height:${phone.lineHeight} !important;`].filter(Boolean).join('')
  const rules = []
  if (tag === 'mj-text') {
    if (pad) rules.push(`td.${cls}{${pad}}`)
    const div = type + (phone.textAlign ? `text-align:${phone.textAlign} !important;` : '')
    if (div) rules.push(`td.${cls}>div{${div}}`)
  } else {
    // A button's padding is the space around it; alignment moves the button itself.
    const align = phone.textAlign && phone.textAlign !== 'justify' ? phone.textAlign : null
    if (pad || align) rules.push(`td.${cls}{${pad}${align ? `text-align:${align} !important;` : ''}}`)
    if (align) rules.push(`td.${cls}>table{margin-left:${align === 'left' ? '0' : 'auto'} !important;margin-right:${align === 'right' ? '0' : 'auto'} !important;}`)
    if (type) rules.push(`td.${cls} a,td.${cls} p{${type}}`)
  }
  return rules.join('')
}

const MJML_ATTRS = { fontFamily: 'font-family', fontSize: 'font-size', color: 'color', fontWeight: 'font-weight', fontStyle: 'font-style', textDecoration: 'text-decoration', textTransform: 'text-transform', textAlign: 'align', lineHeight: 'line-height', letterSpacing: 'letter-spacing' }
// Matches the padding every canonical row template gives text and button items.
const DEFAULT_PADDING = { paddingTop: 12, paddingRight: 16, paddingBottom: 12, paddingLeft: 16 }

/**
 * A design-system text style (tokens.type[name]) as MJML attributes, built the way the
 * email's own mj-class for that style is: styles named h* use the heading font. Unknown → null.
 */
export function textStyleAttributes(tokens, name) {
  const s = tokens?.type?.[name]
  if (!s || typeof s !== 'object') return null
  const f = tokens.font?.[s.font || (/^h\d/.test(name) ? 'heading' : 'body')] || tokens.font?.body || {}
  const stack = [f.family, f.fallback].filter(Boolean).join(', ')
  const weight = s.weight ?? f.weight
  return Object.fromEntries([
    stack && ['font-family', stack],
    Number.isFinite(s.size) && ['font-size', `${s.size}px`],
    Number.isFinite(s.line_height) && ['line-height', `${s.line_height}px`],
    weight != null && ['font-weight', String(weight)],
    Number.isFinite(s.letter_spacing) && ['letter-spacing', `${s.letter_spacing}px`],
    typeof s.transform === 'string' && /^[a-z-]+$/.test(s.transform) && ['text-transform', s.transform],
  ].filter(Boolean))
}
const attributeValue = value => String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

function setAttribute(attributes, name, value) {
  return attributes.replace(new RegExp(`\\s${name}="[^"]*"`, 'g'), '') + ` ${name}="${value}"`
}

/**
 * A picture in a row with a link of its own goes there (run 6: the product row's pictures weren't links). Each item already
 * has a link field; the row's template only uses it on buttons, so it's added here, as text styles are, without changing
 * the stored template.
 */
export function applyLayoutImageLinks(mjml, columns, values) {
  if (!columns) return mjml
  const links = new Map()
  columns.forEach((column, columnIndex) => {
    for (const [index, item] of (values[column.key] || []).entries()) {
      if (item?.kind === 'image' && typeof item.url === 'string' && item.url.trim() && isSafeContentURL(item.url.trim())) links.set(`eds-layout-item-${columnIndex + 1}-${index}`, item.url.trim())
    }
  })
  if (!links.size) return mjml
  return mjml.replace(/<mj-image\b([^>]*?)(\s*\/?)>/g, (full, attributes, end) => {
    const url = (/\bcss-class="([^"]*)"/.exec(attributes)?.[1]?.split(/\s+/) || []).map(name => links.get(name)).find(Boolean)
    return url && !/\shref="/.test(attributes) ? `<mj-image${attributes} href="${attributeValue(url)}"${end}>` : full
  })
}

// A label that says what to do but not to what ("Shop now", "Buy", "Learn more").
const GENERIC_LABEL = /^\s*(shop|buy|get|see|view|explore|discover|order|learn more|read more|find out more)\b(?:\s+(?:now|it|here|today|more|them|this))?\s*[!.]?\s*$/i
const plainText = value => String(value ?? '').replace(/[\u2062-\u2064\u200b-\u200d\u2060]/g, '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, '')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/\s+/g, ' ').trim()
/**
 * Buttons in a row whose label doesn't say what they're for ("Shop now" under each product, run 7) get a name of their own
 * for screen readers: "Shop The Mystery", from the linked name above them in the same column (the text that links where
 * the button goes, else the column's first text). The label people see stays. It's the button's title (MJML writes it on
 * the link), and its aria-label through the email's head (htmlAttributes), where the email client keeps it; no hidden text.
 */
export function applyLayoutButtonNames(mjml, columns, values, htmlAttributes = null) {
  if (!columns) return mjml
  const names = new Map()
  columns.forEach((column, columnIndex) => {
    const items = values[column.key] || []
    for (const [index, item] of items.entries()) {
      if (item?.kind !== 'button' || !GENERIC_LABEL.test(plainText(item.label))) continue
      const texts = items.filter(other => other?.kind === 'text' && plainText(other.text))
      const own = texts.find(other => item.url && String(other.text).includes(`href="${String(item.url).replace(/"/g, '&quot;')}"`)) || texts[0]
      const product = own && plainText(own.text).slice(0, 80)
      if (!product) continue
      const label = plainText(item.label)
      const verb = /^(learn|read|find)/i.test(label) ? `${label.replace(/[!.]$/, '')}:` : label.split(/\s+/)[0]
      names.set(`eds-layout-item-${columnIndex + 1}-${index}`, `${verb[0].toUpperCase()}${verb.slice(1).toLowerCase()} ${product}`)
    }
  })
  if (!names.size) return mjml
  return mjml.replace(/<mj-button\b([^>]*)>/g, (full, attributes) => {
    const name = (/\bcss-class="([^"]*)"/.exec(attributes)?.[1]?.split(/\s+/) || []).map(cls => names.get(cls)).find(Boolean)
    if (!name || /\stitle="/.test(attributes)) return full
    if (htmlAttributes && !/["\\]/.test(name)) htmlAttributes.push({ path: `a[title='${name.replace(/'/g, "\\'")}']`, name: 'aria-label', value: name })
    return `<mj-button${attributes} title="${attributeValue(name)}">`
  })
}

/** A section's chosen button style on every button in it; a row's own per-button choice is applied after and wins. */
export function applySectionButtonStyle(mjml, key, designTokens) {
  const button = key ? buttonStyleOf(designTokens, key) : null
  if (!button) return mjml
  return mjml.replace(/<mj-button\b([^>]*)>/g, (full, attributes) => {
    let next = setAttribute(attributes, 'background-color', button.bg)
    next = setAttribute(next, 'color', button.text)
    next = setAttribute(next, 'border', buttonBorder(button))
    return `<mj-button${next}>`
  })
}

/**
 * The design system's Full width on each button with no width of its own. eds-width="auto" is a row's own Auto, which keeps a
 * button off it: MJML has no width for that, so it's only a mark, taken out here. No tokens: only the marks go.
 */
export function applyButtonWidth(mjml, designTokens) {
  const full = designTokens?.button?.width === 'full'
  if (!full && !mjml.includes(' eds-width="')) return mjml
  return mjml.replace(/<mj-button\b([^>]*)>/g, (whole, attributes) => {
    if (/\seds-width="auto"/.test(attributes)) return `<mj-button${attributes.replace(/\swidth="[^"]*"/g, '').replace(/\seds-width="auto"/, '')}>`
    return full && !/\swidth="/.test(attributes) ? `<mj-button${attributes} width="100%">` : whole
  })
}

/** Buttons left in the main colour that would vanish into the section's background are reversed. */
export function applyButtonContrast(mjml, background, designTokens, fallbackTokens = designTokens) {
  // Recipient colours are an explicit foreground/background pair. A fallback contrast
  // heuristic must not swap their roles or measure temporary compiler markers.
  const bindings = fallbackTokens.dynamic_branding?.bindings || {}
  if (bindings['color.button_bg'] || bindings['color.button_text']) return mjml
  const button = readableButton(fallbackTokens, background)
  if (!button) return mjml
  return mjml.replace(/<mj-button\b([^>]*)>/g, (full, attributes) =>
    /\sbackground-color="/.test(attributes) ? full : `<mj-button${setAttribute(setAttribute(attributes, 'background-color', button.bg), 'color', button.text)}>`)
}

/**
 * Apply validated overrides to known row item nodes without changing stored component templates or versions.
 * `phone` ({ id, rules }) collects phone-only CSS for the email's mobile media query. A chosen
 * text style comes from `designTokens` first; the item's own font, size and spacing still win over it.
 */
export function applyLayoutTextStyles(mjml, columns, values, phone = null, designTokens = null) {
  if (!columns) return mjml
  return styleTags(mjml, columns, values, phone, designTokens)
}

/**
 * A box round a text's words (a coupon code's dashed border came out as plain words in rows): its border
 * and the room inside it, tight to the words (an inline block), never the column's width. Its colour may be the design
 * system's by reference; else the text's own colour. layoutRichText.js draws it round the text's body. → html
 */
export function textBox(html, style, textColour, designTokens = null) {
  const css = textBoxCSS(style || {}, textColour, designTokens)
  return css ? `<span class="eds-text-box" style="${css}">${html}</span>` : html
}

function styleTags(mjml, columns, values, phone = null, designTokens = null) {
  const targets = new Map()
  columns.forEach((column, columnIndex) => {
    for (const [index, item] of (values[column.key] || []).entries()) {
      if (!['text', 'button', 'image'].includes(item.kind)) continue
      const style = normalizeLayoutTextStyle(item.text_style).value
      if (Object.keys(style).length) targets.set(`eds-layout-item-${columnIndex + 1}-${index}`, { style, tag: { text: 'mj-text', button: 'mj-button', image: 'mj-image' }[item.kind], key: `${columnIndex + 1}-${index}` })
    }
  })
  return mjml.replace(/<(mj-text|mj-button|mj-image)\b([^>]*?)(\s*\/?)>/g, (full, tag, attributes, end) => {
    const classes = /\bcss-class="([^"]*)"/.exec(attributes)?.[1]?.split(/\s+/) || []
    const target = classes.map(name => targets.get(name)).find(entry => entry?.tag === tag)
    if (!target) return full
    if (tag === 'mj-image') return `<mj-image${pictureStyle(attributes, target.style)}${end}>`
    let next = attributes
    const named = target.style.textStyle ? textStyleAttributes(designTokens, target.style.textStyle) : null
    for (const [attr, value] of Object.entries(named || {})) next = setAttribute(next, attr, attributeValue(value))
    // One of the design system's button styles; an unknown (deleted) style keeps the main button colours.
    const button = tag === 'mj-button' ? buttonStyleOf(designTokens, target.style.buttonStyle) : null
    if (button) {
      next = setAttribute(next, 'background-color', button.bg)
      next = setAttribute(next, 'color', button.text)
      next = setAttribute(next, 'border', buttonBorder(button))
    }
    // A button's own fill and outline win over its style. Each may be a dynamic colour: in an export, its marker.
    if (tag === 'mj-button') {
      const fill = resolveColour(designTokens, target.style.backgroundColor)
      if (HEX.test(fill || '')) next = setAttribute(next, 'background-color', fill)
      const outline = resolveColour(designTokens, target.style.borderColor)
      if (HEX.test(outline || '')) next = setAttribute(next, 'border', `${outlineWidth(button)}px solid ${outline}`)
    }
    for (const [key, raw] of Object.entries(target.style)) {
      const attr = MJML_ATTRS[key]
      if (!attr) continue
      const value = key === 'color' ? resolveColour(designTokens, raw) : raw
      if (key === 'color' && !HEX.test(value || '')) continue
      next = setAttribute(next, attr, key === 'fontSize' || key === 'letterSpacing' ? `${value}px` : key === 'fontFamily' ? attributeValue(fontStack(value, target.style.fontFallback) || value) : value)
    }
    if (Number.isInteger(target.style.lineHeightPx)) next = setAttribute(next, 'line-height', `${target.style.lineHeightPx}px`)
    else if (tag === 'mj-text' && target.style.fontSize && target.style.lineHeight === undefined) next = setAttribute(next, 'line-height', '1.5')
    if (tag === 'mj-button') {
      if (Number.isInteger(target.style.borderRadius)) next = setAttribute(next, 'border-radius', `${target.style.borderRadius}px`)
      const { innerPaddingY: y, innerPaddingX: x, buttonWidth } = target.style
      if (y !== undefined || x !== undefined) next = setAttribute(next, 'inner-padding', `${y ?? designTokens?.button?.padding_y ?? 12}px ${x ?? designTokens?.button?.padding_x ?? 24}px`)
      if (buttonWidth === 'full') next = setAttribute(next, 'width', '100%')
      if (buttonWidth === 'auto') next = setAttribute(next, 'eds-width', 'auto')
    }
    if (PADDING_KEYS.some(key => target.style[key] !== undefined)) next = setAttribute(next, 'padding', PADDING_KEYS.map(key => `${target.style[key] ?? DEFAULT_PADDING[key]}px`).join(' '))
    const cls = phone && target.style.phone ? `eds-ph-${String(phone.id).replace(/[^\w-]/g, '')}-${target.key}` : ''
    const rules = cls && itemPhoneRules(cls, target.style.phone, tag)
    if (rules) phone.rules.push(rules)
    const tokens = [rules ? cls : '', VISIBILITY[target.style.showOn] || ''].filter(Boolean).join(' ')
    if (tokens) next = /\scss-class="/.test(next) ? next.replace(/\scss-class="([^"]*)"/, (m, existing) => ` css-class="${existing} ${tokens}"`) : `${next} css-class="${tokens}"`
    return `<${tag}${next}${end}>`
  })
}

/**
 * A picture's own settings in a row: where it sits across its column, its width in px (none: the
 * column's), its corners, the space round it, and where it shows. Never a font or a color: a picture has none.
 */
function pictureStyle(attributes, style) {
  let next = attributes
  if (['left', 'center', 'right'].includes(style.textAlign)) next = setAttribute(next, 'align', style.textAlign)
  if (Number.isInteger(style.imageWidth)) next = setAttribute(next, 'width', `${style.imageWidth}px`)
  if (Number.isInteger(style.borderRadius)) next = setAttribute(next, 'border-radius', `${style.borderRadius}px`)
  if (PADDING_KEYS.some(key => style[key] !== undefined)) next = setAttribute(next, 'padding', PADDING_KEYS.map(key => `${style[key] ?? DEFAULT_PADDING[key]}px`).join(' '))
  const shown = [VISIBILITY[style.showOn], style.plated === true ? 'eds-plated' : ''].filter(Boolean).join(' ')
  if (shown) next = /\scss-class="/.test(next) ? next.replace(/\scss-class="([^"]*)"/, (m, existing) => ` css-class="${existing} ${shown}"`) : `${next} css-class="${shown}"`
  return next
}
