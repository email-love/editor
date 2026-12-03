import { enforcedMaxLength } from '../../../../../shared/edsFieldLimits.mjs'
import { resolveColour } from '../../../../../shared/edsDynamicBranding.mjs'
import { layoutColumns, layoutTextCSS, textBoxCSS } from './layoutContent.js'
import { sanitizeRowHTML } from './richText.js'
import { blockAnnotationClass } from './canvasModules.js'
import { ITEM_SIDE_PADDING, NESTED_SIDE_PADDING, isTransparent, itemContentWidth, layoutColumnInnerWidths, normalizeLayoutStyle } from './layoutStyle.js'
import { ADVANCED_KINDS, itemPadding, renderContentHTML, socialFit } from '../../../../../shared/edsContent.mjs'
import { emptyColumnHTML, emptyImageHTML } from './canvasEmptyStates.js'

const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const color = (value, fallback) => /^#[\da-f]{3}(?:[\da-f]{3})?$/i.test(value || '') ? value : fallback
const number = (value, fallback, max = 200) => Number.isFinite(Number(value)) && Number(value) >= 0 && Number(value) <= max ? Number(value) : fallback
const font = value => /^[a-z\s,'"-]+$/i.test(value || '') ? escape(value) : 'Arial, sans-serif'
const imageURL = value => /^https?:\/\//i.test(value || '') && !/[\u0000-\u0020]/.test(value) ? escape(value) : ''
const MARKS = /[\u2062-\u2064\u200b-\u200d\u2060]/g
const mark = (value, index, rich = false) => '\u2063' + index.toString(4).replace(/\d/g, d => ['\u200b', '\u200c', '\u200d', '\u2060'][Number(d)]) + '\u2064' + (rich ? sanitizeRowHTML : escape)(String(value ?? '').replace(MARKS, '')) + '\u2062'
const padding = style => ['Top', 'Right', 'Bottom', 'Left'].map(side => `${style[`padding${side}`] ?? 0}px`).join(' ')
const alignment = value => ({ top: 'flex-start', middle: 'center', bottom: 'flex-end' }[value] || 'flex-start')

export function localLayoutCSS(breakpoint = 480) {
  const width = Number.isFinite(Number(breakpoint)) && Number(breakpoint) >= 320 && Number(breakpoint) <= 1200 ? Number(breakpoint) : 480
  return `@media (max-width:${width - 1}px) { .eds-local-row[data-stack-mobile="true"] { flex-direction:column; } .eds-local-row[data-stack-mobile="true"][data-reverse-mobile="true"] { flex-direction:column-reverse; } .eds-local-row[data-stack-mobile="true"] > .eds-local-column { flex:0 0 auto !important; width:100% !important; align-self:stretch !important; } }`
}

// This is an editing surface for the validated row vocabulary, never export HTML.
// The saved document and pinned server MJML remain authoritative. Each binding is
// checked against current stable item IDs before edits or drops are accepted.
export function localLayoutProjection(block, component, tokens = {}, textStyle = () => ({})) {
  const columns = layoutColumns(component, block?.fields)
  if (component?.localLayoutSupported !== true || !columns.length || component.key !== block.component || Number(component.version) !== Number(block.version)) return null
  const checked = normalizeLayoutStyle(block.fields?.layout_style, columns.length, tokens.layout?.width)
  // Invalid saved styles must use the server's validation path, never look like a
  // successful edit after silently dropping part of the user's document.
  if (checked.errors.length) return null
  const rowStyle = checked.value
  const fieldMap = []
  // Row text is sanitized inline HTML, the same as the server's render of it.
  const binding = (column, itemIndex, key, value, rich = false) => {
    const field = column.field.item_fields.find(f => f.key === key)
    const index = fieldMap.length
    fieldMap.push({ block: block.id, path: `${column.key}[${itemIndex}].${key}`, type: rich ? 'rich_text' : field.type, label: field.label || key, locked: !!field.locked, max: enforcedMaxLength(field) })
    return mark(value, index, rich)
  }
  const defaultSize = number(tokens.type?.body?.size, 16, 72)
  const defaultLine = number(tokens.type?.body?.line_height, 24, 100)
  const baseFont = font(tokens.font?.body?.stack || [tokens.font?.body?.family, tokens.font?.body?.fallback].filter(Boolean).join(', '))
  const textColor = color(tokens.color?.text, '#27272a')
  // inner: how wide the column's items are on a desktop (shared/edsLayoutStyle.mjs), so content that has to fit it is
  // drawn as the server renders it (a Social block's icons wrap in a narrow column).
  const renderItems = (column, n, nested = false, inner = null) => column.items.map((item, index) => {
      const style = textStyle(item)
      const css = Object.entries(layoutTextCSS(style, item.kind, tokens)).map(([key, value]) => `${key.replace(/[A-Z]/g, c => '-' + c.toLowerCase())}:${escape(value)}`).join(';')
      const path = `${column.key}[${index}]`
      const common = `class="${nested ? 'eds-layout-item-nested' : `eds-layout-item-${n}-${index}`}" data-eds-item-id="${escape(item.id)}" data-eds-item-path="${escape(path)}" data-eds-item-kind="${item.kind}"`
      if (item.kind === 'text') {
        const base = `padding:12px 16px;overflow-wrap:anywhere;font-family:${baseFont};font-size:${defaultSize}px;line-height:${defaultLine / (defaultSize || 16)};color:${textColor}`
        // Links without their own colour: the row's link colour, else the brand's (as the server renders them).
        const link = color(resolveColour(tokens, style.linkColor), null) || color(tokens.color?.link, null)
        // A box round the words (shared/edsLayoutOperations.mjs textBoxCSS), drawn as the server draws it.
        const box = textBoxCSS(style, color(resolveColour(tokens, style.color), null) || textColor, tokens)
        const words = binding(column, index, 'text', item.text || '', true)
        return `<div ${common} data-eds-text-base="${base}"${link ? ' data-eds-link-color' : ''} style="${base};${css}${link ? `;--eds-link:${escape(link)}` : ''}">${box ? `<span class="eds-text-box" style="${escape(box)}">${words}</span>` : words}</div>`
      }
      if (item.kind === 'button') {
        const base = `display:inline-block;box-sizing:border-box;max-width:100%;overflow-wrap:anywhere;padding:12px 24px;font-family:${baseFont};font-size:${number(tokens.button?.font_size, 16, 72)}px;font-weight:${/^(normal|bold|[1-9]00)$/.test(String(tokens.button?.weight)) ? tokens.button.weight : 700};text-transform:${['none', 'uppercase', 'lowercase', 'capitalize'].includes(tokens.button?.transform) ? tokens.button.transform : 'none'};line-height:1.2;background:${color(tokens.color?.button_bg, '#1ea7fd')};color:${color(tokens.color?.button_text, '#ffffff')};border-radius:${number(tokens.button?.radius, 4)}px`
        const outer = ['Top', 'Right', 'Bottom', 'Left'].map((side, i) => `${style[`padding${side}`] ?? (i % 2 ? 16 : 12)}px`).join(' ')
        return `<div ${common} style="padding:${outer};text-align:${style.textAlign || 'left'}"><span data-eds-local-button data-eds-text-base="${base}" style="${base};${css}">${binding(column, index, 'label', item.label || '')}</span></div>`
      }
      if (item.kind === 'image') {
        const src = imageURL(item.image?.src)
        // Its own settings, as the server draws them (layoutTextStyle.js pictureStyle): where it sits, its width, its corners
        // and the space round it. Without them the canvas centred a picture the email has on the left (24 Nov 2026).
        const pad = ['Top', 'Right', 'Bottom', 'Left'].map((side, i) => `${Number.isInteger(style[`padding${side}`]) ? style[`padding${side}`] : i % 2 ? 16 : 12}px`).join(' ')
        const margin = { left: '0 auto 0 0', right: '0 0 0 auto' }[style.textAlign] || 'auto'
        const width = Number.isInteger(style.imageWidth) ? `width:${style.imageWidth}px;` : ''
        const corners = Number.isInteger(style.borderRadius) ? `border-radius:${style.borderRadius}px;` : ''
        return `<div ${common} style="padding:${pad}">${src ? `<img src="${src}" alt="${escape(item.image?.alt)}" style="display:block;max-width:100%;height:auto;${width}${corners}margin:${margin}" />` : emptyImageHTML()}</div>`
      }
      if (item.kind === 'divider') return `<div ${common} style="padding:12px 16px"><hr style="margin:0;border:0;border-top:1px solid ${color(tokens.color?.border, '#d4d4d8')}" /></div>`
      if (item.kind === 'nested') {
        const children = item.content.columns.map((child, childIndex) => {
          const key = `${path}.content.columns[${childIndex}].items`
          const content = renderItems({ ...column, key, items: child.items }, n, true, Number.isFinite(inner) ? (inner - NESTED_SIDE_PADDING * 2) / item.content.columns.length : null)
          return `<div class="eds-local-column eds-layout-nested-column" data-eds-column-path="${escape(key)}" data-eds-column-id="${escape(child.id)}" style="box-sizing:border-box;flex:0 0 ${100 / item.content.columns.length}%;width:${100 / item.content.columns.length}%;min-width:0;min-height:72px">${content || emptyColumn()}</div>`
        }).join('')
        return `<div ${common} style="padding:8px"><div class="eds-local-row" data-stack-mobile="${item.content.stackOnMobile !== false}" style="display:flex;align-items:flex-start">${children}</div></div>`
      }
      if (ADVANCED_KINDS.includes(item.kind)) {
        // A Social block's side padding gives way in a column too narrow for two of its icons a line, as in the export.
        const fit = item.kind === 'social' ? socialFit(item.content, itemContentWidth(inner)) : { width: itemContentWidth(inner), left: ITEM_SIDE_PADDING, right: ITEM_SIDE_PADDING }
        return `<div ${common} style="padding:${itemPadding(fit)};overflow-wrap:anywhere;font-family:${baseFont};color:${textColor}">${renderContentHTML(item.kind, item.content, { tokens, mode: 'preview', width: fit.width })}</div>`
      }
      return `<div ${common} style="height:${number(item.height, 24)}px;min-height:8px"></div>`
    }).join('')
  const emptyColumn = emptyColumnHTML
  const innerWidths = layoutColumnInnerWidths(rowStyle, columns.length, number(tokens.layout?.width, 600, 1200))
  const html = columns.map((column, columnIndex) => {
    const n = columnIndex + 1
    const columnStyle = rowStyle.columns?.[column.key] || {}
    const items = renderItems(column, n, false, innerWidths[columnIndex])
    const width = columnStyle.width ?? (100 / columns.length)
    // A column's card (its colour inside its padding) and its corners, as the server draws them (layoutStyle.js).
    const corners = Number.isInteger(columnStyle.borderRadius) ? `border-radius:${columnStyle.borderRadius}px;` : ''
    const card = color(columnStyle.cardColor, null)
    const inside = card ? `<div class="eds-local-card" style="background:${card};${corners}min-height:100%">${items || emptyColumn(n)}</div>` : items || emptyColumn(n)
    return `<div class="eds-layout-column-${n} eds-local-column" data-eds-column-path="${column.key}" style="box-sizing:border-box;flex:0 0 ${width}%;width:${width}%;min-width:0;${items ? '' : 'min-height:72px;'}padding:${padding(columnStyle)};align-self:${alignment(columnStyle.verticalAlign || rowStyle.verticalAlign)};background:${columnStyle.backgroundColor || 'transparent'};${corners}">${inside}</div>`
  }).join('')
  // Text and font changes patch the live span without replacing its DOM or caret.
  // Structural and image changes rebuild immediately from the current document.
  const structuralItem = ({ text, label, text_style, ...item }) => item.kind === 'nested' ? { ...item, content: { ...item.content, columns: item.content.columns.map(column => ({ ...column, items: column.items.map(structuralItem) })) } } : item
  const structure = JSON.stringify(columns.map(c => c.items.map(structuralItem))) + JSON.stringify(tokens) + JSON.stringify(rowStyle)
  // Same model as the server render: the row background is a full-bleed band; without
  // one, the email-width content carries the surface colour and the page shows beside it.
  // A transparent row (new rows start that way) has neither: the canvas draws the email's content area behind it
  // (EditorCanvas contentColor), as the server render does.
  const emailWidth = number(tokens.layout?.width, 600, 1200)
  // A background image takes the row's colour as what shows where it doesn't load, on the band or the email-width area as that colour does.
  const backgroundSrc = imageURL(rowStyle.backgroundImage?.src)
  const backgroundImage = backgroundSrc ? `background-image:url(&quot;${backgroundSrc}&quot;);background-position:${escape(rowStyle.backgroundImage.position || 'center center')};background-size:${escape(rowStyle.backgroundImage.size || 'cover')};background-repeat:${rowStyle.backgroundImage.size === 'auto' ? 'repeat' : 'no-repeat'};` : ''
  return { html: `<div class="eds-block ${blockAnnotationClass(block.id)}" data-eds-local-layout style="background:${rowStyle.backgroundColor || 'transparent'};${rowStyle.backgroundColor ? backgroundImage : ''}"><div style="box-sizing:border-box;max-width:${emailWidth}px;margin:0 auto;background:${rowStyle.backgroundColor || isTransparent(rowStyle.contentBackgroundColor) ? 'transparent' : color(tokens.color?.surface, '#ffffff')};${rowStyle.backgroundColor ? '' : backgroundImage}"><div class="eds-local-row" data-stack-mobile="${rowStyle.stackOnMobile !== false}" data-reverse-mobile="${rowStyle.reverseOnMobile === true}" style="box-sizing:border-box;display:flex;align-items:flex-start;padding:${padding(rowStyle)};background:${(backgroundImage ? undefined : rowStyle.contentBackgroundColor) || 'transparent'}">${html}</div></div></div>`, fieldMap, renderedBlock: block, structure }
}
