import { isLayoutComponent, layoutContentColumns, layoutPathInfo } from './layoutContent.js'
import { formattedPlainText, hasRichRowText, inlineEditorHtml, isFormattedText, storedInlineText } from '../../../../../shared/edsRichTextFields.mjs'

import { hasBrandReference } from '../../../../../shared/edsDynamicBranding.mjs'

const SIMPLE_PATH = /^([a-zA-Z_][\w]*)(?:\[(\d+)\]\.([a-zA-Z_][\w]*))?$/

// Resolve a rendered annotation against the current canonical field schema.
// An index is not an identity: never edit a different list item after a move.
export function inlinePartState(part, renderedBlock, currentBlock, component, resolve, canEdit) {
  if (!renderedBlock || !currentBlock || renderedBlock.id !== currentBlock.id ||
      renderedBlock.component !== currentBlock.component || renderedBlock.version !== currentBlock.version) return null
  const nested = layoutPathInfo(part.path)
  if (nested?.column.includes('.') && nested.index !== undefined) {
    const beforeColumn = layoutContentColumns(component, renderedBlock.fields).find(column => column.key === nested.column)
    const column = layoutContentColumns(component, currentBlock.fields).find(column => column.key === nested.column)
    if (!column || !beforeColumn || column.parentItemId !== beforeColumn.parentItemId || column.columnId !== beforeColumn.columnId || !canEdit(column.field)) return null
    const before = beforeColumn.items[nested.index], item = column.items[nested.index]
    if (!before || !item || before.id !== item.id || before.kind !== item.kind) return null
    let field = column.field.item_fields.find(field => field.key === nested.sub)
    if (!field || !canEdit(field)) return null
    if (nested.sub === 'text' && item.kind === 'text' && field.type === 'text') field = { ...field, type: 'rich_text' }
    const value = item[nested.sub]
    if (hasBrandReference(value)) return null
    if (field.type === 'image' && part.type === 'image' && value && typeof value === 'object') return { value, field }
    return ['text', 'rich_text'].includes(field.type) && field.type === part.type && typeof value === 'string' ? { value, field } : null
  }
  const match = SIMPLE_PATH.exec(part.path || '')
  if (!match) return null
  const [, key, index, sub] = match
  const parent = component?.fields?.find(field => field.key === key)
  if (!parent || !canEdit(parent)) return null
  const effective = block => block.fields?.[key] === undefined ? resolve(parent.default) : block.fields[key]
  let value = effective(currentBlock), field = parent
  if (index !== undefined) {
    const before = effective(renderedBlock), at = Number(index)
    if (parent.type !== 'list' || !Array.isArray(before) || !Array.isArray(value) || !before[at] || !value[at]) return null
    const id = before[at].id
    // Custom list schemas may not have the layout validator's unique-ID guarantee.
    if (typeof id !== 'string' || !id.trim() || before.filter(item => item?.id === id).length !== 1 || value.filter(item => item?.id === id).length !== 1) return null
    if (id !== value[at].id || before[at].kind !== value[at].kind) return null
    field = parent.item_fields?.find(item => item.key === sub)
    if (!field || !canEdit(field)) return null
    // Canonical row text is stored as sanitized inline HTML, like a rich_text field.
    if (sub === 'text' && field.type === 'text' && value[at].kind === 'text' && isLayoutComponent(component)) field = { ...field, type: 'rich_text' }
    value = value[at][sub]
  }
  if (hasBrandReference(value)) return null
  if (field.type === 'image' && part.type === 'image' && value && typeof value === 'object') return { value, field }
  // The server renders this text field as rich text (shared/edsRichTextFields.mjs): the editor works
  // in HTML, `stored` is what the document holds. The render decides this, not the template here: a block
  // pinned to an older version comes without one. The value says what form it's in, so it can't be misread.
  if (field.type === 'text' && part.type === 'rich_text' && !hasRichRowText(component) && typeof value === 'string') return { value: inlineEditorHtml(value), stored: value, field: { ...field, type: 'rich_text' } }
  if (!['text', 'rich_text'].includes(field.type) || field.type !== part.type || typeof value !== 'string') return null
  if (field.type === 'text' && isFormattedText(value)) return { value: formattedPlainText(value), stored: value, field }
  return { value, field }
}

/** What the document holds for a value edited on the email: as it came, or plain text unless it's formatted. */
export function inlineStoredValue(part, component, value) {
  const match = SIMPLE_PATH.exec(part.path || '')
  if (part.type !== 'rich_text' || !match) return value
  const parent = component?.fields?.find(field => field.key === match[1])
  const field = match[2] === undefined ? parent : parent?.item_fields?.find(item => item.key === match[3])
  if (field?.type !== 'text' || hasRichRowText(component)) return value
  return storedInlineText(value)
}

// Only suppress the render status when the visible inline bindings account for
// every changed value. Images, colours and list structure still need rendering.
export function inlineProjectionMatches(rendered, current, component, resolve, canEdit, bindings) {
  if (!rendered || !current || rendered.id !== current.id || rendered.component !== current.component || rendered.version !== current.version) return false
  const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b)
  const stateValue = state => state && 'stored' in state ? state.stored : state?.value
  const patched = (path, value) => bindings.some(part => part.block === current.id && part.path === path &&
    ['text', 'rich_text'].includes(part.type) && equal(stateValue(inlinePartState(part, rendered, current, component, resolve, canEdit)), value))
  const sameOrPatched = (before, after, path) => {
    if (equal(before, after) || patched(path, after)) return true
    if (before == null || after == null || typeof before !== 'object' || typeof after !== 'object' || Array.isArray(before) !== Array.isArray(after)) return false
    if (Array.isArray(before) && before.length !== after.length) return false
    const keys = new Set([...Object.keys(before), ...Object.keys(after)])
    return [...keys].every(key => Object.hasOwn(before, key) && Object.hasOwn(after, key) && sameOrPatched(before[key], after[key], Array.isArray(before) ? `${path}[${key}]` : `${path}.${key}`))
  }
  const keys = new Set([...Object.keys(rendered.fields || {}), ...Object.keys(current.fields || {})])
  for (const key of keys) {
    const field = component?.fields?.find(item => item.key === key)
    const valueOf = block => block.fields?.[key] === undefined ? resolve(field?.default) : block.fields[key]
    const before = valueOf(rendered), after = valueOf(current)
    if (equal(before, after)) continue
    if (patched(key, after)) continue
    if (field?.type !== 'list' || !Array.isArray(before) || !Array.isArray(after) || before.length !== after.length) return false
    for (let index = 0; index < before.length; index++) {
      if (!before[index] || !after[index]) return false
      const itemKeys = new Set([...Object.keys(before[index]), ...Object.keys(after[index])])
      for (const sub of itemKeys) {
        if (!sameOrPatched(before[index][sub], after[index][sub], `${key}[${index}].${sub}`)) return false
      }
    }
  }
  return true
}
