// Every server render gives each element a new random class: the house format's hash, like "a8f-3c", from
// backend/services/eds2/housemjml.js. So two renders of a section that didn't change never had the same HTML, and
// the canvas redrew every section (and installed the email's styles again) each time a render arrived: after every
// pause in typing. Here those classes are renamed, in the parsed copy the canvas draws from, to names that depend only
// on the section and on the element's place among that section's hashes. A section that didn't change then reads the
// same as before, and is left as it is.
// Nothing here reaches the saved email or an export: the canvas's HTML is never read back into the document.

const HASH = '[a-f][89ab][0-9a-f]-[0-9a-f]{2}'
// A class that carries a hash: the hash itself, a button label's "text-btn-HASH", Outlook's "HASH-outlook".
const TOKEN = new RegExp(`^(text-btn-)?(${HASH})(-outlook)?$`)
// A hash standing on its own anywhere in a text (no lookbehind: older Safari has none).
const ANY_HASH = new RegExp(`(?:^|[^\\w-])(${HASH})(?![\\w-])`, 'g')
const CLASS_IN_SELECTOR = new RegExp(`\\.(text-btn-)?(${HASH})(-outlook)?(?![\\w-])`, 'g')
const SHOW_COMMENT = 128 // NodeFilter.SHOW_COMMENT

/** The hash a class carries, or null. */
export const hashOf = name => TOKEN.exec(name)?.[2] || null

/**
 * A stable name for every hash: `eds-h-<its section's key>-<its place among that section's hashes>`.
 * elements: [{ key, classes }] in document order; key is '' outside any section. Returns Map(hash → name).
 */
export function stableNames(elements) {
  const names = new Map(), counts = new Map()
  for (const { key, classes } of elements) for (const name of classes) {
    const hash = hashOf(name)
    if (!hash || names.has(hash)) continue
    const n = counts.get(key) || 0
    counts.set(key, n + 1)
    names.set(hash, `eds-h-${key}-${n}`)
  }
  return names
}

/** A class list with its hashes renamed (prefix and suffix kept). */
export const renameClasses = (classes, names) => classes.map(name => {
  const found = TOKEN.exec(name)
  return found && names.has(found[2]) ? `${found[1] || ''}${names.get(found[2])}${found[3] || ''}` : name
})

/**
 * CSS with the hashes in its selectors renamed. Selectors only (the text before each "{"): declarations, with
 * their URLs and strings, are never touched. Returns null when a hash is left anywhere afterwards (a shape of CSS
 * this doesn't know), so the caller leaves the whole render as the server sent it.
 */
export function renameSelectorClasses(css, names) {
  let out = '', from = 0
  for (let at = 0; at < css.length; at++) {
    const char = css[at]
    if (char !== '{' && char !== '}') continue
    const part = css.slice(from, at)
    out += char === '{' ? part.replace(CLASS_IN_SELECTOR, (whole, button = '', hash, outlook = '') => names.has(hash) ? `.${button}${names.get(hash)}${outlook}` : whole) : part
    out += char
    from = at + 1
  }
  out += css.slice(from)
  for (const [, hash] of out.matchAll(ANY_HASH)) if (names.has(hash)) return null
  return out
}

/** A section's own key: its annotation class (canvasModules.js blockAnnotationClass), which is safe in a selector. */
const sectionKey = root => [...root.classList].find(name => name.startsWith('eds-block-'))?.slice('eds-block-'.length) || null

/**
 * Rename the random classes in `doc` (a parsed, sanitized render) to stable ones, and drop the comments inside its
 * sections: Outlook's conditional markup, which carries the same random classes and draws nothing in a browser.
 * Returns true when it did. Returns false, with the document untouched, when there was nothing to rename or
 * something couldn't be renamed everywhere: the canvas then draws the render as it came, as it always did.
 */
export function stableHouseClasses(doc) {
  const roots = [...doc.querySelectorAll('.eds-block')]
  if (!roots.length) return false
  const keys = new Map(roots.map(root => [root, sectionKey(root)]))
  if ([...keys.values()].some(key => !key) || new Set(keys.values()).size !== roots.length) return false
  const tagged = []
  for (const el of doc.querySelectorAll('[class]')) {
    const classes = [...el.classList]
    if (classes.some(hashOf)) tagged.push({ el, classes, key: keys.get(el.closest('.eds-block')) || '' })
  }
  const names = stableNames(tagged)
  if (!names.size) return false
  const styles = [...doc.querySelectorAll('style')]
  const renamed = styles.map(style => renameSelectorClasses(style.textContent, names))
  if (renamed.some(css => css === null)) return false
  for (const { el, classes } of tagged) el.setAttribute('class', renameClasses(classes, names).join(' '))
  styles.forEach((style, index) => { if (style.textContent !== renamed[index]) style.textContent = renamed[index] })
  for (const root of roots) {
    const walker = doc.createTreeWalker(root, SHOW_COMMENT)
    const comments = []
    while (walker.nextNode()) comments.push(walker.currentNode)
    for (const comment of comments) comment.remove()
  }
  return true
}
