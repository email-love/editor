/** Source ranges, not an XML round trip: conditionals, rich text and token bindings stay intact. */
const LABELS = { 'mj-wrapper': 'Wrapper', 'mj-section': 'Section', 'mj-group': 'Group', 'mj-column': 'Column', 'mj-text': 'Text', 'mj-button': 'Button', 'mj-image': 'Image', 'mj-divider': 'Divider', 'mj-spacer': 'Spacer', 'mj-raw': 'Custom HTML', 'mj-social': 'Social', 'mj-table': 'Table', 'mj-hero': 'Hero', 'mj-navbar': 'Navbar', 'mj-carousel': 'Carousel', 'mj-accordion': 'Accordion' }
const VOID = new Set(['mj-image', 'mj-divider', 'mj-spacer'])
export function templateLayers(source = '') {
  const layers = [], stack = []
  const tags = /<!--[\s\S]*?-->|<\/?[a-zA-Z][\w:-]*\b(?:"[^"]*"|'[^']*'|[^'">])*?>/g
  let match, raw = false
  while ((match = tags.exec(source))) {
    if (match[0].startsWith('<!--')) continue
    const tag = /^<\/?([\w:-]+)/.exec(match[0])?.[1]
    if (!tag?.startsWith('mj-')) continue
    const closing = match[0].startsWith('</')
    if (raw && !(closing && tag === 'mj-raw')) continue
    if (closing) {
      const last = stack.at(-1)
      if (!last || last.tag !== tag) return { layers: [], error: 'The template has unmatched MJML tags. Fix them in Code before editing styles.',
        problem: last ? `Line ${lineOf(source, match.index)}: </${tag}> doesn’t close the <${last.tag}> on line ${lineOf(source, last.start)}.` : `Line ${lineOf(source, match.index)}: </${tag}> has no opening tag.` }
      last.end = tags.lastIndex; last.contentEnd = match.index; stack.pop(); raw = false
      continue
    }
    const attributes = {}
    const attrRe = /([\w:-]+)\s*=\s*("([^"]*)"|'([^']*)')/g
    let attr
    while ((attr = attrRe.exec(match[0]))) attributes[attr[1]] = { value: attr[3] ?? attr[4], start: match.index + attr.index, end: match.index + attrRe.lastIndex }
    const layer = { id: `layer-${layers.length}`, parentId: stack.at(-1)?.id ?? null, tag, label: LABELS[tag] || tag, depth: stack.length, start: match.index, openEnd: tags.lastIndex, end: tags.lastIndex, contentEnd: tags.lastIndex, attributes }
    layers.push(layer)
    if (!match[0].endsWith('/>') && !VOID.has(tag)) { stack.push(layer); raw = tag === 'mj-raw' }
    // Accept explicit closing tags for otherwise void MJML elements too.
    else if (!match[0].endsWith('/>') && new RegExp(`^\\s*</${tag}\\s*>`).test(source.slice(tags.lastIndex))) stack.push(layer)
  }
  if (stack.length) return { layers: [], error: 'The template has unclosed MJML tags. Fix them in Code before editing styles.', problem: `Line ${lineOf(source, stack.at(-1).start)}: <${stack.at(-1).tag}> is never closed.` }
  return { layers: layers.map(layer => {
    const content = source.slice(layer.start, layer.end)
    const fields = [...new Set([...content.matchAll(/\{\{\{?\s*(?:#(?:each|chunks)\s+)?([\w]+)(?:[.}\s])/g)].map(m => m[1]).filter(k => !['tokens', 'render', 'this'].includes(k)))]
    return { ...layer, fields }
  }), error: '' }
}

const lineOf = (source, index) => source.slice(0, index).split('\n').length
/** QA L2-BUG-04, 25 Nov 2026: what's wrong with a template's MJML tags, and where ("Line 14: </mj-columx> doesn’t close the
 * <mj-column> on line 9."), or ''. MJML quietly repairs a closing tag that doesn't match, or a tag left open, so its own
 * checks pass, but the Visual editor can't read the template (templateLayers). The studio's preview and Publish use it. */
export function templateTagProblem(source = '') {
  return templateLayers(source).problem || ''
}

/** What a layer is to a person: rows and columns, not MJML, and the palette's Social, Table and HTML blocks, which are mj-text holding their own markup. */
export function layerLabel(layer, source, fields = [], layers = []) {
  if (layer.tag === 'mj-section') return 'Row'
  if (layer.tag === 'mj-group') return 'Column group'
  if (layer.tag === 'mj-wrapper') return layers.filter(l => l.parentId === null).length > 1 ? 'Group of rows' : 'Whole component'
  if (layer.tag === 'mj-column') {
    const row = l => { while (l && l.tag !== 'mj-section') l = layers.find(p => p.id === l.parentId); return l }
    const columns = layers.filter(l => l.tag === 'mj-column' && row(l) === row(layer))
    return columns.length > 1 ? `Column ${columns.indexOf(layer) + 1}` : 'Column'
  }
  if (layer.tag !== 'mj-text') return layer.label
  const content = source.slice(layer.openEnd, layer.contentEnd)
  if (/<table\b/i.test(content)) {
    const list = fields.find(f => f.type === 'list' && content.includes(`{{#each ${f.key}}}`))?.key || ''
    if (list.startsWith('social')) return 'Social'
    if (list.startsWith('table')) return 'Table'
  }
  const raw = /^\s*\{\{\{\s*(\w+)\s*\}\}\}\s*$/.exec(content)?.[1]
  return fields.find(f => f.key === raw)?.type === 'code' ? 'HTML' : layer.label
}

const CHILDREN = {
  root: ['mj-wrapper', 'mj-section'], 'mj-body': ['mj-wrapper', 'mj-section'],
  'mj-wrapper': ['mj-section'], 'mj-section': ['mj-column', 'mj-group'],
  'mj-group': ['mj-column'], 'mj-column': ['mj-text', 'mj-image', 'mj-button', 'mj-divider', 'mj-spacer'],
}

// A directive can start inside one node and end inside another. Moving either
// would change its scope even when the whitespace between nodes is plain.
function selfContainedDirectives(source) {
  const stack = []
  for (const match of source.matchAll(/\{\{\{[\s\S]*?\}\}\}|\{\{\s*([\s\S]*?)\s*\}\}/g)) {
    const token = match[1]?.trim()
    if (!token || token.startsWith('!')) continue
    if (token.startsWith('#')) stack.push(token.slice(1).trim().split(/\s/)[0])
    else if (token.startsWith('/') && stack.pop() !== token.slice(1).trim()) return false
    else if (token === 'else' && !stack.length) return false
  }
  return stack.length === 0
}

/** Only move complete siblings in plain structural containers. Never split directives. */
export function layerMoveOptions(source, id) {
  const parsed = templateLayers(source)
  const layer = parsed.layers.find(l => l.id === id)
  const unavailable = reason => ({ siblings: [], index: -1, up: null, down: null, reason })
  if (!layer || parsed.error) return unavailable('Choose a layer to reorder.')
  const parent = parsed.layers.find(l => l.id === layer.parentId)
  const allowed = CHILDREN[parent?.tag || 'root']
  const siblings = parsed.layers.filter(l => l.parentId === layer.parentId)
  if (!allowed || siblings.some(l => !allowed.includes(l.tag))) return unavailable('This layout contains custom markup. Reorder it in Code.')
  if (siblings.some(l => !selfContainedDirectives(source.slice(l.start, l.end)))) return unavailable('A conditional spans these layers. Reorder it in Code to preserve its logic.')
  let cursor = parent?.openEnd ?? 0
  for (const sibling of siblings) {
    if (source.slice(cursor, sibling.start).trim()) return unavailable('This layout contains conditional code or comments. Reorder it in Code to preserve its logic.')
    cursor = sibling.end
  }
  if (source.slice(cursor, parent?.contentEnd ?? source.length).trim()) return unavailable('This layout contains conditional code or comments. Reorder it in Code to preserve its logic.')
  const index = siblings.indexOf(layer)
  return { siblings, index, up: siblings[index - 1]?.id ?? null, down: siblings[index + 1]?.id ?? null, reason: siblings.length < 2 ? 'This is the only layer in its container.' : '' }
}

/** Drop onto a sibling's position; all node bytes and inter-node whitespace survive. */
export function moveLayer(source, id, targetId) {
  const { siblings, index, reason } = layerMoveOptions(source, id)
  const targetIndex = siblings.findIndex(l => l.id === targetId)
  if (index < 0 || targetIndex < 0 || index === targetIndex) return { source, selected: id, error: reason || 'Move layers within the same container.' }
  const ordered = [...siblings]
  const [moved] = ordered.splice(index, 1)
  ordered.splice(targetIndex, 0, moved)
  let output = '', cursor = 0, movedStart = 0
  siblings.forEach((slot, i) => {
    output += source.slice(cursor, slot.start)
    if (ordered[i] === moved) movedStart = output.length
    output += source.slice(ordered[i].start, ordered[i].end)
    cursor = slot.end
  })
  output += source.slice(cursor)
  return { source: output, selected: templateLayers(output).layers.find(l => l.start === movedStart)?.id ?? null, error: '' }
}
export function setLayerAttribute(source, id, name, value) {
  const layer = templateLayers(source).layers.find(l => l.id === id)
  if (!layer || !/^[a-z][a-z-]*$/.test(name)) return source
  const attr = layer.attributes[name]
  const encoded = String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  const replacement = value === '' ? '' : `${name}="${encoded}"`
  if (attr) return source.slice(0, attr.start) + replacement + source.slice(attr.end)
  const at = layer.openEnd - (source.slice(layer.start, layer.openEnd).endsWith('/>') ? 2 : 1)
  return source.slice(0, at) + (replacement ? ` ${replacement}` : '') + source.slice(at)
}
/** The standard layouts, whose content is rows of data (backend: canonicalLayoutColumns). */
export const isStandardLayout = key => /^ueds_layout_[1-6]$/.test(key || '')
export const isLayoutRows = field => field?.type === 'list' && (field.item_fields || []).some(item => item.key === 'kind')
/** Preview-only classes. Never persist these in the component template. */
export function annotateLayers(source) {
  const { layers } = templateLayers(source)
  return layers.filter(l => LABELS[l.tag] && l.tag !== 'mj-raw').reverse().reduce((text, layer) => setLayerAttribute(text, layer.id, 'css-class', `${layer.attributes['css-class']?.value || ''} studio-${layer.id}`.trim()), source)
}
/**
 * What a style box's typed value is saved as: { value } or { error }. A bare number is pixels ("10" → "10px"), so a
 * half-typed or unit-less size never reaches the email. An image's width is in pixels only; "100%" on an image means
 * fill its column, which is the image with no width of its own.
 */
const SIZE = /^\d+(\.\d+)?(px|%)$/
const SIZED = name => name === 'width' || name === 'height' || name === 'font-size' || name === 'border-radius' || name.startsWith('padding')
export function styleValue(tag, name, raw, { room = null } = {}) {
  const text = String(raw ?? '').trim()
  if (text === '' || text.includes('{{') || !SIZED(name)) return { value: text }
  const parts = text.split(/\s+/).map(part => (/^\d+(\.\d+)?$/.test(part) ? `${part}px` : part))
  if (name === 'border-radius' || name === 'padding') {
    if (parts.length > 4 || !parts.every(part => SIZE.test(part))) return { error: 'Use pixels, such as 12px.' }
    return { value: parts.join(' ') }
  }
  if (parts.length !== 1 || !SIZE.test(parts[0])) return { error: name === 'width' && tag !== 'mj-image' ? 'Use pixels or a percentage, such as 300px or 50%.' : 'Use pixels, such as 24px.' }
  const value = parts[0]
  if (tag === 'mj-image' && name === 'width') {
    if (value === '100%') return { value: '', note: 'The image fills its column.' }
    // Emails size pictures in pixels: a percentage is worked out from the room the picture has in its column.
    if (value.endsWith('%')) {
      const share = parseFloat(value)
      if (!(room > 0) || share <= 0) return { error: 'An image’s width is in pixels, such as 300px. Leave it empty to fill its column.' }
      if (share >= 100) return { value: '', note: 'The image fills its column.' }
      const pixels = Math.max(1, Math.round(room * share / 100))
      return { value: `${pixels}px`, note: `${share}% of its column is ${pixels}px.` }
    }
  }
  if (['height', 'font-size'].includes(name) && value.endsWith('%')) return { error: 'Use pixels, such as 24px.' }
  return { value }
}
const sidePixels = (layer, defaults) => {
  const read = text => { const match = /^(\d+(?:\.\d+)?)(px)?$/.exec(String(text).trim()); return match ? Number(match[1]) : null }
  const short = (layer.attributes.padding?.value ?? defaults).trim().split(/\s+/)
  const sides = { right: short[1] ?? short[0], left: short[3] ?? short[1] ?? short[0] }
  let total = 0
  for (const side of ['left', 'right']) {
    const value = read(layer.attributes[`padding-${side}`]?.value ?? sides[side])
    if (value === null) return null
    total += value
  }
  return total
}
/** How many pixels wide a picture can be in its column on desktop, or null when the template doesn't say plainly. */
export function imageRoom(source, layerId, layoutWidth = 600) {
  const { layers } = templateLayers(source)
  const byId = new Map(layers.map(layer => [layer.id, layer]))
  const chain = []
  for (let layer = byId.get(layerId); layer; layer = byId.get(layer.parentId)) chain.unshift(layer)
  if (chain.at(-1)?.tag !== 'mj-image') return null
  let room = Number(layoutWidth) || 600
  for (const layer of chain) {
    if (layer.tag === 'mj-column') {
      const siblings = layers.filter(other => other.parentId === layer.parentId && other.tag === 'mj-column')
      const width = layer.attributes.width?.value
      const share = /^\d+(\.\d+)?%$/.test(width || '') ? parseFloat(width) / 100 : /^\d+(\.\d+)?px$/.test(width || '') ? parseFloat(width) / room : width ? null : 1 / Math.max(1, siblings.length)
      if (share === null) return null
      room *= share
    }
    const defaults = { 'mj-image': '10px 25px', 'mj-section': '20px 0', 'mj-wrapper': '20px 0', 'mj-column': '0', 'mj-group': '0' }[layer.tag]
    if (defaults === undefined) return null
    if (layer.tag === 'mj-group') continue
    const padding = sidePixels(layer, defaults)
    if (padding === null) return null
    room -= padding
  }
  return room > 0 ? Math.floor(room) : null
}
export const STYLE_FIELDS = {
  spacing: ['padding-top', 'padding-right', 'padding-bottom', 'padding-left'],
  text: ['font-size', 'line-height', 'font-weight', 'color'],
}
const STYLED = new Set(['mj-wrapper', 'mj-section', 'mj-group', 'mj-column', 'mj-text', 'mj-button', 'mj-image', 'mj-divider', 'mj-spacer'])
export function styleFields(tag) {
  if (!STYLED.has(tag)) return []
  return [...STYLE_FIELDS.spacing,
    ...(['mj-text', 'mj-button'].includes(tag) ? STYLE_FIELDS.text : []),
    ...(['mj-wrapper', 'mj-section', 'mj-column', 'mj-button'].includes(tag) ? ['background-color', 'border-radius'] : []),
    ...(tag === 'mj-image' ? ['border-radius'] : []),
    ...(['mj-column', 'mj-image', 'mj-button', 'mj-divider'].includes(tag) ? ['width'] : []),
    ...(tag === 'mj-spacer' ? ['height'] : []),
    ...(['mj-text', 'mj-button', 'mj-image', 'mj-divider'].includes(tag) ? ['align'] : []),
  ]
}
