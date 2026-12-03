/**
 * The editor preview's checks (Insights' findings and the team's checks) on an annotated preview render, moved unchanged
 * from preview.js (which re-exports it) so the browser can run the same checks on its own render (render/previewRender.js).
 */
import { MARK } from './render.js'
import { withoutEmptyParts } from './edsOptionalParts.mjs'
import { runEmailChecks } from './qaChecks.js'

// Preview images may replace dynamic export URLs. Keep their merge-tag checks
// without compiling a second HTML document (including nested/Zembula images).
function replacedImageSources(value, out = []) {
  if (!value || typeof value !== 'object') return out
  if (typeof value.src === 'string' && (value.preview_src || value.previewSrc)) out.push(value.src)
  for (const child of Object.values(value)) replacedImageSources(child, out)
  return out
}

export function previewChecks(context, document, validation, html) {
  // Remove only our annotations, preserving literal user zero-width characters.
  const marker = new RegExp(`${MARK.start}[${MARK.digits.join('')}]+${MARK.sep}|${MARK.end}|#eds-img-\\d+`, 'g')
  // Nor the editor's placeholders for parts left empty: the checks read the email as it will be sent.
  const content = withoutEmptyParts(String(html || '')).replace(marker, '')
  // Annotated preview HTML uses preview image sources and editing wrappers. Its
  // size is advisory; export still measures/rejects the actual final HTML.
  const sourceImages = validation.blocks.flatMap(block => replacedImageSources(block.values)).join('\n')
  const { checks, teamChecks } = runEmailChecks(context, document, { validation, html: content, basis: 'preview', extraText: sourceImages })
  return { checks, teamChecks }
}
