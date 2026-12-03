/**
 * The changes the SDK's editor makes to a document, besides Core's (insert, move, copy, remove, set fields): each takes a
 * document and gives a new one, the same one when there's nothing to do. They're the email editor's own rules.
 */
import { editLayoutFields } from '../components/eds2/editor/layoutContent'
import { inlineStoredValue } from '../components/eds2/editor/inlineProjection'
import { clone, setPath } from '../components/eds2/editor/fields'
import { SECTION_PARTS, optionalDefault } from '../../../shared/edsOptionalParts.mjs'
import { normalizeResponsiveStyle } from '../../../shared/edsResponsiveStyle.mjs'

/** The section `id` changed by `change(block)`: a new block, or the same one (or nothing) for no change. */
export function changeBlock(document, id, change) {
  const index = document.blocks.findIndex(block => block.id === id)
  if (index < 0) return document
  const next = change(document.blocks[index])
  if (!next || next === document.blocks[index]) return document
  const blocks = [...document.blocks]
  blocks[index] = next
  return { ...document, blocks }
}

/** What was typed on the email: `part` is where (a block and a path, which may reach into a list's row). */
export const setPart = (document, part, value, component) => changeBlock(document, part.block, block => {
  const key = part.path.split(/[.[]/)[0], field = component?.fields.find(item => item.key === key)
  if (!field) return block
  const fields = clone(block.fields || {})
  if (fields[key] === undefined && part.path !== key) fields[key] = clone(field.default) ?? []
  setPath(fields, part.path, inlineStoredValue(part, component, value))
  return { ...block, fields }
})

/** An operation on a row's content (edsLayoutOperations.mjs): `{ document }`, or `{ document, error }` in words. */
export function editRow(document, id, operation, component, options) {
  const block = document.blocks.find(item => item.id === id)
  if (!block) return { document }
  const result = editLayoutFields(component, block.fields || {}, operation, options)
  if (result.error) return { document, error: result.error }
  return { document: result.fields === block.fields ? document : changeBlock(document, id, current => ({ ...current, fields: result.fields })), fields: result.fields }
}

/** A part that can be switched off, shown or not. */
export const setOptionalPart = (document, id, key, shown, component) => changeBlock(document, id, block => {
  const field = component?.fields.find(item => item.key === key), usual = optionalDefault(field, component)
  if (!usual) return block
  const parts = { ...(block.fields?.[SECTION_PARTS] || {}) }, fields = { ...(block.fields || {}) }
  if (shown === (usual === 'on')) delete parts[key]
  else parts[key] = shown
  if (Object.keys(parts).length) fields[SECTION_PARTS] = parts
  else delete fields[SECTION_PARTS]
  return { ...block, fields }
})

/** The section's phone settings. */
export const setResponsiveStyle = (document, id, value, component) => changeBlock(document, id, block => {
  const checked = normalizeResponsiveStyle(value, component)
  return checked.errors.length ? block : { ...block, fields: { ...block.fields, responsive_style: checked.value } }
})

/** The space above a section; nothing for the design system's own. */
export const setSpaceAbove = (document, id, value) => changeBlock(document, id, block => {
  const { spaceAbove, ...rest } = block
  return value ? { ...rest, spaceAbove: value } : spaceAbove ? rest : block
})
