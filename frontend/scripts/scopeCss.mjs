/**
 * CSS that applies only inside `root` (a class, such as .el-editor): every rule is put under it, the page's own elements
 * (html, body, :root) become it, animations get names of their own, and nothing is imported from anywhere else.
 */
import postcss from 'postcss'
import { createHash } from 'node:crypto'

const PAGE = /^(?:html|body|:root|:host)(?![\w-])/
const within = (selector, root) => {
  const own = new RegExp(`^\\${root}(?![\\w-])`)
  // The editor's own rules go up a class as every other does, so they still win where they did.
  if (own.test(selector)) return [root + selector]
  // About a page the editor isn't on (html:has(.cc-page) body).
  if (/^(?:html|body|:root):has\(/.test(selector)) return []
  let rest = selector, page = false
  while (PAGE.test(rest)) { page = true; rest = rest.replace(PAGE, '').replace(/^\s*>?\s*(?=html|body)/, '') }
  if (page) return [`${root}${rest}`]
  if (/^(?:\*|::?before|::?after|::?backdrop)/.test(selector)) return selector === '*' ? [root, `${root} *`] : [`${root} ${selector}`]
  return [`${root} ${selector}`]
}

export function scopeCss(css, root = '.el-editor') {
  const tree = postcss.parse(css), names = new Map()
  tree.walkAtRules(/^(?:import|charset)$/, rule => { rule.remove() })
  tree.walkAtRules(/^(?:-webkit-)?keyframes$/, rule => {
    const name = rule.params.trim()
    if (!names.has(name)) names.set(name, `el-${createHash('sha1').update(name).digest('hex').slice(0, 4)}-${name}`)
    rule.params = names.get(name)
  })
  tree.walkDecls(/^(?:-webkit-)?animation(?:-name)?$/, decl => {
    decl.value = decl.value.replace(/[a-zA-Z_][\w-]*/g, word => names.get(word) || word)
  })
  tree.walkRules(rule => {
    if (/keyframes$/.test(rule.parent?.name || '')) return
    // What the body inherits from html is the editor's own already; from here it would come from the app's page.
    if (rule.selectors.every(selector => PAGE.test(selector.trim()) && /^[\w:]+$/.test(selector.trim()))) rule.each(decl => { if (decl.value === 'inherit') decl.remove() })
    const selectors = [...new Set(rule.selectors.flatMap(selector => within(selector.trim(), root)))]
    if (selectors.length && rule.nodes.length) rule.selectors = selectors
    else rule.remove()
  })
  tree.walkAtRules(rule => { if (rule.nodes && !rule.nodes.length) rule.remove() })
  return tree.toString()
}
