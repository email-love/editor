import { isDeepStrictEqual } from 'node:util'
import { parseDocument } from 'htmlparser2'
import { RESPONSIVE_STYLE, normalizeResponsiveStyle, responsiveTargets } from './edsResponsiveStyle.mjs'
import { addCssClass, rowPhoneRule } from './layoutStyle.js'
import { itemPhoneRules } from './layoutTextStyle.js'

const visibility = { desktop: 'mh', phone: 'dh dhi' }
export function responsiveStyleProblems(block, component, baseline, fixed = false) {
  const next = normalizeResponsiveStyle(block.fields?.[RESPONSIVE_STYLE], component)
  if (next.errors.length) return next.errors
  const previous = normalizeResponsiveStyle(baseline?.fields?.[RESPONSIVE_STYLE], component).value
  if (fixed && !isDeepStrictEqual(next.value, previous)) return ['This template’s responsive styling is fixed. Ask a design system owner to change it.']
  for (const target of responsiveTargets(component)) if (target.field.locked && !isDeepStrictEqual(next.value.fields?.[target.key], previous.fields?.[target.key])) return [`${target.label} has locked responsive settings.`]
  return []
}

// Mark leaves before template evaluation: works for imported and library components without
// matching literal content, changing saved templates, or leaking field values into CSS.
export function responsiveTemplate(component, values, { annotate = false } = {}) {
  const style = normalizeResponsiveStyle(values[RESPONSIVE_STYLE], component).value
  if (!annotate && !style.fields) return component
  const edits = []
  for (const target of responsiveTargets(component)) {
    if (!annotate && !style.fields?.[target.key]) continue
    for (const element of target.elements) edits.push({ start: element.start, end: element.open, key: target.key })
  }
  let source = component.template
  for (const edit of edits.sort((a, b) => b.start - a.start)) source = source.slice(0, edit.start) + addCssClass(source.slice(edit.start, edit.end), `eds-responsive-field-${edit.key}`) + source.slice(edit.end)
  return source === component.template ? component : { ...component, template: source }
}

export function applyResponsiveStyle(mjml, raw, component, phone) {
  if (!phone) return mjml
  const { value: style, errors } = normalizeResponsiveStyle(raw, component)
  if (errors.length || !Object.keys(style).length) return mjml
  const id = String(phone.id).replace(/[^\w-]/g, '')
  const nodes = parseDocument(mjml, { xmlMode: true, withStartIndices: true }).children
  const edits = []
  const visit = (node, root = false) => {
    if (node.type !== 'tag') return
    let tokens = []
    if (['mj-text', 'mj-button', 'mj-image'].includes(node.name)) {
      const key = String(node.attribs?.['css-class'] || '').split(/\s+/).map(cls => /^eds-responsive-field-([a-zA-Z_][\w]*)$/.exec(cls)?.[1]).find(Boolean)
      const setting = key && style.fields?.[key]
      if (setting) {
        const cls = `eds-responsive-${id}-${key}`
        const rules = itemPhoneRules(cls, setting.phone, node.name)
        if (rules) phone.rules.push(rules)
        tokens = [rules && cls, visibility[setting.showOn]]
      }
    }
    if (root && ['mj-wrapper', 'mj-section', 'mj-hero'].includes(node.name) && (style.phone || style.showOn)) {
      const cls = `eds-responsive-${id}-root-${edits.length}`
      const rule = rowPhoneRule(cls, style.phone)
      if (rule) phone.rules.push(rule)
      tokens = [rule && cls, visibility[style.showOn]]
    }
    if (tokens.some(Boolean)) {
      // The first unquoted > ends this opening tag; attribute text may itself contain >.
      let end = node.startIndex, quote = null
      for (; end < mjml.length; end++) {
        const char = mjml[end]
        if (quote) { if (char === quote) quote = null }
        else if (char === '"' || char === "'") quote = char
        else if (char === '>') break
      }
      if (end < mjml.length) edits.push({ start: node.startIndex, end: end + 1, tokens: tokens.filter(Boolean).join(' ') })
    }
    for (const child of node.children || []) visit(child)
  }
  for (const node of nodes) visit(node, true)
  let body = mjml
  for (const edit of edits.sort((a, b) => b.start - a.start)) body = body.slice(0, edit.start) + addCssClass(body.slice(edit.start, edit.end), edit.tokens) + body.slice(edit.end)
  return body
}
