import { Parser } from 'htmlparser2'
import mjml2html from 'mjml'
import { bodyCompatibilityPreset } from './mjmlBodyCompatibility.js'
import { splitHeadStyleTags } from './splitStyleTags.js'

function unsupportedInclude() {
  const error = new Error('Server file includes are not supported. Paste the included content into the email before importing or exporting.')
  error.status = 400
  error.code = 'MJML_INCLUDE_NOT_ALLOWED'
  return error
}

/** User-controlled MJML must never resolve files from the application server. */
export function assertNoMjmlIncludes(source) {
  if (typeof source === 'string') {
    // Tokenize without building a DOM or resolving entities/files. Comments and
    // plain text mentioning mj-include are harmless and remain supported.
    const parser = new Parser({ onopentagname(name) {
      if (name.toLowerCase() === 'mj-include') throw unsupportedInclude()
    } }, { xmlMode: true, decodeEntities: false })
    parser.end(source)
  } else if (source && typeof source === 'object') {
    const pending = [source]
    while (pending.length) {
      const node = pending.pop()
      if (String(node?.tagName || '').toLowerCase() === 'mj-include') throw unsupportedInclude()
      if (Array.isArray(node?.children)) pending.push(...node.children)
    }
  }
}

export default function safeMjml2html(source, options = {}) {
  assertNoMjmlIncludes(source)
  // Keep includes disabled regardless of caller options. Preserve unminified
  // output: ESP template syntax and conditional email markup must survive.
  return mjml2html(source, {
    ...options,
    presets: [...(options.presets || []), bodyCompatibilityPreset],
    ignoreIncludes: true,
    minify: false,
  }).then(result => ({ ...result, html: splitHeadStyleTags(result.html) }))
}
