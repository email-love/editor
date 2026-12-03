/**
 * Your own components, beside a design system's: each checked for its shape (FORMAT.md) without rendering it, so an
 * editor can take them without loading MJML. checkDesignSystem (format.js) also renders each template.
 */

/** The kinds of field a component can have (validate.js checkField). */
export const FIELD_TYPES = Object.freeze(['text', 'rich_text', 'link', 'image', 'select', 'color', 'boolean', 'number', 'list', 'code'])
/** Where an editor files a component (`category`). Another category is filed under Other. */
export const CATEGORIES = Object.freeze(['header', 'hero', 'content', 'ecommerce', 'conversion', 'structure', 'footer'])

const record = value => !!value && typeof value === 'object' && !Array.isArray(value)
const words = value => typeof value === 'string' && value.trim() !== ''

function fieldProblems(fields, where) {
  if (!Array.isArray(fields)) return [`${where} must be a list`]
  const problems = [], seen = new Set()
  fields.forEach((field, index) => {
    if (!record(field) || !words(field.key)) { problems.push(`${where}[${index}] needs a key`); return }
    const name = `${where} "${field.key}"`
    if (seen.has(field.key)) problems.push(`${name} is there twice`)
    seen.add(field.key)
    if (!FIELD_TYPES.includes(field.type)) problems.push(`${name} has the type "${field.type}": use ${FIELD_TYPES.join(', ')}`)
    if (!words(field.label)) problems.push(`${name} needs a label`)
    if (field.type === 'select' && !(Array.isArray(field.options) && field.options.length)) problems.push(`${name} needs options`)
    if (field.type === 'list') problems.push(...fieldProblems(field.item_fields, `${name} item_fields`))
  })
  return problems
}

/** What's wrong with one component's shape, in words: [] when nothing is. Its key is checked by the caller. */
// The template's opening, which a renderer's own check says in its words too.
export const TEMPLATE_START = 'its template must start with <mj-wrapper> or <mj-section>'

export function componentProblems(component) {
  if (!record(component)) return ['must be an object']
  const problems = []
  if (!words(component.name)) problems.push('needs a name')
  if (component.version !== undefined && !(Number.isInteger(component.version) && component.version > 0)) problems.push('version must be a whole number from 1')
  if (!words(component.template)) problems.push('needs a template (MJML)')
  else if (!/^\s*<mj-(wrapper|section)[\s>]/.test(component.template)) problems.push(TEMPLATE_START)
  return [...problems, ...fieldProblems(component.fields, 'fields')]
}

/**
 * `{ designSystem, added, problems }`: `designSystem` with your `components` after its own, version 1 unless they say.
 * One whose shape is wrong, or whose key the design system (or an earlier one of yours) already has, is left out, and
 * `problems` says why: [{ component, message }]. `added` lists the keys that went in. Nothing is changed in place.
 */
export function addComponents(designSystem, components = []) {
  const own = Array.isArray(designSystem?.components) ? designSystem.components : []
  const keys = new Set(own.map(component => component?.key)), added = [], problems = [], extra = []
  for (const [index, component] of (Array.isArray(components) ? components : [components]).entries()) {
    const key = record(component) && words(component.key) ? component.key : null
    if (!key) { problems.push({ component: null, message: `components[${index}] needs a key` }); continue }
    if (keys.has(key)) { problems.push({ component: key, message: 'the design system already has a component with this key' }); continue }
    const shape = componentProblems(component)
    if (shape.length) { shape.forEach(message => problems.push({ component: key, message })); continue }
    keys.add(key)
    added.push(key)
    extra.push({ ...component, version: component.version || 1 })
  }
  return { designSystem: { ...designSystem, components: [...own, ...extra] }, added, problems }
}
