/**
 * Typed, versioned brand bindings. Literal tokens remain the preview/send fallback.
 *
 * tokens.dynamic_branding, version 2: each brand value has one fallback and, per email platform, the field it reads:
 *   { version: 2, bindings: { 'color.button_bg': { fallback: '#123456', sources: { iterable: { field: 'partner.color' },
 *     klaviyo: { field: "person|lookup:'Partner color'", account: 'w12', tag: 'Partner colour' } } } } }
 * A URL value also has allowedHosts. account and tag only say where the field was chosen from (Brand styles shows them);
 * exports read the field. Version 1 ({ version: 1, provider: 'iterable', bindings: { path: { field, fallback } } }) is
 * still read, unchanged, as Iterable fields (brandingConfig); it's saved as version 2 the next time a value changes.
 */
import { BRAZE_STANDARD_NAMES, ITERABLE_FIELDS, TAG_SOURCES, brazeTag, isAccountId, platformTagSyntax, tagKey } from './edsTagSyntax.mjs'

const COLOURS = ['primary', 'secondary', 'accent', 'text', 'text_muted', 'background', 'surface', 'inverse', 'border', 'link', 'button_bg', 'button_text']
const ON = ['primary', 'secondary', 'inverse', 'accent', 'surface', 'background']
export const BRAND_BINDING_TYPES = Object.freeze(Object.fromEntries([
  ...COLOURS.map(key => [`color.${key}`, 'color']), ...ON.map(key => [`color_on.${key}`, 'color']),
  ...['logo', 'logo_on_dark'].flatMap(key => [[`${key}.src`, 'url'], [`${key}.alt`, 'text'], [`${key}.href`, 'url']]),
  ['links.login', 'url'], ['links.support', 'url'], ['brand_name', 'text'],
]))
const FIELD = /^(?:profile\.)?[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*){0,5}$/
const FORBIDDEN = new Set(['__proto__', 'prototype', 'constructor', 'this'])
const HOST = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/
export class DynamicBrandingError extends Error {
  constructor(message) { super(message); this.code = 'DYNAMIC_BRANDING_INVALID' }
}
const fail = message => { throw new DynamicBrandingError(message) }
export function brandValue(tokens, path) {
  return String(path).split('.').reduce((value, key) => value && !FORBIDDEN.has(key) && Object.hasOwn(value, key) ? value[key] : undefined, tokens)
}
export function setBrandValue(tokens, path, value) {
  if (!Object.hasOwn(BRAND_BINDING_TYPES, path)) fail('Unknown brand value')
  const keys = path.split('.'), leaf = keys.pop()
  let parent = tokens
  for (const key of keys) { if (!parent[key] || typeof parent[key] !== 'object') parent[key] = {}; parent = parent[key] }
  parent[leaf] = value
}
export const brandReference = value => typeof value === 'string' && value.startsWith('$tokens.') && Object.hasOwn(BRAND_BINDING_TYPES, value.slice(8)) ? value.slice(8) : null
export function hasBrandReference(value) {
  if (brandReference(value)) return true
  return !!value && typeof value === 'object' && Object.values(value).some(hasBrandReference)
}
export function resolveBrandReferences(value, tokens) {
  const path = brandReference(value)
  if (path) return brandValue(tokens, path)
  if (Array.isArray(value)) return value.map(item => resolveBrandReferences(item, tokens))
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, resolveBrandReferences(item, tokens)]))
  return value
}
function safeUrl(value) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && HOST.test(url.hostname) && !url.username && !url.password && !url.port && /^https:\/\/[a-z0-9.-]+(?:[/?#][A-Za-z0-9._~:/?#@!$&()*+,;=%-]{0,700})?$/.test(value) && value.length <= 800
  } catch { return false }
}
export function normalizeBrandFallback(path, value) {
  const type = Object.hasOwn(BRAND_BINDING_TYPES, path) && BRAND_BINDING_TYPES[path]
  if (!type) fail('Unknown brand value')
  if (typeof value !== 'string' || !value.trim()) fail(`${brandBindingLabel(path)}: a fallback is required.`)
  if (type === 'color') {
    if (!/^#[0-9a-f]{6}$/i.test(value)) fail(`${brandBindingLabel(path)}: the fallback must be a six-digit hex color, like #123456.`)
    return value.toUpperCase()
  }
  if (type === 'text' && (value.length > 80 || /[\x00-\x1f\x7f<>"{}]/.test(value))) fail(`${brandBindingLabel(path)}: use up to 80 characters of plain text, without < > " { or }.`)
  if (type === 'url' && !safeUrl(value)) fail(`${brandBindingLabel(path)}: the fallback must be a complete https:// address.`)
  return value
}
function cleanHosts(path, hosts, fallback) {
  if (!Array.isArray(hosts) || !hosts.length || hosts.length > 8 || hosts.some(host => typeof host !== 'string' || !HOST.test(host) || host !== host.toLowerCase() || host.endsWith('.invalid') || host.endsWith('.localhost'))) fail(`${brandBindingLabel(path)}: enter up to eight exact, lowercase hosts, separated by commas, like cdn.example.com.`)
  const allowedHosts = [...new Set(hosts)].sort()
  if (allowedHosts.map(host => host.replaceAll('.', '[.]')).join('|').length > 850) fail(`${brandBindingLabel(path)}: the allowed hosts are too long. Use fewer hosts.`)
  if (!allowedHosts.includes(new URL(fallback).hostname)) fail(`${brandBindingLabel(path)}: the allowed hosts must include the fallback host.`)
  return allowedHosts
}

// ── Platforms ───────────────────────────────────────────────────────────────
/**
 * Where Builder writes a recipient's brand value in that platform's own language, checked there before it's used
 * (backend/services/eds2/dynamicBranding.js). types: the kinds of value it can check; anything else uses the fallback.
 * example: a merge tag as people paste it on that platform, for placeholders, hints and messages.
 */
export const BRAND_PLATFORMS = Object.freeze({
  iterable: { name: 'Iterable', language: 'Handlebars', example: '{{brand.colors.primaryColor}}', types: ['color', 'url', 'text'] },
  klaviyo: { name: 'Klaviyo', language: 'Django', example: "{{ person|lookup:'Brand color' }}", types: ['color', 'url', 'text'] },
  braze: { name: 'Braze', language: 'Liquid', example: '{{custom_attribute.${brand_color}}}', types: ['color', 'url', 'text'] },
  customerio: { name: 'Customer.io', language: 'Liquid', example: '{{ customer.brand.primary_color }}', types: ['color', 'url'] },
  sfmc: { name: 'Salesforce Marketing Cloud', language: 'AMPscript', example: '%%Brand Color%%', types: ['color', 'url', 'text'] },
})
export const BRAND_PLATFORM_IDS = Object.keys(BRAND_PLATFORMS)
const NO_EXPRESSIONS = {
  hubspot: 'HubSpot doesn’t apply filters to contact properties in emails, so Builder can’t check a recipient’s value before it’s used.',
  marketo: 'Marketo runs logic only in Email Script tokens, which live in Marketo rather than in the email, and its tokens can’t check a value.',
}
const TYPE_LIMITS = {
  customerio: { text: 'Customer.io’s two Liquid versions escape text differently, so Builder can’t write one safe check for both.' },
}
export const brandPlatformName = esp => BRAND_PLATFORMS[esp]?.name || TAG_SOURCES[esp] || (esp === 'html' ? 'HTML' : esp)

/** Why a brand value of this type uses its fallback on this platform, or null when Builder writes a check for it there. */
export function brandPlatformLimit(esp, type) {
  const platform = BRAND_PLATFORMS[esp]
  if (platform) return platform.types.includes(type) ? null : TYPE_LIMITS[esp]?.[type] || `${platform.name} can’t check this kind of value.`
  if (NO_EXPRESSIONS[esp]) return NO_EXPRESSIONS[esp]
  if (esp === 'html' || !esp) return 'HTML on its own has no recipient data.'
  return `Builder doesn’t write recipient brand values for ${brandPlatformName(esp)} yet.`
}

// ── Fields ──────────────────────────────────────────────────────────────────
// A field is typed, or pasted as the merge tag people already use: {{brand.colors.primaryColor}}, {{ customer.x }},
// {{ person|lookup:'Brand color'|default:'' }}, {{custom_attribute.${x}}}, %%Brand Color%%. When the tag reads one field,
// that field is kept, in one stored form per platform, and Builder writes its own check around it. A default filter is
// dropped: the design system's fallback does that job. Anything else (another filter, a helper, logic, several tags, text
// around the tag) can't work here and is refused in plain words. What's stored is never code: a name or a path.
const NAME = /^[^\x00-\x1f\x7f'"`{}%|\\<>$[\].]{1,80}$/
const SEGMENT = /^[A-Za-z_][A-Za-z0-9_]*$/
const KLAVIYO_BARE = new Set(['first_name', 'last_name', 'full_name', 'email'])
const CUSTOMERIO_ROOTS = new Set(['customer', 'journey', 'trigger', 'event'])
const forbidden = parts => parts.some(part => FORBIDDEN.has(part))
const named = value => { const name = String(value).trim(); return NAME.test(name) && !forbidden([name]) ? name : null }
const dotted = (value, most = 6) => { const parts = String(value).split('.'); return parts.length >= 2 && parts.length <= most && parts.every(part => SEGMENT.test(part)) && !forbidden(parts) ? parts : null }

/** A filter chain split on | outside quotes, or null when a quote isn't closed. */
function splitFilters(text) {
  const parts = []
  let current = '', quote = null
  for (const character of text) {
    if (quote) { current += character; if (character === quote) quote = null; continue }
    if (character === "'" || character === '"') { quote = character; current += character; continue }
    if (character === '|') { parts.push(current.trim()); current = ''; continue }
    current += character
  }
  if (quote) return null
  parts.push(current.trim())
  return parts
}

/** A pasted merge tag's one reference → { reference }, or { logic: true } / { error } when it's more than that. */
function unwrapTag(esp, typed) {
  const several = { error: 'Use one merge tag, not several.' }
  if (esp === 'sfmc') {
    if ((typed.match(/%%/g) || []).length > 2) return several
    const call = /^%%=\s*AttributeValue\(\s*(['"])([^'"]+)\1\s*\)\s*=%%$/i.exec(typed)
    if (call) return { reference: call[2], tag: true }
    const plain = /^%%([^%[\]=@]+)%%$/.exec(typed)
    if (plain) return { reference: plain[1], tag: true }
    if (typed.includes('%%')) return { logic: true }
    const bracketed = /^\[([^\]]+)\]$/.exec(typed)
    return { reference: bracketed ? bracketed[1] : typed }
  }
  if (/\{%|\{\{\s*[#/^!>]|\{\{\s*else\b/.test(typed)) return { logic: true }
  const opens = (typed.match(/\{\{/g) || []).length
  if (opens > 1) return several
  let inner = typed, tag = false
  if (opens === 1) {
    if (!typed.startsWith('{{')) return { error: 'Paste just the merge tag, without other text around it.' }
    if (!typed.endsWith('}}')) return { error: typed.includes('}}') ? 'Paste just the merge tag, without other text around it.' : 'Paste the whole merge tag, from {{ to }}.' }
    // {{{x}}} is a field printed without escaping; {{${x}}} (Braze) ends in three braces too, one of them its own.
    const triple = typed.startsWith('{{{') && typed.endsWith('}}}')
    inner = typed.slice(triple ? 3 : 2, triple ? -3 : -2).trim(); tag = true
  } else if (/\}\}/.test(typed)) return { error: 'Paste the whole merge tag, from {{ to }}.' }
  const parts = splitFilters(inner)
  // Outside a tag, a quote or a | is just a character a name can't have ("That isn’t a field"); inside one, it's code.
  if (!parts || parts.some(part => !part)) return tag ? { logic: true } : { reference: inner }
  let [reference, ...filters] = parts
  // Klaviyo reads a profile property with lookup, one step at a time: person|lookup:'brand'|lookup:'primaryColor'.
  while (esp === 'klaviyo' && /^person(?:\|lookup:'[^']*')*$/.test(reference) && filters.length) {
    const lookup = /^lookup\s*:\s*(['"])([^'"]+)\1$/.exec(filters[0])
    if (!lookup) break
    reference = `${reference}|lookup:'${lookup[2]}'`; filters = filters.slice(1)
  }
  if (filters.some(filter => !/^default\s*(?::|\(|$)/.test(filter))) return { logic: true }
  // Inside a tag, a space outside a name's own quotes or ${…} is a helper with arguments: {{defaultIfEmpty a 'b'}}.
  if (tag && /\s/.test(reference.replace(/\$\{[^}]*\}/g, '').replace(/'[^']*'/g, ''))) return { logic: true }
  return { reference, tag }
}

/** A field typed or pasted → { value } in its stored form, or { error } in plain words. */
export function brandField(esp, input) {
  const platform = BRAND_PLATFORMS[esp]
  if (!platform) return { error: brandPlatformLimit(esp, 'text') }
  const example = platform.example
  const typed = typeof input === 'string' ? input.trim() : ''
  if (!typed) return { error: `Enter the ${platform.name} field this value comes from, like ${example}.` }
  const unwrapped = unwrapTag(esp, typed)
  if (unwrapped.error) return { error: `${unwrapped.error} Use a single field, like ${example}.` }
  if (unwrapped.logic) return { error: `Use a single field, like ${example}. Filters and logic aren’t supported here.` }
  const reference = unwrapped.reference.trim()
  const notAField = { error: `That isn’t a ${platform.name} field. Use a single field, like ${example}.` }
  if (esp === 'iterable') return reference.length <= 160 && FIELD.test(reference) && !forbidden(reference.split('.')) ? { value: reference } : notAField
  if (esp === 'klaviyo') {
    // Its four bare names, or a profile property by lookup, which works for any name (a dotted path is a lookup per step).
    if (KLAVIYO_BARE.has(reference)) return { value: reference }
    const lookups = /^person((?:\s*\|\s*lookup:'[^']*'){1,6})$/.exec(reference)
    const path = lookups ? [...lookups[1].matchAll(/lookup:'([^']*)'/g)].map(match => match[1]) : dotted(reference, 7) || (named(reference) ? [reference] : null)
    const steps = path && (path[0] === 'person' && !lookups ? path.slice(1) : path).map(named)
    return steps?.length && steps.every(Boolean) ? { value: `person${steps.map(step => `|lookup:'${step}'`).join('')}` } : notAField
  }
  if (esp === 'braze') {
    // A custom attribute, with a nested object's properties after it as Braze writes them: custom_attribute.${brand}.colors.
    const custom = /^custom_attribute\.\$\{([^{}]*)\}((?:\.[A-Za-z_][A-Za-z0-9_]*){0,5})$/.exec(reference)
    const standard = /^\$\{([^{}]*)\}$/.exec(reference)
    if (custom || standard) {
      const name = named((custom || standard)[1])
      if (!name) return notAField
      return { value: standard && BRAZE_STANDARD_NAMES.has(name) ? `\${${name}}` : `custom_attribute.\${${name}}${custom ? custom[2] : ''}` }
    }
    const path = dotted(reference)
    if (path) return { value: `custom_attribute.\${${path[0]}}.${path.slice(1).join('.')}` }
    const name = named(reference)
    if (!name) return notAField
    return { value: BRAZE_STANDARD_NAMES.has(name) ? `\${${name}}` : `custom_attribute.\${${name}}` }
  }
  if (esp === 'customerio') {
    const parts = reference.split('.')
    const path = CUSTOMERIO_ROOTS.has(parts[0]) ? parts : ['customer', ...parts]
    return path.length >= 2 && path.length <= 7 && path.every(part => SEGMENT.test(part)) && !forbidden(path) ? { value: path.join('.') } : notAField
  }
  if (esp === 'sfmc') return /^[A-Za-z0-9_][A-Za-z0-9 _-]{0,99}$/.test(reference) && !/\s$/.test(reference) ? { value: reference } : notAField
  return notAField
}

// ── As written ──────────────────────────────────────────────────────────────
// A brand value can also be the merge tag exactly as someone uses it, text around it included, on any platform:
// #{{button_color | default: '000000'}}. It goes out as written wherever the value is, with no check of what the
// platform prints: that's the tag's job. Only what would break the HTML around it is refused.
export const BRAND_CODE_MAX = 300
const CODE_SYNTAX = /\{\{|\{%|%%|\}\}|%\}|\*\||\[\[/
/** A merge tag as written → { value } (trimmed), or { error } in plain words. */
export function brandCode(input) {
  const code = typeof input === 'string' ? input.trim() : ''
  if (!code) return { error: 'Paste the merge tag as you use it, like #{{button_color | default: \'000000\'}}.' }
  if (/["<>]/.test(code)) return { error: 'A merge tag here can’t contain " < or >, which would break the email’s HTML. Use single quotes inside it.' }
  if (/[\x00-\x1f\x7f]/.test(code)) return { error: 'Keep the merge tag on one line.' }
  if (code.length > BRAND_CODE_MAX) return { error: `Keep the merge tag under ${BRAND_CODE_MAX} characters.` }
  return { value: code }
}
/** Every platform an email can go to by id, for as-written values. */
export const BRAND_CODE_ESPS = Object.keys(TAG_SOURCES)
/**
 * What someone entered for a platform → { value: { code } | { field } } or { error }. A merge tag (anything with a
 * template's delimiters), or anything for a platform Builder doesn't write checks for, goes out as written; a plain
 * field path is checked by Builder (brandField).
 */
export function brandSource(esp, input) {
  const typed = typeof input === 'string' ? input.trim() : ''
  if (!BRAND_PLATFORMS[esp] || CODE_SYNTAX.test(typed)) {
    const code = brandCode(typed)
    return code.error ? code : { value: { code: code.value } }
  }
  const field = brandField(esp, typed)
  return field.error ? field : { value: { field: field.value } }
}

const OWN_COLUMN = { iterable: 'iterable_syntax', braze: 'braze_syntax', customerio: 'customerio_syntax', sfmc: 'sfmc_syntax' }
/** A stored merge tag as this platform writes it: its own syntax, else Builder's default (services/eds2/personalize.js). */
export function brandTagSyntax(tag, esp) {
  const own = OWN_COLUMN[esp] ? tag?.[OWN_COLUMN[esp]] : tag?.esp_syntax?.[esp]
  if (typeof own === 'string' && own.trim()) return own.trim()
  const label = String(tag?.label || '')
  const slug = label.toLowerCase().replace(/\s+/g, '_')
  if (esp === 'iterable') return `{{${ITERABLE_FIELDS[tagKey(label)] || slug}}}`
  if (esp === 'braze') return brazeTag(label, slug)
  if (esp === 'customerio') return `{{ customer.${tagKey(label)} }}`
  if (esp === 'sfmc') return label.trim() ? `%%=AttributeValue('${label.trim()}')=%%` : ''
  return platformTagSyntax(esp, label) || ''
}
/** The field a stored merge tag reads on this platform, read as a pasted tag is; null when it's more than one plain field. */
export function brandFieldFromTag(tag, esp) {
  const syntax = brandTagSyntax(tag, esp)
  return syntax ? brandField(esp, syntax).value || null : null
}

// ── Configuration ───────────────────────────────────────────────────────────
function normalizeV1(input) {
  if (!input || input.version !== 1 || input.provider !== 'iterable' || !input.bindings || Array.isArray(input.bindings) || typeof input.bindings !== 'object') fail('Dynamic branding must use the Iterable binding format')
  if (Object.keys(input.bindings).length > Object.keys(BRAND_BINDING_TYPES).length) fail('Too many dynamic brand values')
  const bindings = {}
  for (const [path, binding] of Object.entries(input.bindings)) {
    const type = Object.hasOwn(BRAND_BINDING_TYPES, path) && BRAND_BINDING_TYPES[path]
    if (!type || !binding || typeof binding !== 'object') fail(`Unsupported dynamic brand value: ${path}`)
    const field = binding.field
    if (typeof field !== 'string' || field.length > 160 || !FIELD.test(field) || field.split('.').some(key => FORBIDDEN.has(key))) fail(`${brandBindingLabel(path)}: enter a profile field path, not a merge-tag expression.`)
    const fallback = normalizeBrandFallback(path, binding.fallback)
    const normalized = { field, fallback }
    if (type === 'url') normalized.allowedHosts = cleanHosts(path, binding.allowedHosts, fallback)
    bindings[path] = normalized
  }
  return { version: 1, provider: 'iterable', bindings }
}
function normalizeV2(input) {
  if (!input.bindings || Array.isArray(input.bindings) || typeof input.bindings !== 'object') fail('Dynamic branding must list its brand values')
  if (Object.keys(input.bindings).length > Object.keys(BRAND_BINDING_TYPES).length) fail('Too many dynamic brand values')
  const bindings = {}
  for (const [path, binding] of Object.entries(input.bindings)) {
    const type = Object.hasOwn(BRAND_BINDING_TYPES, path) && BRAND_BINDING_TYPES[path]
    if (!type || !binding || typeof binding !== 'object') fail(`Unsupported dynamic brand value: ${path}`)
    const fallback = normalizeBrandFallback(path, binding.fallback)
    const normalized = { fallback }
    if (type === 'url') normalized.allowedHosts = cleanHosts(path, binding.allowedHosts, fallback)
    const given = binding.sources
    if (!given || typeof given !== 'object' || Array.isArray(given)) fail(`${brandBindingLabel(path)}: add the field a platform reads it from, or switch it to Static.`)
    const label = brandBindingLabel(path)
    const unknown = Object.keys(given).find(esp => !BRAND_CODE_ESPS.includes(esp))
    if (unknown) fail(`${label}: Builder doesn’t export to ${brandPlatformName(unknown)}.`)
    const sources = {}
    for (const esp of [...BRAND_PLATFORM_IDS, ...BRAND_CODE_ESPS.filter(id => !BRAND_PLATFORM_IDS.includes(id))]) {
      if (!Object.hasOwn(given, esp)) continue
      const source = given[esp], name = brandPlatformName(esp)
      if (!source || typeof source !== 'object') fail(`${label}: ${name} needs a merge tag or a field.`)
      let clean
      if (source.code !== undefined) {
        const code = brandCode(source.code)
        if (code.error) fail(`${label}, ${name}: ${code.error}`)
        clean = { code: code.value }
      } else {
        if (!BRAND_PLATFORMS[esp]) fail(`${label}, ${name}: paste the merge tag as you use it in ${name}.`)
        const field = brandField(esp, source.field)
        if (field.error) fail(`${label}, ${name}: ${field.error}`)
        clean = { field: field.value }
      }
      if (source.account !== undefined && source.account !== null && source.account !== '') {
        if (!isAccountId(source.account)) fail(`${label}: that ${name} account isn’t connected to this workspace.`)
        clean.account = source.account
      }
      if (source.tag !== undefined && source.tag !== null && source.tag !== '') {
        if (typeof source.tag !== 'string' || source.tag.length > 120 || /[\x00-\x1f\x7f]/.test(source.tag)) fail(`${label}: that ${name} merge tag’s name can’t be stored.`)
        clean.tag = source.tag
      }
      sources[esp] = clean
    }
    if (!Object.keys(sources).length) fail(`${brandBindingLabel(path)}: add the field a platform reads it from, or switch it to Static.`)
    normalized.sources = sources
    bindings[path] = normalized
  }
  return { version: 2, bindings }
}
/** A configuration checked, in the version it was given in: a saved version 1 stays exactly as it was. */
export function normalizeDynamicBranding(input) {
  if (input && typeof input === 'object' && input.version === 2) return normalizeV2(input)
  return normalizeV1(input)
}
/** Read as version 2, whatever's stored: version 1's fields are Iterable's. Migrates on read, nothing is written. */
export function brandingConfig(value) {
  if (value === undefined || value === null) return { version: 2, bindings: {} }
  const config = normalizeDynamicBranding(value)
  if (config.version === 2) return config
  return { version: 2, bindings: Object.fromEntries(Object.entries(config.bindings).map(([path, { field, fallback, allowedHosts }]) => [path, { fallback, ...(allowedHosts ? { allowedHosts } : {}), sources: { iterable: { field } } }])) }
}
/** Called after normal token sanitization. Older clients preserve the bindings. */
export function applyDynamicBranding(tokens, input) {
  const source = Object.hasOwn(input, 'dynamic_branding') ? input.dynamic_branding : tokens.dynamic_branding
  if (source === undefined) return tokens
  const config = normalizeDynamicBranding(source)
  for (const [path, binding] of Object.entries(config.bindings)) setBrandValue(tokens, path, binding.fallback)
  tokens.dynamic_branding = config
  return tokens
}
export function dynamicBrandOptions(tokens, type) {
  return Object.keys(tokens?.dynamic_branding?.bindings || {}).filter(path => BRAND_BINDING_TYPES[path] === type)
}
/** The platforms a brand value comes from recipient data on, by name: [] when it's static. */
export function brandPlatformsOf(tokens, path) {
  const binding = tokens?.dynamic_branding?.bindings?.[path]
  if (!binding) return []
  if (tokens.dynamic_branding.version !== 2) return [BRAND_PLATFORMS.iterable.name]
  return Object.entries(binding.sources || {}).filter(([esp, source]) => source?.code !== undefined || !brandPlatformLimit(esp, BRAND_BINDING_TYPES[path])).map(([esp]) => brandPlatformName(esp))
}

/** The dynamic colours a button style or a single button can use, as $tokens references, with their names. */
export function dynamicColourChoices(tokens) {
  return dynamicBrandOptions(tokens, 'color').map(path => ({ value: `$tokens.${path}`, path, label: brandBindingLabel(path) }))
}
/** A colour that may be a reference to a design-system colour ($tokens.color.button_bg): its value in these tokens. */
export function resolveColour(tokens, value) {
  const path = brandReference(value)
  return path && BRAND_BINDING_TYPES[path] === 'color' ? brandValue(tokens, path) : value
}
/** Whether a stored colour is a reference to one of the design system's colours. */
export const isColourReference = value => !!brandReference(value) && BRAND_BINDING_TYPES[brandReference(value)] === 'color'

/** Resolve component defaults without losing configured binding identities when an editor saves them. */
export function brandAwareDefaults(value, tokens) {
  if (typeof value === 'string' && value.startsWith('$tokens.')) {
    const path = value.slice(8), resolved = brandValue(tokens, path)
    const expand = (item, key) => {
      if (tokens?.dynamic_branding?.bindings?.[key]) return `$tokens.${key}`
      if (Array.isArray(item)) return item.map((entry, index) => expand(entry, `${key}.${index}`))
      if (item && typeof item === 'object') return Object.fromEntries(Object.entries(item).map(([child, entry]) => [child, expand(entry, `${key}.${child}`)]))
      return item
    }
    return expand(resolved, path)
  }
  if (Array.isArray(value)) return value.map(item => brandAwareDefaults(item, tokens))
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, brandAwareDefaults(item, tokens)]))
  return value
}
export const brandBindingLabel = path => ({
  'color.primary': 'Primary color', 'color.secondary': 'Secondary color', 'color.accent': 'Accent color',
  'color.text': 'Text color', 'color.text_muted': 'Muted text', 'color.background': 'Page background',
  'color.surface': 'Section background', 'color.inverse': 'Inverse background', 'color.border': 'Borders',
  'color.link': 'Link color', 'color.button_bg': 'Button background', 'color.button_text': 'Button text',
  'logo.src': 'Logo image', 'logo.alt': 'Logo alternative text', 'logo.href': 'Logo link',
  'logo_on_dark.src': 'Dark-background logo image', 'logo_on_dark.alt': 'Dark-background logo alternative text',
  'logo_on_dark.href': 'Dark-background logo link', 'links.login': 'Login link', 'links.support': 'Support link',
  'brand_name': 'Partner name',
}[path] || `Text on ${path.replace('color_on.', '')}`)

// ── What an export does with them ───────────────────────────────────────────
const listed = items => items.length < 3 ? items.join(' and ') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`
const countOf = n => `${n} brand value${n === 1 ? '' : 's'}`

/** Which brand values an export to `esp` fills from recipient data, and which use their fallback and why. */
export function brandExportPlan(tokens, esp) {
  let config
  try { config = brandingConfig(tokens?.dynamic_branding) } catch { return { dynamic: [], fallback: [] } }
  const dynamic = [], fallback = []
  for (const [path, binding] of Object.entries(config.bindings)) {
    const limit = brandPlatformLimit(esp, BRAND_BINDING_TYPES[path])
    const source = binding.sources[esp]
    if (source && (source.code !== undefined || !limit)) dynamic.push(path)
    else fallback.push({ path, reason: source && limit ? limit : `${brandPlatformName(esp)} has no merge tag or field for it in Brand styles › Dynamic branding.` })
  }
  return { dynamic, fallback }
}

/** An export's note about the brand values that use their fallback, or null when none do. */
export function brandFallbackMessage(tokens, esp) {
  const { fallback } = brandExportPlan(tokens, esp)
  if (!fallback.length) return null
  const reasons = [...new Set(fallback.map(item => item.reason))]
  const labels = listed(fallback.map(item => brandBindingLabel(item.path)))
  return `${labels} ${fallback.length === 1 ? 'uses its' : 'use their'} fallback for every recipient in this export. ${reasons.join(' ')}`
}

/** What Share says about dynamic branding, as sentences; [] for a design system without it. */
export function brandShareNotes(tokens) {
  let config
  try { config = brandingConfig(tokens?.dynamic_branding) } catch { return [] }
  const paths = Object.keys(config.bindings)
  if (!paths.length) return []
  const platforms = BRAND_CODE_ESPS.filter(esp => brandExportPlan(tokens, esp).dynamic.length)
  if (!platforms.length) return [`${countOf(paths.length)} ${paths.length === 1 ? 'uses its' : 'use their'} fallback in every export: none has a field for a platform yet.`]
  const notes = [`Dynamic branding fills ${countOf(paths.length)} from recipient data in ${listed(platforms.map(brandPlatformName))}. Other exports, HTML included, use the fallbacks.`]
  for (const esp of platforms) {
    const { fallback } = brandExportPlan(tokens, esp)
    if (fallback.length) notes.push(`${brandPlatformName(esp)} uses the fallback for ${listed(fallback.map(item => brandBindingLabel(item.path)))}.`)
  }
  return notes
}
