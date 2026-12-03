import { ADVANCED_KINDS, MJML_ELEMENT_KINDS, PLACEHOLDER_COLORS, interactiveIcon, itemPadding, normalizeContent, renderContentHTML, isSafeContentURL, socialFit } from './edsContent.mjs'
import { ITEM_SIDE_PADDING, itemContentWidth, layoutColumnInnerWidths } from './edsLayoutStyle.mjs'
import { normalizeLayoutTextStyle } from './layoutTextStyle.js'
import { fontStack } from './edsFonts.mjs'
import { buttonBorder, buttonStyleOf, outlineWidth } from './edsButtonStyles.mjs'
import { resolveColour } from './edsDynamicBranding.mjs'
import { sanitizeRichText } from './validate.js'
import { escapeHtml } from './template.js'
import { productFeedSamplesHTML } from './inboxPreview.js'
import { supportsLocalLayout } from './localLayoutSupport.js'
import { utf8Hex } from './edsBytes.mjs'

/** Frozen rows use additive content slots; no stored template or historical version changes. */
export function advancedRenderValues(component, values) {
  if (!supportsLocalLayout(component)) return values
  return { ...values, ...Object.fromEntries(component.fields.map(column => [column.key, (values[column.key] || []).map(item => ADVANCED_KINDS.includes(item.kind) ? { ...item, kind: 'text', text: '' } : item)])) }
}

function basicChildHTML(item, tokens, mode, width) {
  const attr = escapeHtml
  const style = normalizeLayoutTextStyle(item.text_style).value
  const font = tokens.font?.body || {}
  const size = item.kind === 'button' ? tokens.button?.font_size || 16 : tokens.type?.body?.size || 16
  const line = item.kind === 'button' ? 1.2 : style.fontSize ? 1.5 : (tokens.type?.body?.line_height || 24) / (tokens.type?.body?.size || 16)
  const css = {
    'font-family': (style.fontFamily && (fontStack(style.fontFamily, style.fontFallback) || style.fontFamily)) || [font.family, font.fallback].filter(Boolean).join(', ') || 'Arial, sans-serif',
    'font-size': `${style.fontSize || size}px`,
    color: resolveColour(tokens, style.color) || tokens.color?.text || '#222222',
    'line-height': style.lineHeight || line,
    'font-weight': style.fontWeight || (item.kind === 'button' ? tokens.button?.weight || 700 : 'normal'), 'font-style': style.fontStyle || 'normal',
    'text-decoration': style.textDecoration || 'none', 'text-align': style.textAlign || 'left',
    'letter-spacing': `${style.letterSpacing || 0}px`,
    ...(style.direction ? { direction: style.direction } : {}),
    padding: ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'].map((key, i) => `${style[key] ?? (i % 2 ? 16 : 12)}px`).join(' '),
  }
  const inline = Object.entries(css).map(([key, value]) => `${key}:${attr(value)}`).join(';')
  if (item.kind === 'text') {
    const linkColor = resolveColour(tokens, style.linkColor) || tokens.color?.link
    let html = sanitizeRichText(item.text).html
    if (/^#[0-9a-f]{3,6}$/i.test(linkColor || '')) html = html.replace(/<a href="([^"]*)"(?: style="([^"]*)")?>/g, (full, href, existing = '') => /(^|;)\s*color\s*:/i.test(existing) ? full : `<a href="${href}" style="color:${linkColor};${existing}">`)
    return `<div${style.direction ? ` dir="${style.direction}"` : ''} style="${inline}">${html}</div>`
  }
  if (item.kind === 'button') {
    const chosen = buttonStyleOf(tokens, style.buttonStyle)
    // A button's own fill, outline and text colour win over its style; each may be a dynamic colour by reference.
    const own = key => { const value = resolveColour(tokens, style[key]); return /^#[0-9a-f]{6}$/i.test(value || '') ? value : null }
    const background = attr(own('backgroundColor') || chosen?.bg || tokens.color?.button_bg || '#1463bf'), color = attr(own('color') || chosen?.text || tokens.color?.button_text || '#ffffff')
    const border = own('borderColor') ? `border:${outlineWidth(chosen)}px solid ${attr(own('borderColor'))};` : chosen?.border ? `border:${attr(buttonBorder(chosen))};` : ''
    const align = ['left', 'center', 'right'].includes(style.textAlign) ? style.textAlign : 'left'
    const buttonCSS = Object.entries({ ...css, color, padding: undefined, 'text-transform': tokens.button?.transform || 'none' }).filter(([, value]) => value !== undefined).map(([key, value]) => `${key}:${attr(value)}`).join(';')
    return `<div${style.direction ? ` dir="${style.direction}"` : ''} style="${inline}"><table role="presentation" cellpadding="0" cellspacing="0" border="0" align="${align}"><tr><td bgcolor="${background}" style="padding:12px 24px;background-color:${background};${border}border-radius:${Number.isInteger(style.borderRadius) ? style.borderRadius : Number(tokens.button?.radius) || 0}px;"><a${isSafeContentURL(item.url) ? ` href="${attr(item.url)}"` : ''} style="display:inline-block;${buttonCSS};">${attr(item.label)}</a></td></tr></table></div>`
  }
  if (item.kind === 'image') {
    const image = item.image || {}, source = mode === 'preview' && image.preview_src ? image.preview_src : image.src
    return isSafeContentURL(source, true) ? `<div style="padding:12px 16px;"><img src="${attr(source)}" alt="${attr(image.alt || '')}" style="display:block;width:100%;height:auto;border:0;"></div>` : mode === 'preview' ? `<div style="padding:24px;${PLACEHOLDER_COLORS}text-align:center;">Choose an image</div>` : ''
  }
  if (item.kind === 'divider') return `<div style="padding:12px 16px;"><hr style="margin:0;border:0;border-top:1px solid ${attr(tokens.color?.border || '#d4d4d8')};"></div>`
  if (item.kind === 'spacer') { const height = Number.isFinite(item.height) ? Math.max(0, Math.min(200, item.height)) : 24; return `<div style="height:${height}px;line-height:${height}px;">&#8202;</div>` }
  // A Social block's side padding gives way in a column too narrow for two of its icons a line.
  const fit = item.kind === 'social' ? socialFit(item.content, width) : { width, left: ITEM_SIDE_PADDING, right: ITEM_SIDE_PADDING }
  return `<div style="padding:${itemPadding(fit)};font-family:${attr(css['font-family'])};color:${attr(tokens.color?.text || '#222222')};">${renderContentHTML(item.kind, item.content, { tokens, mode, width: fit.width })}</div>`
}

// An MJML padding attribute's four sides in pixels, as CSS reads one to four values; null when it isn't all pixels.
function paddingSides(attributes) {
  const values = (/\spadding="([^"]*)"/.exec(attributes)?.[1] || '').trim().split(/\s+/).map(value => /^(\d+(?:\.\d+)?)px$/.exec(value)?.[1]).map(Number)
  if (!values.length || values.length > 4 || values.some(value => !Number.isFinite(value)) || /\spadding-(?:left|right)="/.test(attributes)) return null
  const [top, right = top, bottom = top, left = right] = values
  return { top, right, bottom, left }
}
/**
 * A Social block in the row's own column: its text block keeps the padding the row's template gave it, unless the
 * column is too narrow for two icons a line at that padding (shared/edsContent.mjs socialFit).
 */
function socialMjml(item, attributes, columnInner, options) {
  const sides = Number.isFinite(columnInner) ? paddingSides(attributes) : null
  const fit = sides ? socialFit(item.content, columnInner - sides.left - sides.right, sides.left, sides.right) : { width: itemContentWidth(columnInner) }
  const gaveWay = sides && (fit.left !== sides.left || fit.right !== sides.right)
  const padding = gaveWay && (sides.top === sides.bottom && fit.left === fit.right ? `${sides.top}px ${fit.left}px` : `${sides.top}px ${fit.right}px ${sides.bottom}px ${fit.left}px`)
  return `<mj-text${gaveWay ? attributes.replace(/\spadding="[^"]*"/, ` padding="${padding}"`) : attributes}>${renderContentHTML('social', item.content, { ...options, width: fit.width })}</mj-text>`
}

// The hosted icons for a block with none saved, never MJML's own defaults on someone else's image host.
// Email Love's app unless the render says where the icons are served (its `assetBase`).
export const ICON_FALLBACK = 'https://app.emaillove.com'
const carouselMjml = (c, shared, iconBase = ICON_FALLBACK) => {
  const images = (c.images || []).filter(image => isSafeContentURL(image.src, true))
  const attr = escapeHtml
  return `<mj-carousel ${shared} thumbnails="hidden" border-radius="0px" icon-width="32px" left-icon="${attr(c.previous || interactiveIcon(iconBase, 'carousel-previous'))}" right-icon="${attr(c.next || interactiveIcon(iconBase, 'carousel-next'))}">${images.map(image => `<mj-carousel-image src="${attr(image.src)}" alt="${attr(image.alt)}"${isSafeContentURL(image.href) && image.href ? ` href="${attr(image.href)}"` : ''}></mj-carousel-image>`).join('')}</mj-carousel>`
}
// MJML draws a line under each accordion title, so an answer is padded as its title is, not pushed up against that line.
const ACCORDION_TEXT_PADDING = '12px 16px'
/**
 * Accordions were once written with no padding above the answer (0px 16px 12px). Components saved then, in the
 * Component Studio or from a section, still carry that exact value, so it renders as the answer's padding now.
 * Any other padding on an answer was set on purpose and stays.
 */
export const settleAccordionTextPadding = mjml => String(mjml).replace(/(<mj-accordion-text\b[^>]*?\spadding=")0px 16px 12px(")/g, `$1${ACCORDION_TEXT_PADDING}$2`)
const accordionMjml = (c, shared, tokens, iconBase = ICON_FALLBACK) => {
  const font = tokens.font?.body || {}
  const family = escapeHtml([font.family, font.fallback].filter(Boolean).join(', ') || 'Arial, sans-serif')
  const size = tokens.type?.body?.size || 16, line = tokens.type?.body?.line_height || 24, color = escapeHtml(tokens.color?.text || '#222222')
  const words = `font-family="${family}" font-size="${size}px" color="${color}"`
  return `<mj-accordion ${shared} border="1px solid ${escapeHtml(tokens.color?.border || '#d4d4d8')}" font-family="${family}" icon-width="16px" icon-height="16px" icon-wrapped-url="${escapeHtml(c.open || interactiveIcon(iconBase, 'accordion-open'))}" icon-unwrapped-url="${escapeHtml(c.close || interactiveIcon(iconBase, 'accordion-close'))}" icon-wrapped-alt="Open" icon-unwrapped-alt="Close">${(c.rows || []).map(row => `<mj-accordion-element><mj-accordion-title ${words} font-weight="700" padding="12px 16px">${escapeHtml(row.title)}</mj-accordion-title><mj-accordion-text ${words} line-height="${line}px" padding="${ACCORDION_TEXT_PADDING}">${escapeHtml(row.body).replace(/\n/g, '<br/>')}</mj-accordion-text></mj-accordion-element>`).join('')}</mj-accordion>`
}
// Links that stay visible and wrap on phones. MJML's hamburger hides them behind a checkbox that Gmail and Outlook can't work.
const navbarMjml = (c, shared, tokens) => {
  const font = tokens.font?.body || {}
  const family = escapeHtml([font.family, font.fallback].filter(Boolean).join(', ') || 'Arial, sans-serif')
  const color = escapeHtml(c.color || tokens.color?.text || '#222222')
  const words = `font-family="${family}" font-size="${c.size}px" font-weight="${c.bold ? 700 : 400}" color="${color}" text-decoration="${c.underline ? 'underline' : 'none'}" text-transform="none" padding="8px ${Math.floor(c.gap / 2)}px"`
  return `<mj-navbar ${shared} align="${c.align}">${(c.links || []).map(link => `<mj-navbar-link ${words} href="${escapeHtml(link.url)}">${escapeHtml(link.label)}</mj-navbar-link>`).join('')}</mj-navbar>`
}
// A carousel, accordion or navbar is MJML's own element in the column, because its head CSS and Outlook fallback come from compiling it.
function interactiveMjml(item, attributes, tokens, iconBase) {
  const { value } = normalizeContent(item.kind, item.content)
  const cssClass = /\bcss-class="([^"]*)"/.exec(attributes)?.[1] || ''
  const padding = /\spadding="([^"]*)"/.exec(attributes)?.[1] || '12px 16px'
  const shared = `css-class="${cssClass}" padding="${padding}"`
  // In Outlook a carousel's image is as wide as the column, whatever the block's padding, so it has none at the sides.
  return item.kind === 'carousel' ? carouselMjml(value, `css-class="${cssClass}" padding="12px 0px"`, iconBase) : item.kind === 'navbar' ? navbarMjml(value, shared, tokens) : accordionMjml(value, shared, tokens, iconBase)
}

export function applyAdvancedLayoutContent(mjml, component, values, tokens, mode, { sampleProductFeeds = false, assetBase } = {}) {
  if (!supportsLocalLayout(component)) return mjml
  const bodies = new Map()
  // How wide each column's items are on a desktop, for content that has to fit it (a Social block's icons wrap).
  const style = values.layout_style && typeof values.layout_style === 'object' && !Array.isArray(values.layout_style) ? values.layout_style : {}
  const columnKeys = component.fields.filter(field => /^column_[1-6]$/.test(field.key))
  const inner = layoutColumnInnerWidths(style, columnKeys.length, tokens.layout?.width)
  component.fields.forEach((column, columnIndex) => {
    const width = itemContentWidth(inner[columnKeys.indexOf(column)] ?? null)
    for (const [index, item] of (values[column.key] || []).entries()) {
      if (!ADVANCED_KINDS.includes(item.kind)) continue
      if (item.kind === 'product_feed') {
        const html = sampleProductFeeds ? productFeedSamplesHTML(item.content, width) : renderContentHTML(item.kind, item.content, { tokens, mode })
        bodies.set(`eds-layout-item-${columnIndex + 1}-${index}`, { html, sourceId: `el-item-${utf8Hex(`${column.key}:${item.id}`)}` })
        continue
      }
      if (MJML_ELEMENT_KINDS.includes(item.kind)) {
        const hasContent = item.kind === 'carousel' ? (item.content?.images || []).some(image => isSafeContentURL(image?.src, true)) : !!(item.kind === 'navbar' ? item.content?.links : item.content?.rows)?.length
        if (hasContent) { bodies.set(`eds-layout-item-${columnIndex + 1}-${index}`, { element: attributes => interactiveMjml(item, attributes, tokens, assetBase || ICON_FALLBACK) }); continue }
      }
      if (item.kind === 'social') { bodies.set(`eds-layout-item-${columnIndex + 1}-${index}`, { element: attributes => socialMjml(item, attributes, inner[columnKeys.indexOf(column)] ?? null, { tokens, mode }) }); continue }
      const html = renderContentHTML(item.kind, item.content, { tokens, mode, width, path: `${column.key}[${index}]`, renderItem: (child, childIndex, columnIndex, childPath, childWidth) => basicChildHTML(item.content?.columns?.[columnIndex]?.items?.[childIndex] || child, tokens, mode, childWidth) })
      bodies.set(`eds-layout-item-${columnIndex + 1}-${index}`, { html, nested: item.kind === 'nested' })
    }
  })
  return mjml.replace(/<mj-text\b([^>]*)>([\s\S]*?)<\/mj-text>/g, (full, attributes) => {
    const key = /\bcss-class="([^"]*)"/.exec(attributes)?.[1]?.split(/\s+/).find(name => bodies.has(name))
    if (!key) return full
    const body = bodies.get(key)
    if (body.element) return body.element(attributes)
    let attrs = body.nested ? attributes.replace(/ padding="[^"]*"/, ' padding="8px"') : attributes
    if (body.sourceId) attrs = attrs.replace(/css-class="([^"]*)"/, (_, value) => `css-class="${value} ${body.sourceId}"`)
    return `<mj-text${attrs}>${body.html}</mj-text>`
  })
}
