/**
 * The server's email renderer, running in the browser: the same render.js and MJML 5.4.1, built with
 * viteBrowserRender.mjs. Given the same design system and email it gives the same MJML and HTML as the server's
 * /render (renderParity checks every starter email both ways).
 *
 * Not wired into the editor yet: the canvas still asks the server for its preview.
 */
import { renderEmail as renderOnServerCode, lintComponent as lintOnServerCode } from '../../../backend/services/eds2/render.js'
import mjml2html from '../../../backend/utils/safeMjml.js'

export { mjml2html }

/** renderEmail(ds, email, options) as the server runs it, with the server's MJML settings (safeMjml.js). */
export const renderEmail = (ds, email, options = {}) => renderOnServerCode(ds, email, { ...options, mjml2html })

export const lintComponent = (component, tokens) => lintOnServerCode(component, tokens, { mjml2html })
