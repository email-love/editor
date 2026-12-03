// An email in one of the Builder's frames, shown in the appearance the frame is for and not the viewer's.
//
// An email carries its dark-mode styles in @media (prefers-color-scheme: dark) rules (housemjml.js), and in a
// frame on our pages that query follows the computer of whoever is looking. On a laptop set to dark, every
// frame then showed the email dark: Desktop, Mobile and thumbnails, not only the Dark mode preview.
//
//   frameColorScheme(html, 'light')  the email as designed: its dark rules never apply, and the document is
//                                    pinned to the light color scheme (page, default text, form controls,
//                                    scrollbars), whatever its own tags say.
//   frameColorScheme(html, 'dark')   its dark rules switched on, as Apple Mail applies them: the same
//                                    "@media all" the dark preview has always had.
//
// For frames and previews only. Nothing that leaves (export, test send, push to a platform, the Code view's
// text) goes through here: those keep the email's own dark-mode CSS as it is.
//
// Only at-rules inside <style> elements are read. Text in the email, HTML comments (Outlook's conditional
// ones too), scripts and CSS strings and comments are passed over, so copy that happens to say
// "@media (prefers-color-scheme: dark)" stays as written.

const PIN_MARK = 'data-eds-frame-scheme'
/** The light pin. !important and last in <head>, so it wins over the email's own :root and <meta> color-scheme. */
export const LIGHT_FRAME_PIN = `<style ${PIN_MARK}="light">:root{color-scheme:light only !important;}</style>`

const SCHEME_FEATURE = /\(\s*prefers-color-scheme\s*:\s*(dark|light)\s*\)/gi
const ONLY_SCHEME = /^(\s*)\(\s*prefers-color-scheme\s*:\s*(dark|light)\s*\)(\s*)$/i
// CSS comments and strings are matched so that what's inside them is skipped; only an @media prelude is rewritten.
const CSS_TOKEN = /\/\*[\s\S]*?(?:\*\/|$)|"(?:[^"\\\n]|\\[\s\S])*"?|'(?:[^'\\\n]|\\[\s\S])*'?|@media\b[^{};]*/gi

function mediaPrelude(prelude, appearance) {
  const on = scheme => scheme.toLowerCase() === appearance
  // The usual rule, "@media (prefers-color-scheme: dark)": always or never.
  const only = ONLY_SCHEME.exec(prelude)
  if (only) return `${only[1]}${on(only[2]) ? 'all' : 'not all'}${only[3]}`
  // Joined to other conditions ("screen and (prefers-color-scheme: dark)"): a width every frame has, or none has.
  return prelude.replace(SCHEME_FEATURE, (feature, scheme) => on(scheme) ? '(min-width:0px)' : '(max-width:0px)')
}

/** A stylesheet's text with its prefers-color-scheme media rules settled for one appearance ('light' unless 'dark'). */
export function cssColorScheme(css, appearance = 'light') {
  const text = String(css ?? '')
  if (!/prefers-color-scheme/i.test(text)) return text
  const scheme = appearance === 'dark' ? 'dark' : 'light'
  return text.replace(CSS_TOKEN, token => /^@media/i.test(token) && /prefers-color-scheme/i.test(token)
    ? token.slice(0, 6) + mediaPrelude(token.slice(6), scheme) : token)
}

const RAW_TEXT = ['style', 'script', 'textarea', 'title', 'xmp']
const OPENER = new RegExp(`<!--|<(${RAW_TEXT.join('|')})\\b|</head\\b|<head\\b|<body\\b`, 'gi')
const CLOSER = Object.fromEntries(RAW_TEXT.map(name => [name, new RegExp(`</${name}\\b`, 'gi')]))
// Where a <style> may go when there's no <head> or <body> tag: after any comments, the doctype and <html>.
const DOCUMENT_START = /^(?:\s|<!--[\s\S]*?-->)*(?:<!doctype\b[^>]*>)?(?:\s|<!--[\s\S]*?-->)*(?:<html\b[^>]*>)?/i

/**
 * One pass over the document, always forwards: an unclosed tag or comment ends the pass, it is never searched for
 * again. Returns the CSS ranges of its <style> elements and where a light pin goes.
 */
function readDocument(html) {
  const styles = []
  let headOpen = -1, headClose = -1, body = -1, match
  OPENER.lastIndex = 0
  while ((match = OPENER.exec(html))) {
    const start = match.index, token = match[0].toLowerCase()
    if (token === '<!--') {
      // "<!-->" and "<!--->" are whole (empty) comments.
      const end = html.startsWith('>', start + 4) ? start + 5 : html.startsWith('->', start + 4) ? start + 6 : html.indexOf('-->', start + 4) + 3
      if (end < start + 5) break
      OPENER.lastIndex = end
    } else if (match[1]) {
      const name = match[1].toLowerCase(), open = html.indexOf('>', start)
      if (open < 0) break
      CLOSER[name].lastIndex = open + 1
      const close = CLOSER[name].exec(html)
      if (!close) break
      if (name === 'style') styles.push({ start: open + 1, end: close.index })
      OPENER.lastIndex = close.index + close[0].length
    } else if (token === '</head') { if (headClose < 0) headClose = start }
    else if (token === '<head') { if (headOpen < 0) headOpen = html.indexOf('>', start) + 1 }
    else if (body < 0) body = start
  }
  // Last in <head>; in a document without one, where the parser will start it.
  const pin = headClose >= 0 ? headClose : headOpen > 0 ? headOpen : body >= 0 ? body : DOCUMENT_START.exec(html)[0].length
  return { styles, pin }
}

/**
 * The email's HTML for a frame of one appearance ('light' unless 'dark'). Applying it again for the same
 * appearance changes nothing. To show the other appearance, start again from the email as rendered.
 */
export function frameColorScheme(html, appearance = 'light') {
  if (typeof html !== 'string' || !html) return html
  const scheme = appearance === 'dark' ? 'dark' : 'light'
  const { styles, pin } = readDocument(html)
  const edits = []
  for (const { start, end } of styles) {
    const css = html.slice(start, end), settled = cssColorScheme(css, scheme)
    if (settled !== css) edits.push({ start, end, text: settled })
  }
  if (scheme === 'light' && !html.includes(PIN_MARK)) edits.push({ start: pin, end: pin, text: LIGHT_FRAME_PIN })
  if (!edits.length) return html
  // The pin's place is never inside a stylesheet, so no two edits overlap.
  edits.sort((a, b) => a.start - b.start)
  let out = '', from = 0
  for (const edit of edits) { out += html.slice(from, edit.start) + edit.text; from = edit.end }
  return out + html.slice(from)
}

export const lightFrameHtml = html => frameColorScheme(html, 'light')
export const darkFrameHtml = html => frameColorScheme(html, 'dark')
