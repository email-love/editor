/**
 * Space between sections and rounded corners (Brand styles › Layout; shared/edsSectionSpace.mjs has the rules).
 *
 *   arrangeSections(parts, blocks, tokens, phoneRules) → parts
 *
 * parts: each section's MJML in the email's order (render.js), blocks: the sections they came from.
 *  - Space: above each section after the first, a gap of its own space or the design system's: a full-width row of
 *    that height, in a color one of its neighbors already shows (gapColor), so it reads as space and never as a stripe
 *    of a third color; or, with rounded sections, see-through (eds-clear), so the page background shows between the
 *    cards. Phones get their own height (eds-gap-<px>, a phone rule). A section shown only to some recipients (Show
 *    when) takes its gap with it.
 *  - Corners: 'sections' rounds every section's outer row; 'edge' rounds the email's top corners on the first section
 *    and its bottom corners on the last. A full-width section (it bleeds to the screen's edges) stays square.
 *    Outlook on Windows draws them square.
 * Nothing set: the parts come back as they were.
 */
import { PADDING_SIDES, PADDING_SIDE_CODE, cleanPadding, outerPadding, sectionStyle, spaceAbove } from './edsSectionSpace.mjs'

const OUTER = /<mj-(?:wrapper|section)\b[^>]*>/
const BLEEDS = /\sfull-width="full-width"/
const attr = (tag, name, value) => new RegExp(`\\s${name}="[^"]*"`).test(tag)
  ? tag.replace(new RegExp(`\\s${name}="[^"]*"`), ` ${name}="${value}"`)
  : tag.replace(/\s*\/?>$/, end => ` ${name}="${value}"${end.includes('/') ? ' />' : '>'}`)
const addClass = (tag, name) => /\scss-class="/.test(tag) ? tag.replace(/\scss-class="([^"]*)"/, (whole, classes) => ` css-class="${classes} ${name}"`) : attr(tag, 'css-class', name)

/** The gap above a section: a row of that height. take: which neighbor's color it shows (the editor's canvas draws it so). */
function gap(space, clear, color, take = 'canvas') {
  const look = clear ? `css-class="eds-clear eds-gap eds-gap-${space.phone}"` : `background-color="${color}" css-class="eds-gap eds-gap-${space.phone} eds-gap-${take}"`
  return `<mj-wrapper padding="0px" ${look}><mj-section padding="0px"><mj-column><mj-spacer height="${space.desktop}px" /></mj-column></mj-section></mj-wrapper>`
}

// ── The gap's color (29 Nov 2026: every gap was painted the component background, white, between sections drawn on the
// page's grey, so each read as a white stripe, and as a gray band in dark mode). ─────────────────────────────────────
const ROW_TAG = /<(\/?)mj-(wrapper|section)\b([^>]*?)(\/?)>/g
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i
const upper = value => { const v = String(value || '').trim(); if (!HEX.test(v)) return null; return (v.length === 4 ? `#${[...v.slice(1)].map(c => c + c).join('')}` : v).toUpperCase() }
const attrOf = (tag, name) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1]
// A row's own padding on one edge (top or bottom), in px; the email's shell writes rows' padding as 0 where none is set.
function rowPadding(tag, edge) {
  const own = attrOf(tag, `padding-${edge}`)
  if (own !== undefined) return parseFloat(own) || 0
  const values = String(attrOf(tag, 'padding') ?? '0').trim().split(/\s+/).map(v => parseFloat(v) || 0)
  return edge === 'top' ? values[0] : values[2] ?? values[0]
}
// A row's color: its background color, 'picture' for a background picture (no one color), or null (it paints none).
// resolve: what a written color that isn't a hex is (a design token in a template: {{tokens.color.surface}}); its answer
// is kept when it's a hex, or a token reference still to be read.
const TOKEN_REF = /^\{\{\s*tokens\.[\w.]+\s*\}\}$/
const rowPaint = (tag, resolve) => {
  if (/\sbackground-url="[^"]+"/.test(tag)) return 'picture'
  const raw = attrOf(tag, 'background-color')
  if (upper(raw) || !raw || !resolve) return upper(raw)
  const value = String(resolve(raw.trim()) ?? '').trim()
  return upper(value) || (TOKEN_REF.test(value) ? value : null)
}

/**
 * What a section shows along its top or bottom edge, from its MJML (a section's render, or a component's template):
 * color, its outer row's, or, where that row has no padding on that edge, the color of the row inside it at that edge
 * when it has one (null: it paints none there, so the email's canvas shows; 'picture': a background picture); and room,
 * the space its rows leave on that edge before anything else is drawn, in px.
 */
export function sectionEdge(mjml, edge, { resolve = null } = {}) {
  const rows = []
  const stack = []
  for (const m of String(mjml || '').matchAll(ROW_TAG)) {
    const [, closing, tag, attrs, self] = m
    if (closing) { stack.pop(); continue }
    const row = { tag, attrs, children: [] }
    if (stack.length) stack.at(-1).children.push(row)
    else rows.push(row)
    if (!self) stack.push(row)
  }
  let row = edge === 'top' ? rows[0] : rows.at(-1)
  let color = null, room = 0
  while (row) {
    const paint = rowPaint(row.attrs, resolve)
    // A row of another color inside ends the room: its own padding is inside it, and it's what shows at the edge.
    if (paint && color && paint !== color) { color = paint; break }
    if (paint) color = paint
    const pad = rowPadding(row.attrs, edge)
    room += pad
    if (paint && pad > 0) break
    row = row.tag === 'wrapper' ? (edge === 'top' ? row.children[0] : row.children.at(-1)) : null
  }
  return { color, room }
}
/** The color a section shows along its top or bottom edge (sectionEdge). */
export const edgeColor = (mjml, edge, options) => sectionEdge(mjml, edge, options).color

/**
 * The gap's color, between a section above that shows `above` along its bottom edge and one below that shows `below`
 * along its top (edgeColor; null is the canvas). The rule: when both show the same color, the gap is that color, so the
 * two run on with space between. When they differ, the gap takes the color of the one that is the email's canvas (the
 * page, or the content area when the email draws one), else the one in the email's own page or component color, else
 * the canvas. So it is always one of the colors next to it, unless neither is one of the email's own. The gap's dark
 * mode follows by itself: dark mode is worked out color by color (darkByColour.js), so the same color goes the same dark.
 * → { color, take: 'above' | 'below' | 'canvas' }
 */
export function gapColor(above, below, { canvas, page, surface }) {
  const a = above && above !== 'picture' ? above : above === 'picture' ? null : canvas
  const b = below && below !== 'picture' ? below : below === 'picture' ? null : canvas
  if (a && a === b) return { color: a, take: a === canvas ? 'canvas' : 'below' }
  for (const own of [canvas, page, surface]) {
    if (!own) continue
    if (b === own) return { color: b, take: b === canvas ? 'canvas' : 'below' }
    if (a === own) return { color: a, take: a === canvas ? 'canvas' : 'above' }
  }
  return { color: canvas, take: 'canvas' }
}

/** The part with the gap before its section (inside its Show when code, when it has one). */
function before(part, row) {
  const lead = /^(\s*(?:<mj-raw>[\s\S]*?<\/mj-raw>\s*)*)/.exec(part)?.[1] || ''
  return `${lead}${row}\n${part.slice(lead.length)}`
}

// canvas: what shows behind a section with no color of its own, the email's content area when it draws one (render.js
// withContentArea), else the page.
export function arrangeSections(parts, blocks, tokens, phoneRules = [], { canvas = null } = {}) {
  const style = sectionStyle(tokens)
  const owned = (blocks || []).some((block, index) => index > 0 && block?.spaceAbove)
  if (!style.space && style.corners === 'square' && !owned) return parts
  const surface = upper(tokens?.color?.surface) || '#FFFFFF'
  const page = upper(tokens?.color?.background) || '#FFFFFF'
  const ground = { canvas: upper(canvas) || page, page, surface }
  const r = style.radius
  const heights = new Set()
  const out = parts.map((part, index) => {
    let next = part
    const corner = style.corners === 'sections' || parts.length === 1 ? `${r}px`
      : style.corners === 'edge' && index === 0 ? `${r}px ${r}px 0px 0px`
      : style.corners === 'edge' && index === parts.length - 1 ? `0px 0px ${r}px ${r}px` : null
    if (style.corners !== 'square' && corner && r > 0) next = next.replace(OUTER, tag => BLEEDS.test(tag) ? tag : addClass(attr(tag, 'border-radius', corner), 'eds-round'))
    const space = spaceAbove(blocks?.[index], index, style)
    if (space && (space.desktop > 0 || space.phone > 0)) {
      heights.add(space.phone)
      const { color, take } = gapColor(edgeColor(parts[index - 1], 'bottom'), edgeColor(part, 'top'), ground)
      next = before(next, gap(space, style.corners === 'sections', color, take))
    }
    return next
  })
  for (const height of heights) phoneRules.push(`.eds-gap-${height} div{height:${height}px !important;line-height:${height}px !important;}`)
  return out
}

const ROW_COLOR = /<mj-section\b[^>]*>/g
const hex = tag => /\sbackground-color="(#[0-9a-f]{3,8})"/i.exec(tag)?.[1]?.toUpperCase() || null
/**
 * A section's own padding (block.padding, shared/edsSectionSpace.mjs) on its outer row, after its MJML is drawn: each side
 * it sets as that side's padding (the component's own stays on the rest), and its phone sides as the phone classes the
 * render turns into phone CSS (figma-mobile-pt-N…, figmaResponsive.js). The padding is the section's color: an outer
 * wrapper with no color of its own takes its rows' color when they all share one, so the space is drawn in the band's
 * color, not the email's. Nothing set: the MJML comes back as it was.
 */
export function withSectionPadding(mjml, padding) {
  const own = cleanPadding(padding).value
  if (!own) return mjml
  return String(mjml).replace(OUTER, tag => {
    let next = tag
    for (const side of PADDING_SIDES) if (own[side] !== undefined) next = attr(next, `padding-${side}`, `${own[side]}px`)
    if (own.phone) {
      const classes = (/\scss-class="([^"]*)"/.exec(next)?.[1] || '').split(/\s+/).filter(Boolean)
        .filter(token => !Object.keys(own.phone).some(side => new RegExp(`^figma-mobile-p${PADDING_SIDE_CODE[side]}-`).test(token)))
      for (const side of PADDING_SIDES) if (own.phone[side] !== undefined) classes.push(`figma-mobile-p${PADDING_SIDE_CODE[side]}-${own.phone[side]}`)
      next = attr(next, 'css-class', classes.join(' '))
    }
    // The padding in the band's color: a wrapper with none of its own takes its rows' one shared color.
    if (/^<mj-wrapper\b/.test(next) && !hex(next) && !/\sbackground-url="/.test(next)) {
      const colors = [...String(mjml).slice(tag.length).matchAll(ROW_COLOR)].map(m => hex(m[0]))
      if (colors.length && colors.every(color => color && color === colors[0])) next = attr(next, 'background-color', colors[0])
    }
    return next
  })
}

export { outerPadding }
