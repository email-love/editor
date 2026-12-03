import { renderedModuleMap, blockAnnotationClass } from './canvasModules.js'

const HOUSE_CLASS = /^(?:text-btn-)?[a-f][89ab][0-9a-f]-[0-9a-f]{2}$/
// Unlike the annotation's legacy punctuation stripping, this encoding is
// injective. No user-provided ID characters become selector syntax.
const preparedNamespace = id => `eds-prepared-${Array.from(id, char => char.codePointAt(0).toString(16)).join('-')}-`
const preparedClass = (name, namespace) => HOUSE_CLASS.test(name) ? namespace + name : name

function namespaceSelector(selector, namespace) {
  let result = '', quote = '', attributes = 0
  for (let i = 0; i < selector.length;) {
    const char = selector[i]
    if (char === '\\') { result += selector.slice(i, i + 2); i += 2; continue }
    if (quote) { result += char; if (char === quote) quote = ''; i++; continue }
    if (char === '"' || char === "'") { quote = char; result += char; i++; continue }
    if (char === '[') attributes++
    if (char === ']') attributes--
    if (char !== '.' || attributes) { result += char; i++; continue }
    let end = i + 1
    while (end < selector.length && /[\w\u0080-\uffff-]/.test(selector[end])) end++
    // An escaped continuation belongs to the same identifier, not a house
    // class followed by an escape. Leave that custom selector untouched.
    const name = selector.slice(i + 1, end)
    result += '.' + (selector[end] === '\\' ? name : preparedClass(name, namespace))
    i = end
  }
  return result
}

/** Rewrite selectors only; declarations and asset URLs never undergo replacement. */
export function namespacePreparedCSS(css, blockId, StyleSheet = globalThis.CSSStyleSheet) {
  if (typeof blockId !== 'string' || !blockId || typeof StyleSheet !== 'function') return null
  try {
    const sheet = new StyleSheet()
    if (typeof sheet.replaceSync !== 'function') return null
    sheet.replaceSync(css)
    if (!sheet.cssRules) return null
    const namespace = preparedNamespace(blockId)
    const visit = rules => {
      for (const rule of rules) {
        if (typeof rule.selectorText === 'string') {
          const selector = namespaceSelector(rule.selectorText, namespace)
          rule.selectorText = selector
          if (rule.selectorText !== selector) throw new Error('Prepared selectors could not be namespaced.')
        }
        if (rule.cssRules) visit(rule.cssRules)
      }
    }
    visit(sheet.cssRules)
    return [...sheet.cssRules].map(rule => rule.cssText).join('\n')
  } catch { return null }
}

// A prepared response is still server-rendered markup. Rebind only its module
// annotation; editable fields retain the exact rendered snapshot for policy checks.
export function preparedModuleProjection(prepared, block, parse, StyleSheet = globalThis.CSSStyleSheet) {
  if (!prepared || prepared.renderedBlock?.id !== block.id ||
      prepared.renderedBlock.component !== block.component || prepared.renderedBlock.version !== block.version) return null
  if (typeof block.id !== 'string' || !block.id) return null
  if (namespacePreparedCSS('', block.id, StyleSheet) === null) return null
  const doc = parse(prepared.html)
  const roots = [...doc.querySelectorAll('.eds-block')]
  const sourceClass = blockAnnotationClass(prepared.sourceBlockId)
  if (roots.length !== 1 || !roots[0].classList.contains(sourceClass)) return null
  const styles = [...doc.querySelectorAll('style')]
  const preparedStyles = styles.map(node => namespacePreparedCSS(node.textContent, block.id, StyleSheet))
  if (preparedStyles.some(css => css === null)) return null
  const namespace = preparedNamespace(block.id)
  for (const element of [roots[0], ...roots[0].querySelectorAll('[class]')]) {
    for (const name of [...element.classList]) {
      const next = preparedClass(name, namespace)
      if (next !== name) element.classList.replace(name, next)
    }
  }
  styles.forEach((node, index) => { node.textContent = preparedStyles[index] })
  roots[0].classList.replace(sourceClass, blockAnnotationClass(block.id))
  return { component: block.component, version: block.version, html: roots[0].outerHTML,
    fieldMap: prepared.fieldMap, renderedBlock: prepared.renderedBlock,
    styles: [...doc.head.querySelectorAll('style, link[rel="stylesheet"]')].map(node => node.outerHTML) }
}

/**
 * A server preview belongs to a particular draft, not to a loading flag. Keep
 * previous module pixels for continuity while the new draft renders, but never
 * advertise those pixels as current or reuse a different component/version.
 */
export function projectionForDraft(blocks, { isCurrent, renderError, elements }, previousMap = new Map()) {
  const cache = new Map()
  const map = new Map()
  for (const block of blocks) {
    const previous = previousMap.get(block.id)
    const safe = previous && previous.component === block.component && previous.version === block.version
    if (safe) cache.set(block.id, previous)
    map.set(block.id, safe ? previous.html : null)
  }

  if (renderError) return { map, cache, status: 'error', error: String(renderError) }
  if (!isCurrent) return { map, cache, status: 'pending', error: '' }

  try {
    const rendered = renderedModuleMap(blocks, elements || [])
    for (const block of blocks) {
      const html = rendered.get(block.id)
      map.set(block.id, html)
      cache.set(block.id, { component: block.component, version: block.version, html })
    }
    return { map, cache, status: 'ready', error: '' }
  } catch (error) {
    return { map, cache, status: 'error', error: error.message || 'This email could not be shown in the editor.' }
  }
}
