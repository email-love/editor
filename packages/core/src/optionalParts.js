/**
 * Optional parts at render time (shared/edsOptionalParts.mjs has the rules). A part that's switched
 * off takes its whole element out of the email: an <mj-text>, <mj-image> or <mj-button> whose content
 * is only switched-off parts goes, and so does a section or wrapper left with nothing of its own to
 * show, so no padding stays behind. A repeated block switched off takes its frame out (its section,
 * group or column), padding and all. The component's template is never edited: each such element is
 * wrapped in a condition as the section renders ({{#if __parts.p3}} … {{/if}}), and a template that
 * can't be wrapped safely renders as it is, with the switched-off parts empty.
 *
 * The editor's canvas (keep: true) gets every part it can find again: an element or frame there is drawn
 * with its own words, classed eds-toggle with its parts' names, and classed eds-toggle-off (hidden by a rule in
 * the head) while it's switched off, so a switch shows or hides it on the canvas at once
 * (frontend liveOptionalParts.js) before the server's render arrives. What reads that HTML takes the
 * hidden ones out first (withoutEmptyParts). A column or group stays a condition there too, unless it and the
 * columns beside it have widths of their own: hiding one keeps its width, taking it out may not.
 */
import { parseDocument } from 'htmlparser2'
import { compile } from './template.js'
import { createByteLru } from './byteLru.js'
import { ELEMENT_TAGS, OPTIONAL_TYPES, SECTION_PARTS, PART_OFF, componentProperties, partClassName, helperSpans, optionalFields, partBlocks, partShown, propertyShown, referencedKeys as referenced, templateElements } from './edsOptionalParts.mjs'
import { utf8ByteLength } from './edsBytes.mjs'

// One element of content each (ELEMENT_TAGS). A column or group stays, so the row keeps its shape.
const LEAVES = ELEMENT_TAGS
const CONTAINERS = new Set(['mj-wrapper', 'mj-section', 'mj-hero'])
// Frames hidden in place on the canvas without moving anything else. A column or a group only when it and every column
// or group beside it has a width of its own: otherwise taking it out would widen the others, and hiding it wouldn't.
const HIDES_IN_PLACE = new Set([...CONTAINERS, ...ELEMENT_TAGS].filter(tag => tag !== 'mj-raw'))
const SHARES = new Set(['mj-column', 'mj-group'])
const ownWidth = node => typeof node.attribs?.width === 'string' && /^\s*\d/.test(node.attribs.width)
const hidesInPlace = node => HIDES_IN_PLACE.has(node.name) || (SHARES.has(node.name) && ownWidth(node) && (node.parent?.children || []).every(other => other.type !== 'tag' || !SHARES.has(other.name) || ownWidth(other)))
export const PARTS_SCOPE = '__parts'
const LIMITS = { bytes: 1024 * 1024, nodes: 20000, depth: 100, work: 8 * 1024 * 1024 }

// Imported markup is not limited to normal MJML nesting. Check iteratively
// before the recursive planner, and fall back to emptying hidden values if the
// plan cannot be computed within a bounded amount of work.
function boundedTree(root) {
  const pending = [{ node: root, depth: 0 }]
  let count = 0
  while (pending.length) {
    const { node, depth } = pending.pop()
    if (++count > LIMITS.nodes || depth > LIMITS.depth) return false
    for (const child of node.children || []) pending.push({ node: child, depth: depth + 1 })
  }
  return true
}

// Where the class goes in an element's opening tag: into its own css-class (outside any {{…}}), else a new one after its name.
function classAt(source, wrap) {
  const close = (() => {
    let quote = null
    for (let i = wrap.start; i < wrap.end; i++) {
      if (source.startsWith('{{', i)) { const end = source.indexOf('}}', i + 2); if (end < 0) return -1; i = end + 1; continue }
      const char = source[i]
      if (quote) { if (char === quote) quote = null } else if (char === '"' || char === "'") quote = char
      else if (char === '>') return i
    }
    return -1
  })()
  if (close < 0) return null
  const opening = source.slice(wrap.start, close).replace(/\{\{[\s\S]*?\}\}/g, tag => ' '.repeat(tag.length))
  const own = /\scss-class="/.exec(opening)
  if (own) return { at: wrap.start + own.index + own[0].length, own: true }
  const name = /^<mj-[a-z-]+/.exec(opening)
  return name ? { at: wrap.start + name[0].length, own: false } : null
}

/**
 * The template with every element that only shows optional parts wrapped in a condition, and what
 * each condition tests: { source, flags: [{ id, keys } | { id, block }], kept: [{ id, start, end }] }. No optional
 * parts, or a template that won't wrap cleanly: the template as it is. keep: the canvas's version, where each part
 * found is classed instead (kept: those, by where they stand in the template).
 */
export function wrapOptionalParts(template, component, { keep = false } = {}) {
  const source = String(template ?? '')
  const unchanged = () => ({ source, flags: [], kept: [] })
  if (source.length > LIMITS.bytes || utf8ByteLength(source) > LIMITS.bytes) return unchanged()
  const optional = new Set(optionalFields(component).map(field => field.key))
  // Blocks are found in the component's own template; one rendered from a changed template (phone styles) has none.
  const own = String(component?.template ?? '') === source
  const blocks = own ? partBlocks(component) : []
  // A component's properties (shared/edsOptionalParts.mjs): each frame they show and hide.
  const frames = own ? componentProperties(component).flatMap(property => property.frames.map(frame => ({ ...frame, property: property.key }))) : []
  if (!optional.size && !blocks.length && !frames.length) return unchanged()
  const content = new Set((component.fields || []).filter(field => OPTIONAL_TYPES.has(field.type)).map(field => field.key))
  let dom
  try { dom = parseDocument(source, { recognizeSelfClosing: true, withStartIndices: true, withEndIndices: true, lowerCaseTags: true, decodeEntities: false }) }
  catch { return unchanged() }
  if (!boundedTree(dom)) return unchanged()
  const spans = helperSpans(source)
  let remaining = LIMITS.work
  const exhausted = Symbol('optional parts work limit')
  const spend = n => { remaining -= n; if (remaining < 0) throw exhausted }
  const keysOf = node => {
    const start = node.startIndex, end = node.endIndex + 1
    spend(end - start + spans.length)
    const keys = referenced(source.slice(start, end))
    for (const span of spans) if (span.start < start && span.end >= end) span.keys.forEach(key => keys.add(key))
    return [...keys].filter(key => content.has(key))
  }
  const wraps = []
  // A leaf hides when all of its content is optional; a container when all of its leaves can hide.
  const visit = node => {
    if (node.type !== 'tag') { for (const child of node.children || []) visit(child); return { leaves: 0, hideable: 0, keys: [] } }
    const name = node.name
    const block = blocks.find(item => item.start === node.startIndex && item.end === node.endIndex + 1)
    if (block) wraps.push({ start: block.start, end: block.end, tag: name, block: block.key, inPlace: hidesInPlace(node) })
    for (const frame of frames) if (frame.start === node.startIndex && frame.end === node.endIndex + 1) wraps.push({ start: frame.start, end: frame.end, tag: name, property: frame.property, inPlace: hidesInPlace(node) })
    if (LEAVES.has(name)) {
      const keys = keysOf(node)
      const hideable = keys.length > 0 && keys.every(key => optional.has(key))
      if (hideable) wraps.push({ start: node.startIndex, end: node.endIndex + 1, tag: name, keys, inPlace: hidesInPlace(node) })
      return { leaves: 1, hideable: hideable ? 1 : 0, keys: hideable ? keys : [] }
    }
    const inside = { leaves: 0, hideable: 0, keys: [] }
    for (const child of node.children || []) {
      const found = visit(child)
      spend(found.keys.length + 1)
      inside.leaves += found.leaves; inside.hideable += found.hideable; inside.keys.push(...found.keys)
    }
    if (CONTAINERS.has(name) && inside.leaves > 0 && inside.hideable === inside.leaves) wraps.push({ start: node.startIndex, end: node.endIndex + 1, tag: name, keys: [...new Set(inside.keys)], inPlace: hidesInPlace(node) })
    return inside
  }
  try { for (const child of dom.children || []) visit(child) }
  catch (error) { if (error === exhausted) return unchanged(); throw error }
  if (!wraps.length) return { source, flags: [], kept: [] }
  const flags = wraps.map((wrap, index) => wrap.property ? { id: `p${index}`, property: wrap.property } : wrap.block ? { id: `p${index}`, block: wrap.block } : { id: `p${index}`, keys: wrap.keys })
  const marks = [], kept = [], classed = new Map()
  wraps.forEach((wrap, index) => {
    const names = keep && wrap.inPlace ? partClassName(wrap.property ? { property: wrap.property } : wrap.block ? { block: wrap.block } : { keys: wrap.keys }) : null
    const at = names && classAt(source, wrap)
    if (at) {
      // Classed, not left out: {{#unless}} adds the hiding class while it's switched off. A block that is also a section of
      // parts gets both in one attribute.
      const entry = classed.get(at.at) || { ...at, text: '' }
      entry.text += `${entry.text ? ' ' : ''}${names}{{#unless ${PARTS_SCOPE}.p${index}}} ${PART_OFF}{{/unless}}`
      classed.set(at.at, entry)
      kept.push({ id: `p${index}`, start: wrap.start, end: wrap.end })
      return
    }
    // Closing conditions first where one element ends and the next begins.
    marks.push({ at: wrap.start, order: 1, text: `{{#if ${PARTS_SCOPE}.p${index}}}` }, { at: wrap.end, order: 0, text: '{{/if}}' })
  })
  for (const entry of classed.values()) marks.push({ at: entry.at, order: 2, text: entry.own ? `${entry.text} ` : ` css-class="${entry.text}"` })
  marks.sort((a, b) => a.at - b.at || a.order - b.order)
  let out = '', last = 0
  for (const mark of marks) { out += source.slice(last, mark.at) + mark.text; last = mark.at }
  out += source.slice(last)
  try { compile(out) } catch { return keep ? wrapOptionalParts(template, component) : { source, flags: [], kept: [] } }
  return { source: out, flags, kept }
}

const plans = createByteLru({ maxEntries: 500, maxBytes: 8 * 1024 * 1024, sizeOf: (key, plan) => utf8ByteLength(key) + utf8ByteLength(JSON.stringify(plan)) })
function planFor(component, keep) {
  const optional = optionalFields(component).map(field => field.key)
  // All content keys matter: a required text field sharing an element keeps it
  // visible. Templates and optional keys alone can alias different versions or
  // tenants, hiding required copy after another component warms this cache.
  const content = (component.fields || []).filter(field => OPTIONAL_TYPES.has(field.type)).map(field => field.key)
  const blocks = partBlocks(component).map(block => [block.key, block.start, block.end])
  const properties = componentProperties(component).map(property => [property.key, property.frames.map(frame => frame.start)])
  const key = JSON.stringify([optional, content, blocks, properties, keep, component.template])
  const cached = plans.get(key)
  if (cached) return cached
  const plan = wrapOptionalParts(component.template, component, { keep })
  plans.set(key, plan)
  return plan
}

const EMPTY = { text: '', rich_text: '', code: '', list: [] }
/**
 * How a section renders with its optional parts: the template to use, its values with switched-off
 * parts emptied, and the flags its conditions test. null when the component has no optional parts.
 * keep: the canvas's render (wrapOptionalParts): a part whose every element is hidden there keeps its words.
 */
export function optionalRender(component, values, { keep = false } = {}) {
  const optional = optionalFields(component)
  const blocks = partBlocks(component)
  const properties = componentProperties(component)
  if (!optional.length && !blocks.length && !properties.length) return null
  const plan = planFor(component, keep)
  const shown = new Map(optional.map(field => [field.key, partShown(field, values, component)]))
  const blockShown = new Map(blocks.map(block => [block.key, values?.[SECTION_PARTS]?.[block.key] !== false]))
  const propertyOn = new Map(properties.map(property => [property.key, propertyShown(property, values)]))
  const off = new Set(optional.filter(field => !shown.get(field.key)).map(field => field.key))
  for (const block of blocks) if (!blockShown.get(block.key)) for (const key of block.content) { off.add(key); shown.set(key, false) }
  for (const property of properties) if (!propertyOn.get(property.key)) for (const key of property.content) { off.add(key); shown.set(key, false) }
  const flags = Object.fromEntries(plan.flags.map(flag => [flag.id, flag.property ? propertyOn.get(flag.property) : flag.block ? blockShown.get(flag.block) : flag.keys.some(key => shown.get(key))]))
  // On the canvas, a part whose elements are all hidden by a class (and that shows nowhere else) is drawn as it is.
  let drawn = new Set()
  if (keep && plan.kept.length && off.size) {
    const hidden = plan.kept.filter(item => !flags[item.id])
    const scan = templateElements(component.template)
    if (scan.complete) for (const key of off) {
      const holding = scan.elements.filter(element => element.keys.includes(key))
      if (holding.length && !scan.elsewhere.has(key) && holding.every(element => hidden.some(item => item.start <= element.start && element.end <= item.end))) drawn.add(key)
    }
  }
  const byKey = new Map((component.fields || []).map(field => [field.key, field]))
  const next = { ...values }
  for (const key of off) {
    if (drawn.has(key)) continue
    const field = byKey.get(key)
    next[key] = field.type === 'image' ? { src: '', alt: '' } : structuredClone(EMPTY[field.type] ?? '')
  }
  delete next[SECTION_PARTS]
  return { template: plan.source, values: next, flags }
}
