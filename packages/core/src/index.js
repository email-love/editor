/**
 * Email Love Core: what it takes to render and edit an email, with no database and no server.
 *
 * An email is a document: a subject, a preview text and a list of blocks. Each block names a design-system component,
 * its version and its field values. A design system is tokens (colours, type, spacing, logo) plus components (MJML
 * templates styled by the tokens). Rendering is document + design system → MJML → HTML.
 *
 * For now Core's code lives where the Builder has always kept it (backend/services/eds2, shared/); this package is the
 * one way in, and its tests (backend/utils/emailLoveCore.test.js) hold it to that: nothing it reaches may touch a
 * database, a request or a secret. The code moves here piece by piece behind the same API.
 */
import { renderEmail as render } from './render.js'
import mjml2html from './safeMjml.js'
import { createDesignSystem } from './designSystem.js'
import { cleanDocument } from './document.js'

export { createDesignSystem }
export { DocumentError, cleanDocument } from './document.js'
export { renderPreview } from './preview.js'
export { documentOps, applyDocumentOps, cleanLiveOps } from './edsDocumentOps.mjs'
export { createEditor, newBlock, newBlockId, insertBlock, moveBlock, moveBlockTo, duplicateBlock, removeBlock, setBlockFields, setMeta } from './editing.js'

/**
 * The email as HTML: `{ ok, html, mjml, errors, warnings, mjmlErrors }`.
 *
 * designSystem: from createDesignSystem({ tokens, components }, pinned), or that plain object (taken as it is).
 * mode: 'export' (default) is what ships; 'preview' is what an editor draws, and with `annotate: true` marks each
 * block and field so a canvas can find them.
 */
export async function renderEmail(designSystem, document, { mode = 'export', ...options } = {}) {
  const engine = typeof designSystem?.resolve === 'function' ? designSystem : createDesignSystem(designSystem)
  return render(engine, cleanDocument(document), { mjml2html, mode, ...options })
}
