/**
 * The space between stacked modules. A module rebuilt from a band of a Figma email carries that email's whitespace on both of its edges: the
 * frame's gap is read as the module's own top and bottom padding, so two of them stacked show both (the header's 48px
 * under its nav plus the copy block's 64px above its eyebrow: 112px; 64 + 64 = 128px above "The Details").
 *
 * The rule: an open edge (no colour, picture or border of the module's own there) holds at most HALF_GAP, and it is held
 * on the module's outer row, so two stacked modules are at most 2 × HALF_GAP apart (40px); a phone shows PHONE_SHARE of it
 * (the outer row's figma-mobile-gap class, figmaResponsive.js; 1 since the measurement in spacingRule.js: real emails keep
 * the gap on phones). Smaller edges are left as drawn (an image
 * grid's 8px). A module's own band of colour keeps its padding: that is inside its design, not between modules.
 *
 * Works on a template's own text (an MJML module, or a saved component's template with its {{fields}}), changing only
 * padding attributes and the outer row's class, so everything else in it stays byte for byte.
 */
import { MODULE_EDGE, PHONE_SHARE as PHONE_GAP_SHARE } from './spacingRule.js'
// The numbers come from real emails (spacingRule.js): 20px an open edge, and a phone keeps the same gap as a desktop.
export const HALF_GAP = MODULE_EDGE, PHONE_SHARE = PHONE_GAP_SHARE
export const GAP_CLASS = 'figma-mobile-gap'

// ── A template's tags, as a tree, editable in place ────────────────────────
const TAG = /<(\/?)(mj-[a-z-]+)\b((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g
const LEAVES = new Set(['mj-image', 'mj-divider', 'mj-spacer'])
const ATTR = /([\w:-]+)\s*=\s*"([^"]*)"/g

/** The template's mj- tags as a tree: { root, nodes }; each node's index is its place among the opening tags. */
export function tagTree(template) {
  const root = { tagName: '#root', children: [] }, stack = [root], nodes = []
  for (const m of String(template).matchAll(TAG)) {
    const [text, close, tagName, attrs, self] = m
    if (close) {
      for (let i = stack.length - 1; i > 0; i--) if (stack[i].tagName === tagName) { stack.length = i; break }
      continue
    }
    const attributes = Object.fromEntries([...attrs.matchAll(ATTR)].map(a => [a[1], a[2]]))
    const node = { tagName, at: m.index, text, attrs, self, attributes, children: [], index: nodes.length, edits: null }
    stack.at(-1).children.push(node); nodes.push(node)
    if (!self && !LEAVES.has(tagName)) stack.push(node)
  }
  return { root, nodes }
}
const set = (node, name, value) => { node.attributes[name] = value; (node.edits ||= {})[name] = value }
/** The template with every edited tag rewritten (attributes changed in place, new ones added before the tag closes). */
export function rewrite(template, nodes) {
  let out = String(template)
  for (const node of [...nodes].filter(n => n.edits).sort((a, b) => b.at - a.at)) {
    let attrs = node.attrs
    for (const [name, value] of Object.entries(node.edits)) {
      const has = new RegExp(`(\\s${name}\\s*=\\s*)"[^"]*"`)
      attrs = has.test(attrs) ? attrs.replace(has, `$1"${value}"`) : `${attrs.replace(/\s*$/, '')} ${name}="${value}"`
    }
    const text = `<${node.tagName}${attrs}${node.self}>`
    out = out.slice(0, node.at) + text + out.slice(node.at + node.text.length)
  }
  return out
}

// ── Edges ───────────────────────────────────────────────────────────────────
const px = value => /^\d+(?:\.\d+)?(?:px)?$/.test(String(value ?? '').trim()) ? Number.parseFloat(value) : null
const FALLBACK = { 'mj-wrapper': '20px 0px', 'mj-section': '20px 0px', 'mj-text': '10px 25px', 'mj-image': '10px 25px', 'mj-button': '10px 25px', 'mj-divider': '10px 25px' }
/** A node's own padding on one edge (null when it isn't a plain number, as {{section_spacing}}px isn't). */
function side(node, edge, values = {}) {
  const a = node.attributes
  const read = v => { const field = /^\{\{\s*([\w.]+)\s*\}\}px$/.exec(String(v ?? '').trim()); return field ? (Number.isFinite(Number(values[field[1]])) ? Number(values[field[1]]) : null) : px(v) }
  if (a[`padding-${edge}`] !== undefined) return read(a[`padding-${edge}`])
  const all = String(a.padding ?? FALLBACK[node.tagName] ?? '0px').trim().split(/\s+/).map(read)
  if (all.some(v => v === null) || all.length > 4) return null
  return edge === 'top' ? all[0] : all[2] ?? all[0]
}
const paint = node => node.attributes['background-color'] || node.attributes['container-background-color'] || node.attributes['inner-background-color'] || ''
const bordered = node => Object.entries(node.attributes).some(([k, v]) => /^(?:inner-)?border(?:-(?:top|right|bottom|left))?$/.test(k) && !/^(?:0(?:px)?(?:\s|$)|none$)/.test(String(v)))
const pictured = node => !!node.attributes['background-url']
const across = node => ['mj-section', 'mj-group'].includes(node.tagName)
const next = (node, edge) => across(node) ? node.children : [edge === 'top' ? node.children[0] : node.children.at(-1)].filter(Boolean)
// A spacer at an edge is that much more space there.
const own = (node, edge, values) => node.tagName === 'mj-spacer' ? (px(node.attributes.height) ?? 20) + (side(node, edge, values) ?? 0) : side(node, edge, values)

/** The space at a module's edge before anything shows: its padding and its first (or last) blocks', stopping at a band of another colour, a border or a picture. Null when a value isn't a number. */
export function edgeSpace(node, edge, { backdrop = paint(node), root = true, values = {} } = {}) {
  if (!root && ((paint(node) && paint(node) !== backdrop) || bordered(node) || pictured(node))) return 0
  const mine = own(node, edge, values)
  if (mine === null) return null
  if (['mj-text', 'mj-image', 'mj-button', 'mj-divider', 'mj-social', 'mj-navbar', 'mj-table', 'mj-raw', 'mj-hero', 'mj-carousel', 'mj-accordion'].includes(node.tagName)) return mine
  const inner = next(node, edge).map(c => edgeSpace(c, edge, { backdrop: paint(node) || backdrop, root: false, values }))
  if (inner.some(v => v === null)) return null
  return mine + (inner.length ? Math.min(...inner) : 0)
}
/** Take `amount` of the space at an edge out of the module (its own padding first, then its first blocks'). → what was taken; touched: the nodes changed. */
function trimEdge(node, edge, amount, { backdrop, root = true, values, touched }) {
  if (amount <= 0 || (!root && ((paint(node) && paint(node) !== backdrop) || bordered(node) || pictured(node)))) return 0
  let taken = 0
  if (node.tagName === 'mj-spacer') {
    const height = px(node.attributes.height) ?? 20, cut = Math.min(height, amount)
    if (cut) { set(node, 'height', `${height - cut}px`); touched.add(node) }
    taken = cut
  } else {
    const mine = side(node, edge, values) ?? 0, cut = Math.min(mine, amount)
    if (cut) { set(node, `padding-${edge}`, `${mine - cut}px`); touched.add(node) }
    taken = cut
  }
  const rest = amount - taken
  if (rest <= 0 || LEAVES.has(node.tagName) || ['mj-text', 'mj-button'].includes(node.tagName)) return taken
  const kids = next(node, edge)
  if (!kids.length) return taken
  return taken + Math.min(...kids.map(c => trimEdge(c, edge, rest, { backdrop: paint(node) || backdrop, root: false, values, touched })))
}

/**
 * A module's open edges brought to at most HALF_GAP, held on its outer row (with GAP_CLASS, for phones).
 * template: an MJML module (its outer mj-wrapper or mj-section first) or a saved component's template; responsive: its
 * phone rules (attachFigmaResponsive's), whose top and bottom paddings on the edges taken in are dropped; values: field
 * values for a padding written {{key}}px (a saved component's section_spacing).
 * → { template, responsive, changed, edges: { top: [was, now], bottom: [was, now] }, field }: field, when the outer
 * row's bottom is a field, { key, value } to set as its default instead.
 */
export function stackEdges(template, { responsive = null, values = {} } = {}) {
  const { root, nodes } = tagTree(template)
  const top = root.children[0]
  const unchanged = { template, responsive, changed: false, edges: {} }
  if (!top || !['mj-wrapper', 'mj-section'].includes(top.tagName) || root.children.length !== 1) return unchanged
  if (paint(top) || bordered(top) || pictured(top)) return unchanged
  const touched = new Set(), edges = {}
  let field = null
  for (const edge of ['top', 'bottom']) {
    const space = edgeSpace(top, edge, { values })
    if (space === null || space <= HALF_GAP) continue
    const fieldKey = /^\{\{\s*([\w.]+)\s*\}\}px$/.exec(String(top.attributes[`padding-${edge}`] ?? '').trim())?.[1]
    // The outer row's own padding is set below, not trimmed: the rest of the edge comes out of its blocks.
    const outer = side(top, edge, values) ?? 0
    const taken = top.children.length ? Math.min(...next(top, edge).map(c => trimEdge(c, edge, space - outer, { backdrop: paint(top), root: false, values, touched }))) : 0
    const left = space - outer - taken
    const now = Math.max(0, HALF_GAP - left)
    if (fieldKey) field = { key: fieldKey, value: now }
    else set(top, `padding-${edge}`, `${now}px`)
    touched.add(top)
    edges[edge] = [space, now + left]
  }
  if (!touched.size) return unchanged
  const classes = String(top.attributes['css-class'] || '').split(/\s+/).filter(Boolean)
  if (!classes.includes(GAP_CLASS)) set(top, 'css-class', [...classes, GAP_CLASS].join(' '))
  // A phone padding a node had on an edge that's now held by the outer row would put the gap back on phones.
  const dropped = new Set([...touched].map(n => n.index))
  const keep = Array.isArray(responsive) ? responsive.map(r => {
    if (!dropped.has(r.index) || !r.values) return r
    const values = { ...r.values }
    if (edges.top) delete values['padding-top']
    if (edges.bottom) delete values['padding-bottom']
    return { ...r, values }
  }) : responsive
  return { template: rewrite(template, nodes), responsive: keep, changed: true, edges, ...(field ? { field } : {}) }
}

/** The same rule on an MJML document (<mjml>…<mj-body>module</mj-body></mjml>), as a rebuild hands its sources over. */
export function stackSourceEdges(mjml, responsive) {
  const m = /^([\s\S]*?<mj-body\b[^>]*>)([\s\S]*)(<\/mj-body>[\s\S]*)$/.exec(String(mjml))
  if (!m) return { mjml, responsive, changed: false }
  const out = stackEdges(m[2].trim(), { responsive })
  if (!out.changed) return { mjml, responsive, changed: false }
  // The converter writes a module's classes from its phone rules (attachFigmaResponsive): the outer row's gap is one.
  const rules = Array.isArray(out.responsive) ? out.responsive : []
  const outer = tagTree(out.template).nodes[0]
  const withGap = rules.some(r => r.index === 0) ? rules.map(r => r.index === 0 ? { ...r, phoneGap: true } : r) : [{ index: 0, tag: outer.tagName, values: {}, phoneGap: true }, ...rules]
  return { mjml: `${m[1]}${out.template}${m[3]}`, responsive: withGap, changed: true, edges: out.edges }
}
