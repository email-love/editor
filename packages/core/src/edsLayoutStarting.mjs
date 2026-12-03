import { normalizeContent } from './edsContent.mjs'

// A standard layout's starting content: the rows a new one starts with. Changing them doesn't change what the
// layout is, so it keeps everything the email editor can do with it (row styling, phone settings, advanced blocks).
// Its schema and template do, and those stay exactly the known ones.
//
// A published layout whose starting content was changed says so with STARTING_CONTENT on each column. That
// mark is what lets it stay standard: a version published with other starting content before this rule existed
// has no mark, so it stays the custom layout it became, and the emails on it render as they did.

export const STARTING_CONTENT = 'starting_content'

const ROW_KINDS = new Set(['text', 'image', 'button', 'divider', 'spacer', 'product_feed'])
const ROW_KEYS = new Set(['id', 'kind', 'text', 'image', 'label', 'url', 'height', 'text_style'])

const record = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const same = (a, b) => {
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((item, i) => same(item, b[i]))
  if (!record(a) || !record(b)) return a === b
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every(key => Object.hasOwn(b, key) && same(a[key], b[key]))
}
const schema = ({ default: _content, [STARTING_CONTENT]: _mark, ...rest }) => rest

/** Whether two sets of fields are the same but for their starting content. */
export function sameLayoutSchema(fields, other) {
  return Array.isArray(fields) && Array.isArray(other) && fields.length === other.length
    && fields.every((field, i) => record(field) && record(other[i]) && same(schema(field), schema(other[i])))
}

/** Rows the standard layout can start with: its own kinds, each a whole row, with an identity no other row in it has. */
export function startingRowsFit(fields) {
  const ids = new Set()
  for (const field of fields) {
    const rows = field?.default
    if (!Array.isArray(rows) || rows.length > (field.max_items ?? Infinity)) return false
    for (const row of rows) {
      if (!record(row) || !ROW_KINDS.has(row.kind) || typeof row.id !== 'string' || !row.id.trim() || row.id !== row.id.trim() || row.id.length > 100 || ids.has(row.id)) return false
      if (Object.keys(row).some(key => !ROW_KEYS.has(key) && !(row.kind === 'product_feed' && key === 'content'))) return false
      if (row.kind === 'product_feed' && (!record(row.content) || normalizeContent('product_feed', row.content).errors.length)) return false
      ids.add(row.id)
    }
  }
  return true
}

/** Whether these fields are that layout's, with only starting content of its own that it can hold. */
export const isStartingContentOnly = (fields, standard) => sameLayoutSchema(fields, standard) && startingRowsFit(fields)

export const hasStartingContentMark = fields => Array.isArray(fields) && fields.length > 0 && fields.every(field => field?.[STARTING_CONTENT] === true)

