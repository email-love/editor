/**
 * Emails that read right to left: Arabic, Hebrew, Persian, Urdu and the other languages written that way. Templates are
 * drawn left to right, so the render mirrors them; no component changes, and an email that reads left to right renders
 * exactly as before.
 *
 *   emailDirection(email, tokens)  'rtl' or 'ltr': the email's own Text direction, else its language's, else its design
 *                                  system's (tokens.direction, which a website build whose words read right to left sets).
 *   mirrorMjml(mjml)               left and right swapped: alignments, side padding and borders, corners, phone classes and
 *                                  inline styles. Mirrored twice it is as it was.
 *   mirrorCss(css)                 the same for CSS: a block's phone rules.
 *   rightToLeftBody(mjml)          the email body in reading order: rows lay their columns out from the right (a row
 *                                  reversed for phones the other way, so phones still read it in its order), columns and text run
 *                                  right to left, text with no alignment of its own starts at the right, and a text or
 *                                  button whose words read left to right (an English line) is marked to (LTR_CLASS).
 *   readsRightToLeft(text)         whether a line's words do: its first letter is in a right-to-left script, or most of them are.
 *
 * Where things go (render.js): in a design system that reads right to left, its templates' own left and right are
 * mirrored, and what a person sets in the editor (a row's padding, a text's alignment) stays where they put it. An email
 * that reads the other way from its design system (an English email's Arabic translation, an Arabic one's English, an
 * email set to the other Text direction) is the mirror image of it, what was set in the editor too.
 */

const RTL_LANGUAGE = /^(?:ar|arc|ckb|dv|fa|he|iw|ji|ps|sd|syr|ug|ur|yi)(?:-|$)|-(?:arab|hebr|syrc|thaa)(?:-|$)/i
/** 'rtl' for a language written right to left (by its code: ar, he, fa, ur, ps, …, or a script such as ku-Arab). */
export const languageDirection = lang => RTL_LANGUAGE.test(String(lang || '')) ? 'rtl' : 'ltr'

/** The direction an email reads: its own Text direction, else its language's, else its design system's. */
export function emailDirection(email = {}, tokens = {}) {
  if (email?.dir === 'rtl' || email?.dir === 'ltr') return email.dir
  if (email?.lang) return languageDirection(email.lang)
  return tokens?.direction === 'rtl' ? 'rtl' : 'ltr'
}

// ── Words ────────────────────────────────────────────────────────────────────
const RTL = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}]/gu
const LETTER = /\p{L}/gu
const count = (text, pattern) => (text.match(pattern) || []).length
// Tags, entities and merge tags (any platform's) aren't words; neither are the editor's invisible marks.
const plain = value => String(value ?? '').replace(/<[^>]*>|&[a-z#0-9]+;|\{\{[\s\S]*?\}\}|\{%[\s\S]*?%\}|\*\|[^|]*\|\*|%%[^%]*%%|\[\[[^\]]*\]\]/gi, ' ').replace(/\s+/g, ' ').trim()

/** Whether a line reads right to left: its first letter is in a right-to-left script, or most of its letters are. A Latin brand name in it doesn't change that. */
export function readsRightToLeft(value) {
  const text = plain(value), rtl = count(text, RTL)
  if (!rtl) return false
  const first = text.match(/\p{L}/u)?.[0] || ''
  return count(first, RTL) > 0 || rtl > count(text, LETTER) - rtl
}
/** Whether a line has letters and they read left to right (English, a product name on its own). Numbers alone don't. */
const readsLeftToRight = value => count(plain(value), LETTER) > 0 && !readsRightToLeft(value)

// ── Mirroring ────────────────────────────────────────────────────────────────
const SIDE = { left: 'right', right: 'left' }
const sideWord = value => value.replace(/\b(left|right)\b/g, word => SIDE[word])
// A value's words with fn applied to them, "!important" and spacing kept; one with a function or a slash in it as it is.
const spaced = (value, fn) => {
  const [, lead, main, rest] = /^(\s*)(.*?)(\s*(?:!\s*important)?\s*)$/is.exec(value)
  if (!main || /[(/]/.test(main)) return value
  const parts = main.split(/\s+/), next = fn(parts)
  return next.length === parts.length && next.every((part, i) => part === parts[i]) ? value : `${lead}${next.join(' ')}${rest}`
}
// top right bottom left → top left bottom right; corners top-left top-right bottom-right bottom-left → each with its twin.
const box = value => spaced(value, p => p.length === 4 ? [p[0], p[3], p[2], p[1]] : p)
const corners = value => spaced(value, p => p.length === 4 ? [p[1], p[0], p[3], p[2]] : p.length === 3 ? [p[1], p[0], p[1], p[2]] : p.length === 2 ? [p[1], p[0]] : p)
const swapName = name => name.replace(/(^|-)(left|right)(?=-|$)/, (whole, dash, side) => dash + SIDE[side])
const SIDED = /^(?:(?:padding|margin|border|inner-border)-(?:left|right)(?:-(?:width|style|color))?|border-(?:top|bottom)-(?:left|right)-radius|left|right)$/i
const VALUE = {
  'text-align': sideWord, float: sideWord, clear: sideWord, align: sideWord, 'icon-align': sideWord, 'icon-position': sideWord,
  'background-position': sideWord, 'background-position-x': sideWord,
  padding: box, margin: box, 'inner-padding': box, 'text-padding': box, 'border-width': box, 'border-style': box, 'border-color': box,
  'border-radius': corners, 'inner-border-radius': corners,
}
const mirrorDeclaration = (name, value) => [SIDED.test(name) ? swapName(name) : name, VALUE[name.toLowerCase()] ? VALUE[name.toLowerCase()](value) : value]

/** CSS with left and right swapped (rules or one style attribute). Selectors and every other property are as they were. */
export function mirrorCss(css) {
  return String(css).replace(/([\w-]+)(\s*:\s*)([^;{}"]*)/g, (whole, name, colon, value) => {
    const [n, v] = mirrorDeclaration(name, value)
    return `${n}${colon}${v}`
  })
}

// Phone classes that name a side (figmaResponsive.js, edsComponentMobile.mjs), and the plugin's .left/.right (housecss.js).
const mirrorToken = token => SIDE[token] || token
  .replace(/^((?:figma|eds)-mobile-p)([lr])(-)/, (whole, lead, side, dash) => lead + (side === 'l' ? 'r' : 'l') + dash)
  .replace(/^((?:figma|eds)-mobile-ta-)(left|right)$/, (whole, lead, side) => lead + SIDE[side])
  .replace(/^(figma-mobile-nb-)([lr])$/, (whole, lead, side) => lead + (side === 'l' ? 'r' : 'l'))
const mirrorClasses = value => value.replace(/[^\s]+/g, mirrorToken)

// One tag at a time, its attributes quoted or not (a value can hold ">", as ESP code in a link does).
const ATTRIBUTES = String.raw`(?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*`
const TAG = new RegExp(String.raw`<([a-z][\w-]*)(${ATTRIBUTES})(\s*\/?)>`, 'gi')
const ATTRIBUTE = /(\s+)([^\s=>/]+)(?:(\s*=\s*)("[^"]*"|'[^']*'|[^\s"'>]+))?/g
function mirrorAttribute(name, value) {
  const lower = name.toLowerCase()
  if (lower === 'style') return [name, mirrorCss(value)]
  if (lower === 'css-class' || lower === 'class') return [name, mirrorClasses(value)]
  return mirrorDeclaration(name, value)
}

/** MJML (or HTML) with left and right swapped, in MJML's attributes and in the inline styles and attributes of what's inside. */
export function mirrorMjml(mjml) {
  return String(mjml).replace(TAG, (whole, tag, attributes, end) => `<${tag}${attributes.replace(ATTRIBUTE, (all, space, name, equals, quoted) => {
    if (equals === undefined) return all
    const quote = /^["']/.test(quoted) ? quoted[0] : ''
    const [n, v] = mirrorAttribute(name, quote ? quoted.slice(1, -1) : quoted)
    return `${space}${n}${equals}${quote}${v}${quote}`
  })}${end}>`)
}

// ── The email in reading order ───────────────────────────────────────────────
/** The class a text or button whose words read left to right gets in a right-to-left email; LTR_ATTRIBUTES gives it dir="ltr". */
export const LTR_CLASS = 'eds-ltr'
/** mj-html-attributes entries (render.js htmlAttributes) that give a marked text's words, or a button's, dir="ltr".
 * (No ">" in a path: the head writes it escaped, and MJML reads it as it's written.) */
export const LTR_ATTRIBUTES = [
  { path: `.${LTR_CLASS} div`, name: 'dir', value: 'ltr' },
  { path: `.${LTR_CLASS} td`, name: 'dir', value: 'ltr' },
]
// Elements with no alignment of their own start where the line does: MJML's default for these is left.
const STARTS_LEFT = new Set(['mj-text', 'mj-table'])
const opening = tags => new RegExp(String.raw`<mj-(?:${tags})\b${ATTRIBUTES}\s*\/?>`, 'g')
const attr = (tag, name) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1]
const setAttr = (tag, name, value) => new RegExp(`\\s${name}="`).test(tag)
  ? tag.replace(new RegExp(`(\\s${name}=")[^"]*"`), `$1${value}"`)
  : tag.replace(/\s*(\/?)>$/, (end, slash) => ` ${name}="${value}"${slash ? ' />' : '>'}`)
const withClass = (tag, cls) => attr(tag, 'css-class') !== undefined
  ? tag.replace(/(\scss-class=")([^"]*)"/, (whole, lead, classes) => `${lead}${classes ? `${classes} ` : ''}${cls}"`)
  : setAttr(tag, 'css-class', cls)

/**
 * The body of a right-to-left email in reading order (the module comment). A row whose direction is already right to
 * left was reversed for phones (layoutStyle.js reverseOnMobile, the Figma import's figma-mobile-reverse): its columns are
 * in phone order, so on a desktop it lays them out left to right to read from the right.
 */
export function rightToLeftBody(mjml) {
  return String(mjml)
    .replace(opening('section|group'), tag => setAttr(tag, 'direction', attr(tag, 'direction') === 'rtl' ? 'ltr' : 'rtl'))
    .replace(opening('column|wrapper'), tag => setAttr(tag, 'direction', 'rtl'))
    .replace(new RegExp(String.raw`(${opening('text|table|button').source})([\s\S]*?)(<\/mj-(?:text|table|button)>)`, 'g'), (whole, start, words, close) => {
      const tag = /^<mj-(\w+)/.exec(start)[1]
      let open = STARTS_LEFT.has(`mj-${tag}`) && attr(start, 'align') === undefined ? setAttr(start, 'align', 'right') : start
      if (tag !== 'table' && readsLeftToRight(words)) open = withClass(open, LTR_CLASS)
      return `${open}${words}${close}`
    })
}
