/**
 * ESP template logic inside a component (shared/edsTemplateLogic.mjs says what counts): where it sits in the
 * component's MJML, and what a preview shows of it.
 *
 * The Figma plugin's rule for a Code Block, kept here: the code is an mj-raw, its opening and closing tags are siblings
 * at the same level (between sections in a wrapper, or between columns in a section), and an export writes it exactly
 * as it was typed.
 *
 *   logicAsCode(component)        a component whose text is only control logic ("{{#if vip}}", "{% else %}",
 *                                 "%%[ ENDIF ]%%"), with that text as a code field in an mj-raw at the level of the
 *                                 section or column that held it. → { component, changed: [{ key, was, label }] }
 *   raiseLogic(template, keys)    the mj-raws of those code fields raised out of a section, group or column that holds
 *                                 nothing else, so a pair ends up side by side
 *   resolveLogic(mjml, options)   one block's MJML as a preview shows it: no code, and where a condition splits the
 *                                 block into branches, the branch for everyone else (the plain else). Loops show once.
 *   settleLogic(component)        raiseLogic for a converted component, for a caller that attaches phone rules first
 *   componentLogic(component, values) the code a component holds and what it makes (shared/edsTemplateLogic.mjs)
 *   logicProblems(component)      what the quality gate reports: control logic left in words people read, or a
 *                                 condition that opens without closing in the same component
 */
import { parseDocument, DomUtils } from 'htmlparser2'
import { branchHasLoop, hasLogic, logicFieldLabel, logicGroups, logicOnly, scanLogic, shownBranch } from './edsTemplateLogic.mjs'
export { componentLogic } from './edsTemplateLogic.mjs'

export const LOGIC_HINT = 'ESP code, sent exactly as written. Previews leave it out.'

const plainText = html => DomUtils.textContent(parseDocument(String(html ?? ''))).trim()
const escapeRe = text => String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// ── Reading a template's MJML tags without changing a byte of it ─────────────
// Only mj-* tags are read: what's inside an mj-text is HTML, and Builder's own {{#if}} helpers aren't tags.
const TAG = /<(\/?)(mj-[\w-]+)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>/g
function elements(mjml) {
  const root = { tag: null, children: [], start: 0, end: mjml.length, openEnd: 0, closeStart: mjml.length }
  let current = root
  for (const m of mjml.matchAll(TAG)) {
    const [whole, closing, tag, , selfClosing] = m
    if (closing) {
      if (current.tag !== tag) return null // not the shape we know how to move code in: leave it alone
      current.closeStart = m.index
      current.end = m.index + whole.length
      current = current.parent
    } else {
      const node = { tag, start: m.index, openEnd: m.index + whole.length, closeStart: m.index + whole.length, end: m.index + whole.length, children: [], parent: current }
      current.children.push(node)
      if (!selfClosing) current = node
    }
  }
  return current === root ? root : null
}
const walk = (node, visit) => { for (const child of node.children) { visit(child); walk(child, visit) } }

const rawOf = key => `<mj-raw>{{{${key}}}}</mj-raw>`
const isLogicRaw = (mjml, node, keys) => node.tag === 'mj-raw' && keys.some(key => mjml.slice(node.openEnd, node.closeStart).trim() === `{{{${key}}}}`)

/** The code fields' mj-raws raised out of every column, group and section that holds nothing but them. */
export function raiseLogic(template, keys) {
  let mjml = String(template ?? '')
  // One section, group or column a pass, until there's none left: a component has a few dozen elements at most.
  for (let pass = 0; pass < 400; pass++) {
    const tree = elements(mjml)
    if (!tree) return mjml
    const top = tree.children[0]
    let moved = null
    walk(tree, node => {
      if (moved || node === top || !['mj-column', 'mj-group', 'mj-section'].includes(node.tag) || !node.children.length) return
      if (!node.children.every(child => isLogicRaw(mjml, child, keys))) return
      let rest = mjml.slice(node.openEnd, node.closeStart)
      for (const child of [...node.children].reverse()) rest = rest.slice(0, child.start - node.openEnd) + rest.slice(child.end - node.openEnd)
      if (rest.trim()) return
      moved = { node, code: node.children.map(child => mjml.slice(child.start, child.end)).join('\n') }
    })
    if (!moved) return mjml
    const indent = /(?:^|\n)([ \t]*)$/.exec(mjml.slice(0, moved.node.start))?.[1] ?? ''
    mjml = mjml.slice(0, moved.node.start) + moved.code.split('\n').join(`\n${indent}`) + mjml.slice(moved.node.end)
  }
  return mjml
}

/**
 * A component with its control-logic text as code. A text field counts when its default is only control logic and
 * the template prints it as the whole of one mj-text; so does a code field printed that way (the converter's). Field
 * keys stay as they are, so an email's own value for the field carries over untouched.
 */
export function logicAsCode(component) {
  const fields = component.fields || []
  let template = String(component.template ?? '')
  const changed = [], keys = []
  const next = fields.map(field => {
    const wholeText = new RegExp(`<mj-text\\b(?:"[^"]*"|'[^']*'|[^>"'])*>\\s*\\{\\{\\{?\\s*${escapeRe(field.key)}\\s*\\}?\\}\\}\\s*</mj-text>`, 'g')
    const uses = template.match(new RegExp(`\\{\\{\\{?\\s*${escapeRe(field.key)}\\s*\\}?\\}\\}`, 'g'))?.length || 0
    const isText = field.type === 'text' || field.type === 'rich_text'
    if (!isText && field.type !== 'code') return field
    if (typeof field.default !== 'string') return field
    const code = isText ? (field.type === 'rich_text' ? plainText(field.default) : field.default.trim()) : field.default.trim()
    if (!logicOnly(code)) return field
    if (template.match(wholeText)?.length === 1 && uses === 1) template = template.replace(wholeText, rawOf(field.key))
    else if (isText) return field // part of a longer text, or printed twice: it stays a text, and the gate reports it
    if (!template.includes(rawOf(field.key))) return field
    keys.push(field.key)
    if (!isText) return field
    const label = logicFieldLabel(code)
    changed.push({ key: field.key, was: field.type, label })
    const { max_length: _max, required: _required, ...rest } = field
    return { ...rest, type: 'code', label, hint: LOGIC_HINT, default: code }
  })
  if (!keys.length) return { component, changed }
  template = raiseLogic(template, keys)
  return { component: template === component.template && !changed.length ? component : { ...component, fields: next, template }, changed }
}

// ── What a preview shows ─────────────────────────────────────────────────────
/** Every mj-raw in the MJML whose whole content is control logic: { start, end, code }. Linear. */
function logicRaws(mjml) {
  const found = []
  let at = mjml.indexOf('<mj-raw')
  while (at !== -1) {
    const openEnd = mjml.indexOf('>', at)
    const close = openEnd === -1 ? -1 : mjml.indexOf('</mj-raw>', openEnd)
    if (close === -1) break
    const code = mjml.slice(openEnd + 1, close)
    if (logicOnly(code)) found.push({ start: at, end: close + 9, code })
    at = mjml.indexOf('<mj-raw', close + 9)
  }
  return found
}

/** Whether a piece of MJML can be taken out whole: every mj-* tag it opens, it closes. */
function balanced(piece) {
  let depth = 0
  for (const m of piece.matchAll(TAG)) {
    if (m[1]) { if (--depth < 0) return false } else if (!m[4]) depth++
  }
  return depth === 0
}

/**
 * One block's MJML with its control logic worked out for a preview: the code itself is gone, and each condition shows
 * one branch. branch(group, index) may pick another (0 is the first); otherwise it's the one for everyone else. A
 * condition whose branches aren't whole elements (its tags sit at different levels) shows all of its content.
 */
export function resolveLogic(mjml, { branch = null } = {}) {
  const text = String(mjml ?? '')
  if (!text.includes('<mj-raw')) return text
  const raws = logicRaws(text)
  if (!raws.length) return text
  const { groups } = logicGroups(raws.map(raw => raw.code))
  const cut = raws.map(raw => [raw.start, raw.end])
  groups.forEach((group, index) => {
    const edges = [...group.marks, group.close]
    // Between one tag's mj-raw and the next: nothing when both are in the same mj-raw.
    const span = i => [raws[edges[i].at].end, Math.max(raws[edges[i].at].end, raws[edges[i + 1].at].start)]
    const pieces = group.marks.map((_, i) => text.slice(...span(i)))
    if (!pieces.every(balanced)) return
    const empty = i => !pieces[i].replace(/<mj-raw\b[^>]*>[\s\S]*?<\/mj-raw>/g, '').trim()
    const asked = typeof branch === 'function' ? branch(group, index) : null
    const shown = Number.isInteger(asked) && asked >= 0 && asked < pieces.length ? asked : shownBranch(group, { empty, loops: i => branchHasLoop(group, groups, i) })
    pieces.forEach((_, i) => { if (i !== shown) cut.push(span(i)) })
  })
  cut.sort((a, b) => a[0] - b[0])
  let out = '', last = 0
  for (const [start, end] of cut) {
    if (end <= last) continue
    out += text.slice(last, Math.max(last, start))
    last = end
  }
  return (out + text.slice(last)).replace(/\n[ \t]*(?=\n)/g, '')
}

// ── What the quality gate reports ────────────────────────────────────────────
/**
 * What's wrong with a component's logic, for the quality gate. copy: the words people read in it (its rendered text
 * and button labels). → [{ kind: 'in_copy' | 'unpaired', detail }], never quoting the source's words.
 */
export function logicProblems(component, copy = []) {
  const out = []
  const inCopy = copy.filter(text => hasLogic(text))
  if (inCopy.length) {
    const families = [...new Set(inCopy.flatMap(text => scanLogic(text).map(token => token.family)))].join(', ')
    out.push({ kind: 'in_copy', detail: `${inCopy.length === 1 ? 'A text shows' : `${inCopy.length} texts show`} template logic (${families}) as words: it belongs in a code block.` })
  }
  const codes = (component?.fields || []).filter(field => field.type === 'code' && typeof field.default === 'string' && logicOnly(field.default))
  if (codes.length) {
    const template = String(component.template ?? '')
    const ordered = codes.map(field => ({ field, at: template.indexOf(`{{{${field.key}}}}`) })).filter(one => one.at !== -1).sort((a, b) => a.at - b.at)
    const { unpaired } = logicGroups(ordered.map(one => one.field.default))
    if (unpaired.length) out.push({ kind: 'unpaired', detail: `Template logic that ${unpaired.length === 1 ? 'opens or closes' : 'opens or closes in ' + unpaired.length + ' places'} without its other half in this component: every preview shows all of its content.` })
    else {
      const tree = elements(template)
      const parentOf = new Map()
      if (tree) walk(tree, node => { const hit = ordered.find(one => node.tag === 'mj-raw' && template.slice(node.openEnd, node.closeStart).trim() === `{{{${one.field.key}}}}`); if (hit) parentOf.set(hit.field.key, node.parent) })
      const { groups } = logicGroups(ordered.map(one => one.field.default))
      const apart = groups.filter(group => new Set([...group.marks, group.close].map(mark => parentOf.get(ordered[mark.at].field.key))).size > 1)
      if (apart.length) out.push({ kind: 'unpaired', detail: 'Template logic whose opening and closing tags aren’t side by side at the same level: every preview shows all of its content.' })
    }
  }
  return out
}

/** A converted component's code raised to where it belongs, once its phone rules are on (they go by each tag's position). */
export function settleLogic(component) {
  const keys = (component?.fields || []).filter(field => field.type === 'code' && typeof field.default === 'string' && logicOnly(field.default)).map(field => field.key)
  if (!keys.length) return component
  const template = raiseLogic(component.template, keys)
  return template === component.template ? component : { ...component, template }
}
