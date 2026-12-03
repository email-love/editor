/**
 * The logo's position and link from Brand styles › Logo, applied to every header's logo.
 *
 *   tokens.logo.align: 'left' | 'center'. Unset: each header keeps the alignment it was designed with.
 *   tokens.logo.width_mobile: the logo's width on phones (40–300px). Unset: phones show it as desktop does (or narrower
 *                      when the screen is). A phone rule (eds-logo-m) sets the logo's cell, table and picture to it.
 *   tokens.logo.href:  the brand's link (an https address; dynamic branding can fill it per recipient). A header's own
 *                      logo link, when someone filled it in, still wins; an empty one now links to the brand's.
 *
 * Which pictures are the logo: darkLogoSwap.js headerLogos (a header's picture showing the design system's logo). The
 * change is made to the component's template before it renders, so the editor, previews and every export agree. The
 * link stays a reference ({{tokens.logo.href}}), so dynamic branding's merge tag goes out where it should.
 */
import { headerLogos } from './darkLogoSwap.js'

export const LOGO_ALIGNS = Object.freeze(['left', 'center'])
const LINK = '{{tokens.logo.href}}'

/** The position Brand styles chose, or null (each header keeps its own). */
export const logoAlign = tokens => LOGO_ALIGNS.includes(tokens?.logo?.align) ? tokens.logo.align : null
/** The logo's width on phones Brand styles chose, or null. */
export const logoPhoneWidth = tokens => { const n = Number(tokens?.logo?.width_mobile); return Number.isInteger(n) && n >= 40 && n <= 300 ? n : null }
export const PHONE_LOGO = 'eds-logo-m'
/** The phone rule for that width: the logo's own table and cell (and the dark mode logo's) and the picture. */
export const phoneLogoRule = width => `.${PHONE_LOGO} td,.${PHONE_LOGO} table{width:${width}px !important;}.${PHONE_LOGO} img{width:${width}px !important;max-width:100% !important;height:auto !important;}`

/** True when Brand styles has a link for the logo (an https address, or a dynamic one, which renders as a merge tag). */
export const hasLogoLink = tokens => /^https:\/\/\S+$/i.test(String(tokens?.logo?.href || '').trim())

/** The logo tag with its alignment set. */
function aligned(tag, align) {
  return /\salign="[^"]*"/.test(tag) ? tag.replace(/\salign="[^"]*"/, ` align="${align}"`) : tag.replace(/\s*\/?>$/, end => ` align="${align}"${end.includes('/') ? ' />' : '>'}`)
}

/** The logo tag linking to the header's own link when it has one, else the brand's. */
function linked(tag) {
  // {{#if logo_link}}href="{{logo_link}}"{{/if}}: the header's own link, when it was filled in.
  const optional = /\{\{#if\s+([\w.]+)\s*\}\}\s*href="\{\{\s*\1\s*\}\}"\s*\{\{\/if\}\}/
  if (optional.test(tag)) return tag.replace(optional, (whole, key) => `href="{{#if ${key}}}{{${key}}}{{else}}${LINK}{{/if}}"`)
  // href="{{logo_link}}": the same, written without the test.
  const plain = /\shref="\{\{\s*([\w.]+)\s*\}\}"/
  if (plain.test(tag)) return tag.replace(plain, (whole, key) => ` href="{{#if ${key}}}{{${key}}}{{else}}${LINK}{{/if}}"`)
  // A link written into the component (an import's own) stays as it is.
  if (/\shref="/.test(tag)) return tag
  return tag.replace(/\s*\/?>$/, end => ` href="${LINK}"${end.includes('/') ? ' />' : '>'}`)
}

/** A header component with its logo placed, linked and sized for phones as Brand styles says. phoneRules: the email's
 * phone rules, which get the logo's phone width once. Nothing set: the component as it was. */
export function placeLogo(component, values, tokens, phoneRules = null) {
  const align = logoAlign(tokens), link = hasLogoLink(tokens), phone = logoPhoneWidth(tokens)
  if (!align && !link && !phone) return component
  let template = String(component?.template || '')
  for (const { tag } of headerLogos(component, values, tokens)) {
    let next = tag
    if (align) next = aligned(next, align)
    if (link) next = linked(next)
    if (phone) {
      next = /\scss-class="/.test(next) ? next.replace(/\scss-class="([^"]*)"/, (whole, classes) => ` css-class="${classes} ${PHONE_LOGO}"`) : next.replace(/\s*\/?>$/, end => ` css-class="${PHONE_LOGO}"${end.includes('/') ? ' />' : '>'}`)
      const rule = phoneLogoRule(phone)
      if (phoneRules && !phoneRules.includes(rule)) phoneRules.push(rule)
    }
    if (next !== tag) template = template.replace(tag, next)
  }
  return template === component?.template || !template ? component : { ...component, template }
}
