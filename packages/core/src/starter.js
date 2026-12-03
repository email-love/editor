/**
 * The Ultimate Email Design System (free on Figma: https://www.figma.com/community/file/1247396968159079452), as the
 * Builder gives it to a new account: every component in Email Love's library, the editor's blocks, and four emails made
 * from it. Plain data, so Core renders something on its own and it works in a browser.
 */
import seed from './starterSeed.js'
import { onAssetBase } from './starterAssets.js'
import { editorComponent } from './localLayoutSupport.js'

/** Where the starter's few app-served pictures (Email Love's logo, social icons) are: Email Love's app, at /eds2-assets/. */
export const STARTER_ASSET_BASE = 'https://app.emaillove.com'

/**
 * The design system: { name, tokens, components }. Its library pictures are on Email Love's CDN; the rest are on `assetBase`
 * + /eds2-assets/ (Email Love's app unless you serve them yourself). Its layout rows are marked as the Builder serves them
 * (localLayoutSupported), so a new row starts as the editor's does.
 */
export function starterDesignSystem({ assetBase = STARTER_ASSET_BASE } = {}) {
  const { name, tokens, components } = onAssetBase({ name: seed.name, tokens: seed.tokens, components: seed.components }, assetBase)
  return { name, tokens, components: components.map(component => editorComponent({ ...component, version: component.version || 1 })) }
}

/** The starter's four emails, [{ name, document }], with pictures on `assetBase` as starterDesignSystem's. */
export function starterEmails({ assetBase = STARTER_ASSET_BASE } = {}) {
  return onAssetBase(seed.templates, assetBase)
}
