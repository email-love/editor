import { PRODUCT_STYLE } from './edsProductFeed.mjs'
import { responsiveStyleProblems } from './responsiveStyle.js'
import { supportsLocalLayout } from './localLayoutSupport.js'
import { ADVANCED_KINDS, CONTENT_KINDS, normalizeContent, rowColumnOnly } from './edsContent.mjs'
import { normalizeLayoutTextStyle } from './layoutTextStyle.js'
import { layoutStyleProblems } from './layoutStyle.js'
import { LAYOUT_IMAGE_STYLE_KEYS } from './edsLayoutOperations.mjs'

const KINDS = ['text', 'image', 'button', 'divider', 'spacer']
const ITEM_TYPES = { id: 'text', kind: 'select', text: 'text', image: 'image', label: 'text', url: 'link', height: 'number' }

export function canonicalLayoutColumns(component) {
  const count = Number(/^ueds_layout_([1-6])$/.exec(component?.key)?.[1])
  if (!count || component.fields?.length !== count) return null
  const fields = Array.from({ length: count }, (_, index) => component.fields.find(field => field.key === `column_${index + 1}`))
  if (fields.some(field => !field || field.type !== 'list' || !Array.isArray(field.item_fields) || Object.entries(ITEM_TYPES).some(([name, type]) => !field.item_fields.some(item => item.key === name && item.type === type)))) return null
  for (const field of fields) {
    const options = field.item_fields.find(item => item.key === 'kind').options?.map(option => typeof option === 'object' ? option.value : option)
    if (options?.length !== KINDS.length || KINDS.some(kind => !options.includes(kind))) return null
  }
  return fields
}

/** Inactive optional fields stay empty; the selected kind must be sendable. */
export function layoutContentProblems(component, values) {
  const columns = canonicalLayoutColumns(component)
  if (!columns) return []
  const problems = []
  const visit = (item, path, label) => {
    if (item.kind === 'image' && (typeof item.image?.src !== 'string' || !item.image.src.trim())) problems.push({ field: `${path}.image`, message: `${label}: choose an image or remove the image item before exporting.` })
    if (item.kind === 'button') {
      if (typeof item.label !== 'string' || !item.label.trim()) problems.push({ field: `${path}.label`, message: `${label}: add button text before exporting.` })
      if (typeof item.url !== 'string' || !item.url.trim()) problems.push({ field: `${path}.url`, message: `${label}: add a button link before exporting.` })
    }
    const content = item.content || {}
    const missing = message => problems.push({ field: `${path}.content`, message })
    if (item.kind === 'social') {
      // Name the networks still waiting for a link, so it's clear what to fill in (or remove).
      const unlinked = (content.links || []).filter(link => !link.url?.trim()).map(link => link.label?.trim() || 'a social link')
      if (!content.links?.length) missing('Add at least one social link before exporting.')
      else if (unlinked.length) missing(`Add a link for ${unlinked.length > 3 ? `${unlinked.slice(0, 3).join(', ')} and ${unlinked.length - 3} more` : unlinked.join(', ').replace(/, ([^,]*)$/, ' and $1')}, or remove ${unlinked.length === 1 ? 'it' : 'them'}, before exporting.`)
      else if (content.links.some(link => !link.label?.trim())) missing('Give every social link a name before exporting.')
    }
    if (item.kind === 'carousel' && !(content.images || []).some(image => image?.src?.trim())) missing('Add at least one image to the carousel before exporting.')
    if (item.kind === 'accordion' && (!content.rows?.length || content.rows.some(row => !row?.title?.trim()))) missing('Give every accordion row a title before exporting.')
    if (item.kind === 'navbar' && (!content.links?.length || content.links.some(link => !link?.label?.trim() || !link?.url?.trim()))) missing('Give every navbar link a label and an address before exporting.')
    if (item.kind === 'html' && !content.html?.trim()) missing('Add HTML content or remove the HTML block before exporting.')
    if (item.kind === 'zembula' && (!content.src?.trim() || !content.alt?.trim())) missing('Add the Zembula dynamic image URL and alt text before exporting.')
    if (item.kind === 'product_feed' && ['accountId','sourceTemplateId','sourceBlockId','feed'].some(key => !content[key]?.trim())) missing('Choose a connected product feed for the Klaviyo Feed before exporting.')
    if (item.kind === 'nested') for (const [c, column] of (content.columns || []).entries()) for (const [i, child] of (column.items || []).entries()) visit(child, `${path}.content.columns[${c}].items[${i}]`, label)
  }
  for (const column of columns) for (const [index, item] of (values[column.key] || []).entries()) visit(item, `${column.key}[${index}]`, column.label || column.key)
  return problems
}

/** Read positional structure from the pinned component schema, never client metadata. */
function layoutShape(block, component) {
  const count = Number(/^ueds_layout_([1-6])$/.exec(block.component)?.[1])
  if (!count) return null
  const error = message => ({ problems: [`${component?.name || block.component}: ${message}`], shape: null })
  if (!component || component.missingVersion) return error('the saved layout version is unavailable. Repair its component version first.')
  const expected = Array.from({ length: count }, (_, index) => `column_${index + 1}`)
  if (component.fields?.length !== count || expected.some(key => !component.fields.some(field => field.key === key))) return error('the layout schema is unsupported. Ask a design system owner to repair it.')
  const fields = block.fields || {}
  if (Object.keys(fields).some(key => /^column_\d+$/.test(key) && !expected.includes(key))) return error('this layout cannot add extra columns.')
  const ids = new Set(), shape = []
  const advanced = supportsLocalLayout(component)
  for (const key of expected) {
    const field = component.fields.find(field => field.key === key)
    if (field.type !== 'list' || !Array.isArray(field.item_fields) || Object.entries(ITEM_TYPES).some(([name, type]) => !field.item_fields.some(item => item.key === name && item.type === type))) return error('the layout schema is unsupported. Ask a design system owner to repair it.')
    const kindField = field.item_fields.find(item => item.key === 'kind')
    const options = kindField.options?.map(option => typeof option === 'object' ? option.value : option)
    if (options?.length !== KINDS.length || KINDS.some(kind => !options.includes(kind))) return error('the layout content types are unsupported.')
    const items = Object.hasOwn(fields, key) ? fields[key] : field.default
    if (!Array.isArray(items)) return error(`${field.label || key} must contain a content list.`)
    if (items.length > 12) return error(`${field.label || key} allows at most 12 content items.`)
    const column = []
    const visit = (item, nested = false) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return error(`${field.label || key} contains an invalid content item.`)
      if (typeof item.id !== 'string' || !item.id.trim() || item.id !== item.id.trim() || item.id.length > 100 || ids.has(item.id)) return error('each content item needs a unique, nonempty ID. Reload the editor before trying again.')
      const kind = item.kind === undefined ? kindField.default : item.kind
      if (!(advanced ? CONTENT_KINDS : KINDS).includes(kind) || (nested && rowColumnOnly(kind))) return error(`${field.label || key} contains an unsupported content type.`)
      const styling = normalizeLayoutTextStyle(item.text_style)
      if (styling.errors.length) return error(styling.errors[0])
      if (Object.keys(styling.value).length && !['text', 'button', 'image'].includes(kind)) return error('only text, button and picture items allow styling.')
      // A picture has a picture's settings only (shared/edsLayoutOperations.mjs LAYOUT_IMAGE_STYLE_KEYS).
      if (kind === 'image' && Object.entries(styling.value).some(([key, value]) => !LAYOUT_IMAGE_STYLE_KEYS.includes(key) || value === 'justify')) return error('a picture allows where it sits, its width, corners, padding and where it shows.')
      const contentField = field.item_fields.find(itemField => itemField.key === ({ button: 'label', image: 'image' }[kind] || 'text'))
      if (Object.keys(styling.value).length && (contentField?.locked || field.item_fields.find(itemField => itemField.key === 'text_style')?.locked)) return error('this content field does not allow text styling.')
      ids.add(item.id)
      let detail = null
      if (ADVANCED_KINDS.includes(kind)) {
        const checked = normalizeContent(kind, item.content, { nested })
        if (checked.errors.length) return error(checked.errors[0])
        // An unbound feed is a valid draft, just as an empty image is. Its
        // export requirement is checked separately; unsafe HTML still refuses.
        const unboundFeed = kind === 'product_feed' && checked.warnings.every(message => message === 'Choose a product feed for the Klaviyo Feed before exporting.')
        if (checked.warnings.length && !unboundFeed) return error('Remove unsupported HTML before saving this content block.')
        if (kind === 'table') detail = checked.value.rows.map(row => row.length)
        if (kind === 'social') detail = checked.value.links.length
        if (kind === 'carousel') detail = checked.value.images.length
        if (kind === 'accordion') detail = checked.value.rows.length
        if (kind === 'navbar') detail = checked.value.links.length
        if (kind === 'nested') {
          detail = []
          for (const inner of checked.value.columns) {
            if (ids.has(inner.id)) return error('each content item needs a unique, nonempty ID. Reload the editor before trying again.')
            ids.add(inner.id)
            const children = []
            for (const child of inner.items) { const result = visit(child, true); if (result.problems) return result; children.push(result.shape) }
            detail.push([inner.id, children])
          }
        }
      }
      return { shape: detail === null ? [item.id, kind] : [item.id, kind, detail] }
    }
    for (const item of items) { const result = visit(item); if (result.problems) return result; column.push(result.shape) }
    shape.push([key, column])
  }
  return { shape, problems: [] }
}

/** Fixed templates freeze item identity, type, order and column membership. */
export function layoutCampaignProblems(block, component, baseline, baselineComponent, fixed = false) {
  const styleProblems = [...layoutStyleProblems(block, component, baseline, fixed), ...responsiveStyleProblems(block, component, baseline, fixed)]
  if (styleProblems.length) return styleProblems
  const next = layoutShape(block, component)
  if (!next) return []
  if (next.problems.length) return next.problems
  if (!fixed || !baseline || baseline.component !== block.component) return []
  const previous = layoutShape(baseline, baselineComponent)
  if (!previous || previous.problems.length) return previous?.problems || ['The saved layout could not be verified. Reload the editor before trying again.']
  if (JSON.stringify(next.shape) !== JSON.stringify(previous.shape)) return ["This template's layout is fixed: content items can't be added, removed, changed to another type, reordered or moved between columns. Edit their content instead, or ask a design system owner to change the template."]
  const itemStyle = item => {
    const style = [Object.entries(item.text_style || {}).sort(([a], [b]) => a.localeCompare(b))]
    if (item.kind === 'social') style.push(item.content?.align, item.content?.size, item.content?.gap)
    if (item.kind === 'table') style.push(item.content?.header, item.content?.borderColor, item.content?.cellPadding)
    if (item.kind === 'navbar') style.push(item.content?.align, item.content?.color, item.content?.size, item.content?.bold, item.content?.underline, item.content?.gap)
    if (item.kind === 'product_feed') {
      const content = normalizeContent('product_feed', item.content).value
      // Feed selection and button copy are content. Grid geometry and which
      // product details are displayed belong to the fixed template's styling.
      style.push(content.columns, content.rows, content.showTitle, content.showPrice, content.showButton, content.style || PRODUCT_STYLE)
    }
    if (item.kind === 'html') style.push(item.content?.html)
    if (item.kind === 'nested') style.push(item.content?.stackOnMobile, item.content?.columns?.map(column => column.items.map(itemStyle)))
    return style
  }
  const styleShape = (value, definition) => (canonicalLayoutColumns(definition) || []).map(column => {
    const items = Object.hasOwn(value.fields || {}, column.key) ? value.fields[column.key] : column.default
    return (items || []).map(itemStyle)
  })
  if (JSON.stringify(styleShape(block, component)) !== JSON.stringify(styleShape(baseline, baselineComponent))) return ["This template's text styling is fixed. Edit the content or ask a design system owner to change its styling."]
  return []
}
