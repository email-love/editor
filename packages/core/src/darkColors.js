/**
 * A design system's own dark mode colors (Brand styles › Dark mode).
 *
 * Dark mode is worked out color by color (darkByColour.js). A design system can now say, for any of its brand colors,
 * what that color becomes in dark mode: tokens.dark_color, keyed like tokens.color ({ primary: '#5DADE2' }). A role with
 * no entry is Automatic, the color darkByColour.js works out, as before. Nothing else is stored, so a design system with
 * none renders exactly as it did.
 *
 * Where an override applies. An email's colors are hex by the time dark mode reads them, so a color is known by its
 * value: an element whose light color is a brand color's takes that color's dark value.
 *  - Backgrounds (the page, bands, cards, cells, a button's fill) take it wherever they are, also where dark mode would
 *    have kept them (a navy band set to a lighter navy). What sits on one is then answered against its new color.
 *  - Words, links and lines take it wherever dark mode changes them: on a background that went dark, or one with an
 *    override. On a background that keeps its color (a yellow band), they keep theirs, as in light mode.
 *  - Words written in the design system's color for words on the page or on modules (color_on.background, color_on.surface)
 *    count as Text: a starter's body copy is often #000000 there while Text is #1A1A1A.
 *  - Two roles can share a value (Brand and Button both #18A0FB). Each place looks first at the roles that belong
 *    there: the page at Page background, a band at Component background, then the other background roles; words at
 *    Text, then Muted text and the brand colors; links at Links; lines at Borders. A button's fill looks only at Button
 *    and the brand colors (a white button on a navy band is not a white module), and its label only at Button text.
 *    Background roles never color words, nor words' roles backgrounds.
 *
 * The frontend's Brand styles › Dark mode shows the same answers (darkColorRows) and the readability of the pairs a
 * person chose (darkReadability), so this file needs nothing but darkByColour.js and the contrast helpers.
 */
import { hex6, isLightGround, darkGround, darkInk, darkLine, darkButton } from './darkByColour.js'
import { contrast } from './contrastGuard.js'
import { resolveColour } from './edsDynamicBranding.mjs'

/**
 * Which inboxes use them, said once where they're set (Brand styles › Dark mode). Apple's read the dark block; Outlook.com
 * and the Outlook phone apps read its [data-ogsc]/[data-ogsb] twins (darkByColour.js); the others choose their own.
 */
export const DARK_CLIENTS = 'Dark mode colors work in Apple Mail, iOS Mail, Outlook for Mac, Outlook.com and the Outlook phone apps. Gmail, Outlook on Windows and some other apps choose their own dark colors, so check each email with the moon toggle in the editor.'

/** Where a design system keeps them. */
export const DARK_COLOR = 'dark_color'
// The export's dark-mode colors when a design system has none of its own (housemjml.js DEFAULT_DARK; a test keeps them equal).
export const DEFAULT_DARK_COLORS = Object.freeze({ page: '#000000', container: '#1f1f1f', text: '#ffffff', link: '#ffffff', buttonBg: '#ffffff', buttonText: '#000000' })

// The standard roles (frontend brandPalette.js COLOUR_ROLES), in their order.
export const COLOR_ROLES = ['primary', 'button_bg', 'button_text', 'text', 'text_muted', 'link', 'background', 'surface', 'inverse', 'secondary', 'accent', 'border']
const GROUND_ROLES = ['background', 'surface', 'inverse', 'secondary', 'primary', 'accent', 'button_bg']
const INK_ROLES = ['text', 'text_muted', 'primary', 'accent', 'secondary', 'link', 'button_text', 'border']
// Each place, the roles it looks at first; then the rest of its kind in the standard order, then any the design system added.
const FIRST = {
  page: ['background', 'surface'], band: ['surface', 'background', 'inverse', 'secondary', 'primary', 'accent'], fill: ['button_bg'],
  words: ['text', 'text_muted', 'primary', 'accent', 'secondary'], link: ['link', 'text', 'text_muted', 'primary', 'accent', 'secondary'],
  label: ['button_text'], line: ['border', 'text_muted', 'text'],
}
const KIND = { page: 'ground', band: 'ground', fill: 'ground', words: 'ink', link: 'ink', label: 'ink', line: 'ink' }
// Words never look at a button label's role, nor a band at the button's fill: those are their own (a white label is not white copy).
const NEVER = { band: ['button_bg'], words: ['button_text', 'link', 'border'], link: ['button_text', 'border'], line: ['button_text', 'link'], page: ['inverse', 'secondary', 'primary', 'accent', 'button_bg'] }
const HEX = /^#[0-9a-f]{6}$/i
const plain = value => !!value && typeof value === 'object' && !Array.isArray(value)

/** The overrides a design system has, for roles it has: { role: '#RRGGBB' }. Anything else in tokens.dark_color is ignored. */
export function darkOverrides(tokens) {
  const own = plain(tokens?.[DARK_COLOR]) ? tokens[DARK_COLOR] : {}
  const color = plain(tokens?.color) ? tokens.color : {}
  return Object.fromEntries(Object.entries(own).filter(([role, value]) => Object.hasOwn(color, role) && typeof value === 'string' && HEX.test(value)).map(([role, value]) => [role, value.toUpperCase()]))
}

// A button's fill and label look only at these: never at a page or module color that happens to be the same (white).
const ONLY = { fill: ['button_bg', 'primary', 'accent', 'secondary'], label: ['button_text'] }
const orderOf = (where, roles) => {
  if (ONLY[where]) return ONLY[where]
  const kind = KIND[where] === 'ground' ? GROUND_ROLES : INK_ROLES
  const custom = roles.filter(role => !COLOR_ROLES.includes(role))
  return [...new Set([...FIRST[where], ...kind, ...custom])].filter(role => !(NEVER[where] || []).includes(role))
}

/**
 * The lookups dark mode makes (darkByColour.js reads dark.brand), or null when the design system has no overrides.
 *   ground(hex, 'page' | 'band' | 'fill') and ink(hex, 'words' | 'link' | 'label' | 'line') → '#rrggbb' or null
 *   from(hex, where) → the role whose override it is, or null; link: the Links override, or null.
 * skip: a role to leave out (what Automatic would be for it).
 */
export function darkBrand(tokens, { skip = null } = {}) {
  const own = darkOverrides(tokens)
  if (skip) delete own[skip]
  if (!Object.keys(own).length) return null
  const roles = Object.keys(tokens.color || {})
  const lightOf = role => hex6(tokens.color[role])
  // Words on the page and on modules are often written in the design system's words color for them (color_on.background,
  // color_on.surface), not in Text's own value: those are Text too, wherever words are answered.
  const alias = { text: [tokens.color_on?.background, tokens.color_on?.surface].map(hex6).filter(Boolean) }
  const matches = (role, value, where) => lightOf(role) === value || (KIND[where] === 'ink' && where !== 'label' && (alias[role] || []).includes(value))
  const from = (hex, where) => {
    const value = hex6(hex)
    if (!value || !KIND[where]) return null
    return orderOf(where, roles).find(role => own[role] && matches(role, value, where)) || null
  }
  const answer = (hex, where) => { const role = from(hex, where); return role ? own[role].toLowerCase() : null }
  return { ground: answer, ink: answer, from, link: own.link ? own.link.toLowerCase() : null }
}

/** The six base dark colors, references resolved, with the design system's overrides attached (darkBrand), as render.js gives them. */
export function darkBase(tokens, brand = darkBrand(tokens)) {
  const own = plain(tokens?.dark) ? Object.fromEntries(Object.entries(tokens.dark).map(([key, value]) => [key, resolveColour(tokens, value)])) : {}
  const dark = { ...DEFAULT_DARK_COLORS, ...own }
  return brand ? { ...dark, brand } : dark
}

const up = value => (hex6(value) || '').toUpperCase() || null
const textOn = (tokens, role) => tokens.color_on?.[role] ?? tokens.color?.text

/**
 * What each brand color becomes in dark mode, at the place it's usually seen, as the export works it out with these
 * overrides: { role: { dark: '#RRGGBB', kept, from } }. kept: dark mode leaves it as it is; from: the role whose override
 * it is (its own, or one that shares its value). Words, links and lines are answered on a Component background.
 */
function evaluate(tokens, brand) {
  const color = tokens.color || {}, dark = darkBase(tokens, brand)
  const page = hex6(color.background)
  const pageDark = (brand && page && brand.ground(page, 'page')) || (page && isLightGround(page) ? dark.page : null)
  const groundOf = role => {
    const light = hex6(color[role])
    if (!light) return null
    if (role === 'background') return pageDark
    return darkGround(light, dark, { page, under: pageDark })
  }
  const surface = hex6(color.surface) ? groundOf('surface') : pageDark
  const button = hex6(color.button_bg) ? (surface || brand ? darkButton(color.button_bg, color.button_text || '#ffffff', surface, dark) : null) : null
  const out = {}
  for (const role of Object.keys(color)) {
    const light = hex6(color[role])
    if (!light) continue
    let value, where
    if (role === 'button_bg') { value = button?.background; where = 'fill' }
    else if (role === 'button_text') { value = button?.color; where = 'label' }
    else if (role === 'link') { value = surface || brand?.link ? darkInk(null, surface, dark, { link: true }) : null; where = 'link' }
    else if (role === 'border') { value = surface ? darkLine(light, surface, dark) : null; where = 'line' }
    else if (['text', 'text_muted'].includes(role)) { value = surface ? darkInk(light, surface, dark) : null; where = 'words' }
    else { value = groundOf(role); where = role === 'background' ? 'page' : 'band' }
    // Every link takes the Links color, whatever its own (housemjml.js colourWords), so only Links' override reaches one.
    const from = role === 'link' ? (brand?.link ? 'link' : null) : brand?.from(light, where) || null
    out[role] = { dark: up(value) || light.toUpperCase(), kept: !value || up(value) === light.toUpperCase(), from }
  }
  return out
}

/**
 * Brand styles › Dark mode, a row per brand color: [{ role, light, automatic, own, dark, from }]. own: the override the
 * design system set (null: Automatic); dark: what emails use; from: the role whose override that is, when it isn't own.
 */
export function darkColorRows(tokens) {
  const own = darkOverrides(tokens)
  const shown = evaluate(tokens, darkBrand(tokens))
  const roles = [...COLOR_ROLES, ...Object.keys(tokens?.color || {}).filter(role => !COLOR_ROLES.includes(role))].filter(role => shown[role])
  return roles.map(role => {
    const automatic = evaluate(tokens, darkBrand(tokens, { skip: role }))[role]
    const value = shown[role]
    return { role, light: up(tokens.color[role]), automatic: automatic.dark, own: own[role] || null, dark: value.dark, ...(value.from && value.from !== role ? { from: value.from } : {}) }
  })
}

// The pairs a reader reads: words on the page and on modules, links, the button's label, and words on bands with a color of their own.
const PAIRS = [
  { ink: 'text', on: 'background', where: 'words', label: 'Text on Page background' },
  { ink: 'text', on: 'surface', where: 'words', label: 'Text on Component background' },
  { ink: 'text_muted', on: 'surface', where: 'words', label: 'Muted text on Component background' },
  { ink: 'link', on: 'surface', where: 'link', label: 'Links on Component background' },
]
const BANDS = ['inverse', 'primary', 'secondary', 'accent']
const NAMES = { inverse: 'Dark background', primary: 'Brand', secondary: 'Secondary', accent: 'Accent' }
/** Large text (WCAG: 24px, or 18.66px bold) needs 3:1, the rest 4.5:1. */
export const needFor = (size, weight) => Number(size) >= 24 || (Number(size) >= 18.66 && Number(weight) >= 700) ? 3 : 4.5

/**
 * The pairs that read under what they need in dark mode, where at least one side is a color someone chose:
 * [{ label, ink, ground, ratio, need, roles }]. The same answers the export gives (evaluate), on the same backgrounds.
 */
export function darkReadability(tokens) {
  const brand = darkBrand(tokens)
  if (!brand) return []
  const color = tokens.color || {}, dark = darkBase(tokens, brand), shown = evaluate(tokens, brand)
  const out = []
  const push = (label, ink, ground, need, roles) => {
    const a = hex6(ink), b = hex6(ground)
    if (!a || !b) return
    const ratio = Math.floor(contrast(a, b) * 10) / 10
    if (ratio < need) out.push({ label, ink: a.toUpperCase(), ground: b.toUpperCase(), ratio, need, roles })
  }
  for (const pair of PAIRS) {
    const ground = shown[pair.on], ink = shown[pair.ink], light = hex6(color[pair.ink])
    // A background dark mode leaves as it is, with no override, leaves its words as they are too: the light-mode pair.
    if (!ground || !ink || !light || (ground.kept && !ground.from)) continue
    // On a module the words were answered there already; on the page they're answered against the page.
    const value = pair.on === 'surface' ? ink.dark
      : pair.where === 'link' ? darkInk(null, ground.dark, dark, { link: true }) : darkInk(light, ground.dark, dark) || light
    const chosen = pair.where === 'link' ? !!brand.link : !!brand.from(light, pair.where)
    if (!ground.from && !chosen) continue
    push(pair.label, value, ground.dark, 4.5, [pair.ink, pair.on])
  }
  const b = tokens.button || {}
  if (shown.button_bg && shown.button_text && (shown.button_bg.from || shown.button_text.from)) push('Button text on Button', shown.button_text.dark, shown.button_bg.dark, needFor(b.font_size || 16, b.weight || 700), ['button_text', 'button_bg'])
  for (const role of BANDS) {
    const band = shown[role]
    // A band of its own only (its words named in color_on), or the Dark background; one that keeps its color reads as in light mode.
    if (!band || (role !== 'inverse' && !tokens.color_on?.[role]) || (band.kept && !band.from)) continue
    const words = hex6(textOn(tokens, role))
    if (!words) continue
    const ink = brand.ink(words, 'words') || darkInk(words, band.dark, dark) || words
    if (!band.from && !brand.from(words, 'words')) continue
    push(`Words on ${NAMES[role]}`, ink, band.dark, 4.5, [role])
  }
  return out
}

/**
 * One dark color set or put back to Automatic (value null), as Brand styles › Dark mode saves it, for the Assistants.
 * → { tokens, role, before, after } (before/after: the override, or null for Automatic) or { error } in a line.
 */
export function setDarkColor(tokens, role, value) {
  if (!plain(tokens?.color) || !Object.hasOwn(tokens.color, role) || !hex6(tokens.color[role])) return { error: `This design system has no brand color “${String(role).slice(0, 40)}”.` }
  if (value !== null && !(typeof value === 'string' && HEX.test(value))) return { error: 'A dark mode color is a hex value like #1F2A44, or Automatic.' }
  const own = plain(tokens[DARK_COLOR]) ? { ...tokens[DARK_COLOR] } : {}
  const before = own[role] && HEX.test(own[role]) ? own[role].toUpperCase() : null
  const after = value === null ? null : value.toUpperCase()
  if (after) own[role] = after; else delete own[role]
  const next = { ...tokens }
  if (Object.keys(own).length) next[DARK_COLOR] = own; else delete next[DARK_COLOR]
  return { tokens: next, role, before, after }
}
