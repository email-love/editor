/**
 * ESP template control logic found in an email's words: code that decides or repeats what's shown and prints nothing
 * itself. A text that is only this is ESP code, not copy (the Figma plugin's Code Block, an mj-raw): it leaves in the
 * export exactly as written, and no preview shows it as words.
 *
 *   Handlebars (Iterable, SendGrid, Airship)   {{#helper …}}  {{else}}  {{else if …}}  {{^}}  {{/helper}}  {{! note }}
 *   Liquid, Django, Jinja (Braze, Customer.io, Klaviyo, Shopify, HubSpot, MoEngage)
 *                                              {% if %} {% elsif %} {% elif %} {% else %} {% endif %} {% for %} {% endfor %}
 *                                              {% unless %} {% case %} {% when %} {% assign %} {% set %} {% capture %} {# note #}
 *   AMPscript (Salesforce Marketing Cloud)     %%[ IF … THEN ]%%  %%[ ELSEIF … THEN ]%%  %%[ ELSE ]%%  %%[ ENDIF ]%%  %%[ SET … ]%%
 *
 * A tag that prints a value is copy and stays where it is: {{first_name}}, {{@First name@}}, {% unsubscribe_url %},
 * %%=v(@name)=%%, %%FirstName%%.
 *
 *   scanLogic(text)      → [{ start, end, text, role: 'open' | 'branch' | 'close' | 'standalone', family, name, otherwise }]
 *   logicOnly(text)      → those pieces when the whole text is control logic (white space apart), else null
 *   hasLogic(text)       → whether any of it is control logic
 *   logicGroups(codes)   → the conditions and loops a run of code pieces makes, each with its branches
 *   describeLogic(codes, { platform }) → { label: 'Changes by locale · Iterable', branches: [{ label, shown }] } or null
 *   componentLogic(component, values)  → that for a component's code fields, with an email's own values, or null
 *
 * Every scan is linear: each delimiter is looked up from where the last one ended, and a piece is at most MAX long.
 */

const MAX = 2000
const LIQUID_OPEN = new Set(['if', 'unless', 'for', 'case', 'capture', 'comment', 'raw', 'tablerow', 'with', 'ifequal', 'ifnotequal', 'ifchanged', 'spaceless', 'verbatim', 'autoescape', 'filter', 'macro', 'call'])
const LIQUID_BRANCH = new Set(['else', 'elsif', 'elif', 'elseif', 'when', 'empty'])
const LIQUID_STANDALONE = new Set(['assign', 'set', 'break', 'continue', 'liquid'])
const LOOPS = new Set(['for', 'each', 'tablerow'])

const piece = (role, family, name, extra = {}) => ({ role, family, name, ...extra })

function handlebars(inner) {
  const code = inner.replace(/^~/, '').replace(/~$/, '').trim()
  if (code.startsWith('!')) return piece('standalone', 'handlebars', 'comment')
  const name = /^[#^/]\s*([\w.-]+)/.exec(code)?.[1] || ''
  if (code.startsWith('#') && name) return piece('open', 'handlebars', name)
  if (code.startsWith('/') && name) return piece('close', 'handlebars', name)
  if (code === '^' || /^else$/i.test(code)) return piece('branch', 'handlebars', 'else', { otherwise: true })
  if (/^else\s/i.test(code)) return piece('branch', 'handlebars', 'else')
  if (code.startsWith('^') && name) return piece('open', 'handlebars', name)
  return null
}

function liquid(inner) {
  const code = inner.replace(/^-/, '').replace(/-$/, '').trim()
  const name = (/^([a-z_]\w*)/i.exec(code)?.[1] || '').toLowerCase()
  if (LIQUID_BRANCH.has(name)) return piece('branch', 'liquid', name, name === 'else' && code.length === 4 ? { otherwise: true } : {})
  if (name.length > 3 && name.startsWith('end')) return piece('close', 'liquid', name.slice(3))
  if (LIQUID_OPEN.has(name)) return piece('open', 'liquid', name)
  if (LIQUID_STANDALONE.has(name)) return piece('standalone', 'liquid', name)
  return null
}

function ampscript(inner) {
  const code = inner.trim()
  if (/^ENDIF$/i.test(code)) return piece('close', 'ampscript', 'if')
  if (/^NEXT(?:\s+@\w+)?$/i.test(code)) return piece('close', 'ampscript', 'for')
  if (/^ELSE$/i.test(code)) return piece('branch', 'ampscript', 'if', { otherwise: true })
  if (/^ELSEIF\b/i.test(code) && /\bTHEN$/i.test(code)) return piece('branch', 'ampscript', 'if')
  if (/^IF\b/i.test(code) && /\bTHEN$/i.test(code)) return piece('open', 'ampscript', 'if')
  if (/^FOR\b/i.test(code) && /\bDO$/i.test(code)) return piece('open', 'ampscript', 'for')
  return piece('standalone', 'ampscript', 'code')
}

const KINDS = [
  { open: '{{', close: '}}', read: handlebars },
  { open: '{%', close: '%}', read: liquid },
  { open: '{#', close: '#}', read: () => piece('standalone', 'liquid', 'comment') },
  { open: '%%[', close: ']%%', read: ampscript },
]

/** The control logic in a run of text, in order. Tags that print a value aren't in it. */
export function scanLogic(text) {
  const source = String(text ?? '')
  const found = []
  const next = KINDS.map(kind => source.indexOf(kind.open))
  let at = 0
  for (;;) {
    let first = -1
    for (let i = 0; i < KINDS.length; i++) {
      if (next[i] !== -1 && next[i] < at) next[i] = source.indexOf(KINDS[i].open, at)
      if (next[i] !== -1 && (first === -1 || next[i] < next[first])) first = i
    }
    if (first === -1) return found
    const kind = KINDS[first], start = next[first]
    // {{{raw}}} prints a value; so does everything Handlebars doesn't mark with #, /, ^, ! or else.
    const triple = kind.open === '{{' && source[start + 2] === '{'
    const end = source.indexOf(kind.close, start + kind.open.length)
    if (end === -1) { next[first] = -1; continue }
    const stop = end + kind.close.length + (triple && source[end + 2] === '}' ? 1 : 0)
    const read = !triple && end - start <= MAX ? kind.read(source.slice(start + kind.open.length, end)) : null
    if (read) found.push({ start, end: stop, text: source.slice(start, stop), ...read })
    at = read || triple ? stop : start + kind.open.length
    next[first] = source.indexOf(kind.open, at)
  }
}

const BLANK = /^[\s ​-‍⁠﻿]*$/

/** The pieces of control logic when that is all the text holds, else null. */
export function logicOnly(text) {
  const source = String(text ?? '')
  if (source.length > MAX * 4) return null
  const found = scanLogic(source)
  if (!found.length) return null
  let last = 0
  for (const one of found) {
    if (!BLANK.test(source.slice(last, one.start))) return null
    last = one.end
  }
  return BLANK.test(source.slice(last)) ? found : null
}

export const hasLogic = text => scanLogic(text).length > 0

/**
 * The conditions and loops a run of code pieces makes. codes: each piece of code in the order it's written (a
 * component's code fields). → { groups: [{ kind: 'condition' | 'loop', family, name, open, marks: [{ at, token }],
 * close: { at, token }, depth }], unpaired: [{ at, token }] }, `at` being the index of the code a piece is in.
 */
export function logicGroups(codes) {
  const stack = [], groups = [], unpaired = []
  ;(codes || []).forEach((code, at) => {
    for (const token of scanLogic(code)) {
      if (token.role === 'open') stack.push({ kind: LOOPS.has(token.name.toLowerCase()) ? 'loop' : 'condition', family: token.family, name: token.name, marks: [{ at, token }], depth: stack.length })
      else if (token.role === 'branch') { if (stack.length) stack.at(-1).marks.push({ at, token }); else unpaired.push({ at, token }) }
      else if (token.role === 'close') {
        const group = stack.pop()
        if (group) { group.close = { at, token }; groups.push(group) } else unpaired.push({ at, token })
      }
    }
  })
  for (const group of stack) unpaired.push(group.marks[0])
  groups.sort((a, b) => a.marks[0].at - b.marks[0].at || a.depth - b.depth)
  return { groups, unpaired }
}

/** Whether a branch of a condition holds a loop: the branch for when there's something to list (a cart's items). */
export function branchHasLoop(group, groups, i) {
  const edges = [...group.marks, group.close]
  return groups.some(other => other !== group && other.kind === 'loop' && other.depth > group.depth && other.marks[0].at >= edges[i].at && other.close.at <= edges[i + 1].at
    && !(other.marks[0].at === edges[i + 1].at && other.marks[0].token.start > edges[i + 1].token.start) && !(other.close.at === edges[i].at && other.close.token.start < edges[i].token.start))
}

/**
 * Which branch of a group a preview shows: the one for everyone else (its plain else), since that's the audience with
 * no special match. A loop shows its rows once; a condition with no else, or an "unless", shows what it wraps; and a
 * condition whose else is only the empty case of a list ("if there are items, for each item … else your cart is empty")
 * shows the list. empty(i) says a branch has nothing in it, so a preview never shows a blank where there's something to
 * see; loops(i) says a branch holds a loop.
 */
export function shownBranch(group, { empty = () => false, loops = () => false } = {}) {
  const count = group.marks.length
  const first = () => { for (let i = 0; i < count; i++) if (!empty(i)) return i; return 0 }
  if (group.kind === 'loop' || group.name.toLowerCase() === 'unless') return first()
  for (let i = 0; i < count; i++) if (loops(i) && !empty(i)) return i
  for (let i = count - 1; i > 0; i--) if (group.marks[i].token.otherwise && !empty(i)) return i
  return first()
}

const words = name => String(name || '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_.-]+/g, ' ').trim().toLowerCase()

/** What a condition looks at, in words: "locale" from {{#ifMatchesRegexStr locale "…"}}, {% if customer.locale == "pl" %}, IF @locale == "pl" THEN. */
export function logicSubject(token) {
  if (!token || token.role !== 'open') return ''
  const inner = token.family === 'ampscript' ? token.text.slice(3, -3) : token.text.slice(2, -2)
  if (token.family === 'ampscript') return words(/AttributeValue\(\s*["']([^"']{1,60})["']/i.exec(inner)?.[1] || /@(\w{1,60})/.exec(inner)?.[1])
  const looked = /lookup\s*:\s*["']([^"']{1,60})["']|\[\s*["']([^"']{1,60})["']\s*\]/.exec(inner)
  if (looked) return words(looked[1] || looked[2])
  const rest = inner.replace(/^[\s~-]*[#^]?\s*[\w.-]+/, ' ').replace(/"[^"]*"|'[^']*'/g, ' ')
  const path = /[A-Za-z_$][\w${}.]*/.exec(rest.replace(/\b(?:and|or|not|in|contains|blank|empty|nil|null|true|false|limit|reversed)\b/gi, ' '))?.[0] || ''
  return words(path.replace(/[${}]/g, '').split('.').filter(Boolean).pop())
}

/** What a loop goes over, in words: "line items" from {% for item in event.extra.line_items %} and {{#each lineItems}}. */
function loopList(token) {
  const inner = token.text.slice(2, -2)
  const path = token.family === 'liquid' ? /\sin\s+([\w$.{}[\]'"]+)/.exec(inner)?.[1] : token.family === 'handlebars' ? /^[\s~]*#\s*[\w.-]+\s+([\w.@/]+)/.exec(inner)?.[1] : ''
  return words(String(path || '').replace(/[${}'"[\]]/g, ' ').trim().split(/[.\s]+/).filter(Boolean).pop())
}

const LANGUAGES = { handlebars: 'Handlebars', liquid: 'Liquid', ampscript: 'AMPscript' }
/** The platform or language to name: the email's own platform when it's set, Iterable for Iterable's helpers, else the language. */
export function logicLanguage(token, platform = '') {
  if (platform) return platform
  if (token.family === 'handlebars' && /^if[A-Z]/.test(token.name)) return 'Iterable'
  return LANGUAGES[token.family] || 'ESP code'
}

const short = code => { const text = String(code).replace(/\s+/g, ' ').trim(); return text.length > 80 ? `${text.slice(0, 77)}…` : text }

/**
 * The quiet line an editor shows on a component that changes by condition, and its branches. codes: its code pieces in
 * order. → { label: 'Changes by locale · Iterable', branches: [{ label, code, shown }], paired } or null with no logic.
 */
export function describeLogic(codes, { platform = '' } = {}) {
  const { groups, unpaired } = logicGroups(codes)
  const outer = groups.find(group => group.depth === 0)
  if (!outer) {
    const loose = unpaired[0]?.token
    return loose ? { label: `ESP code · ${logicLanguage(loose, platform)}`, branches: [], paired: false } : null
  }
  const open = outer.marks[0].token
  const subject = logicSubject(open)
  const language = logicLanguage(open, platform)
  if (outer.kind === 'loop') { const list = loopList(open); return { label: `Repeats${list ? ` over ${list}` : ''} · ${language}`, branches: [], paired: !unpaired.length } }
  const shown = shownBranch(outer, { loops: i => branchHasLoop(outer, groups, i) })
  const branches = outer.marks.map((mark, i) => ({ label: mark.token.otherwise ? 'Everyone else' : short(mark.token.text), code: mark.token.text, shown: i === shown }))
  return { label: `Changes by ${subject || 'condition'} · ${language}`, branches, paired: !unpaired.length }
}

/** A code field's name from what it holds: "Condition start", "Otherwise", "Condition end", "Loop start", "ESP code". */
export function logicFieldLabel(code) {
  const found = scanLogic(code)
  if (found.length !== 1) return 'ESP code'
  const [one] = found
  const loop = LOOPS.has(String(one.name).toLowerCase())
  if (one.role === 'open') return loop ? 'Loop start' : 'Condition start'
  if (one.role === 'close') return loop ? 'Loop end' : 'Condition end'
  if (one.role === 'branch') return one.otherwise ? 'Otherwise' : 'Or when'
  return 'ESP code'
}

/**
 * The logic a component holds: its code fields that are only control logic, in the order its template prints them,
 * with an email's own values over the defaults. → { fields: [keys], label, branches, paired } or null.
 */
export function componentLogic(component, values = {}, options = {}) {
  const template = String(component?.template ?? '')
  const codes = (component?.fields || []).filter(field => field.type === 'code')
    .map(field => ({ key: field.key, at: template.indexOf(`{{{${field.key}}}}`), code: String(values?.[field.key] ?? field.default ?? '') }))
    .filter(one => one.at !== -1 && logicOnly(one.code)).sort((a, b) => a.at - b.at)
  if (!codes.length) return null
  return { fields: codes.map(one => one.key), ...describeLogic(codes.map(one => one.code), options) }
}
