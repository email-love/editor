import { compile } from 'html-to-text'
import { randomUUID } from 'node:crypto'

// Convert the finished, destination-specific HTML, without evaluating its ESP
// expressions. In particular, never uppercase headings or wrap inside tokens.
const convert = compile({
  wordwrap: false,
  // The public entry point checks the original size. Temporary token markers
  // can expand it; never silently truncate those and lose the footer.
  limits: { maxInputLength: 0 },
  selectors: [
    ...['head', 'x-head', 'style', 'script', 'template', 'svg'].map(selector => ({ selector, format: 'skip' })),
    { selector: 'a', options: { hideLinkHrefIfSameAsText: true } },
    { selector: 'x-cta', format: 'anchor', options: { hideLinkHrefIfSameAsText: true, linkBrackets: ['[', ']'] } },
    { selector: 'x-image', format: 'linkedAltText' },
    ...['x-section', 'x-row', 'x-column', 'x-paragraph', 'x-heading-1', 'x-heading-2', 'x-heading-3', 'x-heading-4', 'x-heading-5', 'x-heading-6'].map(selector => ({ selector, format: 'block', options: { leadingLineBreaks: 2, trailingLineBreaks: 2 } })),
    // Acoustic system destinations look like fragment links but must survive.
    ...['#SPONECLICKOPTOUT', '#SPCUSTOMOPTOUT', '#SPCLICKTOVIEW'].map(href => ({ selector: `a[href="${href}"]`, format: 'anchor', options: { noAnchorUrl: false, linkBrackets: ['[', ']'] } })),
    ...['ua-unsubscribe', 'ua-list-unsubscribe', 'ua-unsubscribe-page'].map(kind => ({
      selector: `a[data-${kind}]`, format: 'airshipLink', options: { kind },
    })),
    { selector: 'img', format: 'altText' },
    ...['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].map(selector => ({ selector, options: { uppercase: false } })),
    ...['table', 'tr', 'td', 'th'].map(selector => ({ selector, format: 'block', options: { leadingLineBreaks: 1, trailingLineBreaks: 1 } })),
  ],
  formatters: {
    // Image URLs are not destinations. Keep meaningful alt text without adding
    // tracking pixels, embedded data or CDN addresses to the message.
    altText: (element, walk, builder) => builder.addInline(element.attribs?.alt || ''),
    linkedAltText: (element, walk, builder) => {
      builder.addInline(element.attribs?.alt || '')
      const href = element.attribs?.href
      if (href && !href.startsWith('#')) builder.addInline(` [${href}]`)
    },
    // Airship uses an HTML attribute and a distinct token in plain text.
    // https://www.airship.com/docs/guides/messaging/messages/content/email/email-unsubscribe-links/
    airshipLink: (element, walk, builder, options) => {
      walk(element.children, builder)
      const href = (element.attribs?.href || '').trim().replaceAll('"', '%22')
      builder.addInline(` [[${options.kind}${href ? ` href="${href}"` : ''}]]`)
    },
  },
})

const closers = { '{{{': '}}}', '{{': '}}', '{%': '%}', '<%': '%>', '%%[': ']%%', '%%': '%%', '*|': '|*', '<<': '>>', '{': '}' }

/** Keep template syntax opaque while the HTML parser decodes entities and tags.
 * Expressions may contain HTML, angle comparisons, quotes inside hrefs or line
 * breaks. A forward scan avoids repeated unbounded regex searches on bad input.
 */
function protectExpressions(html) {
  let prefix
  do { prefix = 'EMLPLAINTEXT' + randomUUID().replaceAll('-', '') + 'TOKEN' } while (html.includes(prefix))
  const opening = /\{\{\{|\{\{|\{%|<%|%%\[|%%|\*\||<<|\{(?=[$A-Za-z_])/g
  const tokens = []
  const pieces = []
  const unclosed = new Set()
  let offset = 0
  for (let match; (match = opening.exec(html));) {
    const closing = closers[match[0]]
    if (unclosed.has(closing)) continue
    const end = html.indexOf(closing, opening.lastIndex)
    if (end < 0) { unclosed.add(closing); continue }
    if (tokens.length >= 10_000) throw Object.assign(new Error('The email has too many personalization expressions to generate plain text.'), { status: 422, code: 'ESP_TEXT_TOO_COMPLEX', outcome: 'not_sent' })
    pieces.push(html.slice(offset, match.index), `${prefix}${tokens.length}END`)
    offset = end + closing.length
    tokens.push(html.slice(match.index, offset))
    opening.lastIndex = offset
  }
  pieces.push(html.slice(offset))
  return {
    html: pieces.join(''),
    restore: text => text.replace(new RegExp(`${prefix}(\\d+)END`, 'g'), (_, index) => tokens[Number(index)]),
  }
}

/** One plain-text export for every connector that accepts a text alternative. */
export function plainTextOf(html) {
  const source = String(html ?? '')
  // html-to-text otherwise truncates silently at 16 MiB, potentially dropping
  // the footer. Refuse an oversized export instead of sending incomplete text.
  if (source.length > 16_777_216) throw Object.assign(new Error('The email is too large to generate its plain-text version.'), { status: 413, code: 'ESP_TEXT_TOO_LARGE', outcome: 'not_sent' })
  const protectedContent = protectExpressions(source)
  return protectedContent.restore(convert(protectedContent.html)).trim()
}
