/**
 * What an email document may hold, cleaned: the one shape every save, preview and render reads (moved unchanged from
 * routes/eds2.js). The editor's browser render (frontend/src/render/localPreview.js) cleans a draft the same way, so it
 * renders exactly what the server's preview renders: the document's blocks also seed its class names (render.js).
 *
 * documentCleaner(ErrorClass) → cleanDocument(doc); a document it refuses throws new ErrorClass(422, message).
 */
import { ESPS, UTM_KEYS } from './espIds.js'
import { isAccountId } from './edsTagSyntax.mjs'
import { emailContentBackground } from './edsLayoutStyle.mjs'
import { cleanPadding, cleanSpaceAbove } from './edsSectionSpace.mjs'
import { cleanShowWhen } from './edsShowWhen.mjs'

/** A brand profile's id (brandProfiles.js re-exports it). */
export const PROFILE_ID = /^bp_[a-z0-9]{8,24}$/

export function documentCleaner(HttpError) {
  function cleanDocument(doc) {
    if (!doc || !Array.isArray(doc.blocks)) throw new HttpError(422, 'document.blocks must be an array')
    if (doc.blocks.length > 60) throw new HttpError(422, 'An email can have at most 60 blocks')
    return {
      format: 'eds-email/1',
      subject: String(doc.subject || '').slice(0, 300),
      preheader: String(doc.preheader || '').slice(0, 300),
      ...(ESPS.includes(doc.esp) ? { esp: doc.esp } : {}),
      // Which account on that platform: for what's offered and what Share lists first. Exports don't read it.
      ...(ESPS.includes(doc.esp) && isAccountId(doc.espAccount) ? { espAccount: doc.espAccount } : {}),
      ...(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(String(doc.lang || '')) ? { lang: String(doc.lang) } : {}),
      ...(['auto', 'ltr', 'rtl'].includes(doc.dir) ? { dir: doc.dir } : {}),
      ...(PROFILE_ID.test(String(doc.brandProfile || '')) ? { brandProfile: String(doc.brandProfile) } : {}),
      ...(doc.forceLight === true ? { forceLight: true } : {}),
      // Real headings: which section's headline is a heading (render.js numbers them H1, then H2, in order).
      ...(cleanHeadings(doc.headings) ? { headings: cleanHeadings(doc.headings) } : {}),
      // Email settings › Content background: behind transparent rows. Absent, it follows the design system's.
      ...(emailContentBackground(doc) ? { contentBackground: doc.contentBackground } : {}),
      ...(doc.utm && typeof doc.utm === 'object'
        ? { utm: Object.fromEntries(UTM_KEYS.filter((k) => k in doc.utm).map((k) => [k, String(doc.utm[k] ?? '').replace(/"/g, '').slice(0, 255)])) }
        : {}),
      blocks: doc.blocks.map((b, i) => ({
        id: String(b.id || `b${i + 1}`).slice(0, 40),
        component: String(b.component || ''),
        version: parseInt(b.version, 10) || 1,
        fields: b.fields && typeof b.fields === 'object' ? b.fields : {},
        ...showWhenOf(b),
        ...spaceAboveOf(b),
        ...paddingOf(b),
      })),
    }
  }
  /** document.headings as stored: up to 60 sections' ids, each naming one field. Anything else is dropped. */
  function cleanHeadings(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null
    const entries = Object.entries(value).filter(([id, key]) => /^[\w-]{1,40}$/.test(id) && typeof key === 'string' && /^[\w-]{1,64}$/.test(key)).slice(0, 60)
    return entries.length ? Object.fromEntries(entries) : null
  }
  /** A section's own space above it (shared/edsSectionSpace.mjs), or nothing: it follows the design system. */
  function spaceAboveOf(block) {
    const { value, error } = cleanSpaceAbove(block.spaceAbove)
    if (error) throw new HttpError(422, error)
    return value ? { spaceAbove: value } : {}
  }
  /** A section's own padding (shared/edsSectionSpace.mjs): the sides it sets, or nothing (the component's own). */
  function paddingOf(block) {
    const { value, error } = cleanPadding(block.padding)
    if (error) throw new HttpError(422, error)
    return value ? { padding: value } : {}
  }
  function showWhenOf(block) {
    const { value, error } = cleanShowWhen(block.showWhen)
    if (error) throw new HttpError(422, error)
    return value ? { showWhen: value } : {}
  }

  return cleanDocument
}
