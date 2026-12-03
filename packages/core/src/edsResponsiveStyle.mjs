import { optionalDefault, templateElements } from './edsOptionalParts.mjs'

// Per-email responsive overrides. Component definitions and shared content stay unchanged.
export const RESPONSIVE_STYLE = 'responsive_style'
export const RESPONSIVE_PADDING = ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft']
const plain = value => !!value && typeof value === 'object' && !Array.isArray(value)
export const declaresResponsiveStyle = component => component?.fields?.some(field => field.key === RESPONSIVE_STYLE)

export function responsiveTargets(component) {
  if (!component || declaresResponsiveStyle(component)) return []
  const fields = (component.fields || []).filter(field => ['text', 'rich_text', 'image'].includes(field.type) && /^[a-zA-Z_][\w]{0,79}$/.test(field.key) && !['__proto__', 'constructor', 'prototype'].includes(field.key))
  const scan = templateElements(component.template)
  return fields.flatMap(field => {
    const elements = scan.elements.filter(element => element.keys.includes(field.key))
    // A field must own its leaf; don't style another field, a list, or a shared container by accident.
    if (!elements.length || scan.elsewhere.has(field.key) || elements.some(element => !['mj-text', 'mj-button', 'mj-image'].includes(element.tag) || element.keys.filter(key => (component.fields || []).some(f => f.key === key && ['text', 'rich_text', 'image', 'list', 'code'].includes(f.type))).length !== 1)) return []
    if (new Set(elements.map(element => element.tag)).size !== 1) return []
    return [{ key: field.key, label: field.label || field.key, tag: elements[0].tag, field, elements, canHide: !!optionalDefault(field, component) }]
  })
}

export function normalizeResponsiveStyle(raw, component) {
  if (raw === undefined || declaresResponsiveStyle(component)) return { value: {}, errors: [] }
  const errors = []
  if (!plain(raw)) return { value: {}, errors: ['Responsive settings must be an object.'] }
  const targets = new Map(responsiveTargets(component).map(target => [target.key, target]))
  const clean = (input, target, root = false) => {
    const out = {}
    if (!plain(input)) { errors.push('Responsive settings must be an object.'); return out }
    for (const [key, value] of Object.entries(input)) {
      if (root && key === 'fields') continue
      if (key === 'showOn' && ['desktop', 'phone'].includes(value) && (root || target?.canHide)) out.showOn = value
      else if (key === 'phone' && plain(value)) {
        const phone = {}
        for (const [name, candidate] of Object.entries(value)) {
          const valid = RESPONSIVE_PADDING.includes(name) ? Number.isInteger(candidate) && candidate >= 0 && candidate <= 100
            : !root && target?.tag !== 'mj-image' && (name === 'fontSize' ? Number.isInteger(candidate) && candidate >= 8 && candidate <= 72
              : name === 'lineHeight' ? Number.isFinite(candidate) && candidate >= 1 && candidate <= 3
              : name === 'textAlign' && ['left', 'center', 'right', 'justify'].includes(candidate))
          if (!valid) errors.push(`Unsupported mobile setting: ${name}.`)
          else phone[name] = candidate
        }
        if (Object.keys(phone).length) out.phone = phone
      } else errors.push(`Unsupported responsive setting: ${key}.`)
    }
    return out
  }
  const value = clean(raw, null, true)
  if (raw.fields !== undefined) {
    if (!plain(raw.fields) || Object.keys(raw.fields).length > 512) errors.push('Responsive fields must be a bounded object.')
    else {
      const entries = []
      for (const [key, input] of Object.entries(raw.fields)) {
        const target = targets.get(key)
        if (!target) { errors.push(`This component has no responsive field: ${key}.`); continue }
        const style = clean(input, target)
        if (Object.keys(style).length) entries.push([key, style])
      }
      if (entries.length) value.fields = Object.fromEntries(entries)
    }
  }
  return { value, errors }
}
