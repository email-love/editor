/**
 * EDS template engine — a small, dependency-free subset of Handlebars.
 *
 * Why a subset and not full Liquid/Handlebars:
 *   - Component templates may be written by AI or imported from customer files,
 *     so the language is deliberately logic-light: no arbitrary code, no
 *     filters that reach outside the block, no includes.
 *   - Field values are never re-parsed, so ESP merge tags typed into a field
 *     (e.g. "{{unsubscribe_link}}", "*|FNAME|*") pass through untouched.
 *   - The syntax is a strict subset of Handlebars, so we can swap in the real
 *     `handlebars` package later without rewriting any component.
 *
 * Supported:
 *   {{path}}                 HTML-escaped output (paths: a.b.c, this, @index, ../a)
 *   {{{path}}}               raw output (only allowed for rich_text fields — see lint)
 *   {{lookup obj key}}       inline helper: obj[key]
 *   {{#if x}}…{{else}}…{{/if}}       truthy test (empty arrays are falsy)
 *   {{#unless x}}…{{/unless}}
 *   {{#each list}}…{{else}}…{{/each}}  iterate; `this`, @index, @first, @last
 *   {{#eq a "b"}}…{{else}}…{{/eq}}     string equality
 *   {{#chunks list n}}…{{/chunks}}     iterate the list in rows of n (`this` = the row)
 *   {{! comment }}
 */
import { guardTagQuotes } from './edsLinkTags.mjs'
import { passedThroughSpans } from './textScan.js'

export class TemplateError extends Error {
  constructor(message, line) {
    super(line ? `${message} (line ${line})` : message)
    this.line = line
  }
}

const TAG = /\{\{\{\s*([\s\S]+?)\s*\}\}\}|\{\{\s*([\s\S]+?)\s*\}\}/g
const BLOCK_HELPERS = new Set(['if', 'unless', 'each', 'eq', 'chunks'])
const INLINE_HELPERS = new Set(['lookup'])

const lineOf = (src, index) => src.slice(0, index).split('\n').length

function parseArgs(str) {
  const out = []
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g
  let m
  while ((m = re.exec(str))) {
    if (m[1] !== undefined || m[2] !== undefined) out.push({ kind: 'string', value: m[1] ?? m[2] })
    else if (/^-?\d+(\.\d+)?$/.test(m[3])) out.push({ kind: 'number', value: Number(m[3]) })
    else if (m[3] === 'true' || m[3] === 'false') out.push({ kind: 'bool', value: m[3] === 'true' })
    else out.push({ kind: 'path', value: m[3] })
  }
  return out
}

export function compile(source) {
  const root = { type: 'root', children: [] }
  const stack = [root]
  const cur = () => stack[stack.length - 1]
  const push = (node) => {
    const parent = cur()
    ;(parent.inElse ? parent.elseChildren : parent.children).push(node)
  }
  let last = 0
  let m
  // Where the template's own text leaves off: inside a tag, and in which quote. A value output inside a quoted
  // attribute escapes that quote even within a merge tag, so it can't end the attribute (review v2 #81).
  const context = { inTag: false, quote: null }
  const track = (text) => {
    for (let i = 0; i < text.length; i++) {
      const c = text[i]
      if (!context.inTag) { if (c === '<' && /[A-Za-z]/.test(text[i + 1] || '')) context.inTag = true }
      else if (context.quote) { if (c === context.quote) context.quote = null }
      else if (c === '"' || c === "'") context.quote = c
      else if (c === '>') context.inTag = false
    }
  }
  TAG.lastIndex = 0
  while ((m = TAG.exec(source))) {
    if (m.index > last) { push({ type: 'text', value: source.slice(last, m.index) }); track(source.slice(last, m.index)) }
    last = TAG.lastIndex
    const line = lineOf(source, m.index)

    if (m[1] !== undefined) {
      push({ type: 'var', args: parseArgs(m[1]), raw: true, line })
      continue
    }
    const inner = m[2]
    if (inner.startsWith('!')) continue
    if (inner.startsWith('#')) {
      const [name, ...args] = parseArgs(inner.slice(1))
      if (!name || !BLOCK_HELPERS.has(name.value)) {
        throw new TemplateError(`Unknown block helper "${name?.value}"`, line)
      }
      const node = { type: 'block', name: name.value, args, children: [], elseChildren: [], inElse: false, line }
      push(node)
      stack.push(node)
      continue
    }
    if (inner.startsWith('/')) {
      const name = inner.slice(1).trim()
      const node = stack.pop()
      if (!node || node.type !== 'block' || node.name !== name) {
        throw new TemplateError(`Unexpected {{/${name}}}`, line)
      }
      delete node.inElse
      continue
    }
    if (inner === 'else') {
      const node = cur()
      if (node.type !== 'block') throw new TemplateError('{{else}} outside a block', line)
      node.inElse = true
      continue
    }
    const args = parseArgs(inner)
    if (args.length > 1 && !INLINE_HELPERS.has(args[0].value)) {
      throw new TemplateError(`Unknown helper "${args[0].value}"`, line)
    }
    push({ type: 'var', args, raw: false, line, ...(context.inTag && context.quote ? { quote: context.quote } : {}) })
  }
  if (last < source.length) push({ type: 'text', value: source.slice(last) })
  if (stack.length > 1) throw new TemplateError(`Unclosed {{#${cur().name}}}`, cur().line)
  return root
}

// ESP merge tags pass through verbatim so `{{ item.Name | default:'' }}` reaches
// the ESP intact. A segment only counts as a merge tag if it holds no < or >,
// so a tag can't be used to smuggle markup. The spans are exactly those of
// /(\{\{[^<>]*?\}\}|\{%[^<>]*?%\}|\*\|[^<>]*?\|\*|%%[^<>%]*?%%)/g, found in linear time (textScan.js
// passedThroughSpans): that lazy pattern rescanned to the end from every unclosed '{{', so a value of '{{'
// repeated held the event loop for seconds in every render and import (review v2 #7's class).

function escapePlain(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export function escapeHtml(value) {
  const text = String(value ?? '')
  let out = '', last = 0
  for (const [start, end] of passedThroughSpans(text)) { out += escapePlain(text.slice(last, start)) + text.slice(start, end); last = end }
  return out + escapePlain(text.slice(last))
}

/** escapeHtml for a value inside an attribute quoted with `quote`: that quote is escaped in merge tags too,
 * so `{{x" style="…"}}` stays inside the attribute. The ESP export steps give real tags their quotes back. */
export function escapeAttribute(value, quote = '"') {
  return escapeHtml(value).replaceAll(quote, quote === '"' ? '&quot;' : '&#39;')
}

const truthy = (v) => (Array.isArray(v) ? v.length > 0 : Boolean(v))

/**
 * Render a compiled template.
 * @param {object} ast        from compile()
 * @param {object[]} scopes   outermost first; lookups search innermost → outermost
 * @param {object} [opts]     { onMissing(path, line), onRaw(path, line) }
 */
export function render(ast, scopes, opts = {}) {
  return guardTagQuotes(renderNodes(ast.children, scopes, {}, opts))
}

function resolve(path, scopes, data, opts, line) {
  if (path.startsWith('@')) return data[path.slice(1)]
  let s = scopes
  while (path.startsWith('../')) {
    s = s.slice(0, -1)
    path = path.slice(3)
  }
  if (path === 'this') return s[s.length - 1]
  if (path.startsWith('this.')) return walk(s[s.length - 1], path.slice(5).split('.'))
  const segs = path.split('.')
  for (let i = s.length - 1; i >= 0; i--) {
    const scope = s[i]
    if (scope && typeof scope === 'object' && segs[0] in scope) return walk(scope, segs)
  }
  opts.onMissing?.(path, line)
  return undefined
}

function walk(obj, segs) {
  let v = obj
  for (const seg of segs) {
    if (v == null) return undefined
    v = v[seg]
  }
  return v
}

function argValue(arg, scopes, data, opts, line) {
  return arg.kind === 'path' ? resolve(arg.value, scopes, data, opts, line) : arg.value
}

function renderNodes(nodes, scopes, data, opts) {
  let out = ''
  for (const node of nodes) {
    if (node.type === 'text') {
      out += node.value
    } else if (node.type === 'var') {
      let value
      if (node.args.length > 1) {
        // inline helper: lookup obj key
        const obj = argValue(node.args[1], scopes, data, opts, node.line)
        const key = argValue(node.args[2], scopes, data, opts, node.line)
        value = obj == null ? undefined : obj[key]
      } else {
        value = argValue(node.args[0], scopes, data, opts, node.line)
      }
      if (node.raw) {
        opts.onRaw?.(node.args[0].value, node.line)
        out += value == null ? '' : String(value)
      } else {
        out += node.quote ? escapeAttribute(value, node.quote) : escapeHtml(value)
      }
    } else {
      out += renderBlock(node, scopes, data, opts)
    }
  }
  return out
}

function renderBlock(node, scopes, data, opts) {
  const a = node.args.map((arg) => argValue(arg, scopes, data, opts, node.line))
  const yes = () => renderNodes(node.children, scopes, data, opts)
  const no = () => renderNodes(node.elseChildren, scopes, data, opts)
  switch (node.name) {
    case 'if':
      return truthy(a[0]) ? yes() : no()
    case 'unless':
      return truthy(a[0]) ? no() : yes()
    case 'eq':
      return String(a[0]) === String(a[1]) ? yes() : no()
    case 'each': {
      const list = Array.isArray(a[0]) ? a[0] : []
      if (!list.length) return no()
      return list
        .map((item, i) =>
          renderNodes(node.children, [...scopes, item], { index: i, first: i === 0, last: i === list.length - 1 }, opts)
        )
        .join('')
    }
    case 'chunks': {
      const list = Array.isArray(a[0]) ? a[0] : []
      const size = Math.max(1, parseInt(a[1], 10) || 1)
      const rows = []
      for (let i = 0; i < list.length; i += size) rows.push(list.slice(i, i + size))
      return rows
        .map((row, i) =>
          renderNodes(node.children, [...scopes, row], { index: i, first: i === 0, last: i === rows.length - 1 }, opts)
        )
        .join('')
    }
    default:
      throw new TemplateError(`Unknown block helper "${node.name}"`, node.line)
  }
}
