import { COLOR_USES, colorFieldOptions } from './edsColorPalette.mjs'
import { cleanPadding, cleanSpaceAbove } from './edsSectionSpace.mjs'
import { resolveBrandReferences } from './edsDynamicBranding.mjs'
import { RESPONSIVE_STYLE, declaresResponsiveStyle, normalizeResponsiveStyle } from './edsResponsiveStyle.mjs'
/**
 * Field validation and normalisation for EDS emails.
 *
 * validateEmail(ds, email) checks every block against its component's field
 * definitions, fills in defaults, sanitises rich text and returns:
 *   { blocks: [{ id, component, values }], errors: [...], warnings: [...] }
 *
 * Errors block export. Warnings are shown in the editor but don't block.
 */

import { escapeAttribute } from './template.js'
import { supportsLocalLayout } from './localLayoutSupport.js'
import { addressOf, holdAttributeTags, isSafeLink, linkProblem } from './edsLinkTags.mjs'
import { ADVANCED_KINDS, CONTENT_KINDS, isSafeBackgroundURL, normalizeContent, rowColumnOnly } from './edsContent.mjs'
import { layoutContentProblems, canonicalLayoutColumns } from './layoutPolicy.js'
import { normalizeLayoutTextStyle } from './layoutTextStyle.js'
import { declaresLayoutStyleField, normalizeLayoutStyle } from './layoutStyle.js'
import { LAYOUT_IMAGE_STYLE_KEYS } from './edsLayoutOperations.mjs'
import { cleanShowWhen } from './edsShowWhen.mjs'
import { BUTTON_STYLE_KEY, SECTION_BUTTON_STYLE, declaresButtonStyleField } from './edsButtonStyles.mjs'
import { SECTION_PARTS, cleanParts, declaresPartsField, partsOff } from './edsOptionalParts.mjs'
import { formattedHtml, formattedPlainText, isFormattedText, markFormatted, richTextKeys } from './edsRichTextFields.mjs'
import { enforcedMaxLength } from './edsFieldLimits.mjs'

// What a link may be, the same in the browser and here (shared/edsLinkTags.mjs).
export const isValidLink = value => isSafeLink(value)

// What /<[a-z/][^>]*>/i finds (a tag opening with a > somewhere after it), without its quadratic
// backtracking when '<a' repeats with no > (review v2 #7).
const looksLikeHtml = (v) => { const open = v.search(/<[a-z/]/i); return open >= 0 && v.indexOf('>', open + 2) >= 0 }

/** Resolve "$tokens.a.b" references inside a default value. */
export function resolveTokenRefs(value, tokens) {
  if (typeof value === 'string' && value.startsWith('$tokens.')) {
    return value
      .slice(8)
      .split('.')
      .reduce((o, k) => (o == null || ['__proto__', 'prototype', 'constructor'].includes(k) || !Object.hasOwn(o, k) ? undefined : o[k]), tokens)
  }
  if (Array.isArray(value)) return value.map((v) => resolveTokenRefs(v, tokens))
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, resolveTokenRefs(v, tokens)]))
  }
  return value
}

const ALLOWED_TAGS = new Set(['b', 'strong', 'i', 'em', 'u', 's', 'strike', 'br', 'a', 'sup', 'sub', 'span', 'ul', 'ol', 'li'])
const COLOR_VALUE = /^(#[0-9a-f]{3}|#[0-9a-f]{6}|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\))$/i

/** Text and highlight colours only; anything else on a span is dropped. */
export function safeSpanStyle(style) {
  return String(style || '').split(';').map(declaration => {
    const match = /^\s*(color|background-color)\s*:\s*(.+?)\s*$/i.exec(declaration)
    return match && COLOR_VALUE.test(match[2]) ? `${match[1].toLowerCase()}:${match[2].replace(/\s+/g, '')}` : null
  }).filter(Boolean).join(';')
}

/**
 * Keep basic inline markup and semantic lists; drop everything else but its text.
 * Links must pass isValidLink. Stray < & are escaped so MJML can't break.
 */
export function sanitizeRichText(input) {
  // What's in a merge tag in an attribute can't end it, or the tag.
  const html = holdAttributeTags(String(input ?? ''))
  const tagRe = /<\/?([a-zA-Z0-9]+)\b([^<>]*)>/g
  const escapeText = (t) =>
    t.replace(/&(?!(?:[a-zA-Z]+|#\d+|#x[0-9a-fA-F]+);)/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  let out = ''
  let last = 0
  let m
  const dropped = []
  while ((m = tagRe.exec(html))) {
    out += escapeText(html.slice(last, m.index))
    last = tagRe.lastIndex
    const tag = m[1].toLowerCase()
    const closing = m[0].startsWith('</')
    if (!ALLOWED_TAGS.has(tag)) {
      dropped.push(tag)
      continue
    }
    const name = tag === 'strike' ? 's' : tag
    if (tag === 'br') {
      out += '<br />'
    } else if (closing) {
      out += `</${name}>`
    } else if (tag === 'span') {
      const styleAttr = /style\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(m[2])
      const safe = safeSpanStyle(styleAttr ? styleAttr[1] ?? styleAttr[2] : '')
      out += safe ? `<span style="${safe};">` : '<span>'
    } else if (tag === 'a') {
      const href = /href\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(m[2])
      // The address as written in HTML has its & as &amp; already; escaped again it would be &amp;amp;.
      const url = addressOf(href ? href[1] ?? href[2] : '')
      // Keep link colour/decoration/weight from the source; drop any other CSS.
      const styleAttr = /style\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(m[2])
      const safeStyle = (styleAttr ? styleAttr[1] ?? styleAttr[2] : '')
        .split(';')
        .map((d) => d.trim())
        .filter((d) => /^(color|text-decoration|font-weight|font-style)\s*:\s*[#a-z0-9 ,.()%-]+$/i.test(d))
        .join(';')
      if (!isValidLink(url)) {
        dropped.push(`a[href=${url || 'missing'}]`)
        // A link still to be set (an import's nav, href="") keeps its look: dropped, its words took the email's link
        // color, which is the header's own dark (gray nav links on a dark header came out dark on dark, unseen).
        out += safeStyle ? `<a style="${safeStyle};">` : '<a>'
      } else {
        out += `<a href="${escapeAttribute(url)}"${safeStyle ? ` style="${safeStyle};"` : ''}>`
      }
    } else if (tag === 'ol') {
      const start = /\bstart\s*=\s*(?:"(\d{1,5})"|'(\d{1,5})')/i.exec(m[2])
      const value = start ? Number(start[1] ?? start[2]) : 1
      out += value > 1 && value <= 10000 ? `<ol start="${value}">` : '<ol>'
    } else {
      out += `<${name}>`
    }
  }
  out += escapeText(html.slice(last))
  return { html: out, dropped }
}

const textLength = (html) => html.replace(/<[^>]+>/g, '').replace(/&[a-z#0-9]+;/gi, 'x').length

/** The code on "… needs alt text": an email is held to it; a component being edited is not. */
export const IMAGE_ALT = 'IMAGE_ALT'

function isEmpty(v) {
  return v == null || v === '' || (Array.isArray(v) && v.length === 0)
}

/**
 * Normalise one field value. Pushes problems into `issues`.
 * Returns the cleaned value.
 */
function checkField(field, raw, path, siblings, tokens, issues) {
  const err = (message) => issues.errors.push({ field: path, message })
  const warn = (message) => issues.warnings.push({ field: path, message })
  const value = raw === undefined ? resolveTokenRefs(structuredClone(field.default), tokens) : resolveBrandReferences(raw, tokens)

  if (field.type === 'layout_content') {
    if (!ADVANCED_KINDS.includes(siblings.kind)) return undefined
    const checked = normalizeContent(siblings.kind, value)
    checked.errors.forEach(err); checked.warnings.forEach(warn)
    if (siblings.kind === 'nested' && field.childFields) {
      for (const [columnIndex, column] of (checked.value.columns || []).entries()) {
        column.items = column.items.map((item, index) => checkFields(field.childFields, item, `${path}.columns[${columnIndex}].items[${index}]`, tokens, issues))
      }
    }
    return checked.value
  }

  if (field.type === 'layout_text_style') {
    const checked = normalizeLayoutTextStyle(value)
    checked.errors.forEach(err)
    return checked.value
  }

  const required = field.required || (field.required_if && !isEmpty(siblings[field.required_if]))
  if (isEmpty(value) || (field.type === 'image' && isEmpty(value?.src))) {
    if (required) err(`${field.label} is required`)
    return field.type === 'list' ? [] : field.type === 'boolean' ? false : value ?? ''
  }

  switch (field.type) {
    case 'text': {
      // Formatted text (shared/edsRichTextFields.mjs), sanitised like rich text. Where this template
      // can't show formatting (a newer version moved the field), its words are the value.
      if (isFormattedText(value) && issues.richText.has(field.key)) {
        const { html, dropped } = sanitizeRichText(formattedHtml(value))
        if (dropped.length) warn(`${field.label}: removed ${[...new Set(dropped)].join(', ')}`)
        const len = textLength(html)
        if (!len && required) err(`${field.label} is required`)
        // A limit a person set is a rule; one an import or AI build wrote is only a guide (shared/edsFieldLimits.mjs).
        const limit = enforcedMaxLength(field)
        if (limit && len > limit) (issues.translation ? warn : err)(`${field.label} is ${len} characters (max ${limit})`)
        return len ? markFormatted(html) : ''
      }
      const v = isFormattedText(value) ? formattedPlainText(value) : String(value)
      const limit = enforcedMaxLength(field)
      if (limit && v.length > limit) (issues.translation ? warn : err)(`${field.label} is ${v.length} characters (max ${limit})`)
      if (looksLikeHtml(v)) warn(`${field.label} contains HTML; it will be shown as text`)
      return v
    }
    case 'rich_text': {
      // A newer version may have made a formatted text field rich text.
      const { html, dropped } = sanitizeRichText(isFormattedText(value) ? formattedHtml(value) : value)
      if (dropped.length) warn(`${field.label}: removed ${[...new Set(dropped)].join(', ')}`)
      const len = textLength(html)
      const limit = enforcedMaxLength(field)
      if (limit && len > limit) (issues.translation ? warn : err)(`${field.label} is ${len} characters (max ${limit})`)
      return html
    }
    case 'link': {
      const v = String(value).trim()
      const problem = linkProblem(v)
      if (problem) err(`${field.label}: ${problem}`)
      return v
    }
    case 'code': {
      // ESP code (Liquid loops, AMPscript, conditionals). Output raw, never parsed by us.
      const v = String(value)
      const limit = enforcedMaxLength(field)
      if (limit && v.length > limit) err(`${field.label} is ${v.length} characters (max ${limit})`)
      if (/<\s*script/i.test(v)) err(`${field.label} can't contain <script>`)
      return v
    }
    case 'image': {
      if (field.background && !isSafeBackgroundURL(String(value?.src ?? ''))) err(`${field.label}: choose an image with a safe address`)
      const v = { ...value }
      const mergeTag = isValidLink(v.src) && !/^(https?|mailto|tel):/i.test(v.src)
      if (/^\s*javascript:/i.test(v.src)) err(`${field.label} has an unsafe source`)
      else if (mergeTag) {
        if (!v.preview_src) warn(`${field.label} is a merge tag with no preview image`)
      } else if (!/^https:\/\//.test(v.src)) warn(`${field.label} is not hosted on https:// yet (fine in preview, hosted on export)`)
      // code: so a page can tell this one apart (the component editor doesn't hold a draft back for it). Not asked at
      // all of a component's own defaults (altRequired false): alt text belongs to the picture an email puts there.
      if (isEmpty(v.alt) && !v.decorative && issues.altRequired !== false) issues.errors.push({ field: path, message: `${field.label} needs alt text (or mark it decorative)`, code: IMAGE_ALT })
      if (v.decorative) v.alt = ''
      return v
    }
    case 'select': {
      const options = (field.options || []).map((o) => (typeof o === 'object' ? o.value : o))
      if (!options.includes(String(value))) err(`${field.label} must be one of: ${options.join(', ')}`)
      return String(value)
    }
    case 'color': {
      const options = colorFieldOptions(field, tokens)
      if (!options.includes(value)) {
        // A palette restriction limits new choices, not the export of an existing email.
        // componentEditingProblems checks changed values against the current allowed choices.
        const savedColor = COLOR_USES.includes(field.colorUsage) && (/^#[0-9a-f]{6}$/i.test(value) || /^#[0-9a-f]{6}$/i.test(tokens.color?.[value]))
        if (!savedColor) err(`${field.label} must be a brand color: ${options.join(', ')}`)
      }
      return value // stored as a token role, resolved to hex at render
    }
    case 'boolean':
      return Boolean(value)
    case 'number': {
      const n = Number(value)
      if (Number.isNaN(n)) err(`${field.label} must be a number`)
      if (field.min != null && n < field.min) err(`${field.label} must be at least ${field.min}`)
      if (field.max != null && n > field.max) err(`${field.label} must be at most ${field.max}`)
      return n
    }
    case 'list': {
      const items = Array.isArray(value) ? value : []
      if (field.min_items != null && items.length < field.min_items) err(`${field.label} needs at least ${field.min_items} items`)
      if (field.max_items != null && items.length > field.max_items) err(`${field.label} allows at most ${field.max_items} items`)
      return items.map((item, i) => checkFields(field.item_fields, item || {}, `${path}[${i}]`, tokens, issues))
    }
    default:
      err(`Unknown field type "${field.type}"`)
      return value
  }
}

function checkFields(fields, values, prefix, tokens, issues) {
  const out = {}
  for (const field of fields) {
    const path = prefix ? `${prefix}.${field.key}` : field.key
    const checked = checkField(field, values[field.key], path, values, tokens, issues)
    if (checked !== undefined) out[field.key] = checked
  }
  const known = new Set(fields.map((f) => f.key))
  for (const key of Object.keys(values)) {
    if (!known.has(key)) issues.warnings.push({ field: prefix ? `${prefix}.${key}` : key, message: 'Unknown field ignored' })
  }
  return out
}

export function validateBlock(component, fields, tokens, { translation = false, altRequired = true } = {}) {
  const issues = { errors: [], warnings: [], translation, altRequired, richText: richTextKeys(component) }
  const columns = canonicalLayoutColumns(component)
  // Per-item editor metadata is an additive capability of canonical rows. Frozen
  // component schemas/templates remain untouched and legacy documents render identically.
  const advanced = supportsLocalLayout(component)
  const itemSchema = field => {
    const base = [
      ...field.item_fields.filter(item => item.key !== 'text_style').map(item => {
        if (item.key === 'text' && item.type === 'text') return { ...item, type: 'rich_text' }
        if (advanced && item.key === 'kind') return { ...item, options: CONTENT_KINDS }
        return item
      }),
      { key: 'text_style', type: 'layout_text_style', label: 'Text styling', default: {} },
    ]
    if (advanced) base.push({ key: 'content', type: 'layout_content', label: 'Content', childFields: [
      ...base.map(item => item.key === 'kind' ? { ...item, options: CONTENT_KINDS.filter(kind => !rowColumnOnly(kind)) } : item),
      { key: 'content', type: 'layout_content', label: 'Content' },
    ] })
    return base
  }
  const schema = columns ? component.fields.map(field => ({ ...field, item_fields: itemSchema(field) })) : component.fields
  const declaredStyleField = declaresLayoutStyleField(component)
  const { layout_style, ...otherFields } = fields || {}
  const contentFields = { ...(declaredStyleField ? fields || {} : otherFields) }
  // The section's button style (one of the design system's) sits beside its fields.
  const buttonStyle = declaresButtonStyleField(component) ? undefined : contentFields[SECTION_BUTTON_STYLE]
  if (!declaresButtonStyleField(component)) delete contentFields[SECTION_BUTTON_STYLE]
  // Which optional parts are switched on: stored beside the fields, unless the component has a field by that name.
  const partsDeclared = declaresPartsField(component)
  const parts = partsDeclared ? undefined : contentFields[SECTION_PARTS]
  if (!partsDeclared) delete contentFields[SECTION_PARTS]
  const responsive = declaresResponsiveStyle(component) ? undefined : contentFields[RESPONSIVE_STYLE]
  if (!declaresResponsiveStyle(component)) delete contentFields[RESPONSIVE_STYLE]
  const values = checkFields(schema, contentFields, '', tokens, issues)
  const responsiveResult = normalizeResponsiveStyle(responsive, component)
  responsiveResult.errors.forEach(message => issues.errors.push({ field: RESPONSIVE_STYLE, message }))
  if (!responsiveResult.errors.length && Object.keys(responsiveResult.value).length) values[RESPONSIVE_STYLE] = responsiveResult.value
  if (!partsDeclared) {
    const { value, dropped } = cleanParts(component, parts)
    if (dropped.length) issues.warnings.push({ field: SECTION_PARTS, message: 'A part that can’t be switched off was ignored' })
    if (Object.keys(value).length) values[SECTION_PARTS] = value
    // A switched-off part isn't in the email, so its own checks don't apply, nor do those of a link only
    // it uses (a switched-off button's link). Its content is kept.
    const off = [...partsOff(component, values)]
    const inOff = issue => off.some(key => issue.field === key || issue.field?.startsWith(`${key}.`) || issue.field?.startsWith(`${key}[`))
    if (off.length) { issues.errors = issues.errors.filter(issue => !inOff(issue)); issues.warnings = issues.warnings.filter(issue => !inOff(issue)) }
  }
  if (layout_style !== undefined && !declaredStyleField) {
    const checked = normalizeLayoutStyle(layout_style, component, tokens.layout?.width ?? Number.NaN)
    checked.errors.forEach(message => issues.errors.push({ field: 'layout_style', message }))
    if (!checked.errors.length) values.layout_style = checked.value
  }
  if (buttonStyle !== undefined && buttonStyle !== null) {
    if (typeof buttonStyle === 'string' && BUTTON_STYLE_KEY.test(buttonStyle)) values[SECTION_BUTTON_STYLE] = buttonStyle
    else issues.errors.push({ field: SECTION_BUTTON_STYLE, message: 'Choose one of the design system’s button styles.' })
  }
  for (const column of columns || []) {
    for (const [index, item] of (values[column.key] || []).entries()) {
      const style = item.text_style || {}
      if (!Object.keys(style).length) continue
      const content = column.item_fields.find(field => field.key === ({ button: 'label', image: 'image' }[item.kind] || 'text'))
      if (!['text', 'button', 'image'].includes(item.kind) || content?.locked || column.item_fields.find(field => field.key === 'text_style')?.locked) {
        issues.errors.push({ field: `${column.key}[${index}].text_style`, message: 'This content does not allow text styling.' })
        item.text_style = {}
      } else if (item.kind === 'image' && Object.entries(style).some(([key, value]) => !LAYOUT_IMAGE_STYLE_KEYS.includes(key) || value === 'justify')) {
        // A picture has a picture's settings only (shared/edsLayoutOperations.mjs).
        issues.errors.push({ field: `${column.key}[${index}].text_style`, message: 'A picture allows where it sits, its width, corners, padding and where it shows.' })
        item.text_style = Object.fromEntries(Object.entries(style).filter(([key, value]) => LAYOUT_IMAGE_STYLE_KEYS.includes(key) && value !== 'justify'))
      }
    }
  }
  for (const problem of layoutContentProblems(component, values)) {
    if (!issues.errors.some(error => error.field === problem.field)) issues.errors.push(problem)
  }
  return { values, errors: issues.errors, warnings: issues.warnings }
}

/**
 * ds.resolve(key, version), when given, returns the component as it was at the
 * block's pinned version (Phase 1: emails point at component versions).
 */
export function validateEmail(ds, email) {
  const byKey = new Map(ds.components.map((c) => [c.key, c]))
  const lookup = ds.resolve || ((key) => byKey.get(key))
  const errors = []
  const warnings = []
  const blocks = []
  if (!email.subject) errors.push({ block: null, field: 'subject', message: 'Subject line is required' })
  ;(email.blocks || []).forEach((block, i) => {
    const id = block.id || `block_${i + 1}`
    const component = lookup(block.component, block.version)
    if (!component) {
      errors.push({ block: id, component: block.component, field: null, message: `Unknown component "${block.component}"` })
      return
    }
    if (!ds.resolve && block.version && block.version !== component.version) {
      warnings.push({ block: id, component: component.key, field: null, message: `Built with v${block.version}, design system has v${component.version}` })
    }
    if (component.missingVersion) {
      errors.push({
        block: id,
        component: component.key,
        field: null,
        code: 'MISSING_VERSION',
        message: `${component.name} was built with v${component.missingVersion}, which is no longer stored. Ask a design system owner to restore that component version, or restore an email revision whose dependencies are available.`,
      })
    }
    const r = validateBlock(component, block.fields, ds.tokens, { translation: ds.translation === true })
    r.errors.forEach((e) => errors.push({ block: id, component: component.key, ...e }))
    r.warnings.forEach((w) => warnings.push({ block: id, component: component.key, ...w }))
    const showWhen = cleanShowWhen(block.showWhen)
    if (showWhen.error) errors.push({ block: id, component: component.key, field: 'showWhen', message: showWhen.error })
    // A section's own space above it (Brand styles' section space is the default: shared/edsSectionSpace.mjs).
    const space = cleanSpaceAbove(block.spaceAbove)
    if (space.error) errors.push({ block: id, component: component.key, field: 'spaceAbove', message: space.error })
    // Its own padding: the sides it sets on its outer row (shared/edsSectionSpace.mjs).
    const padding = cleanPadding(block.padding)
    if (padding.error) errors.push({ block: id, component: component.key, field: 'padding', message: padding.error })
    blocks.push({ id, component, values: r.values, showWhen: showWhen.value, ...(space.value ? { spaceAbove: space.value } : {}), ...(padding.value ? { padding: padding.value } : {}) })
  })
  return { blocks, errors, warnings }
}
