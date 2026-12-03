/**
 * Conditional content as rules a marketer can read, and each platform's own code for them.
 *
 * A condition is a name and versions (conditionals.branches, JSONB, so no migration):
 *   { key, label, isDefault?, rule?: { field, op, value }, code?: { [esp]: opening }, closing?: { [esp]: closing } }
 * Versions are checked in order and the first match wins, as in Knak; the default version ("Everyone else") has
 * no rule and goes last. `code` and `closing` are someone's own code for one platform, as Email Shepherd's profile
 * syntax: an opening for each version and a closing, used as written. A row with no rules is one saved the old way,
 * as code: shared/edsShowWhen.mjs and routes/espExport.js read those exactly as they always have.
 *
 * Each platform's syntax comes from Email Love's emaillove-esp skills (Klaviyo, Braze, Customer.io, Iterable, SFMC,
 * HubSpot, Marketo, MoEngage, Sailthru, Zeta) or the platform's own documentation:
 *   klaviyo     Django      elif, never elsif (a hard error); no space after a filter's colon; straight single quotes
 *   braze       Liquid      ${standard} and custom_attribute.${x}; blank for a missing value
 *   customerio  Liquid      a missing attribute fails the send, so each comparison is guarded with != blank;
 *                           attributes are strings, so numbers go through | plus: 0; its older engine reads -5 as a
 *                           variable's name, so a negative limit is worked out first (its preview API, 2026-11-03)
 *   iterable    Handlebars  ifEq and friends nest; a null in ifContainsStr, ifGt or ifLt fails the send: defaultIfEmpty
 *   sfmc        AMPscript   AttributeValue(), because a bare reference to a missing field ends the send
 *   hubspot     HubL        elif; is truthy; is string_containing
 *   moengage    Jinja       elif; a null in an expression that errors drops the person, so in and > are guarded
 *   sailthru    Zephyr      {else if}, two words; single quotes (double aren't supported in Email Composer)
 *   zeta        ZML         elsif; an empty string is truthy, so a value is compared with ""
 *   mailchimp   merge tags  mailchimp.com/help/use-conditional-merge-tag-blocks: =, !=, >, <; no contains, no and/or
 *   sendgrid    Handlebars  twilio.com/docs/sendgrid/for-developers/sending-email/using-handlebars: equals, notEquals,
 *                           greaterThan, lessThan; no contains
 *   brevo       Brevo       help.brevo.com article 360001030599: elif; "x" in y; double quotes
 *   mailjet     templates   dev.mailjet.com/email/template-language/reference: elseif; data:field:"default"; no contains
 *   postmark    Mustachio   postmarkapp.com/support/article/1077-template-syntax: only whether a field has a value
 *   airship     Handlebars  airship.com/docs/guides/personalization/handlebars/logic-helpers: eq, neq, gt, lt; no contains
 *   emarsys     ESL         esl.emarsys.com: elseif; fields by number; apostrophes around text
 *   blueshift   Liquid      support-blueshift.blueconic.com/en/articles/810276: user.x, blank
 *   onesignal   Liquid      documentation.onesignal.com/docs/using-liquid-syntax: bare names; values are strings
 *   sendx       Go          support.sendx.io/en/articles/11635550: if eq, else if, end; a leading dot; no contains
 *   dotdigital  Liquid      marketing.help.dotdigital.com/en/articles/8198946: contact.data.x; elseif;
 *                           < or > in a tag means every tag in the statement goes in an HTML comment
 * And these have no code Builder can write. The email goes out with its default version only:
 *   marketo (Velocity runs only inside an Email Script token, and #if in the HTML is a fatal error), beehiiv (its
 *   Post editor's Visibility), pardot (Dynamic Content; {{#if}} is HML, which an email can't mix with the %%tags%%
 *   Builder's export uses), mailerlite and mailerliteclassic (per block in their editors), acoustic (Dynamic Content
 *   rule sets), netcore (its Email API documents substitution only), activecampaign (its Conditional Content tool;
 *   its code is documented for tags only).
 * Someone's own code still goes to any of them.
 */
import { platformTagSyntax, tagKey, brazeTag, ITERABLE_FIELDS } from './edsTagSyntax.mjs'

export const CONDITION_OPS = [
  { id: 'is', label: 'is' },
  { id: 'isNot', label: 'is not' },
  { id: 'contains', label: 'contains' },
  { id: 'isOneOf', label: 'is one of', hint: 'Separate with commas' },
  { id: 'hasValue', label: 'has a value', noValue: true },
  { id: 'noValue', label: 'has no value', noValue: true },
  { id: 'gt', label: 'is more than', number: true },
  { id: 'lt', label: 'is less than', number: true },
]
const OPS = new Map(CONDITION_OPS.map(op => [op.id, op]))
export const CONDITION_LIMITS = Object.freeze({ versions: 20, name: 80, field: 120, value: 200, code: 500, closing: 200, oneOf: 20, snapshot: 16000 })
export const DEFAULT_VERSION = Object.freeze({ key: 'everyone_else', label: 'Everyone else', isDefault: true })

const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/
const NEWLINE = /[\r\n]/
const TAG = /<\/?[a-z!]/i
const parse = value => { if (typeof value !== 'string') return value; try { return JSON.parse(value) } catch { return null } }
const isNumber = value => /^-?\d+(\.\d+)?$/.test(String(value).trim())
export const oneOfValues = value => String(value ?? '').split(',').map(part => part.trim()).filter(Boolean)
// A key is only an ID here: code is written from a version's rule, never its key. An older row's key can have punctuation in it.
const versionKey = key => typeof key === 'string' && key.length <= 100 && !!key.trim() && !CONTROL.test(key) && !NEWLINE.test(key)
const words = (value, max) => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : ''

/** A rule's problem in a plain sentence, or null. Nothing a value can hold reaches a platform's code unquoted. */
export function ruleProblem(rule) {
  const op = OPS.get(rule?.op)
  if (!op) return 'Choose what to check.'
  const field = typeof rule.field === 'string' ? rule.field.trim() : ''
  if (!field) return 'Choose a field to check.'
  // A merge tag's label can be most things, and each platform's name for it is quoted or made into a key.
  if (field.length > CONDITION_LIMITS.field || /[{}<>%|*"\\`$#[\]]/.test(field) || CONTROL.test(field) || NEWLINE.test(field)) return 'A field’s name can’t have { } < > % | * " # or $ in it.'
  if (op.noValue) return null
  const value = typeof rule.value === 'string' ? rule.value.trim() : ''
  if (!value) return 'Add a value to compare with.'
  if (value.length > CONDITION_LIMITS.value) return `Keep a value under ${CONDITION_LIMITS.value} characters.`
  if (op.number && !isNumber(value)) return 'Use a number here.'
  if (CONTROL.test(value) || NEWLINE.test(value) || /[<>{}\\`]|%%|\*\||\|\*|\[%|%\]|\[\[|\]\]/.test(value)) return 'A value can’t have < > { } \\ or platform tags in it.'
  if (op.id === 'isOneOf' && oneOfValues(value).length > CONDITION_LIMITS.oneOf) return `Keep it to ${CONDITION_LIMITS.oneOf} values.`
  return null
}
const cleanRule = rule => ({ field: rule.field.trim(), op: rule.op, ...(OPS.get(rule.op).noValue ? {} : { value: rule.value.trim() }) })

function cleanCodes(map, max) {
  const out = {}
  for (const [esp, text] of Object.entries(map && typeof map === 'object' && !Array.isArray(map) ? map : {})) {
    if (!CONDITION_PLATFORMS[esp]) continue
    const code = typeof text === 'string' ? text.trim() : ''
    if (!code) continue
    if (code.length > max) return { error: `Your code is too long (${max} characters at most).` }
    if (TAG.test(code) || CONTROL.test(code)) return { error: 'Your code takes your platform’s code only, not HTML tags.' }
    out[esp] = code
  }
  return { value: out }
}

/**
 * Versions as they're saved: rules checked, the default last. { value, error }.
 * A row with no rules and no code of its own is one saved the old way, returned as it came.
 */
export function cleanConditionBranches(branches) {
  if (!Array.isArray(branches) || !branches.length) return { error: 'Add a version.' }
  if (!branches.some(b => b?.rule || b?.code || b?.closing)) return { value: branches }
  if (branches.length > CONDITION_LIMITS.versions) return { error: `Keep it to ${CONDITION_LIMITS.versions} versions.` }
  const defaults = branches.filter(b => b?.isDefault)
  if (defaults.length > 1) return { error: 'Only one version can be for everyone else.' }
  const out = []
  const keys = new Set()
  for (const branch of branches) {
    const label = words(branch?.label, CONDITION_LIMITS.name)
    if (!label) return { error: 'Give each version a name.' }
    if (!versionKey(branch.key) || keys.has(branch.key)) return { error: 'Each version needs its own key.' }
    keys.add(branch.key)
    const clean = { key: branch.key, label }
    if (branch.isDefault) clean.isDefault = true
    else if (branch.rule) {
      const problem = ruleProblem(branch.rule)
      if (problem) return { error: `${label}: ${problem}` }
      clean.rule = cleanRule(branch.rule)
    }
    const code = cleanCodes(branch.code, CONDITION_LIMITS.code)
    if (code.error) return { error: `${label}: ${code.error}` }
    if (Object.keys(code.value).length) clean.code = code.value
    const closing = cleanCodes(branch.closing, CONDITION_LIMITS.closing)
    if (closing.error) return { error: `${label}: ${closing.error}` }
    if (Object.keys(closing.value).length) clean.closing = closing.value
    out.push(clean)
  }
  if (out.some(b => b.rule) && out.some(b => !b.isDefault && !b.rule && !b.code)) return { error: 'Each version needs a rule.' }
  return { value: [...out.filter(b => !b.isDefault), ...out.filter(b => b.isDefault)] }
}

export const conditionVersions = condition => {
  const list = parse(condition?.branches)
  return Array.isArray(list) ? list.filter(b => b && typeof b === 'object') : []
}
/** A condition made of rules or platform code, not one saved the old way. */
export const isRuleCondition = condition => conditionVersions(condition).some(b => b.rule || b.code)
const inOrder = versions => [...versions.filter(b => !b.isDefault), ...versions.filter(b => b.isDefault)]

/** "Membership tier is gold". */
export function ruleSummary(rule) {
  const op = OPS.get(rule?.op)
  if (!op) return ''
  return op.noValue ? `${rule.field} ${op.label}` : `${rule.field} ${op.label} ${rule.value}`
}

// ── What a platform calls a field ─────────────────────────────────────────────────────────────

const OWN_SYNTAX = { braze: 'braze_syntax', iterable: 'iterable_syntax', customerio: 'customerio_syntax', sfmc: 'sfmc_syntax' }
const plainTag = /^\{\{\s*([\s\S]+?)\s*\}\}$/
const simple = text => !!text && !/\{\{|\}\}|\{%|%\}|#|<|>|\n/.test(text)
const pipeCut = text => text.split('|')[0].trim()
const hubspotToken = /^personalization_token\(\s*'([^']+)'/
const UNWRAP = {
  mailchimp: text => /^\*\|([^|*]+)\|\*$/.exec(text)?.[1] || null,
  mailjet: text => /^(?:\[\[|\{\{)\s*(data:[^\]}]+?)\s*(?:\]\]|\}\})$/.exec(text)?.[1] || null,
  sailthru: text => /^\{([^\s{}][^{}]*)\}$/.exec(text)?.[1] || null,
  dotdigital: text => { const m = /^@([A-Za-z0-9_]+)@$/.exec(text); return m ? `contact.data.${m[1].toLowerCase()}` : null },
  klaviyo: text => { const inner = plainTag.exec(text)?.[1]; return inner ? inner.replace(/\s*\|\s*default\s*:[\s\S]*$/, '').trim() : null },
  moengage: text => { const inner = plainTag.exec(text)?.[1]; return inner ? pipeCut(inner) : null },
  hubspot: text => { const inner = plainTag.exec(text)?.[1]; return inner ? hubspotToken.exec(inner)?.[1] || pipeCut(inner) : null },
  sendx: text => { const inner = plainTag.exec(text)?.[1]; return inner ? /^(?:fallback\s+)?(\.[\w]+)/.exec(inner)?.[1] || null : null },
  emarsys: text => { const m = /^\{\{\s*[Cc]ontact\.(\d+)/.exec(text); return m ? `contact.${m[1]}` : null },
  sfmc: text => {
    const inline = /^%%=((?:(?!=%%)[\s\S])+)=%%$/.exec(text)
    if (inline) return inline[1].trim()
    const field = /^%%([^%=[\]]+)%%$/.exec(text)
    return field ? `AttributeValue(${ampscript(field[1])})` : null
  },
}
const unwrap = (esp, text) => {
  const written = String(text || '').trim()
  const inner = UNWRAP[esp] ? UNWRAP[esp](written) : (plainTag.exec(written) ? pipeCut(plainTag.exec(written)[1]) : null)
  return simple(inner) ? inner : null
}

// A tag's default on the built-in platforms, as routes that compile tags write it, with a key that's safe to use in a condition.
function defaultSyntax(esp, label) {
  const slug = tagKey(label)
  if (esp === 'braze') return brazeTag(label, slug)
  if (esp === 'iterable') return `{{${ITERABLE_FIELDS[slug] || slug}}}`
  if (esp === 'customerio') return `{{ customer.${tagKey(label)} }}`
  if (esp === 'sfmc') return `%%=AttributeValue(${ampscript(String(label).trim())})=%%`
  if (esp === 'html') return `{{ ${tagKey(label)} }}`
  return platformTagSyntax(esp, label, '')
}

// A field someone typed is that platform's own name for it, so its case stays where the platform is case-sensitive.
const EXACT = {
  braze: name => { const key = tagKey(name); return /^(first_name|last_name|email_address|phone_number|city|country|gender|language|date_of_birth|time_zone|user_id|braze_id)$/.test(key) ? `\${${key}}` : `custom_attribute.\${${name}}` },
  iterable: name => name, customerio: name => `customer.${name}`, html: name => name, zeta: name => name, sendgrid: name => name, airship: name => name,
  postmark: name => name, onesignal: name => name, blueshift: name => `user.${name}`, sailthru: name => `profile.vars.${name}`, hubspot: name => `contact.${name}`,
  mailjet: name => `data:${name}:""`, sendx: name => `.${name}`, emarsys: name => /^\d+$/.test(name) ? `contact.${name}` : null,
}

function fieldRef(esp, field, tags) {
  const tag = tags.find(t => t.label === field)
  if (tag) {
    const own = OWN_SYNTAX[esp] ? tag[OWN_SYNTAX[esp]] : tag.esp_syntax?.[esp]
    const fromOwn = own ? unwrap(esp, own) : null
    if (fromOwn) return fromOwn
    return unwrap(esp, defaultSyntax(esp, field))
  }
  // No spaces: the platform's own name for it, exactly as typed. With spaces it's a name like a merge tag's.
  const typed = field.trim()
  const exact = EXACT[esp] && /^[\p{L}\p{N}_-]+$/u.test(typed) ? EXACT[esp](typed) : null
  return exact ?? unwrap(esp, defaultSyntax(esp, field))
}

// ── Strings in each language ──────────────────────────────────────────────────────────────────

const either = (first = "'") => value => {
  const other = first === "'" ? '"' : "'"
  if (!value.includes(first)) return `${first}${value}${first}`
  if (!value.includes(other)) return `${other}${value}${other}`
  return null
}
const backslashed = quote => value => `${quote}${value.replaceAll(quote, `\\${quote}`)}${quote}`
const onlyDouble = value => value.includes('"') ? null : `"${value}"`
const onlySingle = value => value.includes("'") ? null : `'${value}'`
const ampscript = value => `"${String(value).replace(/"/g, '""')}"`

class Cannot extends Error {}
const cannot = message => { throw new Cannot(message) }

// ── The languages: how each writes a test, and how tests chain ────────────────────────────────

/** A language with if / else-if / else: `expr` turns a rule into the text between the brackets. */
const expr = ({ str, or = 'or', eq = (r, s) => `${r} == ${s}`, ne = (r, s) => `${r} != ${s}`, contains, has, none, gt = (r, n) => `${r} > ${n}`, lt = (r, n) => `${r} < ${n}`, oneOf }) => (rule, ref, context) => {
  const s = value => str(value) ?? cannot(`${context.label} can’t hold “${value}”: it has both kinds of quote, or one it has no way to write.`)
  const wanted = () => context.number(rule.value)
  switch (rule.op) {
    case 'is': return eq(ref, s(rule.value))
    case 'isNot': return ne(ref, s(rule.value))
    case 'isOneOf': { const values = oneOfValues(rule.value).map(s); return oneOf ? oneOf(ref, values) : values.map(value => eq(ref, value)).join(` ${or} `) }
    case 'contains': return contains ? contains(ref, s(rule.value)) : cannot(`${context.label} can’t check “contains”. Use “is”, or your own code.`)
    case 'hasValue': return has(ref)
    case 'noValue': return none(ref)
    case 'gt': return gt(ref, wanted(), context)
    case 'lt': return lt(ref, wanted(), context)
    default: return cannot('Choose what to check.')
  }
}
const percent = elif => ({ open: e => `{% if ${e} %}`, next: e => `{% ${elif} ${e} %}`, other: '{% else %}', end: '{% endif %}' })
const liquidBlank = { has: r => `${r} != blank`, none: r => `${r} == blank`, contains: (r, s) => `${r} contains ${s}` }
const liquid = extra => ({ write: expr({ str: either(), ...liquidBlank, ...extra }), syntax: percent('elsif') })

// A value that's a string on the platform: cast it first, or a comparison with a number is a type error.
// A negative limit is worked out too: Customer.io's older engine takes -5 for a variable, so `x < -5` is never true,
// with no error (its preview API, 2026-11-03). `0 | minus: 5` is plain Liquid on any engine.
const castFirst = (guarded, sign) => (ref, wanted, context) => {
  const name = context.variable()
  context.prelude(guarded
    ? `{% assign ${name} = 0 %}{% if ${ref} != blank %}{% assign ${name} = ${ref} | plus: 0 %}{% endif %}`
    : `{% assign ${name} = ${ref} | plus: 0 %}`)
  const negative = wanted.startsWith('-')
  if (negative) context.prelude(`{% assign ${name}_limit = 0 | minus: ${wanted.slice(1)} %}`)
  return `${ref} != blank and ${name} ${sign} ${negative ? `${name}_limit` : wanted}`
}

const nested = (helper, extra = {}) => ({ open: `{{#${helper}${extra.args ? ` ${extra.args}` : ''}}}`, other: extra.other || '{{else}}', close: extra.close || `{{/${helper}}}` })

const LANGUAGES = {
  html: liquid(),
  braze: liquid(),
  customerio: {
    // Guarded: a missing attribute fails the send (customerio-liquid/SKILL.md:40). `!= blank` is the guard that works in both of its engines.
    write: expr({
      str: either(), has: r => `${r} != blank`, none: r => `${r} == blank`,
      eq: (r, s) => `${r} != blank and ${r} == ${s}`, ne: (r, s) => `${r} == blank or ${r} != ${s}`,
      contains: (r, s) => `${r} != blank and ${r} contains ${s}`, gt: castFirst(true, '>'), lt: castFirst(true, '<'),
    }),
    syntax: percent('elsif'),
  },
  blueshift: { write: expr({ str: either('"'), ...liquidBlank }), syntax: percent('elsif') },
  onesignal: { write: expr({ str: either('"'), ...liquidBlank, gt: castFirst(false, '>'), lt: castFirst(false, '<') }), syntax: percent('elsif') },
  zeta: { write: expr({ str: either(), has: r => `${r} and ${r} != ""`, none: r => `${r} == nil or ${r} == ""`, contains: (r, s) => `${r} contains ${s}`, gt: (r, n) => `${r} and ${r} > ${n}`, lt: (r, n) => `${r} and ${r} < ${n}` }), syntax: percent('elsif') },
  dotdigital: {
    write: expr({ str: either(), has: r => `${r} and ${r} != ''`, none: r => `${r} == nil or ${r} == ''`, contains: (r, s) => `${r} contains ${s}` }),
    syntax: percent('elseif'),
    // "wrap all those tags and any nested tags": < or > anywhere means every tag in the statement.
    finish: pieces => pieces.some(piece => /[<>]/.test(piece.before)) ? pieces.map(piece => ({ ...piece, before: commented(piece.before), close: commented(piece.close) })) : pieces,
  },
  klaviyo: { write: expr({ str: backslashed("'"), has: r => r, none: r => `not ${r}`, contains: (r, s) => `${s} in ${r}` }), syntax: percent('elif') },
  moengage: { write: expr({ str: backslashed("'"), has: r => r, none: r => `not ${r}`, contains: (r, s) => `${r} and ${s} in ${r}`, gt: (r, n) => `${r} is number and ${r} > ${n}`, lt: (r, n) => `${r} is number and ${r} < ${n}` }), syntax: percent('elif') },
  hubspot: { write: expr({ str: either('"'), has: r => `${r} is truthy`, none: r => `${r} is not truthy`, contains: (r, s) => `${r} is string_containing ${s}` }), syntax: percent('elif') },
  brevo: { write: expr({ str: onlyDouble, has: r => r, none: r => `not ${r}`, contains: (r, s) => `${r} and ${s} in ${r}` }), syntax: percent('elif') },
  emarsys: { write: expr({ str: value => isNumber(value) ? value : onlySingle(value), has: r => r, none: r => `${r} == ''`, contains: (r, s) => `${s} in ${r}` }), syntax: percent('elseif') },
  mailjet: {
    write: expr({ str: onlyDouble, has: r => `${r} != ""`, none: r => `${r} == ""`, gt: (r, n) => `${r.replace(/:""$/, ':0')} > ${n}`, lt: (r, n) => `${r.replace(/:""$/, ':0')} < ${n}` }),
    syntax: percent('elseif'),
  },
  sfmc: {
    write: expr({ str: ampscript, or: 'OR', has: r => `NOT Empty(${r})`, none: r => `Empty(${r})`, contains: (r, s) => `IndexOf(${r}, ${s}) > 0`, gt: (r, n) => `NOT Empty(${r}) AND ${r} > ${n}`, lt: (r, n) => `NOT Empty(${r}) AND ${r} < ${n}` }),
    syntax: { open: e => `%%[ IF ${e} THEN ]%%`, next: e => `%%[ ELSEIF ${e} THEN ]%%`, other: '%%[ ELSE ]%%', end: '%%[ ENDIF ]%%' },
  },
  sailthru: {
    write: expr({ str: backslashed("'"), or: '||', has: r => r, none: r => `!${r}`, contains: (r, s) => `contains(${r}, ${s})` }),
    syntax: { open: e => `{if ${e}}`, next: e => `{else if ${e}}`, other: '{else}', end: '{/if}' },
  },
  sendx: {
    write: expr({ str: backslashed('"'), eq: (r, s) => `eq ${r} ${s}`, ne: (r, s) => `ne ${r} ${s}`, oneOf: (r, values) => `or ${values.map(value => `(eq ${r} ${value})`).join(' ')}`, has: r => r, none: r => `not ${r}`,
      gt: (r, n, c) => cannot(`${c.label} documents “is” and “is not” only. Use your own code for numbers.`), lt: (r, n, c) => cannot(`${c.label} documents “is” and “is not” only. Use your own code for numbers.`) }),
    syntax: { open: e => `{{if ${e}}}`, next: e => `{{else if ${e}}}`, other: '{{else}}', end: '{{end}}' },
  },
  mailchimp: {
    write(rule, ref, context) {
      const plain = value => value.includes('|') || value.includes('*') ? cannot(`${context.label} can’t hold “${value}”: it has | or * in it.`) : value
      switch (rule.op) {
        case 'is': return `${ref}=${plain(rule.value)}`
        case 'isNot': return `${ref}!=${plain(rule.value)}`
        case 'gt': return `${ref} > ${context.number(rule.value)}`
        case 'lt': return `${ref} < ${context.number(rule.value)}`
        case 'hasValue': case 'noValue': return ref
        // "AND conditions and OR conditions should not be used", and there's no contains.
        case 'isOneOf': return cannot(`${context.label} can’t check several values at once. Add a version for each.`)
        default: return cannot(`${context.label} can’t check “contains”. Use “is”, or your own code.`)
      }
    },
    syntax: {
      open: (e, rule) => rule.op === 'noValue' ? `*|IFNOT:${e}|*` : `*|IF:${e}|*`,
      next: (e, rule) => rule.op === 'noValue' ? cannot('Mailchimp can only check “has no value” on the first version.') : `*|ELSEIF:${e}|*`,
      other: '*|ELSE:|*', end: '*|END:IF|*',
    },
  },
  iterable: {
    // Nothing chains on a helper, so each else opens the next. ifEq is safe on a null; ifContainsStr, ifGt and ifLt aren't.
    tests(rule, ref, context) {
      const s = value => backslashed('"')(value)
      switch (rule.op) {
        case 'is': return nested('ifEq', { args: `${ref} ${s(rule.value)}` })
        case 'isNot': return nested('not', { args: `(eq ${ref} ${s(rule.value)})` })
        case 'isOneOf': return nested('or', { args: oneOfValues(rule.value).map(value => `(eq ${ref} ${s(value)})`).join(' ') })
        case 'contains': return nested('ifContainsStr', { args: `(defaultIfEmpty ${ref} " ") ${s(rule.value)}` })
        case 'hasValue': return nested('if', { args: ref })
        case 'noValue': return nested('not', { args: ref })
        case 'gt': return nested('ifGt', { args: `(defaultIfEmpty ${ref} -999999999) ${context.number(rule.value)}` })
        default: return nested('ifLt', { args: `(defaultIfEmpty ${ref} 999999999) ${context.number(rule.value)}` })
      }
    },
  },
  sendgrid: {
    tests(rule, ref, context) {
      const s = value => onlyDouble(value) ?? cannot(`${context.label} can’t hold “${value}”: it has a double quote.`)
      switch (rule.op) {
        case 'is': return nested('equals', { args: `${ref} ${s(rule.value)}` })
        case 'isNot': return nested('notEquals', { args: `${ref} ${s(rule.value)}` })
        case 'gt': return nested('greaterThan', { args: `${ref} ${context.number(rule.value)}` })
        case 'lt': return nested('lessThan', { args: `${ref} ${context.number(rule.value)}` })
        case 'hasValue': return nested('if', { args: ref })
        case 'noValue': return nested('unless', { args: ref })
        case 'isOneOf': return cannot(`${context.label} can’t check several values at once. Add a version for each.`)
        default: return cannot(`${context.label} can’t check “contains”. Use “is”, or your own code.`)
      }
    },
  },
  airship: {
    tests(rule, ref, context) {
      const s = value => onlyDouble(value) ?? cannot(`${context.label} can’t hold “${value}”: it has a double quote.`)
      switch (rule.op) {
        case 'is': return nested('eq', { args: `${ref} ${s(rule.value)}` })
        case 'isNot': return nested('neq', { args: `${ref} ${s(rule.value)}` })
        case 'isOneOf': return nested('or', { args: oneOfValues(rule.value).map(value => `(eq ${ref} ${s(value)})`).join(' ') })
        case 'gt': return nested('gt', { args: `${ref} ${context.number(rule.value)}` })
        case 'lt': return nested('lt', { args: `${ref} ${context.number(rule.value)}` })
        case 'hasValue': return nested('if', { args: ref })
        case 'noValue': return nested('not', { args: ref })
        default: return cannot(`${context.label} can’t check “contains”. Use “is”, or your own code.`)
      }
    },
  },
  postmark: {
    // Mustachio has sections and inverted sections, nothing else: an "else" closes one and opens the other.
    tests(rule, ref, context) {
      if (rule.op === 'hasValue') return { open: `{{#${ref}}}`, other: `{{/${ref}}}{{^${ref}}}`, close: `{{/${ref}}}` }
      if (rule.op === 'noValue') return { open: `{{^${ref}}}`, other: `{{/${ref}}}{{#${ref}}}`, close: `{{/${ref}}}` }
      return cannot(`${context.label} can only check whether a field has a value.`)
    },
  },
}
const commented = text => text.replace(/\{%[\s\S]*?%\}/g, tag => `<!--${tag}-->`)

/**
 * Every place an email can go (services/eds2/personalize.js ESPS): what it's called, its language, and where it
 * can't do what's asked. `can`: 'all', 'some' (limit says what's missing) or 'none' (limit says why).
 */
export const CONDITION_PLATFORMS = {
  html: { label: 'Other / HTML download', language: 'Liquid', can: 'all', limit: 'Written in Liquid. Change it if your platform uses something else.' },
  braze: { label: 'Braze', language: 'Liquid', can: 'all' },
  iterable: { label: 'Iterable', language: 'Handlebars', can: 'all' },
  customerio: { label: 'Customer.io', language: 'Liquid', can: 'all' },
  sfmc: { label: 'Salesforce Marketing Cloud', language: 'AMPscript', can: 'all' },
  klaviyo: { label: 'Klaviyo', language: 'Django', can: 'all' },
  hubspot: { label: 'HubSpot', language: 'HubL', can: 'all', note: 'Merge tags in a condition need Programmable email on, in HubSpot.' },
  moengage: { label: 'MoEngage', language: 'Jinja', can: 'all' },
  sailthru: { label: 'Sailthru', language: 'Zephyr', can: 'all' },
  zeta: { label: 'Zeta', language: 'ZML', can: 'all' },
  brevo: { label: 'Brevo', language: 'Brevo template language', can: 'all' },
  blueshift: { label: 'Blueshift', language: 'Liquid', can: 'all' },
  onesignal: { label: 'OneSignal', language: 'Liquid', can: 'all' },
  dotdigital: { label: 'Dotdigital', language: 'Liquid', can: 'all' },
  emarsys: { label: 'Emarsys', language: 'ESL', can: 'some', limit: 'Emarsys numbers its fields. Builder knows first name, last name and email; add the number to a merge tag for any other.' },
  mailchimp: { label: 'Mailchimp', language: 'Merge tags', can: 'some', limit: 'Mailchimp can’t check “contains” or several values at once.' },
  sendgrid: { label: 'SendGrid', language: 'Handlebars', can: 'some', limit: 'SendGrid can’t check “contains” or several values at once.' },
  mailjet: { label: 'Mailjet', language: 'Template language', can: 'some', limit: 'Mailjet can’t check “contains”.' },
  airship: { label: 'Airship', language: 'Handlebars', can: 'some', limit: 'Airship can’t check “contains”.' },
  sendx: { label: 'SendX', language: 'Go templates', can: 'some', limit: 'SendX can’t check “contains”, or more and less than.' },
  postmark: { label: 'Postmark', language: 'Mustachio', can: 'some', limit: 'Postmark can only check whether a field has a value.' },
  marketo: { label: 'Marketo', language: 'Velocity', can: 'none', limit: 'Marketo runs conditions in an Email Script token or a Segmentation, not in the email’s HTML.' },
  beehiiv: { label: 'Beehiiv', language: 'None', can: 'none', limit: 'beehiiv sets this per block, under Visibility in its Post editor.' },
  pardot: { label: 'Pardot', language: 'None', can: 'none', limit: 'Pardot uses its own Dynamic Content, and its {{#if}} code can’t mix with the tags this export uses.' },
  activecampaign: { label: 'ActiveCampaign', language: 'None', can: 'none', limit: 'ActiveCampaign builds this with its Conditional Content tool, and documents its code for tags only.' },
  mailerlite: { label: 'MailerLite', language: 'None', can: 'none', limit: 'MailerLite sets this per block in its editor.' },
  mailerliteclassic: { label: 'MailerLite Classic', language: 'None', can: 'none', limit: 'MailerLite Classic documents no condition code for HTML.' },
  acoustic: { label: 'Acoustic', language: 'None', can: 'none', limit: 'Acoustic runs this through Dynamic Content rule sets, in Acoustic.' },
  netcore: { label: 'Netcore', language: 'None', can: 'none', limit: 'Netcore’s Email API fills in values, and documents no conditions.' },
  insider: { label: 'Insider One', language: 'Custom code', can: 'none', limit: 'Builder doesn’t generate Insider One conditions. Add your own code and confirm its settings in InOne.' },
}
// A to Z, with "Other / HTML download" last.
export const CONDITION_PLATFORM_IDS = Object.keys(CONDITION_PLATFORMS).sort((a, b) => (a === 'html') - (b === 'html') || CONDITION_PLATFORMS[a].label.localeCompare(CONDITION_PLATFORMS[b].label))

// ── A condition's code on one platform ────────────────────────────────────────────────────────

const ownCode = (versions, esp) => {
  const fallback = versions.find(v => v.isDefault) || versions[versions.length - 1]
  const close = fallback?.closing?.[esp]
  if (!close || !versions.every(v => v.code?.[esp])) return null
  return versions.map(v => ({ key: v.key, before: v.code[esp], close }))
}

/**
 * The condition on this platform: { ok: true, pieces: [{ key, before, close }], own } or { ok: false, reason }.
 * A version's content goes after its `before`; `close` ends the statement if nothing comes after that version.
 */
export function conditionCode(condition, esp, { tags = [] } = {}) {
  const platform = CONDITION_PLATFORMS[esp]
  const versions = inOrder(conditionVersions(condition))
  if (!platform || !versions.length) return { ok: false, reason: 'Builder doesn’t know this destination.' }
  const own = ownCode(versions, esp)
  if (own) return { ok: true, pieces: own, own: true }
  const language = LANGUAGES[esp]
  if (!language) return { ok: false, reason: platform.limit }
  const tests = versions.filter(v => !v.isDefault)
  const fallback = versions.find(v => v.isDefault)
  if (!tests.length || !tests.every(v => v.rule)) return { ok: false, reason: 'This condition is saved as code. Add rules to use it here.' }
  const preludes = []
  let names = 0
  const context = {
    label: platform.label,
    number: value => isNumber(value) ? String(value).trim() : cannot('Use a number here.'),
    prelude: text => preludes.push(text),
    variable: () => `cond_${++names}`,
  }
  try {
    const ref = rule => {
      const problem = ruleProblem(rule)
      if (problem) cannot(problem)
      return fieldRef(esp, rule.field, tags) ?? cannot(`${platform.label} needs this field’s number: add it to the “${rule.field}” merge tag, or use your own code.`)
    }
    let pieces
    if (language.tests) {
      const written = tests.map(v => language.tests(v.rule, ref(v.rule), context))
      const closes = index => written.slice(0, index + 1).reverse().map(test => test.close).join('')
      pieces = tests.map((v, i) => ({ key: v.key, before: `${i ? written[i - 1].other : ''}${written[i].open}`, close: closes(i) }))
      if (fallback) pieces.push({ key: fallback.key, before: written[written.length - 1].other, close: closes(written.length - 1) })
    } else {
      const { open, next, other, end } = language.syntax
      pieces = tests.map((v, i) => {
        const text = language.write(v.rule, ref(v.rule), context)
        return { key: v.key, before: i ? next(text, v.rule) : open(text, v.rule), close: end }
      })
      if (fallback) pieces.push({ key: fallback.key, before: other, close: end })
    }
    if (preludes.length) pieces[0] = { ...pieces[0], before: `${preludes.join('')}${pieces[0].before}` }
    return { ok: true, pieces: language.finish ? language.finish(pieces) : pieces, own: false }
  } catch (error) {
    if (error instanceof Cannot) return { ok: false, reason: error.message }
    throw error
  }
}

/** The whole statement to read: each opening, a line for its content, and the closing. '' when there's no code. */
export function conditionCodeText(condition, esp, options) {
  const result = conditionCode(condition, esp, options)
  if (!result.ok) return ''
  const names = new Map(conditionVersions(condition).map(v => [v.key, v.label]))
  return [...result.pieces.flatMap(piece => [piece.before, `  ${names.get(piece.key)} version`]), result.pieces[result.pieces.length - 1].close].join('\n')
}

/** For a run of sections showing some of a condition's versions, in order: what goes before each, and after the last.
 * A version earlier in the order keeps its test with nothing under it, so the first match still wins. */
export function runCode(pieces, keys) {
  const wanted = new Set(keys)
  const last = pieces.reduce((found, piece, index) => wanted.has(piece.key) ? index : found, -1)
  if (last < 0) return null
  const before = {}
  let carried = ''
  for (let index = 0; index <= last; index++) {
    carried += pieces[index].before
    if (wanted.has(pieces[index].key)) { before[pieces[index].key] = carried; carried = '' }
  }
  return { before, after: pieces[last].close }
}

/**
 * Every section of an email with a condition: { code: { [blockId]: { before, after } | { omit: true } }, warnings }, or
 * null when no section has one, so an email without them takes the path it always has. A section's condition is what
 * it was given when someone chose it (showWhen.condition): what was approved is what goes out.
 *
 * Neighbouring sections with versions in order are one statement. Where a platform can't run the condition, the
 * default version goes out on its own and the other versions don't go at all, so no one gets every version.
 */
export function emailConditionCode(blocks, esp, { tags = [] } = {}) {
  const saved = (blocks || []).filter(block => block?.showWhen?.saved)
  if (!saved.length) return null
  const code = {}
  const warnings = []
  const warned = new Set()
  let run = []
  const flush = () => {
    if (!run.length) return
    const { condition } = run[0].showWhen
    const result = conditionCode(condition, esp, { tags })
    if (!result.ok) {
      const name = String(condition?.label || 'A condition')
      if (!warned.has(name)) {
        warned.add(name)
        const fallback = conditionVersions(condition).find(v => v.isDefault)
        warnings.push({ field: 'showWhen', code: 'CONDITION_NOT_RUN', message: `${name}: ${result.reason} ${fallback ? `Only “${fallback.label}” goes out.` : 'Those sections don’t go out.'}` })
      }
      for (const block of run) {
        code[block.id] = conditionVersions(condition).find(v => v.key === block.showWhen.saved.branch)?.isDefault ? { before: '', after: '' } : { omit: true }
      }
    } else {
      const parts = runCode(result.pieces, run.map(block => block.showWhen.saved.branch))
      run.forEach((block, index) => {
        code[block.id] = parts ? { before: parts.before[block.showWhen.saved.branch], after: index === run.length - 1 ? parts.after : '' } : { omit: true }
      })
    }
    run = []
  }
  const position = (condition, key) => inOrder(conditionVersions(condition)).findIndex(v => v.key === key)
  for (const block of blocks) {
    const when = block?.showWhen
    if (!when?.saved) { flush(); continue }
    const previous = run[run.length - 1]
    const follows = previous && previous.showWhen.saved.id === when.saved.id
      && JSON.stringify(previous.showWhen.condition) === JSON.stringify(when.condition)
      && position(when.condition, when.saved.branch) > position(when.condition, previous.showWhen.saved.branch)
    if (!follows) flush()
    run.push(block)
  }
  flush()
  return { code, warnings }
}

/**
 * The columns older code reads, for a row made of rules: the old editor's export (default_syntax, standalone openings
 * so a section can be wrapped on its own) and the whole statement per platform for its list.
 */
export function legacyConditionColumns(condition, { tags = [] } = {}) {
  const versions = inOrder(conditionVersions(condition))
  const generic = conditionCode(condition, 'html', { tags })
  const lines = []
  if (generic.ok) {
    let carried = ''
    generic.pieces.forEach((piece, index) => {
      carried += piece.before
      const version = versions.find(v => v.key === piece.key)
      lines.push({ type: version?.isDefault ? 'else' : index ? 'elsif' : 'if', branch_key: piece.key, syntax: carried })
    })
    lines.push({ type: 'endif', syntax: generic.pieces[0].close })
  }
  const text = esp => {
    const result = conditionCode(condition, esp, { tags })
    if (!result.ok) return ''
    const names = new Map(versions.map(v => [v.key, v.label]))
    return [...result.pieces.flatMap(piece => [piece.before, `  ${names.get(piece.key)} Branch content`]), result.pieces[result.pieces.length - 1].close].join('\n')
  }
  return { braze_syntax: text('braze'), iterable_syntax: text('iterable'), customerio_syntax: text('customerio'), default_syntax: lines }
}

/** "Send as this version": { [conditionId]: versionKey } from a request, checked. { value, error }; null means none chosen. */
export function cleanVersionChoice(value) {
  if (value == null) return { value: null }
  const bad = { error: 'Choose the version again.' }
  if (typeof value !== 'object' || Array.isArray(value)) return bad
  const entries = Object.entries(value)
  if (entries.length > CONDITION_LIMITS.versions * 3) return bad
  for (const [id, key] of entries) if (!/^[1-9]\d{0,14}$/.test(id) || !versionKey(key)) return bad
  return { value: entries.length ? Object.fromEntries(entries) : null }
}

// Besides one version's key, Preview as can say every version, or none. SHOW_ALL only matters beside a saved person,
// who would otherwise get the one version their values lead to.
export const SHOW_ALL = '*all'
export const HIDE_ALL = '*none'

/** The sections that don't go with the chosen versions: another version of a condition that has one chosen. */
export function sectionsOutsideVersions(blocks, chosen) {
  return (blocks || []).filter(block => {
    const saved = block?.showWhen?.saved
    return saved && chosen?.[saved.id] && chosen[saved.id] !== SHOW_ALL && chosen[saved.id] !== saved.branch
  }).map(block => block.id)
}

/** The name a section's Show when is known by: its saved condition's name, else its opening code. */
export function conditionKey(showWhen) {
  if (!showWhen || typeof showWhen !== 'object' || Array.isArray(showWhen)) return null
  const label = typeof showWhen.label === 'string' ? showWhen.label.trim() : ''
  const start = typeof showWhen.start === 'string' ? showWhen.start.trim() : ''
  if (!start && !(label && showWhen.saved)) return null
  return (label ? `label:${label}` : `code:${start}`).slice(0, 600)
}

/** Whether someone with these values meets a rule, as the platforms' code reads it. A value they don't have is blank. */
export function ruleMet(rule, values = {}) {
  const raw = values?.[rule?.field]
  const value = raw == null ? '' : String(raw).trim()
  const wanted = String(rule?.value ?? '').trim()
  switch (rule?.op) {
    case 'is': return value === wanted
    case 'isNot': return value !== wanted
    case 'contains': return value.includes(wanted)
    case 'isOneOf': return oneOfValues(wanted).includes(value)
    case 'hasValue': return value !== ''
    case 'noValue': return value === ''
    case 'gt': return isNumber(value) && Number(value) > Number(wanted)
    case 'lt': return isNumber(value) && Number(value) < Number(wanted)
    default: return false
  }
}

/** The version someone with these values gets: the first whose rule they meet, else the default, as the code runs.
 *  { known: false } when own code decides first: Builder can't run that, so it needs a choice. */
export function versionForPerson(condition, values = {}) {
  const versions = inOrder(conditionVersions(condition))
  for (const version of versions) {
    if (version.isDefault) return { known: true, key: version.key }
    if (!version.rule) return { known: false }
    if (ruleMet(version.rule, values)) return { known: true, key: version.key }
  }
  return { known: true, key: null }
}

/** Every field the rules in these sections read, in order. A saved person can have a value for any of them. */
export function conditionFields(blocks) {
  const fields = new Set()
  for (const block of blocks || []) {
    const when = block?.showWhen
    if (!when?.saved || !when.condition) continue
    for (const version of conditionVersions(when.condition)) if (version.rule?.field) fields.add(version.rule.field)
  }
  return [...fields]
}

/** A chosen version with no section left (someone else just removed it): the test would quietly leave that condition out. */
export function versionNoLongerInEmail(document, chosen) {
  const saved = (document?.blocks || []).map(block => block?.showWhen?.saved).filter(Boolean)
  return Object.entries(chosen || {}).some(([id, key]) => saved.some(one => String(one.id) === id) && !saved.some(one => String(one.id) === id && one.branch === key))
}

/** The email as someone in those versions gets it. Sections with no condition, or saved as code, are untouched. */
export function documentForVersions(document, chosen) {
  const off = new Set(sectionsOutsideVersions(document?.blocks, chosen))
  return off.size ? { ...document, blocks: document.blocks.filter(block => !off.has(block.id)) } : document
}

/** The same condition small enough to keep on a section: its name and versions. { value, error }. */
export function conditionSnapshot(condition) {
  const label = words(condition?.label, CONDITION_LIMITS.name)
  const branches = cleanConditionBranches(conditionVersions(condition))
  if (!label) return { error: 'This condition needs a name.' }
  if (branches.error) return { error: branches.error }
  if (!isRuleCondition({ branches: branches.value })) return { error: 'This condition has no rules.' }
  const value = { label, branches: branches.value }
  if (JSON.stringify(value).length > CONDITION_LIMITS.snapshot) return { error: 'This condition is too long to use in an email.' }
  return { value }
}
