/**
 * Email HTML shown in one of this app's frames, never able to run script as the person looking. Two walls, both always:
 *
 *   sanitizeEmailDocument(html)  the email parsed (DOMParser, so nothing runs or loads) with everything active taken out:
 *                                scripts and other documents, event handlers, srcdoc, script and data: addresses, SVG
 *                                references and animations that could reach one, forms. Markup and styling stay.
 *   scriptlessFrameHtml(html)    that, with a Content-Security-Policy <meta> first in its <head> that refuses scripts,
 *                                plugins, frames, <base> and form posts, to write into a frame. Pictures, styles and
 *                                fonts still load.
 *
 * The frames that show it are same-origin so this page can read and edit them. The legacy editor's and the picture
 * frame also allow scripts, because Safari doesn't run this page's own listeners in a frame without them; what's
 * written in can't run script either way. The email editor's canvas (EditorCanvas.jsx) parses through the same function.
 */
export const SCRIPTLESS_CSP = "script-src 'none'; object-src 'none'; frame-src 'none'; child-src 'none'; worker-src 'none'; base-uri 'none'; form-action 'none'"

// Whole elements: anything that runs, embeds another document, changes where addresses lead or posts a form. <noscript>
// and <template> would read differently once written into a frame; MathML has no place in an email.
const REMOVED = 'script, noscript, template, iframe, frame, frameset, object, embed, applet, portal, base, meta[http-equiv], '
  + 'link:not([rel~="stylesheet" i]), form, input, textarea, select, button, math'
const URL_ATTRIBUTES = new Set(['src', 'href', 'xlink:href', 'action', 'formaction', 'background', 'poster', 'data', 'codebase', 'lowsrc', 'dynsrc', 'ping'])

/** A script address (javascript:, vbscript:), or data: that isn't a picture. Spaces and control characters don't hide one. */
export function unsafeAddress(value) {
  const address = String(value ?? '').replace(/[\u0000- \u007f-\u009f]/g, '').toLowerCase()
  return /^(?:javascript|vbscript|livescript):/.test(address) || (address.startsWith('data:') && !address.startsWith('data:image/'))
}

/** The email as a parsed document with nothing in it that can run. */
export function sanitizeEmailDocument(html, { Parser = globalThis.DOMParser } = {}) {
  const doc = new Parser().parseFromString(String(html ?? ''), 'text/html')
  doc.querySelectorAll(REMOVED).forEach(el => el.remove())
  // SVG: a <use> may only point inside the email; an animation may not set a link.
  doc.querySelectorAll('use').forEach(el => {
    const target = el.getAttribute('href') ?? el.getAttribute('xlink:href')
    if (target !== null && !target.trim().startsWith('#')) el.remove()
  })
  doc.querySelectorAll('animate, set').forEach(el => { if (/href$/i.test((el.getAttribute('attributeName') || '').trim())) el.remove() })
  for (const el of doc.querySelectorAll('*')) {
    for (const attr of [...el.attributes]) {
      const name = attr.name.toLowerCase()
      if (name.startsWith('on') || name === 'srcdoc' || name === 'autofocus' || (name === 'contenteditable' && attr.value.trim().toLowerCase() !== 'false')) el.removeAttribute(attr.name)
      else if (URL_ATTRIBUTES.has(name) && unsafeAddress(attr.value)) el.removeAttribute(attr.name)
    }
  }
  return doc
}

const doctypeOf = ({ doctype }) => !doctype ? ''
  : `<!DOCTYPE ${doctype.name}${doctype.publicId ? ` PUBLIC "${doctype.publicId}"` : ''}${doctype.systemId ? `${doctype.publicId ? '' : ' SYSTEM'} "${doctype.systemId}"` : ''}>`

/** The email to write into a frame: sanitized, with the scriptless policy as the first thing in its <head>. */
export function scriptlessFrameHtml(html, options) {
  const doc = sanitizeEmailDocument(html, options)
  const policy = doc.createElement('meta')
  policy.setAttribute('http-equiv', 'Content-Security-Policy')
  policy.setAttribute('content', SCRIPTLESS_CSP)
  doc.head.insertBefore(policy, doc.head.firstChild)
  return doctypeOf(doc) + doc.documentElement.outerHTML
}
