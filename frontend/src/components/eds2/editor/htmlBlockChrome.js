import { layoutColumnItems, layoutPathInfo } from './layoutContent.js'

// Editing chrome only. Never add this to the shared renderer: previews, image
// downloads and ESP exports must contain just the customer's HTML.
export const HTML_BLOCK_STYLE = `
  [data-eds-html-block] { outline:1px dashed #a1a1aa; outline-offset:-1px; }
  [data-eds-html-block] > .eds-html-block-label {
    display:flex; align-items:center; gap:6px; box-sizing:border-box;
    margin:0 0 8px; padding:5px 8px; border-radius:4px;
    background:#f4f4f5; color:#52525b; font:500 11px/16px Arial,sans-serif;
    letter-spacing:0; text-transform:none; text-align:left;
    pointer-events:none; user-select:none;
  }
  .eds-html-block-label svg { width:14px; height:14px; flex:none; }
`

/** Match canonical content, including nested columns and server-rendered cells. */
export function decorateHTMLBlocks(root, fields) {
  for (const element of root.querySelectorAll('[data-eds-item-path], [class*="eds-layout-item-"]')) {
    const path = layoutPathInfo(element.dataset.edsItemPath)
    const legacy = [...element.classList].map(name => /^eds-layout-item-([1-6])-(\d+)$/.exec(name)).find(Boolean)
    const address = path?.index !== undefined ? path : legacy ? { column: `column_${legacy[1]}`, index: Number(legacy[2]) } : null
    if (!address || layoutColumnItems(fields, address.column)?.[address.index]?.kind !== 'html') continue
    if (element.hasAttribute('data-eds-html-block')) continue
    element.setAttribute('data-eds-html-block', '')
    const label = root.ownerDocument.createElement('div')
    label.className = 'eds-html-block-label'
    label.setAttribute('aria-hidden', 'true')
    label.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m8 6-6 6 6 6m8-12 6 6-6 6m-3-15-2 18"/></svg><span>HTML code</span>'
    element.prepend(label)
  }
}
