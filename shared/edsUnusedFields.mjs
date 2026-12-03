/**
 * A component's content settings its design no longer uses (24 Nov 2026: "what are the product images in the
 * properties tab? I dont understand how to use them"). Removing parts of a component in Component Studio left their
 * settings behind: a ranked list cut from ten cards to four still listed 19 pictures in its Properties, most of them drawing
 * nothing. A setting for words, a picture or a link that its template never mentions draws nothing, so the email editor
 * doesn't offer it. Style settings, lists and switches are read by the Builder's own code as well as by templates, so they
 * always stay; so does everything when the component's template isn't known.
 */
const CONTENT = new Set(['text', 'rich_text', 'image', 'link'])
const NAME = /^[A-Za-z_][\w]*$/

/** The keys of content fields that component.template never mentions (a Set; empty when there's no template to read). */
export function unusedContentKeys(component) {
  const template = typeof component?.template === 'string' ? component.template : ''
  const unused = new Set()
  if (!template.trim()) return unused
  // Mentions are what its {{ }} say (a value, a helper's argument, a show switch's comment): not its tag names (mj-image, mj-text).
  const words = new Set((template.match(/\{\{[\s\S]*?\}\}/g) || []).flatMap(tag => tag.match(/[A-Za-z_][\w]*/g) || []))
  for (const field of component?.fields || []) {
    const key = String(field?.key ?? '')
    if (CONTENT.has(field?.type) && NAME.test(key) && !words.has(key)) unused.add(key)
  }
  return unused
}
