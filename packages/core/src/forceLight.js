/**
 * "Force light mode" on export or push: the email asks mail apps to show it as designed, in light,
 * instead of switching to its dark styles or recolouring it. Apple Mail and the Gmail apps honour
 * "light only"; Outlook doesn't (as with Knak's Force Light Mode).
 *
 * The house head (housecss.js, housemjml.js) declares light and dark support in two meta tags, sets
 * :root{color-scheme:light}, and carries the design system's dark styles in one
 * @media (prefers-color-scheme: dark) block, with twins for Outlook.com after it. Here the meta tags and :root say
 * "light only" and the dark block and its twins go. Nothing else changes: the light/dark logo pair keeps showing the light logo, as it
 * does outside dark mode. Works on the exported HTML and on the MJML (its <mj-raw> holds the same tags).
 */
const LIGHT_ROOT = ':root{color-scheme:light only;supported-color-schemes:light only;}'
const META = { scheme: '<meta name="color-scheme" content="light only">', supported: '<meta name="supported-color-schemes" content="light only">' }
const DARK_MEDIA = /@media\s*\(\s*prefers-color-scheme\s*:\s*dark\s*\)\s*\{/gi

/** Every @media (prefers-color-scheme: dark){…} block taken out, nested braces and all. */
export function withoutDarkStyles(text) {
  let out = '', from = 0, match
  DARK_MEDIA.lastIndex = 0
  while ((match = DARK_MEDIA.exec(text))) {
    let depth = 1, i = DARK_MEDIA.lastIndex
    for (; i < text.length && depth; i++) {
      if (text[i] === '{') depth++
      else if (text[i] === '}') depth--
    }
    if (depth) break // unbalanced: leave the rest as it is
    out += text.slice(from, match.index)
    from = i
    DARK_MEDIA.lastIndex = i
  }
  return out + text.slice(from)
}

export function forceLightMode(source) {
  let out = withoutDarkStyles(String(source ?? ''))
  // So do the dark block's Outlook.com twins (darkByColour.js: [data-ogsc] / [data-ogsb] rules in a style tag of their own).
  out = out.replace(/(?:<mj-raw>)?<style[^>]*>\s*\[data-ogs[bc]\][^<]*<\/style>(?:<\/mj-raw>)?/gi, '')
  // A style tag the dark block emptied goes too.
  out = out.replace(/<style[^>]*>\s*<\/style>/gi, '')
  out = out.replace(/<meta\b[^>]*\bname\s*=\s*["']color-scheme["'][^>]*>/gi, META.scheme)
  out = out.replace(/<meta\b[^>]*\bname\s*=\s*["']supported-color-schemes["'][^>]*>/gi, META.supported)
  out = out.replace(/:root\s*\{\s*color-scheme\s*:\s*light\s*;\s*supported-color-schemes\s*:\s*light\s*;?\s*\}/gi, LIGHT_ROOT)
  // HTML without the house head (an older export) gets the tags it's missing.
  const head = /<head\b[^>]*>/i.exec(out)
  if (head) {
    const missing = [
      ...(/name\s*=\s*["']color-scheme["']/i.test(out) ? [] : [META.scheme]),
      ...(/name\s*=\s*["']supported-color-schemes["']/i.test(out) ? [] : [META.supported]),
      ...(out.includes(LIGHT_ROOT) ? [] : [`<style type="text/css">${LIGHT_ROOT}</style>`]),
    ]
    if (missing.length) out = out.slice(0, head.index + head[0].length) + missing.join('') + out.slice(head.index + head[0].length)
  }
  return out
}

/** Preview/export choice, then the saved design-system choice, then an imported email's default. */
export function forceLightFor(body, ds, document) {
  if (typeof body?.forceLight === 'boolean') return body.forceLight
  if (typeof ds?.source?.exportOptions?.forceLight === 'boolean') return ds.source.exportOptions.forceLight
  return document?.forceLight === true
}
