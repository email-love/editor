/**
 * What makes a section part of an email's footer, read from what it shows. A brand's footer is often several sections:
 * One brand's is a dark band with the logo and four pill links, a row of red pills with the small print, then the social
 * icons and the address. Its setup filed the first two as content, and the Assistant put one in the
 * middle of an email.
 *
 * One set of rules serves both places that need them:
 *   - setting a design system up from emails (sectionKinds.js classifySections): a run of these sections ending an
 *     email is its footer, so each is filed as a footer part;
 *   - the Assistant (assistantSections.js), in any design system, set up before this or not: footer-like sections go
 *     together at the end of an email, once.
 *
 * Evidence, from a component's values or a section of a sent email:
 *   text             every word the section shows (pictures' words too)
 *   navLabels        short links, pills and button labels, and pictures of a word or two
 *   logo, social     whether it shows the brand's logo, or social icons
 *   contentPictures  pictures of the email's content (not the logo, an icon or a picture of words)
 *   headline         whether it has a headline
 */

// Words only a footer has.
export const FOOTER_WORDS = /unsubscribe|opt[\s-]?out|all rights reserved|©|&copy;|\(c\)\s*\d{4}|copyright|you(?:'|’| a)re receiving|you received this|receiving (?:this|these) emails?|no longer (?:wish|want) to receive|(?:email|manage|update) (?:your |my )?(?:email |subscription )?preferences|preference cent(?:er|re)|\{\{@@(?:unsubscribe|preferences)@@\}\}/i
// Small print: who made it, the promotion's terms, privacy, a way to write in.
export const SMALL_PRINT = /designed by|written by|made with love|promo(?:tion)?(?: code)? (?:is )?(?:valid|ends|expires|must|applies)|offer (?:is )?(?:valid|ends|expires)|exclusions apply|\bterms\b|\blegal\b|privacy/i
// An address: "1 Bowerman Drive, Beaverton", "PO Box 12", "Denver, CO 80202". A street needs its capitals and the comma
// after it, so "20 percent off all the way" isn't one.
const STREET = /\b\d{1,5}\s+(?:[A-Z0-9][\w.'’-]*\s+){1,4}(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Drive|Dr|Lane|Ln|Way|Suite|Ste|Place|Pl|Court|Ct|Parkway|Pkwy|Highway|Hwy)\.?,|\b[Pp]\.?\s?[Oo]\.?\s+[Bb]ox\s+\d+/
const STATE_ZIP = /\b[A-Z]{2},?\s+\d{5}(?:-\d{4})?\b/
const EMAIL_ADDRESS = /\b[\w.+-]{1,64}@[a-z0-9-]{1,63}(?:\.[a-z0-9-]{1,63})*\.[a-z]{2,24}\b|mailto:/i
export const NAV_LABEL_MAX = 30
export const SOCIAL_NAMES = /facebook|instagram|twitter|tiktok|youtube|linkedin|pinterest|threads|snapchat|spotify|discord|social/i

const clean = value => String(value ?? '').replace(/\s+/g, ' ').trim()

/** What a section shows that says footer: { legal, print, nav, logo, social, content }. */
export function footerEvidence({ text = '', navLabels = [], logo = false, social = false, contentPictures = 0, headline = false } = {}) {
  const words = clean(text).slice(0, 40000)
  const labels = new Set(navLabels.map(label => clean(label).toLowerCase()).filter(label => label && label.length <= NAV_LABEL_MAX))
  return {
    legal: FOOTER_WORDS.test(words),
    print: SMALL_PRINT.test(words) || STREET.test(words) || STATE_ZIP.test(words) || EMAIL_ADDRESS.test(words),
    nav: labels.size >= 3,
    logo: !!logo, social: !!social, content: contentPictures > 0 || !!headline,
  }
}

/**
 * Whether a section is part of a footer. Anywhere: the footer's own words; small print with the logo, a row of links or
 * social icons; small print or social icons and nothing else. The logo with a row of links and nothing else could be a
 * header or a footer, so it counts only where it sits: at the end of an email (atEnd), where small print, a row of links
 * or social icons count on their own too.
 */
export function isFooterLike(e, { atEnd = false } = {}) {
  if (e.legal) return true
  if (e.print && (e.logo || e.nav || e.social)) return true
  if (atEnd) return e.print || e.social || e.nav || (e.logo && !e.content)
  return (e.print || e.social) && !e.content
}
/** The logo with a row of links and no small print: a header at the top of an email, a footer part below its body. */
export const isLogoAndLinks = e => e.logo && e.nav && !e.legal && !e.print && !e.social

/** A whole footer by itself, the legal line with the logo, links or social icons: two of these are two footers. */
export const isWholeFooter = e => e.legal && (e.logo || e.nav || e.social)

/** A footer part's name, for what it shows. */
export function footerPartName(e) {
  if (e.logo && e.nav) return 'Footer · logo + links'
  if (e.nav) return 'Footer links'
  if (e.social && !e.print && !e.legal) return 'Social links'
  if (e.print || e.legal) return 'Footer small print'
  return 'Footer part'
}
