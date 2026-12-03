// Optional parts (Knak's module variations, Figma's boolean properties): a component's content part
// that marketers switch on or off in each email. A design-system manager decides per part: optional
// 'on' or 'off' by default, or false (always in the email). A part the manager hasn't decided on
// follows the automatic rule (automaticParts below): images, buttons, text and imported lists can
// be switched off; required text, footer text and whatever would leave the block empty can't. Required ("Required
// before export") is about a part that's in the email: it must be filled while it's shown, and a
// required part can still be switched off. The choice is stored beside the section's fields, as
// `parts` ({ headline: false }), like layout_style and button_style, unless the component declares
// a field by that name.
//
// Repeated blocks: a component
// that repeats one structure (sibling sections, groups or columns of the same shape, each with its own two or more
// parts) has one part per repetition, "Block 1", "Block 2"…, keyed `block:<its first part>`. Switched off, the whole
// repetition leaves the email, its frame and padding with it. Its fields get no switch of their own; a choice already
// saved for one of them is still honored while its block is shown. A manager decides a block in Component Studio by
// deciding its parts alike: all `false` is always in the email, all 'off' is off by default. Parts decided one by one
// (a grid whose emails leave out its prices) keep a switch each, as before (componentBlocks, blockDefault below).
//
// Properties: a component can instead name its switches
// itself, as Figma's show/hide properties do. Its template then starts {{!-- properties --}}, and each property is a
// comment in the opening tag of the frame it shows and hides: <mj-section {{!-- show block:image_2 on Block 2 --}} …>.
// Comments render to nothing, so the email and its export are the template's MJML as before; the property travels with
// its frame when the frame moves, and is published with the component's version. With properties, the switches are
// those and only those: no automatic parts, no derived blocks. A property's key is its part's key when it was one
// (a field's key, a block's key), so choices emails saved keep working (componentProperties below).

import { Parser, parseDocument } from 'htmlparser2'

export const SECTION_PARTS = 'parts'
// The parts that are content on the email. A link, colour or setting belongs to the part it sits on.
export const OPTIONAL_TYPES = new Set(['text', 'rich_text', 'image', 'list', 'code'])
export const declaresPartsField = component => (component?.fields || []).some(field => field.key === SECTION_PARTS)

// ── The template's elements ──────────────────────────────────────────────────
// Each <mj-text>, <mj-image>, <mj-button>… is one element of content. Columns and sections are not.

const HELPERS = new Set(['if', 'unless', 'each', 'eq', 'chunks', 'lookup', 'else', 'this', 'tokens', 'render'])
export const ELEMENT_TAGS = new Set(['mj-text', 'mj-image', 'mj-button', 'mj-divider', 'mj-spacer', 'mj-raw', 'mj-table', 'mj-social', 'mj-navbar', 'mj-carousel', 'mj-accordion'])
const ELEMENT_START = /<(mj-[a-z-]+)([\s/>])/g
const LIMITS = { sourceUnits: 512 * 1024, elements: 20000, fields: 512, work: 8 * 1024 * 1024, cacheBytes: 8 * 1024 * 1024, cacheEntries: 300 }

// Advance monotonically even when an import contains thousands of unclosed
// braces. A lazy wildcard regexp retries each opening brace against the tail.
export function* templateTags(source) {
  let cursor = 0, noMoreTripleClose = false
  while (cursor < source.length) {
    const start = source.indexOf('{{', cursor)
    if (start < 0) return
    let size = 2, end = -1
    if (source[start + 2] === '{' && !noMoreTripleClose) {
      end = source.indexOf('}}}', start + 3)
      if (end >= 0) size = 3
      else noMoreTripleClose = true
    }
    if (end < 0) end = source.indexOf('}}', start + 2)
    if (end < 0) return
    cursor = end + size
    yield { start, end: cursor, inner: source.slice(start + size, end).trim() }
  }
}

/** The field keys a piece of template refers to: the first part of each path it uses. */
export function referencedKeys(source) {
  const keys = new Set()
  for (const match of templateTags(String(source))) {
    let inner = match.inner
    if (inner.startsWith('!') || inner.startsWith('/') || inner === 'else') continue
    if (inner.startsWith('#')) inner = inner.slice(1)
    for (const word of inner.split(/\s+/)) {
      if (/^["'\d-]/.test(word) || word.startsWith('@') || word.startsWith('../')) continue
      const key = word.split(/[.[]/)[0]
      if (key && !HELPERS.has(key)) keys.add(key)
    }
  }
  return keys
}

/** Each block helper's span in the source ({{#if x}} … {{/if}}) and the fields it tests or loops over. */
export function helperSpans(source) {
  const spans = [], open = []
  source = String(source)
  for (const match of templateTags(source)) {
    const inner = match.inner
    if (inner.startsWith('#')) open.push({ start: match.start, keys: referencedKeys(source.slice(match.start, match.end)) })
    else if (inner.startsWith('/')) { const span = open.pop(); if (span) spans.push({ ...span, end: match.end }) }
  }
  return spans
}

function withoutHelperStarts(source) {
  let out = '', last = 0
  for (const tag of templateTags(source)) {
    if (!tag.inner.startsWith('#')) continue
    out += source.slice(last, tag.start)
    last = tag.end
  }
  return out + source.slice(last)
}

// Past the '>' that closes the tag opened at `from`, skipping {{…}} and quoted values; -1 if none.
function tagEnd(source, from, spend) {
  let quote = null
  for (let i = from; i < source.length; i++) {
    spend(1)
    if (source.startsWith('{{', i)) {
      const close = source.indexOf('}}', i + 2)
      spend(close < 0 ? source.length - i : close - i)
      if (close < 0) return -1
      i = close + 1
      continue
    }
    const char = source[i]
    if (quote) { if (char === quote) quote = null }
    else if (char === '"' || char === "'") quote = char
    else if (char === '>') return i + 1
  }
  return -1
}

const scans = new Map()
let scanBytes = 0
function rememberScan(source, scan) {
  // Conservative UTF-16 storage accounting; Map/object overhead is additional.
  const bytes = 2 * (source.length + JSON.stringify([scan.elements, [...scan.elsewhere]]).length)
  if (bytes > LIMITS.cacheBytes) return scan
  while (scans.size && (scans.size >= LIMITS.cacheEntries || scanBytes + bytes > LIMITS.cacheBytes)) {
    const key = scans.keys().next().value
    scanBytes -= scans.get(key).bytes
    scans.delete(key)
  }
  scans.set(source, { scan, bytes })
  scanBytes += bytes
  return scan
}
/**
 * The template's elements, in order: [{ tag, start, open, end, keys }], `open` being just past its opening tag
 * and keys every field it shows or depends on. complete: false means the scan ran out of budget and found nothing.
 */
export function templateElements(template) {
  const source = String(template ?? '')
  const incomplete = () => ({ elements: [], elsewhere: new Set(), complete: false })
  if (source.length > LIMITS.sourceUnits) return incomplete()
  const cached = scans.get(source)
  if (cached) { scans.delete(source); scans.set(source, cached); return cached.scan }
  let remaining = LIMITS.work
  const exhausted = Symbol('optional element scan work limit')
  const spend = size => { remaining -= size; if (remaining < 0) throw exhausted }
  try {
    spend(source.length)
    const spans = helperSpans(source)
    const elements = []
    ELEMENT_START.lastIndex = 0
    for (let match = ELEMENT_START.exec(source); match; match = ELEMENT_START.exec(source)) {
      const tag = match[1]
      if (!ELEMENT_TAGS.has(tag)) continue
      if (elements.length >= LIMITS.elements) throw exhausted
      const open = tagEnd(source, match.index + tag.length + 1, spend)
      if (open < 0) break
      const closing = source[open - 2] === '/' ? -1 : source.indexOf(`</${tag}>`, open)
      if (source[open - 2] !== '/') spend(closing < 0 ? source.length - open : closing - open)
      const end = closing < 0 ? open : closing + tag.length + 3
      spend(end - match.index + spans.length)
      const keys = referencedKeys(source.slice(match.index, end))
      // A condition around the element decides whether it shows, so its fields belong to it too.
      for (const span of spans) if (span.start < match.index && span.end >= end) {
        spend(span.keys.size)
        span.keys.forEach(key => keys.add(key))
      }
      elements.push({ tag, start: match.index, open, end, keys: [...keys] })
      ELEMENT_START.lastIndex = end
    }
    // Fields used anywhere else: a section's background image, a condition on a section's own attributes.
    let rest = '', last = 0
    for (const element of elements) { rest += source.slice(last, element.start); last = element.end }
    rest += source.slice(last)
    const elsewhere = referencedKeys(withoutHelperStarts(rest))
    for (const span of spans) {
      spend(2 * elements.length)
      const inside = elements.some(element => span.start >= element.start && span.end <= element.end)
      const around = elements.some(element => element.start >= span.start && element.end <= span.end)
      if (!inside && !around) { spend(span.keys.size); span.keys.forEach(key => elsewhere.add(key)) }
    }
    return rememberScan(source, { elements, elsewhere, complete: true })
  } catch (error) {
    if (error !== exhausted) throw error
    // No partial result: uncertain structure must not hide content or waive a link check.
    return rememberScan(source, incomplete())
  }
}

/**
 * The component's elements of content with its own fields: [{ tag, keys, content }], `content` being
 * the content parts in it (text, images, lists, code) and `keys` every field it uses (links too).
 */
export function componentElements(component) {
  if ((component?.fields || []).length > LIMITS.fields) return []
  const fields = new Map((component?.fields || []).map(field => [field.key, field]))
  return templateElements(component?.template).elements.map(element => {
    const keys = element.keys.filter(key => fields.has(key))
    return { tag: element.tag, keys, content: keys.filter(key => OPTIONAL_TYPES.has(fields.get(key).type)) }
  })
}

// ── Which parts can be switched off ──────────────────────────────────────────

const automatic = new WeakMap()
const LOGO = /logo/i
const HEADLINE = /head|title/i
const SPACING = new Set(['mj-divider', 'mj-spacer'])
/** Whether a component is a header or a footer ('header' | 'footer'): its zone or its category says so. */
const isComponentKind = (component, kind) => component?.zone === kind || component?.category === kind

/**
 * The parts a manager hasn't decided on that marketers can switch off anyway: { key: 'on' }.
 * Each takes whole elements out of the email when it's off (it's their only content, and nothing
 * else in the template uses it), and no switch of the component's own (a boolean) already does it.
 *   - an image, required or not (Figma imports mark every picture required), except the block's
 *     only content (off, the block would be empty) and a header's or footer's logo: the image
 *     named logo, or else its first image
 *   - a button's text (an <mj-button>'s only content) that isn't required
 *   - text, outside footers, unless it's the block's only content. Required text stays, except a
 *     headline: imports mark every headline required, which only means filled while it's shown.
 *   - a list with its own element (an imported feature list) on the same terms as text
 */
export function automaticParts(component) {
  const fields = component?.fields
  if (!Array.isArray(fields) || fields.length > LIMITS.fields || !component.template || declaresPartsField(component) || hasProperties(component)) return {}
  const signature = JSON.stringify([component.zone, component.category, fields.map(field => [field.key, field.type, field.label, field.required, field.optional])])
  const cached = automatic.get(fields)
  if (cached?.template === component.template && cached.signature === signature) return cached.parts
  const byKey = new Map(fields.map(field => [field.key, field]))
  const elements = componentElements(component)
  const { elsewhere } = templateElements(component.template)
  const byField = new Map()
  for (const element of elements) for (const key of element.keys) {
    if (!byField.has(key)) byField.set(key, [])
    byField.get(key).push(element)
  }
  const own = field => byField.get(field.key) || []
  const switchable = field => {
    const list = own(field)
    return list.length > 0 && !elsewhere.has(field.key) && list.every(element => element.content.length === 1 && !element.keys.some(key => byKey.get(key)?.type === 'boolean'))
  }
  const isButton = field => own(field).length > 0 && own(field).every(element => element.tag === 'mj-button')
  const undecided = field => field.optional === undefined || field.optional === null
  const footer = isComponentKind(component, 'footer')
  const images = fields.filter(field => field.type === 'image')
  const logo = footer || isComponentKind(component, 'header') ? images.find(field => LOGO.test(`${field.key} ${field.label || ''} ${field.default?.alt || ''}`)) || images[0] : null
  // Off, the block would be empty: its other elements are only spacing, and no other content shows
  // outside them (a section's background image).
  const onlyContent = field => elements.every(element => element.keys.includes(field.key) || SPACING.has(element.tag)) &&
    ![...elsewhere].some(key => key !== field.key && OPTIONAL_TYPES.has(byKey.get(key)?.type))
  const parts = {}
  for (const field of fields) {
    if (!undecided(field) || !switchable(field)) continue
    if (field.type === 'image') {
      if (field !== logo && !onlyContent(field)) parts[field.key] = 'on'
      continue
    }
    const text = field.type === 'text' || field.type === 'rich_text'
    if (field.required && !(text && !isButton(field) && HEADLINE.test(`${field.key} ${field.label || ''}`))) continue
    if (text && isButton(field)) parts[field.key] = 'on'
    else if (text && !footer && !onlyContent(field) && own(field).every(element => element.tag === 'mj-text')) parts[field.key] = 'on'
    else if (field.type === 'list' && !footer && !onlyContent(field) && own(field).every(element => element.tag === 'mj-text' || element.tag === 'mj-table')) parts[field.key] = 'on'
  }
  automatic.set(fields, { template: component.template, signature, parts })
  return parts
}

/**
 * 'on' or 'off' (its default) for a part marketers can switch off, otherwise null. With the
 * component, a part the manager hasn't decided on follows the automatic rule. A required part can
 * be optional too: it's required while it's in the email.
 */
export function optionalDefault(field, component = null) {
  if (!field || !OPTIONAL_TYPES.has(field.type) || declaresPartsField(component)) return null
  // With properties: a part is switched on its own when a property has its key. A part inside a property's frame can
  // still be off by a choice an email saved before (it has no switch of its own): on unless so.
  if (hasProperties(component)) {
    const properties = componentProperties(component)
    return properties.find(property => property.key === field.key)?.default || (properties.some(property => property.content.includes(field.key)) ? 'on' : null)
  }
  if (field.optional === 'on' || field.optional === 'off') return field.optional
  if (field.optional !== undefined && field.optional !== null) return null
  return component ? automaticParts(component)[field.key] || null : null
}
export const optionalFields = component => declaresPartsField(component) ? [] : (component?.fields || []).filter(field => optionalDefault(field, component))

// ── Repeated blocks ──────────────────────────────────────────────────────────

export const BLOCK_PART = 'block:'
export const isBlockKey = key => typeof key === 'string' && key.startsWith(BLOCK_PART)
// The frames a repetition can be. Elements (ELEMENT_TAGS) are what's in them.
export const FRAME_TAGS = new Set(['mj-wrapper', 'mj-section', 'mj-group', 'mj-column', 'mj-hero'])
const TREE_LIMITS = { bytes: 512 * 1024, nodes: 20000, depth: 100 }
// What a repetition must have of its own: its parts and its links.
const OWNED_TYPES = new Set([...OPTIONAL_TYPES, 'link'])

/**
 * The template as a tree of its MJML tags: [{ tag, start, end, children }], end just past its closing tag. null when it's
 * too big or deep to read. The positions are the template's own, so a frame can be wrapped where it stands.
 */
export function templateTree(template) {
  const source = String(template ?? '')
  if (!source || source.length > TREE_LIMITS.bytes) return null
  let dom
  try { dom = parseDocument(source, { recognizeSelfClosing: true, withStartIndices: true, withEndIndices: true, lowerCaseTags: true, decodeEntities: false }) }
  catch { return null }
  let count = 0
  const read = (node, depth) => {
    const out = []
    for (const child of node.children || []) {
      if (++count > TREE_LIMITS.nodes || depth > TREE_LIMITS.depth) throw TREE_LIMITS
      if (child.type === 'tag' && child.name.startsWith('mj-')) out.push({ tag: child.name, start: child.startIndex, end: child.endIndex + 1, children: read(child, depth + 1) })
      else if (child.children) out.push(...read(child, depth + 1))
    }
    return out
  }
  try { return read(dom, 0) } catch (error) { if (error === TREE_LIMITS) return null; throw error }
}
const shapeOf = node => node.children.length ? `${node.tag}(${node.children.map(shapeOf).join(',')})` : node.tag

const blockScans = new WeakMap()
/**
 * The component's repeated blocks, switchable or not, in the template's order: [{ key, index, label, tag, start, end,
 * keys, content }]. keys: every field the repetition uses, in the component's order; content: its parts (text, images,
 * lists, code). A repetition is a block when it and its siblings of the same shape (two or more) each hold two or more
 * parts of their own, used nowhere else, and none sits behind a condition or a switch of the component's own. A
 * repetition that's a block isn't looked inside again; one that isn't is (its own rows may repeat).
 */
export function componentBlocks(component) {
  const fields = component?.fields
  if (!Array.isArray(fields) || fields.length > LIMITS.fields || !component.template || declaresPartsField(component)) return []
  const signature = JSON.stringify(fields.map(field => [field.key, field.type, field.visible_if]))
  const cached = blockScans.get(fields)
  if (cached?.template === component.template && cached.signature === signature) return cached.blocks
  const source = String(component.template)
  const tree = templateTree(source)
  const byKey = new Map(fields.map(field => [field.key, field]))
  const order = new Map(fields.map((field, index) => [field.key, index]))
  const spans = tree ? helperSpans(source) : []
  const found = []
  const ownKeys = node => [...referencedKeys(source.slice(node.start, node.end))].filter(key => byKey.has(key))
  const visit = (nodes, parent) => {
    const groups = new Map()
    for (const node of nodes) if (FRAME_TAGS.has(node.tag)) {
      const shape = shapeOf(node)
      if (!groups.has(shape)) groups.set(shape, [])
      groups.get(shape).push(node)
    }
    const taken = new Set()
    for (const run of groups.values()) {
      if (run.length < 2) continue
      const reps = run.map(node => ({ node, keys: ownKeys(node) }))
      const owned = rep => rep.keys.filter(key => OWNED_TYPES.has(byKey.get(key).type))
      const own = reps.every(rep => rep.keys.filter(key => OPTIONAL_TYPES.has(byKey.get(key).type)).length >= 2
        && !rep.keys.some(key => byKey.get(key).type === 'boolean' || byKey.get(key).visible_if)
        // Behind a condition of its own ({{#if}} round it, inside its parent): not always there to switch.
        && !spans.some(span => span.start < rep.node.start && span.end > rep.node.end && span.start >= parent.start && span.end <= parent.end))
      // Each repetition's parts are its own: in no other repetition and nowhere else in the template.
      const counted = reps.flatMap(owned)
      let rest = '', last = 0
      for (const rep of reps) { rest += source.slice(last, rep.node.start); last = rep.node.end }
      rest += source.slice(last)
      const outside = referencedKeys(rest)
      if (own && new Set(counted).size === counted.length && !counted.some(key => outside.has(key))) {
        for (const rep of reps) { taken.add(rep.node); found.push(rep) }
      }
    }
    for (const node of nodes) if (!taken.has(node)) visit(node.children, node)
  }
  if (tree) visit(tree, { start: 0, end: source.length })
  const blocks = found.sort((a, b) => a.node.start - b.node.start).map((rep, i) => {
    const keys = rep.keys.slice().sort((a, b) => order.get(a) - order.get(b))
    const content = keys.filter(key => OPTIONAL_TYPES.has(byKey.get(key).type))
    return { key: `${BLOCK_PART}${content[0]}`, index: i + 1, label: `Block ${i + 1}`, tag: rep.node.tag, start: rep.node.start, end: rep.node.end, keys, content }
  })
  blockScans.set(fields, { template: component.template, signature, blocks })
  return blocks
}

/**
 * A block's default, from how its parts were decided: 'on' or 'off' for one marketers can switch off, null when it isn't
 * switched as one. Parts no one decided follow the automatic rule: the block is on to start with, and can be switched off
 * (a footer's blocks stay, as its text does). Parts all decided alike decide the block: 'on', 'off', or false (always in
 * the email). Parts decided one by one (a grid's prices, switched off where an email has none) keep a switch each.
 */
export function blockDefault(block, component) {
  const byKey = new Map((component?.fields || []).map(field => [field.key, field]))
  const parts = block.content.map(key => byKey.get(key)).filter(Boolean)
  if (!parts.length) return null
  const decisions = new Set(parts.map(field => field.optional === 'on' || field.optional === 'off' || field.optional === false ? field.optional : 'auto'))
  if (decisions.size !== 1) return null
  const [decided] = decisions
  if (decided === 'auto') return isComponentKind(component, 'footer') ? null : 'on'
  return decided === false ? null : decided
}
const switchable = new WeakMap()
/** The blocks marketers can switch on and off, each with its default. */
export function partBlocks(component) {
  const blocks = componentBlocks(component)
  if (!blocks.length || hasProperties(component)) return []
  const signature = JSON.stringify([component.zone, component.category, component.fields.map(field => field.optional)])
  const cached = switchable.get(blocks)
  if (cached?.signature === signature) return cached.blocks
  const out = blocks.map(block => ({ ...block, default: blockDefault(block, component) })).filter(block => block.default)
  switchable.set(blocks, { signature, blocks: out })
  return out
}
/** The switchable block a field belongs to, or null. */
export const blockOf = (component, key) => partBlocks(component).find(block => block.keys.includes(key)) || null

/**
 * How a block shows in this section: 'on', 'off', or 'some' (on, with some of its parts switched off before blocks
 * had switches of their own). Chosen for the block, that; else what its parts show.
 */
export function blockState(block, fields, component) {
  if (fields?.[SECTION_PARTS]?.[block.key] === false) return 'off'
  const byKey = new Map((component?.fields || []).map(field => [field.key, field]))
  const shown = block.content.filter(key => partShown(byKey.get(key), fields, component)).length
  return shown === 0 ? 'off' : shown === block.content.length ? 'on' : 'some'
}

/**
 * The section's parts with a block switched on or off. The block's own parts lose their choices (the block decides
 * them all now), and the block keeps a choice only where it differs from what its parts would show without one.
 */
export function withBlockShown(component, fields, key, shown) {
  const block = partBlocks(component).find(item => item.key === key)
  const parts = { ...(fields?.[SECTION_PARTS] && typeof fields[SECTION_PARTS] === 'object' ? fields[SECTION_PARTS] : {}) }
  // A property: its own choice, kept only where it isn't the property's default. Its parts give up choices of their own,
  // as a block's do: a part switched off with no switch of its own (a composer's, an older email's) shows again once its
  // property is switched, so the property's "some" state can always be undone.
  const property = componentProperties(component).find(item => item.key === key)
  if (property) {
    for (const member of property.content) if (member !== property.key) delete parts[member]
    if (!!shown === (property.default === 'on')) delete parts[key]
    else parts[key] = !!shown
    return parts
  }
  if (!block) return parts
  delete parts[block.key]
  for (const member of block.content) delete parts[member]
  if (blockState(block, { ...fields, [SECTION_PARTS]: parts }, component) !== (shown ? 'on' : 'off')) parts[block.key] = !!shown
  return parts
}

const HEADLINE_FIELD = field => HEADLINE.test(`${field.key} ${field.label || ''}`)
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'", nbsp: ' ' }
/** A block's words for its switch: its headline (else its first text) in this section, plain and short; '' if none. */
export function blockTitle(block, component, values, max = 40) {
  const fields = (component?.fields || []).filter(field => block.content.includes(field.key) && (field.type === 'text' || field.type === 'rich_text'))
  const pick = fields.find(HEADLINE_FIELD) || fields[0]
  if (!pick) return ''
  const value = values?.[pick.key] !== undefined ? values[pick.key] : pick.default
  const words = String(value ?? '').replace(/<[^>]*>/g, ' ').replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (_, name) => ENTITIES[name]).replace(/\s+/g, ' ').trim()
  if (words.length <= max) return words
  const cut = words.slice(0, max - 1)
  return `${(cut.lastIndexOf(' ') > max / 2 ? cut.slice(0, cut.lastIndexOf(' ')) : cut).replace(/[\s,.;:]+$/, '')}…`
}

/**
 * The switches a section of this component shows, in the component's order: [{ key, kind: 'part' | 'block', field?,
 * block?, default }]. A block's switch stands where its first field is; its fields have none of their own.
 */
export function componentParts(component) {
  if (hasProperties(component)) return componentProperties(component).map(property => ({ key: property.key, kind: 'property', property, default: property.default }))
  const blocks = partBlocks(component)
  const inBlock = new Map(blocks.flatMap(block => block.keys.map(key => [key, block])))
  const out = []
  for (const field of component?.fields || []) {
    const block = inBlock.get(field.key)
    if (block) { if (block.keys[0] === field.key) out.push({ key: block.key, kind: 'block', block, default: block.default }); continue }
    const fallback = optionalDefault(field, component)
    if (fallback) out.push({ key: field.key, kind: 'part', field, default: fallback })
  }
  return out
}

// ── Properties ───────────────────────────────────────────────────────────────

export const PROPERTIES_HEADER = '{{!-- properties --}}'
const HEADER = /^\s*\{\{!--\s*properties\s*--\}\}[ \t]*\n?/
// The header where an older Studio put it when a component's second row arrived: just inside the wrapper that row made.
const WRAPPED_HEADER = /^(\s*<mj-wrapper\b[^>]*>)\s*\{\{!--\s*properties\s*--\}\}[ \t]*\n?/
const ANY_HEADER = template => HEADER.test(template) || WRAPPED_HEADER.test(template)
/** How much of the template's start is its properties header (and any space before it): where content can go after it. */
export function propertiesHeaderLength(template) {
  return HEADER.exec(String(template ?? ''))?.[0].length || 0
}
const withoutHeader = template => template.replace(HEADER, '').replace(WRAPPED_HEADER, '$1')
// A standard layout's rows are data each email fills (shared/edsLayoutOperations.mjs): no show/hide properties there.
const STANDARD_LAYOUT = /^ueds_layout_[1-6]$/
export const takesProperties = component => !!component && !STANDARD_LAYOUT.test(String(component.key ?? ''))

/** Where the template repeats itself for each item of a list ({{#each}}, {{#chunks}}): [{ start, end }]. */
export function repeatSpans(template) {
  const source = String(template ?? '')
  const spans = [], open = []
  for (const tag of templateTags(source)) {
    if (tag.inner.startsWith('#')) open.push({ start: tag.start, repeat: /^#(?:each|chunks)\b/.test(tag.inner) })
    else if (tag.inner.startsWith('/')) { const span = open.pop(); if (span?.repeat) spans.push({ start: span.start, end: tag.end }) }
  }
  return spans
}
/** Whether a place in the template is inside a repeated item: a property there would hide every item, not one. */
export const insideRepeat = (template, at) => repeatSpans(template).some(span => span.start < at && at < span.end)
const MARKER = /[ \t]?\{\{!--\s*show\s+([A-Za-z0-9_:-]+)\s+(on|off)(?:\s+([^}]*?))?\s*--\}\}/g
export const PROPERTY_KEY = /^[A-Za-z0-9_:-]{1,80}$/
/** Whether the component names its switches itself (its template starts {{!-- properties --}}). */
export const hasProperties = component => !!component && !declaresPartsField(component) && takesProperties(component) && ANY_HEADER(String(component.template ?? ''))
const LABEL_CODES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '}': '&#125;', '{': '&#123;', '-': '&#45;' }
const encodeLabel = label => String(label).replace(/\s+/g, ' ').trim().slice(0, 80).replace(/[&<>"'{}]|-(?=-)/g, char => LABEL_CODES[char])
const decodeLabel = label => String(label ?? '').replace(/&(amp|lt|gt|quot|#39|#125|#123|#45);/g, code => Object.entries(LABEL_CODES).find(([, value]) => value === code)?.[0] ?? code).trim()
/** A property's comment, as it sits in its frame's opening tag. */
export const propertyMarker = ({ key, default: fallback, label }) => ` {{!-- show ${key} ${fallback === 'off' ? 'off' : 'on'} ${encodeLabel(label) || key} --}}`
/** Whether a property shows in this section: chosen, else its default. */
export const propertyShown = (property, fields) => typeof fields?.[SECTION_PARTS]?.[property.key] === 'boolean' ? fields[SECTION_PARTS][property.key] : property.default === 'on'

const propertyScans = new Map()
/**
 * The component's properties, in the template's order: [{ key, label, default, frames: [{ tag, start, end }], keys,
 * content }]. frames: where each frame it shows and hides stands in the template (one property can have several);
 * keys: the fields in them; content: their parts. A comment that isn't in an MJML tag's opening tag is no property.
 */
export function componentProperties(component) {
  if (!hasProperties(component)) return []
  const source = String(component.template)
  const fields = component.fields || []
  const signature = `${source}\u0000${fields.map(field => `${field.key}:${field.type}`).join(',')}`
  if (propertyScans.has(signature)) return propertyScans.get(signature)
  const byKey = new Map(fields.map(field => [field.key, field]))
  const nodes = []
  const flatten = list => { for (const node of list || []) { nodes.push(node); flatten(node.children) } }
  flatten(templateTree(source))
  const found = new Map()
  const repeats = repeatSpans(source)
  for (const match of source.matchAll(MARKER)) {
    const at = match.index + match[0].indexOf('{{')
    // Inside a repeated item it would hide every item: never a property (lintComponent refuses one on publishing).
    if (repeats.some(span => span.start < at && at < span.end)) continue
    const node = nodes.find(item => item.start < at && at < (tagEnd(source, item.start + 1, () => {}) || item.start))
    if (!node) continue
    const property = found.get(match[1]) || { key: match[1], label: decodeLabel(match[3]) || match[1], default: match[2], frames: [], keys: [], content: [] }
    property.frames.push({ tag: node.tag, start: node.start, end: node.end })
    found.set(match[1], property)
  }
  const order = new Map(fields.map((field, index) => [field.key, index]))
  const out = [...found.values()].map(property => {
    const keys = [...new Set(property.frames.flatMap(frame => [...referencedKeys(source.slice(frame.start, frame.end))].filter(key => byKey.has(key))))].sort((a, b) => order.get(a) - order.get(b))
    return { ...property, keys, content: keys.filter(key => OPTIONAL_TYPES.has(byKey.get(key).type)) }
  })
  if (propertyScans.size > 200) propertyScans.delete(propertyScans.keys().next().value)
  propertyScans.set(signature, out)
  return out
}

/** The template without its properties: no header, no markers. */
export function withoutProperties(template) {
  return withoutHeader(String(template ?? '')).replace(MARKER, '')
}
/** The properties written in a template that no switch could ever show: inside a repeated item. → their keys */
export function strayProperties(template) {
  const source = String(template ?? ''), repeats = repeatSpans(source)
  return [...source.matchAll(MARKER)].filter(match => repeats.some(span => span.start < match.index && match.index < span.end)).map(match => match[1])
}

/**
 * The template with these properties and only these: [{ key, label, default, frames: [{ start, tag }] }], frames given
 * by where they stand in `template` (which may have properties already: they're replaced). → the new template.
 */
export function writeProperties(template, properties) {
  const source = String(template ?? '')
  const edits = []
  for (const match of source.matchAll(MARKER)) edits.push({ at: match.index, remove: match[0].length, text: '' })
  const repeats = repeatSpans(source)
  for (const property of properties) for (const frame of property.frames) {
    if (source.slice(frame.start, frame.start + frame.tag.length + 1) !== `<${frame.tag}`) continue
    if (repeats.some(span => span.start < frame.start && frame.start < span.end)) continue
    edits.push({ at: frame.start + frame.tag.length + 1, remove: 0, text: propertyMarker(property) })
  }
  edits.sort((a, b) => b.at - a.at || b.remove - a.remove)
  let out = source
  for (const edit of edits) out = out.slice(0, edit.at) + edit.text + out.slice(edit.at + edit.remove)
  return `${PROPERTIES_HEADER}\n${withoutHeader(out)}`
}

/**
 * A copy of part of a template (a duplicated row) with each property in it made a property of its own: a new key, the
 * same default, and the original's name with the next number ("Block 2" copied beside Block 1 to 3 is "Block 4"; "Rain
 * gear" is "Rain gear 2"). The copy and the original then switch on their own. A copy with no property gets none.
 */
export function copiedProperties(template, markup, component = null) {
  const labels = [...String(template ?? '').matchAll(MARKER)].map(match => ({ key: match[1], label: decodeLabel(match[3]) || match[1] }))
  return String(markup ?? '').replace(MARKER, (_all, key, fallback, encoded) => {
    const original = decodeLabel(encoded) || key
    const base = original.replace(/\s+\d+$/, '')
    const pattern = new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\s+(\\d+))?$`, 'i')
    const numbers = labels.map(item => pattern.exec(item.label)).filter(Boolean).map(match => Number(match[1] || 1))
    const label = `${base} ${Math.max(1, ...numbers) + 1}`
    const fresh = { key: newPropertyKey(label, component, labels), label, default: fallback }
    labels.push(fresh)
    return propertyMarker(fresh)
  })
}

/**
 * The component's switches as properties, whether it names them or not: its own properties, or what the automatic
 * rule, its parts' settings and its repeated blocks give it today, each bound to the frame it shows and hides (a block's
 * frame, a part's own element). Positions are in the component's template. Its Figma-style booleans (show_icon) are
 * fields of their own, not here.
 */
export function currentProperties(component) {
  if (hasProperties(component)) return componentProperties(component)
  const source = String(component?.template ?? '')
  const scan = templateElements(source)
  const own = componentElements(component)
  return componentParts(component).flatMap(part => {
    if (part.kind === 'block') return [{ key: part.key, label: part.block.label, default: part.default, frames: [{ tag: part.block.tag, start: part.block.start, end: part.block.end }], keys: part.block.keys, content: part.block.content }]
    // A part's own elements: those it is all the content of.
    const frames = scan.elements.filter((element, index) => own[index]?.content.length === 1 && own[index].content[0] === part.key).map(element => ({ tag: element.tag, start: element.start, end: element.end }))
    if (!frames.length) return []
    return [{ key: part.key, label: elementOf(component, part.key)?.label || part.field.label || part.key, default: part.default, frames, keys: elementOf(component, part.key)?.keys || [part.key], content: [part.key] }]
  })
}

/** A name for a new property that no other has: its own, or with a number after it. */
export function uniquePropertyLabel(label, properties) {
  const taken = new Set(properties.map(property => property.label.toLowerCase()))
  if (!taken.has(label.toLowerCase())) return label
  for (let n = 2; ; n++) if (!taken.has(`${label} ${n}`.toLowerCase())) return `${label} ${n}`
}
/** A key for a new property: p_ and its name, unique among the component's properties and fields. */
export function newPropertyKey(label, component, properties) {
  const used = new Set([...properties.map(property => property.key), ...(component?.fields || []).map(field => field.key)])
  const base = `p_${String(label).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'part'}`
  if (!used.has(base)) return base
  for (let n = 2; ; n++) if (!used.has(`${base}_${n}`)) return `${base}_${n}`
}

/**
 * The properties a new AI build (the Figma setup, AI import, a website build) writes on purpose, rather than leaving
 * every picture and text to the automatic rule. A body component gets one property per repeated block,
 * "Block 1", "Block 2"…, and one for each button after its first that isn't in a block (a secondary button). Any
 * component gets one for a part its source's own emails leave out (the build marks those optional) that isn't in a
 * block. Nothing else: no headline, paragraph or picture has a switch of its own. A block whose emails leave out only
 * some of its parts (a grid's prices) isn't one switch: those parts get one each. → the component, its template with
 * its properties (and none at all if nothing qualifies, so the automatic rule never adds any).
 */
export function buildProperties(component) {
  if (!component?.template || declaresPartsField(component) || !takesProperties(component) || hasProperties(component) || (component.fields || []).length > LIMITS.fields) return component
  const byKey = new Map((component.fields || []).map(field => [field.key, field]))
  const body = !isComponentKind(component, 'header') && !isComponentKind(component, 'footer')
  const properties = []
  const inBlocks = new Set()
  if (body) for (const block of componentBlocks(component)) {
    const fallback = blockDefault(block, component)
    if (!fallback) continue
    properties.push({ key: block.key, label: block.label, default: fallback, frames: [{ tag: block.tag, start: block.start, end: block.end }] })
    block.keys.forEach(key => inBlocks.add(key))
  }
  const scan = templateElements(component.template)
  const own = componentElements(component)
  const alone = key => scan.elements.filter((element, i) => own[i]?.content.length === 1 && own[i].content[0] === key).map(element => ({ tag: element.tag, start: element.start, end: element.end }))
  let buttons = 0
  scan.elements.forEach((element, i) => {
    if (element.tag !== 'mj-button') return
    buttons++
    const [key, ...more] = own[i]?.content || []
    if (!body || buttons < 2 || !key || more.length || inBlocks.has(key) || properties.some(property => property.key === key)) return
    properties.push({ key, label: elementOf(component, key)?.label || 'Button', default: 'on', frames: [{ tag: element.tag, start: element.start, end: element.end }] })
  })
  for (const field of component.fields || []) {
    if (!(field.optional === 'on' || field.optional === 'off') || !OPTIONAL_TYPES.has(field.type) || inBlocks.has(field.key) || properties.some(property => property.key === field.key)) continue
    const frames = alone(field.key)
    if (frames.length) properties.push({ key: field.key, label: elementOf(component, field.key)?.label || field.label || field.key, default: field.optional, frames })
  }
  properties.sort((a, b) => a.frames[0].start - b.frames[0].start)
  return { ...component, template: writeProperties(component.template, properties) }
}

/** A component saved by an AI build: made from a Figma design, an email or a website, not the starter library. */
export const isBuiltComponent = component => component?.source?.type !== 'starter' && (component?.source?.imported === true || component?.source?.type === 'site')

/** Whether a field shows in this section: not optional, or switched on (its default when not chosen). */
export function partShown(field, fields, component = null) {
  // With properties: shown while every property round it is, and its own choice, if it has one, says so.
  if (field && hasProperties(component)) {
    const properties = componentProperties(component)
    if (!properties.every(property => !property.keys.includes(field.key) || propertyShown(property, fields))) return false
    if (properties.some(property => property.key === field.key)) return true
    return !(fields?.[SECTION_PARTS]?.[field.key] === false && optionalDefault(field, component))
  }
  // In a block: gone with it when it's switched off; switched on for itself, all of its parts show unless one was
  // switched off on its own since.
  const block = component && field ? blockOf(component, field.key) : null
  const blockChoice = block ? fields?.[SECTION_PARTS]?.[block.key] : undefined
  if (blockChoice === false) return false
  if (blockChoice === true) return !(fields?.[SECTION_PARTS]?.[field.key] === false && optionalDefault(field, component))
  const fallback = optionalDefault(field, component)
  if (!fallback) return true
  const chosen = fields?.[SECTION_PARTS]?.[field.key]
  return typeof chosen === 'boolean' ? chosen : fallback === 'on'
}

/**
 * The fields not in this section's email: parts switched off, parts shown only while a switch of the
 * component's own is on (visible_if) when it's off, and the link that only their elements use (a
 * switched-off button's link, an image's link). Their checks don't apply.
 */
export function partsOff(component, fields) {
  const off = new Set(optionalFields(component).filter(field => !partShown(field, fields, component)).map(field => field.key))
  // A property switched off: every field in its frames.
  for (const property of componentProperties(component)) if (!propertyShown(property, fields)) property.keys.forEach(key => off.add(key))
  // A block switched off: every field in it.
  for (const block of partBlocks(component)) if (fields?.[SECTION_PARTS]?.[block.key] === false) block.keys.forEach(key => off.add(key))
  const byKey = new Map((component?.fields || []).map(field => [field.key, field]))
  for (const field of component?.fields || []) {
    const ref = field.visible_if && byKey.get(field.visible_if)
    const value = ref && (fields?.[ref.key] !== undefined ? fields[ref.key] : ref.default)
    if (ref && (Array.isArray(value) ? !value.length : !value)) off.add(field.key)
  }
  if (!off.size) return off
  const elements = componentElements(component)
  const gone = element => element.content.length > 0 && element.content.every(key => off.has(key))
  const shown = new Set(elements.filter(element => !gone(element)).flatMap(element => element.keys))
  const { elsewhere } = templateElements(component.template)
  for (const element of elements.filter(gone)) {
    for (const key of element.keys) if (byKey.get(key)?.type === 'link' && !shown.has(key) && !elsewhere.has(key)) off.add(key)
  }
  return off
}

// ── Parts left empty ────────────────────────────────────────────────────────

const WORDS_TAGS = new Set(['mj-text', 'mj-button'])
/** Whether a text value has nothing to read in it: no words once its tags and spaces are gone. */
export const blankText = value => value == null || (typeof value === 'string' && (!value.trim() || (value.length <= 2000 && !value.replace(/<[^>]*>/g, '').replace(/&nbsp;|\u00a0/gi, ' ').trim())))

/**
 * The parts that are in this section's email with nothing in them: text that is the words of a button or of a text element, shown (not switched off, and not
 * behind a switch of the component's own that's off) and empty. → [{ key, kind: 'button' | 'text', optional }], optional
 * being whether it can be switched off. Only a part printed as an element's words: one that also sits in an attribute,
 * in another kind of element or on the section itself is left alone, as is one inside a list.
 */
export function emptyParts(component, values) {
  const fields = (component?.fields || []).filter(field => (field.type === 'text' || field.type === 'rich_text') && blankText(values?.[field.key]))
  if (!fields.length || !component.template) return []
  const scan = templateElements(component.template)
  if (!scan.complete) return []
  const source = String(component.template)
  const off = partsOff(component, values)
  const out = []
  for (const field of fields) {
    if (off.has(field.key) || scan.elsewhere.has(field.key)) continue
    const holding = scan.elements.filter(element => element.keys.includes(field.key))
    if (!holding.length || !holding.every(element => WORDS_TAGS.has(element.tag))) continue
    // Its words only: never a value in the element's own attributes or in a tag inside it (an href, a style).
    const inTags = element => referencedKeys(source.slice(element.start, element.open) + (source.slice(element.open, element.end).match(/<[^>]*>/g) || []).join('')).has(field.key)
    if (holding.some(inTags)) continue
    out.push({ key: field.key, kind: holding.every(element => element.tag === 'mj-button') ? 'button' : 'text', optional: !!optionalDefault(field, component) || !!blockOf(component, field.key) || componentProperties(component).some(property => property.keys.includes(field.key)) })
  }
  return out
}

// ── Parts on the editor's canvas ─────────────────────────────────────────────
// The canvas's render keeps a switched-off part's element, classed PART_OFF and hidden by a rule in its head, so a switch
// shows it again at once (backend services/eds2/optionalParts.js, frontend liveOptionalParts.js). Each such element is
// classed PART_CLASS with what decides it: eds-toggle-b-<first part> for a block, eds-toggle-k-<part> for each of its parts.

export const PART_CLASS = 'eds-toggle'
export const PART_OFF = 'eds-toggle-off'
const CLASS_SAFE = /^[A-Za-z0-9_-]+$/
/** The classes for an element a block ({ block }), a property ({ property }) or parts ({ keys }) decide; null when a
 * name can't be a class. A property's key keeps its colon as two hyphens. */
export function partClassName({ block = null, property = null, keys = [] }) {
  const [kind, names] = property ? ['p', [property.replace(/:/g, '--')]] : block ? ['b', [block.slice(BLOCK_PART.length)]] : ['k', keys]
  if (!names.length || !names.every(name => CLASS_SAFE.test(name))) return null
  return [PART_CLASS, ...names.map(name => `${PART_CLASS}-${kind}-${name}`)].join(' ')
}
/** What an element's classes say decides it: { block: key | null, property: key | null, keys: [] }. */
export function partClassKeys(classList) {
  const out = { block: null, property: null, keys: [] }
  for (const name of classList) {
    if (name.endsWith('-outlook')) continue
    if (name.startsWith(`${PART_CLASS}-b-`)) out.block = `${BLOCK_PART}${name.slice(PART_CLASS.length + 3)}`
    else if (name.startsWith(`${PART_CLASS}-p-`)) out.property = name.slice(PART_CLASS.length + 3).replace(/--/g, ':')
    else if (name.startsWith(`${PART_CLASS}-k-`)) out.keys.push(name.slice(PART_CLASS.length + 3))
  }
  return out
}
/** The head rule that hides a switched-off part on the canvas. */
export const PART_OFF_RULE = `html body .${PART_OFF}{display:none !important;}`

/**
 * The canvas's HTML without the switched-off parts it keeps hidden, nor its switches' classes and rule: the email as it
 * will be sent, for what reads it (the checks, the link analysis).
 */
export function withoutHiddenParts(html) {
  if (typeof html !== 'string' || !html.includes(PART_CLASS)) return html
  const cuts = [], open = []
  let hiddenDepth = -1
  if (html.includes(PART_OFF)) {
    const parser = new Parser({
      onopentag(name, attrs) {
        open.push(parser.startIndex)
        if (hiddenDepth < 0 && String(attrs.class || '').split(/\s+/).includes(PART_OFF)) hiddenDepth = open.length
      },
      onclosetag() {
        const start = open.pop()
        if (hiddenDepth === open.length + 1) { cuts.push([start, parser.endIndex + 1]); hiddenDepth = -1 }
      },
    }, { decodeEntities: false, lowerCaseTags: true })
    parser.end(html)
  }
  let out = '', last = 0
  for (const [start, end] of cuts) { out += html.slice(last, start); last = end }
  out += html.slice(last)
  return out.replace(PART_OFF_RULE, '').replace(/ class="([^"]*)"/g, (all, value) => value.includes(PART_CLASS)
    ? ` class="${value.split(' ').filter(name => !name.startsWith(PART_CLASS)).join(' ')}"` : all)
}

/** The class on an empty part's element in the editor's render (services/eds2/render.js markEmptyParts). */
export const EMPTY_PART = 'eds-empty-part'
const EMPTY_BUTTON_ROW = new RegExp(`<tr>\\s*<td\\b[^>]*\\sclass="[^"]*\\b${EMPTY_PART}\\b[^"]*"[^>]*>\\s*<table\\b[\\s\\S]*?</table>\\s*</td>\\s*</tr>`, 'g')
const EMPTY_WORDS = new RegExp(`<span class="${EMPTY_PART}">[^<]*</span>`, 'g')
const EMPTY_RULE = new RegExp(`\\s*\\.${EMPTY_PART}\\s*\\{[^}]*\\}`, 'g')
/**
 * The editor's HTML without its empty-part placeholders: the email as it renders everywhere else. Whatever reads the
 * HTML (the checks, the link analysis) reads this, so a placeholder is never weighed or taken for a link.
 */
export function withoutEmptyParts(html) {
  html = withoutHiddenParts(html)
  if (typeof html !== 'string' || !html.includes(EMPTY_PART)) return html
  return html.replace(EMPTY_BUTTON_ROW, '').replace(EMPTY_WORDS, '').replace(EMPTY_RULE, '')
}

/** The section's choices, kept only for fields that are optional and for its blocks: { value, dropped }. */
export function cleanParts(component, raw) {
  const value = {}
  const dropped = []
  if (raw == null) return { value, dropped }
  if (typeof raw !== 'object' || Array.isArray(raw)) return { value, dropped: ['parts'] }
  const optional = new Set([...optionalFields(component).map(field => field.key), ...partBlocks(component).map(block => block.key), ...componentProperties(component).map(property => property.key)])
  for (const [key, shown] of Object.entries(raw)) {
    if (optional.has(key) && typeof shown === 'boolean') value[key] = shown
    else dropped.push(key)
  }
  return { value, dropped }
}

// ── Elements in the editor ───────────────────────────────────────────────────

/**
 * A component's own show/hide switch: a boolean such as show_icon (the starter library's Figma
 * boolean properties became these), or one another part shows only when it's on (visible_if).
 * The editor lists these with the optional parts.
 */
export const isShowSwitch = (field, component) => field?.type === 'boolean' && (/^show[_\s-]/i.test(field.key) || (component?.fields || []).some(other => other.visible_if === field.key))

/**
 * The element a field belongs to, for selecting it on the email: { kind, label, main, keys }.
 * kind: 'image', 'button', 'text' or 'part'. main: the content part the element shows; keys: its
 * fields in the component's order: its content, its links, and settings only it uses (a button's
 * text and link, an image and its link). A setting several elements share (the section's text
 * alignment) belongs to the section, so on its own it's a 'part' of just itself.
 */
export function elementOf(component, key) {
  const fields = component?.fields || []
  const byKey = new Map(fields.map(item => [item.key, item]))
  const field = byKey.get(key)
  if (!field) return null
  const elements = componentElements(component)
  const holding = elements.filter(item => item.keys.includes(key))
  const content = OPTIONAL_TYPES.has(field.type)
  const element = content ? holding.find(item => item.content.includes(key)) : field.type === 'link' || holding.length === 1 ? holding[0] : null
  const { elsewhere } = templateElements(component?.template)
  const own = name => element.content.includes(name) || byKey.get(name)?.type === 'link' || (!elsewhere.has(name) && elements.every(other => other === element || !other.keys.includes(name)))
  const keys = element ? element.keys.filter(own) : [key]
  const main = element?.content.length === 1 ? element.content[0] : content ? key : element?.content[0] || key
  const mainField = byKey.get(main) || field
  const kind = element?.tag === 'mj-button' ? 'button' : mainField.type === 'image' ? 'image' : ['text', 'rich_text'].includes(mainField.type) ? 'text' : 'part'
  const name = mainField.label || mainField.key
  const label = kind === 'button' ? name.replace(/\s*\b(text|label|copy)$/i, '') || 'Button' : name
  return { kind, label, main, keys: fields.filter(item => keys.includes(item.key)).map(item => item.key) }
}
