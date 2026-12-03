/**
 * What a component is (componentKinds: heading, text, quote, product, picture, hero, button, code, linkable, chrome), and
 * the field tests it reads, moved unchanged from assistantFinish.js (which re-exports componentKinds) so the email
 * checks (checks.js) can run in the browser without the assistant. Nothing here reaches the network, a model or a file.
 */
import { OFFER_BOX } from './words.js'
import { pictureSlots, sectionRole, sectionValues } from './sectionContent.js'

export const HEAD_KEY = /^(?:headline|heading|title|hero_?title|header_?text|h1|h2)(?:_\d)?$|(?:^|_)(?:headline|heading|title)$/i
export const NOT_HEAD = /sub|eyebrow|kicker|pre_?header|label|button|cta|caption|alt/i
export const QUOTE_NAME = /\b(?:quote|testimonial|review)s?\b/i
export const textual = field => field.type === 'text' || field.type === 'rich_text'
export const buttonish = field => /button|cta/i.test(`${field.key} ${field.label || ''}`)
export const headFields = component => (component?.fields || []).filter(field => textual(field) && HEAD_KEY.test(field.key) && !NOT_HEAD.test(field.key))

/**
 * What a component is, from its template, fields and words (Run 3: "Text · on cream" was a dashed code box):
 * a Set of chrome, code, quote, button, picture, hero, heading, product, text, linkable.
 *   code: a dashed or dotted border round its words, or named for codes, coupons and offers
 *   heading: one headline field and no list; product: a picture with words and a link
 *   text: words with no picture or button (and not a box); picture / hero: pictures only (hero: one, full width)
 */
export function componentKinds(component, tokens) {
  const kinds = new Set()
  if (!component || component.missingVersion) return kinds
  const named = `${component.name || ''} ${component.category || ''} ${component.description || ''}`
  const template = String(component.template || '')
  if (sectionRole(component, sectionValues(component, {}, tokens), tokens).chrome) return new Set(['chrome'])
  const fields = component.fields || []
  const texts = fields.filter(field => textual(field) && !buttonish(field))
  const buttons = fields.filter(field => textual(field) && buttonish(field))
  const lists = fields.filter(field => field.type === 'list')
  const links = fields.filter(field => field.type === 'link')
  const pictures = pictureSlots(component, tokens)
  const width = Number(tokens?.layout?.width) > 0 ? Number(tokens.layout.width) : 600
  if (/\sborder(?:-[a-z]+)?="[^"]*\b(?:dashed|dotted)\b/i.test(template) || /border(?:-[a-z]+)?\s*:[^;"]*\b(?:dashed|dotted)\b/i.test(template) || OFFER_BOX.test(named)) kinds.add('code')
  if (QUOTE_NAME.test(named)) kinds.add('quote')
  if (!texts.length && !lists.length && buttons.length && !pictures.length) kinds.add('button')
  if (pictures.length && !texts.length && !buttons.length && !lists.length) {
    kinds.add('picture')
    if (pictures.length === 1 && (pictures[0].width ?? width) >= width * 0.9) kinds.add('hero')
  }
  if (headFields(component).length === 1 && !lists.length && !kinds.has('code')) kinds.add('heading')
  if (pictures.length && texts.length && links.length && !kinds.has('code')) kinds.add('product')
  if (texts.some(field => !HEAD_KEY.test(field.key)) && !pictures.length && !buttons.length && !lists.length && !kinds.has('code')) kinds.add('text')
  if (links.length) kinds.add('linkable')
  return kinds
}
