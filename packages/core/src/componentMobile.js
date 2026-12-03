import { parseDocument } from 'htmlparser2'
import { readComponentMobile, MOBILE_TAGS, MOBILE_PADDING } from './edsComponentMobile.mjs'
import { addCssClass } from './layoutStyle.js'
import { itemPhoneRules } from './layoutTextStyle.js'
import { phoneFullButton } from './figmaResponsive.js'
import { rowCell, pictureRow } from './rowCell.js'

export function applyComponentMobile(mjml, phone) {
  if (!phone || !mjml.includes('eds-mobile-')) return mjml
  const edits = []
  const visit = node => {
    if (node.type !== 'tag') return
    if (MOBILE_TAGS.includes(node.name)) {
      const { showOn, ...style } = readComponentMobile(node.attribs?.['css-class'], node.name)
      const cls = `eds-mobile-${String(phone.id).replace(/[^\w-]/g, '')}-${node.startIndex}`
      if (Object.keys(style).length) {
        if (['mj-wrapper', 'mj-section', 'mj-column', 'mj-group'].includes(node.name)) {
          const declarations = MOBILE_PADDING.filter(key => style[key] !== undefined).map(key => `${key.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`)}:${style[key]}px!important;`).join('')
          if (declarations) phone.rules.push(`${node.name === 'mj-group' ? `.${cls}` : rowCell(cls, pictureRow(node.name, node.attribs))}{${declarations}}`)
        } else {
          phone.rules.push(itemPhoneRules(cls, style, node.name))
          // Full width on phones (Style, Button size): the rule an imported full-width button takes.
          if (style.buttonWidth === 'full') phone.rules.push(phoneFullButton(cls))
          // MJML renders a divider as a paragraph rather than a button/image table.
          if (node.name === 'mj-divider' && style.textAlign) phone.rules.push(`td.${cls}>p{margin-left:${style.textAlign === 'left' ? '0' : 'auto'}!important;margin-right:${style.textAlign === 'right' ? '0' : 'auto'}!important;}`)
        }
      }
      if (showOn || Object.keys(style).length) {
        let end = node.startIndex, quote = null
        for (; end < mjml.length; end++) {
          const c = mjml[end]
          if (quote) { if (c === quote) quote = null }
          else if (c === '"' || c === "'") quote = c
          else if (c === '>') break
        }
        edits.push({ start: node.startIndex, end: end + 1, classes: `${cls}${showOn === 'phone' ? ' dh dhi' : showOn === 'desktop' ? ' mh' : ''}` })
      }
    }
    for (const child of node.children || []) visit(child)
  }
  for (const node of parseDocument(mjml, { xmlMode: true, withStartIndices: true }).children) visit(node)
  let result = mjml
  for (const edit of edits.sort((a, b) => b.start - a.start)) result = result.slice(0, edit.start) + addCssClass(result.slice(edit.start, edit.end), edit.classes) + result.slice(edit.end)
  return result
}
