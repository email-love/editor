import { normalizeContent } from './edsContent.mjs'
import { PRODUCT_STYLE, productStyle } from './edsProductFeed.mjs'
import { validateEmail } from './validate.js'
import { escapeHtml } from './template.js'

/** A preview-only copy: never change the saved email or a real ESP export. */
export function prepareInboxPreview(document, name, engine) {
  const visit = value => {
    if (!value || typeof value !== 'object') return
    if (value.kind === 'product_feed') {
      const { value: content, errors } = normalizeContent('product_feed', value.content)
      if (errors.length || !content.feed || !content.preview?.products?.length) {
        const error = new Error('Open the Klaviyo Feed in the editor, choose preview products, and save the email before running this test.')
        error.status = 422
        error.code = 'PRODUCT_FEED_SAMPLES_REQUIRED'
        throw error
      }
      return
    }
    Object.values(value).forEach(visit)
  }
  visit(document.blocks)
  const preview = { ...document, subject: String(document.subject || '').trim() ? document.subject : String(name || '').trim().slice(0, 300) || 'Email preview' }
  // A saved component can supply a feed through its default values too.
  if (engine) visit(validateEmail(engine, preview).blocks.map(block => block.values))
  return preview
}

export function inboxPreviewFailure(result) {
  const messages = [...new Set((result.errors || []).map(error => error?.message).filter(value => typeof value === 'string' && value.trim()))]
  return messages.length
    ? `Open the email in the editor and fix: ${messages.slice(0, 3).join('; ')}${messages.length > 3 ? '; and other flagged items.' : '.'}`
    : 'This email could not be rendered. Open it in the editor and check its preview before trying again.'
}

/** Static catalog samples for inbox screenshots only. Tables keep the grid in classic Outlook;
 * the existing email mobile rule stacks its cells. Native exports still emit dynamic feed markers.
 * Catalog snapshots contain no product URLs, so sample buttons deliberately have no invented link.
 */
export function productFeedSamplesHTML(raw, width = 500) {
  const { value: c, errors } = normalizeContent('product_feed', raw)
  if (errors.length || !c.preview?.products?.length) return ''
  const s = productStyle(c.style || PRODUCT_STYLE)
  const products = c.preview.products.slice(0, c.columns * c.rows)
  const imageWidth = Math.max(1, Math.floor((Number.isFinite(width) ? width : 500) / c.columns - 10 - 2 * (s.padding + s.borderWidth)))
  const price = n => { try { return new Intl.NumberFormat('en', { style: 'currency', currency: c.preview.currency }).format(n) } catch { return `${n.toFixed(2)} ${c.preview.currency}` } }
  const cell = p => `<td class="eds-nested-stack" width="${100 / c.columns}%" valign="top" style="width:${100 / c.columns}%;vertical-align:top;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="padding:5px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td align="${s.align}" style="text-align:${s.align};font-family:Arial,sans-serif;border:${s.borderWidth}px solid ${s.borderColor};padding:${s.padding}px;">${p.image ? `<img src="${escapeHtml(p.image)}" alt="${escapeHtml(p.title)}" width="${imageWidth}" style="display:block;width:100%;max-width:${imageWidth}px;max-height:${s.imageHeight}px;height:auto;margin:0 auto;border:0;object-fit:contain;">` : '<div style="padding:32px 8px;background:#f4f4f5;color:#71717a;font-size:14px;">No product image</div>'}${c.showTitle ? `<div style="font-size:${s.titleSize}px;line-height:1.3;color:${s.titleColor};padding:12px 0 8px;">${escapeHtml(p.title)}</div>` : ''}${c.showPrice ? `<div style="font-size:${s.priceSize}px;line-height:1.4;color:${s.priceColor};padding:0 0 12px;">${escapeHtml(price(p.price))}</div>` : ''}${c.showButton ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="${s.align}"><tr><td bgcolor="${s.buttonBackground}" style="font-size:${s.buttonSize}px;line-height:1.3;padding:12px 20px;color:${s.buttonColor};background:${s.buttonBackground};border-radius:${s.buttonRadius}px;">${escapeHtml(c.buttonText)}</td></tr></table>` : ''}</td></tr></table></td></tr></table></td>`
  const rows = []
  for (let start = 0; start < products.length; start += c.columns) {
    const cells = products.slice(start, start + c.columns).map(cell)
    while (cells.length < c.columns) cells.push(`<td width="${100 / c.columns}%"></td>`)
    rows.push(`<tr>${cells.join('')}</tr>`)
  }
  return `<table data-el-catalog-preview="true" role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="table-layout:fixed;">${rows.join('')}</table>`
}
