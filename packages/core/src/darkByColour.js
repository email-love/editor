/**
 * Dark mode by colour (a cream band used to stay cream in the Dark mode preview).
 *
 * Before, an email had one of two dark modes. The house rules (housecss.js darkRules) cleared every section's and
 * column's colour and turned every word white: Sleeplay's purple pills and cards went, and white words sat on busy
 * photos. So components were marked keepColors, and an email with one was pinned to light (forceLight.js): no dark
 * mode at all. Here each colour in the email is answered on its own, from the design system's Dark mode page
 * (tokens.dark: page, container "Module background", text, link, buttonBg, buttonText):
 *
 *  - a light background goes dark. The page colour, and a band in the page's colour, take dark.page. Any other light
 *    band, card or cell takes dark.container, tinted with the band's own hue when that token is a neutral grey: a cream
 *    band reads as a warm dark band, a pale blue one as a cool one, and two bands that differed in light mode still
 *    differ. A token that has a colour of its own (a navy module background) is the brand's choice and is used as set.
 *    The tint keeps the token's lightness, so words on it contrast as they do on the token. A light card inside a band
 *    that went dark sits a step lighter than the band, as it did in light mode.
 *  - a saturated or dark background (a purple band, a dark hero, an amber pill) keeps its colour, and so does
 *    everything on it: its words already contrast.
 *  - words on a background that went dark: dark copy takes dark.text (a light tint of its own hue when the token is
 *    white or grey, so brown copy reads warm); an accent that no longer contrasts is lightened until it does (4.5:1);
 *    one that still reads (mid grey small print, a bright accent) is left. Links take dark.link.
 *  - a button on a background that went dark keeps the brand's colour when it still stands out from what's around it
 *    (2:1, a filled shape's edge); otherwise it takes dark.buttonBg and dark.buttonText, with a label that reads on that
 *    fill. A button that keeps its fill, wherever it is (on a band that kept its color too, or over a picture), has its
 *    fill and label said again in the dark rules: Apple Mail doesn't leave a white one to its inline color (buttonInDark).
 *  - a background drawn in a text block's own HTML (an HTML block's white table, a cell's bgcolor) is answered as these
 *    are, together with the words on it (housemjml.js colourBoxes): a light one goes dark and its words and links with it,
 *    a saturated or dark one keeps its colour and its words keep theirs, and one that holds only a link is a button.
 *  - a picture's pixels are never touched, nor anything over a background picture. A picture on a background that went
 *    dark gets that background's light colour behind it, with soft corners (8px; a circle for a square picture of 64px or
 *    less): a photo hides it, a see-through icon or logo sits on a light tile in the band's own colour. A header logo
 *    with a plate drawn into it (logoPlate.js, lightGround.js) keeps that one. An imported icon whose artwork is dark
 *    on nothing (DARK_GLYPH) gets the same tile; every other social icon keeps its own colour, as before. A white tile or
 *    plate is written #fffffe, as Apple Mail paints white (APPLE_WHITE).
 *
 * A design system's own dark colors (darkColors.js, tokens.dark_color) come in as dark.brand: where one is set for an
 * element's light color, it's used instead of what's worked out here (a background wherever it is; words, links, lines
 * and a button's label where dark mode changes them). Without any, dark.brand is absent and nothing here changes.
 *
 * Clients. Apple Mail, iOS Mail and Outlook for Mac read @media (prefers-color-scheme: dark) with !important (the
 * editor's Dark mode preview switches that same block on, so it shows what they show). Outlook.com and the Outlook
 * apps recolour inline styles themselves and mark what they changed with data-ogsc / data-ogsb: each rule has a twin
 * under those attributes. Both color-scheme metas are declared (housecss.js COLOR_SCHEME_RAW). The Gmail apps read none
 * of this: they darken light backgrounds and lighten dark words on their own, leave saturated and dark backgrounds
 * and pictures alone, and since every colour pair here contrasts in light mode their result does too; the one thing
 * they can't fix, a dark see-through logo on a page they darkened, is what the plate is for.
 */
import { contrast, readableOn } from './contrastGuard.js'
import { isDefaultDarkButtonPair } from './housecss.js'

/**
 * The name an imported social icon carries when its own artwork is dark on a see-through background (read from its pixels
 * at import, figmaArtwork.js): the mark that it needs the picture's light tile on a background that went dark (housemjml.js
 * iconTile). It is no network MJML knows, so MJML gives it no tile, icon or share link of its own.
 */
export const DARK_GLYPH = 'eds-glyph'

const NAMED = { white: '#ffffff', black: '#000000' }
/** A colour as #rrggbb, or null (transparent, a merge tag, anything that can't be measured). */
export function hex6(value) {
  const v = String(value ?? '').trim().toLowerCase()
  if (NAMED[v]) return NAMED[v]
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(v)
  if (!m) return null
  return `#${m[1].length === 3 ? [...m[1]].map(c => c + c).join('') : m[1]}`
}
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
function hsl(hex) {
  const [r, g, b] = rgb(hex), max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min
  if (!d) return { h: 0, s: 0, l, chroma: 0 }
  const s = d / (1 - Math.abs(2 * l - 1))
  const h = (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60
  return { h, s, l, chroma: d }
}
function fromHsl(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x]
  return `#${[r, g, b].map(v => Math.round(Math.min(1, Math.max(0, v + m)) * 255).toString(16).padStart(2, '0')).join('')}`
}
const lum = hex => contrast(hex, '#000000') * 0.05 - 0.05

/** A background dark mode darkens: near white, pale, or a light grey. A saturated or dark one is the brand's and stays. */
export function isLightGround(value) {
  const hex = hex6(value)
  if (!hex) return false
  const { l, s } = hsl(hex)
  return l >= 0.8 || (lum(hex) > 0.4 && s < 0.25)
}

const NEUTRAL = 0.08 // a token this grey has no hue of its own, so it takes the hue of what it replaces
const STEP = 0.07    // a card inside a band that went dark, lighter than the band by this much

/**
 * What a light background becomes. → a colour, or null when it keeps its own.
 * page: the email's light page colour; under: what the background around it became (null when that kept its colour).
 */
export function darkGround(value, dark, { page = null, under = null } = {}) {
  const hex = hex6(value)
  // A color the design system set for this background (darkColors.js): as set, kept or light alike.
  const own = hex && dark.brand?.ground(hex, 'band')
  if (own) return own
  if (!hex || !isLightGround(hex)) return null
  if (page && hex === hex6(page)) return dark.page
  const token = hex6(dark.container)
  if (!token) return dark.container // a design-system colour by reference: as set
  const band = hsl(hex), base = hsl(token)
  let out = token
  if (base.chroma < NEUTRAL && band.chroma >= 0.04) out = fromHsl(band.h, Math.min(0.3, 0.12 + band.s * 0.18), base.l)
  // Light on light in light mode (a white card on a cream band) is still two surfaces in dark mode.
  const below = hex6(under)
  if (below && contrast(out, below) < 1.12) { const o = hsl(out); out = fromHsl(o.h, o.s, Math.min(0.4, hsl(below).l + STEP)) }
  return out
}

/** Words on a background that went dark. → a colour, or null when theirs still reads there. */
export function darkInk(value, ground, dark, { link = false, need = 4.5, line = false } = {}) {
  const hex = hex6(value), on = hex6(ground)
  // A color the design system set for these words, links or this line (darkColors.js): as set.
  if (dark.brand) {
    const own = link ? dark.brand.link : hex ? dark.brand.ink(hex, line ? 'line' : 'words') : null
    if (own) return own
  }
  if (link) {
    const token = hex6(dark.link)
    if (!token || !on) return dark.link
    return contrast(token, on) >= need ? token : readableOn(token.toUpperCase(), on.toUpperCase(), need)?.toLowerCase() || token
  }
  if (!on) return hex ? null : dark.text
  if (!hex) return dark.text
  if (contrast(hex, on) >= need) return null
  const token = hex6(dark.text)
  if (!token) return dark.text
  const ink = hsl(hex)
  let out
  // Copy (dark, nearly black) takes the text colour; an accent keeps its own colour, lighter.
  if (lum(hex) > 0.1 && ink.s >= 0.35) out = readableOn(hex.toUpperCase(), on.toUpperCase(), need)?.toLowerCase()
  else out = hsl(token).chroma < NEUTRAL && ink.chroma >= 0.12 ? fromHsl(ink.h, Math.min(0.5, ink.s), Math.max(0.86, Math.min(0.94, hsl(token).l - 0.08))) : token
  if (!out || contrast(out, on) < need) out = readableOn((out || token).toUpperCase(), on.toUpperCase(), need)?.toLowerCase() || token
  return out
}

/** A line (a divider, a border) on a background that went dark: seen there, or lightened until it is. */
export const darkLine = (value, ground, dark) => darkInk(value, ground, dark, { need: 1.6, line: true })

/**
 * A button on a background that went dark. → { background, color } to switch to, or null when the brand's still stands out.
 * A button with no fill (an outline, a text button) is its words: they follow darkInk.
 */
export function darkButton(background, color, ground, dark) {
  const fill = hex6(background), on = hex6(ground)
  // The design system's own colors for this button's fill or label (darkColors.js), wherever the button is; what it
  // doesn't set is answered as below. A fill it set keeps the label readable on it (4.5:1) unless the label's set too.
  const brand = dark.brand
  if (brand) {
    const ownFill = fill ? brand.ground(fill, 'fill') : null, words = hex6(color)
    const ownLabel = words ? brand.ink(words, 'label') : null
    if (ownFill || ownLabel) {
      const auto = on ? darkButton(background, color, ground, { ...dark, brand: null }) : null
      const bg = ownFill || auto?.background || null
      const shown = hex6(bg) || fill
      const label = ownLabel || (ownFill ? (words && shown && contrast(words, shown) < 4.5 ? readableOn(words.toUpperCase(), shown.toUpperCase(), 4.5)?.toLowerCase() || null : null) : auto?.color ?? null)
      return bg || label ? { background: bg, color: label } : null
    }
  }
  if (!on) return null
  const written = String(background ?? '').trim().toLowerCase()
  // A fill that can't be measured (a brand colour an ESP fills in when it sends): the dark button colours when the design
  // system chose its own, which may follow that same colour; with Email Love's default pair, the brand's stays.
  if (!fill && written && written !== 'transparent' && written !== 'none') return isDefaultDarkButtonPair(dark.buttonBg, dark.buttonText) ? null : { background: dark.buttonBg, color: dark.buttonText }
  if (!fill) { const ink = darkInk(color, on, dark); return ink ? { background: null, color: ink } : null }
  if (contrast(fill, on) >= 2) return null
  let bg = dark.buttonBg, ink = dark.buttonText
  // Dark-mode button colours that wouldn't show on this background either (a white button token on a white-ish tint
  // can't happen; a dark token on the dark page can): the text colour as the fill, the background as its words.
  if (hex6(bg) && contrast(hex6(bg), on) < 2) { bg = dark.text; ink = on }
  // The label reads on the fill it's given, even where a design system's dark button pair doesn't (4.5:1).
  const shown = hex6(bg), words = hex6(ink)
  if (shown && words && contrast(words, shown) < 4.5) ink = readableOn(words.toUpperCase(), shown.toUpperCase(), 4.5)?.toLowerCase() || ink
  return { background: bg, color: ink }
}

/**
 * Apple Mail (macOS) and iOS Mail, in an email that declares light and dark, don't paint a pure white background in dark
 * mode: a white button written inline turns near black under its navy label (Inbox Monster, Mac Tahoe Mail and iOS 18
 * Mail, 16 Nov 2026), and a #ffffff written in the dark block isn't painted either (macOS Tahoe, 17 Oct 2026; email-bugs
 * #65). One step off white is painted as written (email-bugs #65; Litmus and Email on Acid's dark mode guides; Inbox
 * Monster, 17 Nov 2026). So every white background in the dark rules is written so (darkSheet does it for each one), and a
 * white the email draws that dark mode keeps (a white box in an HTML block that stays, a card over a picture) is said
 * again there (housemjml.js). Every other color is written as it is, and words keep #ffffff: Apple Mail paints those.
 */
export const APPLE_WHITE = '#fffffe'
export const isWhite = value => hex6(value) === '#ffffff'
export const painted = value => isWhite(value) ? APPLE_WHITE : value

/** The color an outline (an mj-button's border, "2px solid #1B2A4A") is drawn in, as #rrggbb, or null. */
export function outlineColor(border) {
  const v = String(border ?? '').trim()
  if (!v || /^(?:none|0|0px)(?:\s|$)/i.test(v)) return null
  const hex = /#[0-9a-f]{3}(?:[0-9a-f]{3})?\b/i.exec(v)?.[0]
  return hex ? hex6(hex) : null
}

/**
 * A button's dark-mode rules: { background, color, border, kept } to write (each color null for none), or null for none.
 * background, color: its fill and label in light mode; ground: what's behind it in dark mode (null: kept its color);
 * border: its outline's color (outlineColor), or null.
 *  - Its fill changes (darkButton: it no longer stands out, or the design system set a dark Button color): that fill, with
 *    the label darkButton gives it (one that reads on it, unless Button text is set too), and an outline drawn in the
 *    fill's own color, its edge, goes with it.
 *  - It keeps a fill of its own: the fill and label are said again (kept), the label as written or Button text's dark color.
 *    In light mode they contrast, so they read in dark mode as designed, in every inbox that reads the dark rules.
 *  - No fill (a text or outline button): its words follow darkInk (darkButton), and an outline on a background that went
 *    dark follows them when it's drawn in their color, else it's lightened until it's seen there (darkLine).
 * A white fill is written as painted() gives it (darkSheet).
 */
export function buttonInDark(background, color, ground, dark, { border = null } = {}) {
  const fill = hex6(background), label = hex6(color), edge = hex6(border), on = hex6(ground)
  const to = on || dark.brand ? darkButton(background, color, ground, dark) : null
  if (to?.background) return { background: to.background, color: to.color ?? null, border: edge && edge === fill && hex6(to.background) && hex6(to.background) !== edge ? hex6(to.background) : null, kept: false }
  if (fill) return { background: fill, color: to?.color || label, border: null, kept: true }
  const line = edge && on ? (edge === label ? (to?.color ? hex6(to.color) : null) : darkLine(edge, on, dark)) : null
  if (!to?.color && !line) return null
  return { background: null, color: to?.color ?? null, border: line, kept: false }
}

// ── The rules, as CSS ────────────────────────────────────────────────────────

/** The start of the dark block: the page, and the light/dark logo pair. readHouseHead knows an email by it. */
export const colourLead = page => `:root{color-scheme:dark;supported-color-schemes:dark light;}.ll{display:none !important;}.dl{display:block !important;}.b,.b>div[role=article]{background-color:${page} !important;}`
export const COLOUR_LEAD = /^:root\{color-scheme:dark;supported-color-schemes:dark light;\}\.ll\{display:none !important;\}\.dl\{display:block !important;\}\.b,\.b>div\[role=article\]\{background-color:([^ ]+) !important;\}/

/**
 * A collector for one email's rules. add(selectors, property, value) writes the Apple Mail rule and its Outlook.com
 * twin ([data-ogsc] for a colour, [data-ogsb] for a background); a selector Outlook can't follow (twin: false) has none.
 * A white background is written as Apple Mail paints it (painted), in both: a picture's tile, a logo's plate, a box
 * that goes dark or stays, a color the design system set.
 * A rule that says again what an element already has (last: true: a button's colors, a white box that stays) goes after
 * all the others when the sheet is finished (done()): each names that one element, and nothing else sets the same
 * property on it, so where it goes doesn't change what's shown, and the rules before it stay as they were, joined as they
 * were (lighterHtml.js groupAlike).
 */
export function darkSheet() {
  const media = [], outlook = [], later = { media: [], outlook: [] }
  return {
    add(selectors, property, value, { twin = true, last = false } = {}) {
      const list = [selectors].flat().filter(Boolean)
      if (!list.length || value == null || value === '') return
      if (property === 'background-color') value = painted(value)
      const to = last ? later : { media, outlook }
      to.media.push(`${list.join(',')}{${property}:${value} !important;}`)
      if (twin) to.outlook.push(`${list.map(s => `${property === 'color' || property === 'border-color' ? '[data-ogsc]' : '[data-ogsb]'} ${s}`).join(',')}{${property}:${value} !important;}`)
    },
    done() {
      media.push(...later.media.splice(0))
      outlook.push(...later.outlook.splice(0))
    },
    media, outlook,
  }
}
