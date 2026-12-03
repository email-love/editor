import { createHash } from 'node:crypto'
import { BRAND_BINDING_TYPES, brandValue, setBrandValue, brandReference, brandingConfig, brandPlatformLimit, brandAwareDefaults, DynamicBrandingError } from './edsDynamicBranding.mjs'

const escape = value => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
/** Only field paths and our own bounded patterns enter Handlebars. No user expressions. */
export function iterableBrandExpression(path, binding, { bareHex = false } = {}) {
  const type = BRAND_BINDING_TYPES[path]
  if (type === 'color' && bareHex) {
    // Version 2: a colour with or without its '#' (some store 5B57F5), written with one.
    const fallback = escape(binding.fallback), field = binding.field
    return `{{#if ${field}.length}}{{#lt ${field}.length 1001}}{{#ifMatchesRegexStr ${field} '#[0-9A-Fa-f]{6}'}}{{${field}}}{{else}}{{#ifMatchesRegexStr ${field} '[0-9A-Fa-f]{6}'}}#{{${field}}}{{else}}${fallback}{{/ifMatchesRegexStr}}{{/ifMatchesRegexStr}}{{else}}${fallback}{{/lt}}{{else}}${fallback}{{/if}}`
  }
  const pattern = type === 'color' ? '#[0-9A-Fa-f]{6}' : type === 'text' ? '[^\\x00-\\x1f\\x7f<>\\x22{}]{1,80}'
    : `https://(${binding.allowedHosts.map(host => host.replaceAll('.', '[.]')).join('|')})([/?#][A-Za-z0-9._~:/?#@!$&()*+,;=%-]{0,700})?`
  // Escape quotes for a Handlebars string literal, not HTML (the syntax is parsed first by Iterable).
  const literal = pattern.replaceAll("'", "\\'")
  const fallback = escape(binding.fallback)
  // Iterable limits regex comparator values to 1,000 characters. Guard the value
  // before invoking that helper, including absent/non-string profile values.
  return `{{#if ${binding.field}.length}}{{#lt ${binding.field}.length 1001}}{{#ifMatchesRegexStr ${binding.field} '${literal}'}}{{${binding.field}}}{{else}}${fallback}{{/ifMatchesRegexStr}}{{else}}${fallback}{{/lt}}{{else}}${fallback}{{/if}}`
}

// The other platforms. Each check makes the same promises as Iterable's where its language allows: a colour is six hex
// digits, a URL is https on one of the allowed hosts with only URL characters after it, text is short plain text, and
// anything missing or failing is the fallback. Only the stored field and Builder's own literals go in, never a person's
// code, and nothing written here has a double quote, < or >, so it can sit in any attribute and survive the export steps.
const HEX_DIGITS = [...'0123456789abcdef']
// Iterable's URL characters, lower case: the value is lower-cased before they're taken out.
const URL_CHARACTERS = [...'abcdefghijklmnopqrstuvwxyz0123456789._~:/?#@!$&()*+,;=%-']

/**
 * Liquid, as Braze and Customer.io run it. Customer.io fails a message whose Liquid reads a missing attribute, so each
 * step of the path is checked first with {% if %}, the form its docs give for both Liquid versions; Braze reads a missing
 * attribute as blank. The value is read with {% capture %}, which holds what an ordinary output tag prints, so no merge tag
 * sits inside another tag. With no regular expressions, a value's characters are checked by taking out every allowed one
 * and seeing nothing is left. Braze runs filters only in assign and operators only in if, which this keeps to throughout.
 * A colour may come with or without its '#' and is written with one.
 */
function liquidExpression(read, guards, type, binding) {
  const remove = characters => characters.map(character => ` | remove: '${character}'`).join('')
  let check
  if (type === 'color') {
    check = `{% assign eml_h = eml_v | slice: 0, 1 %}{% if eml_h == '#' %}{% assign eml_s = eml_v | slice: 1, 7 %}{% else %}{% assign eml_s = eml_v %}{% endif %}{% assign eml_n = eml_s | size %}{% assign eml_r = eml_s | downcase${remove(HEX_DIGITS)} %}{% if eml_n == 6 and eml_r == '' %}{% assign eml_ok = true %}{% endif %}`
  } else if (type === 'url') {
    const hosts = binding.allowedHosts.map(host => {
      const prefix = `https://${host}`
      return `{% assign eml_p = eml_v | slice: 0, ${prefix.length} %}{% assign eml_c = eml_v | slice: ${prefix.length}, 1 %}{% if eml_p == '${prefix}' %}{% if eml_c == '' or eml_c == '/' or eml_c == '?' or eml_c == '#' %}{% assign eml_ok = true %}{% endif %}{% endif %}`
    }).join('')
    check = `{% assign eml_x = eml_v | slice: 800, 1 %}{% assign eml_r = eml_v | downcase${remove(URL_CHARACTERS)} %}{% if eml_x == '' and eml_r == '' %}${hosts}{% endif %}`
  } else {
    // Text that escaping would change (& ' " < >) uses the fallback, as does a line break or a brace.
    check = `{% assign eml_x = eml_v | slice: 80, 1 %}{% assign eml_e = eml_v | escape %}{% assign eml_l = eml_v | strip_newlines %}{% if eml_v != '' and eml_x == '' and eml_e == eml_v and eml_l == eml_v %}{% unless eml_v contains '{' or eml_v contains '}' %}{% assign eml_ok = true %}{% endunless %}{% endif %}`
  }
  const value = type === 'url' ? "{{ eml_v | replace: '&', '&amp;' }}" : type === 'color' ? '#{{ eml_s }}' : '{{ eml_v }}'
  return `{% assign eml_ok = false %}{% assign eml_v = '' %}${guards.map(guard => `{% if ${guard} %}`).join('')}{% capture eml_v %}{{${read}}}{% endcapture %}${'{% endif %}'.repeat(guards.length)}${check}{% if eml_ok %}${value}{% else %}${escape(binding.fallback)}{% endif %}`
}

/**
 * Klaviyo's Django: no assign, so the value is held with {% with %}, and no slice on text, so a prefix is checked by
 * taking it off and putting it back, and lengths with its lte filter rather than <, which nothing here writes. Filter
 * arguments follow the colon with no space, which Klaviyo requires. Its output
 * is HTML-escaped (autoescape is on), so text needs no character check beyond braces.
 */
function djangoExpression(read, type, binding) {
  const remove = characters => characters.map(character => `|remove:'${character}'`).join('')
  const fallback = escape(binding.fallback)
  const open = `{% with eml_v=${read}|default:'' %}`
  // A colour with its '#', or without it (written with one).
  if (type === 'color') return `${open}{% if eml_v|length == 7 and eml_v|remove:'#'|length == 6 and eml_v|remove_first:'#'|prepend:'#' == eml_v and eml_v|lower|remove:'#'${remove(HEX_DIGITS)} == '' %}{{ eml_v }}{% elif eml_v|length == 6 and eml_v|lower${remove(HEX_DIGITS)} == '' %}#{{ eml_v }}{% else %}${fallback}{% endif %}{% endwith %}`
  if (type === 'url') {
    const prefixes = binding.allowedHosts.map(host => `https://${host}`)
    const ok = "eml_c == '' and eml_v|length|lte:800"
    // Django's {% if %} has no brackets, so each host is written out: (ok and prefix and what follows) or ...
    const terms = prefixes.flatMap((prefix, index) => {
      const rest = `eml_r${index}`, starts = `${rest}|prepend:'${prefix}' == eml_v`
      return [`${ok} and ${starts} and ${rest} == ''`, ...['/', '?', '#'].map(next => `${ok} and ${starts} and ${rest}|remove_first:'${next}'|prepend:'${next}' == ${rest}`)]
    }).join(' or ')
    const rests = prefixes.map((prefix, index) => `{% with eml_r${index}=eml_v|remove_first:'${prefix}' %}`).join('')
    return `${open}{% with eml_c=eml_v|lower${remove(URL_CHARACTERS)} %}${rests}{% if ${terms} %}{{ eml_v }}{% else %}${fallback}{% endif %}${'{% endwith %}'.repeat(prefixes.length + 2)}`
  }
  return `${open}{% if eml_v and eml_v|length|lte:80 and eml_v|remove:'{'|remove:'}' == eml_v %}{{ eml_v }}{% else %}${fallback}{% endif %}{% endwith %}`
}

/**
 * Marketing Cloud's AMPscript: one inline function, as its inline form allows. AttributeValue() is empty for a missing
 * attribute, where a bare one would end the send; RegExMatch() (.NET regular expressions) gives the whole match or
 * nothing, and the match is what's written. IIf() works out both branches, so nothing in either has side effects. A link
 * goes through RedirectTo(), which Marketing Cloud tracks. A string's ' is doubled, and a % is kept apart so that no
 * %% or =%% can end the expression early.
 */
const ampString = text => {
  const quoted = part => `'${part.replace(/'/g, "''")}'`
  const value = String(text)
  return value.includes('%') ? `Concat(${value.split('%').map(quoted).join(",'%',")})` : quoted(value)
}
/** The .NET regular expression a Marketing Cloud value must match whole (exported for its tests). */
export const ampscriptPattern = (type, binding) => type === 'color' ? '^#?([0-9A-Fa-f]{6})$'
  : type === 'url' ? `^https://(?:${binding.allowedHosts.map(host => host.replaceAll('.', '[.]')).join('|')})(?:[/?#][A-Za-z0-9._~:/?#@!$&()*+,;=%-]{0,700})?$`
  : '^[^\\x00-\\x1f\\x7f\\x3c\\x3e\\x22{}]{1,80}$'
function ampscriptExpression(name, type, binding) {
  const read = `Concat(AttributeValue(${ampString(name)}),'')`
  const match = `RegExMatch(${read},${ampString(ampscriptPattern(type, binding))},0)`
  if (type === 'color') {
    const digits = `RegExMatch(${read},${ampString(ampscriptPattern(type, binding))},1)`
    return { expression: `%%=IIF(Empty(${digits}),${ampString(binding.fallback)},Concat('#',${digits}))=%%` }
  }
  if (type === 'text') return { expression: `%%=IIF(Empty(${match}),${ampString(escape(binding.fallback))},Replace(${match},'&','&amp;'))=%%` }
  const expression = `%%=IIF(Empty(${match}),${ampString(type === 'url' ? escape(binding.fallback) : binding.fallback)},${match})=%%`
  return type === 'url' ? { expression, href: `%%=RedirectTo(IIF(Empty(${match}),${ampString(binding.fallback)},${match}))=%%` } : { expression }
}

/** Customer.io: each step of an attribute's path, checked before it's read. customer itself is always there. */
const customerioGuards = field => field.split('.').slice(1).map((_, index, parts) => [field.split('.')[0], ...parts.slice(0, index + 1)].join('.'))

/**
 * What an export to `esp` writes for a brand value: { expression, href? }, or null when it can't. source is { code }, a
 * merge tag as written, which goes out exactly as it is on any platform, or { field }, which Builder checks. A string is
 * a field (as before). legacy: a version 1 configuration, whose Iterable output stays byte for byte as it was.
 */
export function brandExpression(esp, path, binding, source, { legacy = false } = {}) {
  const type = BRAND_BINDING_TYPES[path]
  const given = typeof source === 'string' ? { field: source } : source
  if (!type || !given) return null
  if (typeof given.code === 'string' && given.code) return { expression: given.code, asWritten: true }
  const field = given.field
  if (!field || brandPlatformLimit(esp, type)) return null
  if (esp === 'iterable') return { expression: iterableBrandExpression(path, { field, fallback: binding.fallback, ...(binding.allowedHosts ? { allowedHosts: binding.allowedHosts } : {}) }, { bareHex: !legacy }) }
  if (esp === 'klaviyo') return { expression: djangoExpression(field, type, binding) }
  if (esp === 'braze') return { expression: liquidExpression(field, [], type, binding) }
  if (esp === 'customerio') return { expression: liquidExpression(field, customerioGuards(field), type, binding) }
  if (esp === 'sfmc') return ampscriptExpression(field, type, binding)
  return null
}

/**
 * Valid compiler inputs carry token identity through CSS/VML compilation. Never replace fallback hexes.
 * → null (nothing dynamic, or a preview), or { tokens, manifest, fallbacks }: manifest has the values this platform reads
 * from recipient data; fallbacks, the paths it can't (no field for it, or a platform or kind of value Builder can't check
 * there), which keep their fallback and are said in the export's warnings.
 */
export function prepareDynamicBranding(tokens, document, destination, components = []) {
  if (!tokens.dynamic_branding) return null
  const config = brandingConfig(tokens.dynamic_branding)
  const entries = Object.entries(config.bindings)
  if (!entries.length || destination === 'example') return null
  const output = structuredClone(tokens), manifest = [], fallbacks = []
  const source = JSON.stringify([tokens, document, components]).toLowerCase()
  const taken = new Set()
  for (const [path, binding] of entries) {
    const type = BRAND_BINDING_TYPES[path]
    const written = brandExpression(destination, path, binding, binding.sources[destination], { legacy: tokens.dynamic_branding.version === 1 })
    if (!written) { fallbacks.push(path); continue }
    let marker
    for (let counter = 0; counter < 1000; counter++) {
      const hash = createHash('sha256').update(`${path}:${counter}:${source.length}`).digest('hex')
      marker = type === 'color' ? `#${hash.slice(0, 6)}` : type === 'url' ? `https://brand-value.invalid/${hash.slice(0, 24)}` : `emlbrand${hash.slice(0, 24)}`
      const rgb = type === 'color' && [1, 3, 5].map(start => parseInt(marker.slice(start, start + 2), 16))
      const rgbCollision = rgb && new RegExp(`rgb\\(\\s*${rgb[0]}\\s*,\\s*${rgb[1]}\\s*,\\s*${rgb[2]}\\s*\\)`, 'i').test(source)
      if (!source.includes(marker.toLowerCase()) && !rgbCollision && !taken.has(marker) && !(type === 'color' && /^#(.)\1(.)\2(.)\3$/.test(marker))) break
      marker = null
    }
    if (!marker) throw new DynamicBrandingError('Could not safely prepare dynamic branding')
    taken.add(marker)
    setBrandValue(output, path, marker)
    manifest.push({ path, marker, expression: written.expression, ...(written.href ? { href: written.href } : {}), ...(written.asWritten ? { asWritten: true } : {}), fallback: binding.fallback })
  }
  return { tokens: manifest.length ? output : tokens, manifest, fallbacks }
}

/** Explicit token references and declared defaults retain their identity after field validation. */
export function dynamicFieldValues(component, values, rawFields, tokens, previewTokens) {
  const replace = (clean, raw, defaults) => {
    const path = brandReference(raw) || (brandReference(defaults) && raw === undefined ? defaults.slice(8) : null)
    if (path) return brandValue(tokens, path)
    if (Array.isArray(clean)) return clean.map((item, index) => replace(item, raw?.[index], defaults?.[index]))
    if (clean && typeof clean === 'object') return Object.fromEntries(Object.entries(clean).map(([key, item]) => [key, replace(item, raw?.[key], defaults?.[key])]))
    return clean
  }
  const output = { ...values }
  for (const field of component.fields || []) {
    output[field.key] = replace(values[field.key], rawFields?.[field.key], brandAwareDefaults(field.default, previewTokens))
    if (field.type === 'list' && field.item_fields && Array.isArray(output[field.key])) output[field.key] = output[field.key].map((item, index) => dynamicFieldValues({ fields: field.item_fields }, item, rawFields?.[field.key]?.[index], tokens, previewTokens))
  }
  return output
}

export function finishDynamicBranding(source, manifest = []) {
  let output = source
  for (const { marker, expression, href } of manifest) {
    // A platform that tracks a link only through its own function (Marketing Cloud's RedirectTo) gets that in an href.
    if (href) output = output.split(`href="${marker}"`).join(`href="${href}"`)
    if (marker.startsWith('#')) {
      output = output.replace(new RegExp(marker, 'gi'), () => expression)
      // CSS serializers may expand hex into rgb().
      const rgb = [1, 3, 5].map(start => parseInt(marker.slice(start, start + 2), 16))
      output = output.replace(new RegExp(`rgb\\(\\s*${rgb[0]}\\s*,\\s*${rgb[1]}\\s*,\\s*${rgb[2]}\\s*\\)`, 'gi'), () => expression)
    } else output = output.split(marker).join(expression)
  }
  return output
}

/** QA measures the real fallback palette, never temporary compiler colours. */
export function previewDynamicBranding(source, manifest = []) {
  return finishDynamicBranding(source, manifest.map(({ path, marker, fallback }) => ({ path, marker, fallback, expression: escape(fallback) })))
}

/** Finished HTML as a recipient with the fallbacks gets it: what Gmail measures, not the length of the code that picks a value. */
export function brandingAtFallback(html, manifest = []) {
  let output = html
  for (const { expression, href, fallback } of manifest) {
    if (href) output = output.split(href).join(escape(fallback))
    output = output.split(expression).join(escape(fallback))
  }
  return output
}
