/**
 * The design system's dark mode logo (tokens.logo_on_dark), shown in place of its logo where the mail app can switch.
 * Show the dark mode logo where it works, and keep the logo as it is today everywhere else.
 *
 * Which mail apps switch. Apple Mail, iOS Mail and Outlook for Mac read @media (prefers-color-scheme: dark); Outlook.com
 * reads the [data-ogsb] twin of each rule (darkByColour.js darkSheet). The Gmail apps, Yahoo and Outlook for Windows read
 * neither, so they keep showing the logo with whatever it has for dark mode today (a plate drawn into it, logoPlate.js).
 *
 * How it stays hidden. The dark logo goes beside the logo inside the same cell, in a box that is display:none, with no
 * height or width and nothing showing past its edges (mso-hide:all, and left out of Outlook for Windows entirely by
 * <!--[if !mso]>). A client that ignores display:none still shows nothing: Outlook on the web showed both logos of a pair
 * hidden only by display:none (INDOCHINO, 9 Oct 2026). Only the dark rules open the box and hide the logo's own table.
 *
 * Steps:
 *  - askSwap(component, values, tokens): render.js, before a section is drawn. A header's picture that is the design
 *    system's logo (by its token, its address, or the plated copy an import made of it) is marked SWAP.
 *  - housemjml.js, where dark mode is worked out colour by colour: a marked picture on a background that goes dark gets
 *    swapRules (and SWAPPED instead of the tile or plate it would have had). Nothing else is marked SWAPPED.
 *  - withDarkLogoHead(mjml, tokens): render.js, once the house MJML is made. The dark logo's address goes in the
 *    email's head (a comment at the end of the dark mode block, which the house format keeps as written), so
 *    whatever compiles that MJML later can add the dark logo without the design system.
 *  - addDarkLogos(html, tokens?): after every compile (render.js, and emailExport/mjmlWrapper.js, which the export,
 *    the previews and the ESP pushes all compile through). Each SWAPPED cell gets its hidden dark logo, a copy of the
 *    logo's own table (same size, link, alignment and words for screen readers) with the dark logo's picture, placed
 *    before the logo's table. The comment comes out. Where the logo's picture is a plated copy an import made (the word
 *    on its band's colour with room round it), the dark logo is the logo's own width with that room round it as padding
 *    (plateSized), so its word is the same size and in the same place, and the cell keeps the plate's height.
 *
 * Fails safe. The rule that hides the logo names the dark logo's box right before it (div + table), so where a path
 * makes no box (Customer.io's editable export, Klaviyo's native one), dark mode keeps showing the logo. 23 Nov 2026: the
 * first release hid the logo with .cell>table alone, and the export (which compiled the MJML again, without the box)
 * left Apple Mail and Outlook.com with no logo in dark mode.
 */

export const SWAP = 'eds-swap'
export const SWAPPED = 'eds-dls'
export const DARK_BOX = 'eds-dlb'
export const DARK_META = 'eds-dark-logo'

const https = src => /^https:\/\/\S+$/i.test(String(src || '').trim())

/** How wide the logo shows, in px (the dark mode logo's own width, else the logo's), or null. */
export function logoWidthOf(tokens) {
  const width = Number(tokens?.logo_on_dark?.width) || Number(tokens?.logo?.width)
  return Number.isFinite(width) && width > 0 && width <= 640 ? Math.round(width) : null
}

/** The dark mode logo to show, or null: an https picture that isn't the logo itself. */
export function darkLogoOf(tokens) {
  const dark = String(tokens?.logo_on_dark?.src || '').trim()
  const logo = String(tokens?.logo?.src || '').trim()
  return https(dark) && dark !== logo ? dark : null
}

const isHeader = c => c?.category === 'header' || c?.zone === 'header' || /\bheader\b/i.test(c?.name || '')
const imageTag = (template, key) => new RegExp(`<mj-image\\b[^>]*src="\\{\\{\\s*${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.src\\s*\\}\\}"[^>]*>`).exec(template)?.[0]
const withClass = (tag, name) => /\scss-class="/.test(tag)
  ? tag.replace(/\scss-class="([^"]*)"/, (whole, classes) => ` css-class="${classes} ${name}"`)
  : tag.replace(/\s*\/?>$/, end => ` css-class="${name}"${end.includes('/') ? ' />' : '>'}`)

/**
 * A header component's pictures that are the design system's logo: [{ field, tag }]. The logo: a picture field showing
 * $tokens.logo.src or the logo's address; or, where the import marked the picture as the logo (eds-logo) or drew a plate
 * into it (eds-plated), the field's own picture, still unchanged. A picture someone changed to something else, or the
 * dark mode logo itself, is not. Shared with logoPlacement.js (the logo's position and link).
 */
export function headerLogos(component, values, tokens) {
  if (!isHeader(component) || !component?.template) return []
  const logo = String(tokens?.logo?.src || '').trim()
  const template = String(component.template)
  const out = []
  for (const f of (component.fields || []).filter(f => f.type === 'image')) {
    const tag = imageTag(template, f.key)
    if (!tag) continue
    const own = String(f.default?.src || '').trim()
    const shown = String((values?.[f.key] && typeof values[f.key] === 'object' ? values[f.key].src : null) ?? own).trim()
    const marked = /\bcss-class="[^"]*\beds-(?:logo|plated)\b/.test(tag)
    if (shown === '$tokens.logo.src' || (logo && shown === logo) || (marked && own && shown === own && !/logo_on_dark/.test(own))) out.push({ field: f, tag })
  }
  return out
}

/** A header component with the design system's logo marked SWAP, when the design system has a dark mode logo. → component */
export function askSwap(component, values, tokens) {
  if (!darkLogoOf(tokens)) return component
  let template = String(component?.template || '')
  for (const { tag } of headerLogos(component, values, tokens)) {
    if (new RegExp(`\\b${SWAP}\\b`).test(tag)) continue
    template = template.replace(tag, withClass(tag, SWAP))
  }
  return template === component?.template || !template ? component : { ...component, template }
}

/**
 * A row's pictures that show the design system's logo, marked SWAP too, when the design system has a dark mode logo:
 * a detached header is rows, and its logo kept the plate instead of the dark logo. Runs on a row's
 * drawn MJML, where each picture's address is written out. → mjml
 */
export function swapRowLogos(mjml, tokens) {
  const logo = String(tokens?.logo?.src || '').trim()
  if (!darkLogoOf(tokens) || !logo) return mjml
  const unescape = value => value.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'")
  return String(mjml).replace(/<mj-image\b[^>]*>/gi, tag => {
    // The editor's previews mark each picture's address (#eds-img-1); the export's has none.
    const src = /\ssrc="([^"]*)"/.exec(tag)?.[1]
    return src && unescape(src).trim().replace(/#eds-img-\d+$/, '') === logo && !new RegExp(`\\b${SWAP}\\b`).test(tag) ? withClass(tag, SWAP) : tag
  })
}

/** The dark rules for a swapped logo's cell (class h): its own table hidden (only when the dark logo's box is right
 * before it), the dark logo's box opened. */
export function swapRules(h) {
  return [
    [`.${h}>div.${DARK_BOX}+table`, 'display', 'none'],
    [`.${h}>div.${DARK_BOX}`, 'display', 'block'],
    [`.${h}>div.${DARK_BOX}`, 'max-height', 'none'],
    [`.${h}>div.${DARK_BOX}`, 'max-width', 'none'],
    [`.${h}>div.${DARK_BOX}`, 'overflow', 'visible'],
  ]
}

const BOX_STYLE = 'display:none;max-height:0;max-width:0;overflow:hidden;mso-hide:all;font-size:0;line-height:0;'

const attr = value => String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;')
// The address rides as a comment at the end of the dark mode block, which the house format keeps as written.
const DARK_BLOCK = '@media (prefers-color-scheme: dark){'
const COMMENT = new RegExp(`/\\*${DARK_META}:([^*]*)\\*/`, 'g')
const safe = value => String(value).replace(/\*\//g, '').replace(/[<>\s]/g, encodeURIComponent)

/** The MJML with the dark logo's address in its dark mode block, when it has a swapped logo and the design system a dark logo. */
export function withDarkLogoHead(mjml, tokens) {
  const dark = darkLogoOf(tokens)
  if (!dark || !mjml || !mjml.includes(SWAPPED) || mjml.includes(`/*${DARK_META}:`) || !mjml.includes(DARK_BLOCK)) return mjml
  const start = mjml.indexOf(DARK_BLOCK), end = mjml.indexOf('}</style>', start)
  if (end < 0) return mjml
  const width = logoWidthOf(tokens)
  return `${mjml.slice(0, end)}/*${DARK_META}:${safe(dark)}${width ? `|${width}` : ''}*/${mjml.slice(end)}`
}

/**
 * The dark logo's copy at the logo's own size, where the logo's picture is a band wider than the logo (a header drawn as
 * one picture, the logo in it): the dark logo at the logo's width, its band's height kept so nothing under it moves, its
 * height its own. Kept, it was the band's 640px wide and the dark logo showed five times the logo's size. A picture that is the logo's own size is as it was.
 */
function logoSized(table, width) {
  const img = /<img\b[^>]*>/i.exec(table)?.[0]
  const drawn = Number(/\swidth="(\d+(?:\.\d+)?)"/.exec(img || '')?.[1])
  if (!img || !width || !(drawn > width * 1.2)) return table
  const tall = Number(/\sheight="(\d+(?:\.\d+)?)"/.exec(img)?.[1])
  const sizedImg = img.replace(/\swidth="[^"]*"/, ` width="${width}"`).replace(/\sheight="[^"]*"/, ' height="auto"')
    .replace(/(\sstyle="[^"]*?)height:\s*\d+(?:\.\d+)?px;?/i, '$1height:auto;')
  // The size goes on the copy's own table: the export makes a full-width picture fluid (its cell and picture 100% wide),
  // which leaves the table as written, so the dark logo is 100% of a table the logo's width. Its band's height is the
  // table's too, the logo in the middle of it (a table cell's own place).
  const box = `width:${width}px;${tall > 0 ? `height:${Math.round(tall)}px;` : ''}`
  return table.replace(img, sizedImg).replace(/^<table\b[^>]*>/i, open => {
    const sized = /\sstyle="/.test(open) ? open.replace(/\sstyle="/, ` style="${box}`) : open.replace(/>$/, ` style="${box}">`)
    return /\swidth="/.test(sized) ? sized.replace(/\swidth="[^"]*"/, ` width="${width}"`) : sized.replace(/^<table\b/i, `<table width="${width}"`)
  })
}

/**
 * Where the logo's word sits inside a plated copy of the logo an import made (logoPlate.js platedLogo): the word at the
 * logo's own width, and the rest of the plate's width as room round it, the same on every side (a plate is the word with
 * equal room all round; a round one is as tall as it is wide). drawn: the plate's width in the email; width: the logo's.
 * → { left, right, top, bottom, round } in px, or null when the picture isn't wider than the logo or the logo would be
 * under PLATE_SHARE of it (no plate the import makes is that roomy, so the width isn't this word's).
 */
export const PLATE_SHARE = 0.45
// Under this share of the plate, the word is about as tall as it is wide and its plate is round (platedLogo's own rule).
const ROUND_SHARE = 0.58
export function plateRoom(drawn, width) {
  if (!(drawn > 0) || !(width > 0) || width >= drawn || width < drawn * PLATE_SHARE) return null
  const room = Math.round(drawn) - Math.round(width)
  const left = Math.floor(room / 2), right = room - left
  const round = width / drawn < ROUND_SHARE
  return { left, right, top: round ? null : left, bottom: round ? null : right, round }
}

/**
 * The dark logo's copy where the logo's picture is a plated copy (eds-plated: the logo drawn on its band's colour with room
 * round it): the dark logo is a tight wordmark, so at the plate's width its word showed about a fifth wider than the
 * light one and the plate's height was lost (the header band shrank, the logo hugged its top). Now the word is the logo's
 * own width, with the plate's room round it as padding, so the word is the same size in the same place and the cell is as
 * tall as the plate (a round plate: as tall as it is wide, the word in the middle). → table, or null when it isn't a plate.
 */
function plateSized(table, width) {
  const img = /<img\b[^>]*>/i.exec(table)?.[0]
  const drawn = Number(/\swidth="(\d+(?:\.\d+)?)"/.exec(img || '')?.[1])
  const room = img && plateRoom(drawn, width)
  if (!room) return null
  const plate = Math.round(drawn), word = Math.round(width)
  const sizedImg = img.replace(/\swidth="[^"]*"/, ` width="${word}"`).replace(/\sheight="[^"]*"/, ' height="auto"')
    .replace(/(\sstyle="[^"]*?)height:\s*\d+(?:\.\d+)?px;?/i, '$1height:auto;')
  const pad = room.round
    ? `width:${word}px;height:${plate}px;padding:0px ${room.right}px 0px ${room.left}px;vertical-align:middle;`
    : `width:${word}px;padding:${room.top}px ${room.right}px ${room.bottom}px ${room.left}px;`
  // The picture's own cell carries the room; the table stays the plate's width, so the copy lines up where the logo does.
  let cells = 0
  const padded = table.replace(img, sizedImg).replace(/<td\b[^>]*>(?=\s*(?:<a\b[^>]*>\s*)?<img\b)/i, open => {
    cells++
    const style = /\sstyle="([^"]*)"/.exec(open)?.[1]
    const kept = String(style || '').replace(/(?:^|;)\s*(?:width|height|padding|vertical-align)\s*:[^;]*/gi, '').replace(/^;+|;+$/g, '')
    const next = `${pad}${kept ? `${kept};` : ''}`
    return style === undefined ? open.replace(/>$/, ` style="${next}">`) : open.replace(/\sstyle="[^"]*"/, ` style="${next}"`)
  })
  if (!cells) return null
  return padded.replace(/^<table\b[^>]*>/i, open => {
    const box = `width:${plate}px;`
    const sized = /\sstyle="/.test(open) ? open.replace(/\sstyle="/, ` style="${box}`) : open.replace(/>$/, ` style="${box}">`)
    return /\swidth="/.test(sized) ? sized.replace(/\swidth="[^"]*"/, ` width="${plate}"`) : sized.replace(/^<table\b/i, `<table width="${plate}"`)
  })
}

const PLATED_CELL = /\bclass="[^"]*\beds-plated\b/
/** Whether a swapped cell's picture is a plated copy of the logo: marked eds-plated, and not the logo's own picture. */
function platedCell(open, table, tokens) {
  if (!PLATED_CELL.test(open)) return false
  const src = /<img\b[^>]*\ssrc="([^"]*)"/i.exec(table)?.[1]?.replace(/&amp;/g, '&').trim()
  const logo = String(tokens?.logo?.src || '').trim()
  return !(logo && src === logo)
}

/**
 * Each SWAPPED cell's hidden dark logo, right before the logo's own table: a copy of that table with the dark logo's
 * picture (and its alignment written on the table, since the box is a block of its own). The dark logo comes from the
 * design system (tokens) or the comment in the head, which is taken out either way. A cell that has its box already is
 * left as it is. An email with no dark logo, or no swapped cell, comes back as it was (less the comment). → html
 */
export function addDarkLogos(html, tokens) {
  if (!html || typeof html !== 'string') return html
  let fromHead = null
  const out = html.includes(DARK_META) ? html.replace(COMMENT, (whole, said) => { fromHead = fromHead || said.trim(); return '' }) : html
  const [headSrc = '', headWidth = ''] = String(fromHead || '').split('|')
  const dark = darkLogoOf(tokens) || (https(headSrc) ? headSrc.trim() : null)
  if (!dark || !out.includes(SWAPPED)) return out
  const width = logoWidthOf(tokens) || (Number(headWidth) > 0 && Number(headWidth) <= 640 ? Math.round(Number(headWidth)) : null)
  const cell = new RegExp(`(<td\\b[^>]*\\bclass="[^"]*\\b${SWAPPED}\\b[^"]*"[^>]*>)(\\s*)(<!--\\[if !mso\\]><!--><div class="${DARK_BOX}"[\\s\\S]*?<!--<!\\[endif\\]-->)?(<table\\b[\\s\\S]*?<\\/table>)`, 'g')
  return out.replace(cell, (whole, open, gap, box, table) => {
    if (box || !/<img\b/i.test(table)) return whole
    const align = /\balign="(left|center|right)"/i.exec(open)?.[1]?.toLowerCase() || 'center'
    const swapped = table
      .replace(/^<table\b/i, m => `${m} align="${align}"`)
      .replace(/(<img\b[^>]*?\ssrc=")[^"]*(")/i, (m, a, b) => `${a}${attr(dark)}${b}`)
    const copy = (platedCell(open, table, tokens) && plateSized(swapped, width)) || logoSized(swapped, width)
    return `${open}${gap}<!--[if !mso]><!--><div class="${DARK_BOX}" style="${BOX_STYLE}">${copy}</div><!--<![endif]-->${table}`
  })
}
