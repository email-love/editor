// Catalog snapshots are for design and inbox previews only. Never include them in an ESP export.
export const PRODUCT_STYLE = Object.freeze({ align: 'center', imageHeight: 125, padding: 12, borderWidth: 0, borderColor: '#e4e4e7', titleSize: 18, titleColor: '#18181b', priceSize: 16, priceColor: '#52525b', buttonSize: 14, buttonColor: '#ffffff', buttonBackground: '#18181b', buttonRadius: 4 })
export const feedPreviewKey = c => JSON.stringify([c.accountId, c.sourceTemplateId, c.sourceBlockId, c.feed])
const object = v => v && typeof v === 'object' && !Array.isArray(v)
export function productStyle(raw, errors = []) {
  if (!object(raw)) { errors.push('Product style must be an object.'); return { ...PRODUCT_STYLE } }
  if (Object.keys(raw).some(k => !Object.hasOwn(PRODUCT_STYLE,k))) errors.push('Unsupported product style.')
  const out = { ...PRODUCT_STYLE }
  for (const [key, value] of Object.entries(raw)) {
    if (!Object.hasOwn(out,key)) continue
    const valid = key === 'align' ? ['left','center','right'].includes(value)
      : typeof out[key] === 'string' ? typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
        : Number.isInteger(value) && value >= (key === 'imageHeight' ? 60 : key.endsWith('Size') ? 10 : 0) && value <= (key === 'imageHeight' ? 400 : key === 'borderWidth' ? 4 : key.endsWith('Size') ? 48 : 40)
    if (valid) out[key] = value
    else errors.push(`Invalid product ${key}.`)
  }
  return out
}
export function publicProductURL(value) {
  if (typeof value !== 'string' || value.length > 2048 || /[\s{}<>]/.test(value)) return ''
  try {
    const u = new URL(value)
    if (u.protocol !== 'https:' || u.username || u.password || u.port || !u.hostname.includes('.') || /(?:^|\.)(?:localhost|local|internal|test|invalid)$/.test(u.hostname) || /^[\d.]+$/.test(u.hostname) || u.hostname.includes(':')) return ''
    return u.href
  } catch { return '' }
}
export function productPreview(raw, content, errors = []) {
  if (!object(raw) || raw.kind !== 'catalog-samples' || raw.binding !== feedPreviewKey(content)
    || typeof raw.currency !== 'string' || !/^[A-Z]{3}$/.test(raw.currency) || typeof raw.fetchedAt !== 'string' || raw.fetchedAt.length > 32 || !Number.isFinite(Date.parse(raw.fetchedAt))
    || !Array.isArray(raw.products) || raw.products.length > 18) {
    errors.push('Choose preview products again for this feed.'); return undefined
  }
  const seen = new Set()
  const products = raw.products.flatMap(p => {
    if (!object(p) || typeof p.id !== 'string' || !p.id || p.id.length > 512 || seen.has(p.id)
      || typeof p.title !== 'string' || !p.title.trim() || p.title.length > 300
      || typeof p.price !== 'number' || !Number.isFinite(p.price) || p.price < 0 || p.price > 1e12
      || (p.image && !publicProductURL(p.image))) { errors.push('Invalid preview product.'); return [] }
    seen.add(p.id)
    return [{ id: p.id, title: p.title, price: p.price, image: publicProductURL(p.image) }]
  })
  return { kind: 'catalog-samples', binding: raw.binding, currency: raw.currency, fetchedAt: new Date(raw.fetchedAt).toISOString(), products }
}
const esc = v => String(v ?? '').replace(/[\u2062-\u2064\u200b-\u200d\u2060]/g, '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
export function renderProductPreview(c) {
  if (!c.feed || !c.preview?.products?.length || c.preview.binding !== feedPreviewKey(c)) return ''
  const s = productStyle(c.style || PRODUCT_STYLE), products = c.preview.products.slice(0, c.columns * c.rows)
  const price = n => { try { return new Intl.NumberFormat('en', { style: 'currency', currency: c.preview.currency }).format(n) } catch { return `${n.toFixed(2)} ${esc(c.preview.currency)}` } }
  return `<style>@media only screen and (max-width:480px){.el-product-preview-card{width:100%!important;}}</style><div data-el-catalog-preview="true"><div style="font:12px/1.4 Arial,sans-serif;color:#64748b;padding:0 0 12px;text-align:center;">Catalog samples · Products are chosen by Klaviyo at send time</div><div style="font-size:0;line-height:0;text-align:center;">${products.map(p => `<div class="el-product-preview-card" style="display:inline-block;vertical-align:top;width:${100/c.columns}%;max-width:100%;box-sizing:border-box;padding:5px;line-height:normal;text-align:${s.align};font-family:Arial,sans-serif;"><div style="border:${s.borderWidth}px solid ${s.borderColor};padding:${s.padding}px;overflow-wrap:anywhere;">${p.image ? `<img src="${esc(p.image)}" alt="${esc(p.title)}" style="display:block;width:auto;max-width:100%;max-height:${s.imageHeight}px;height:auto;margin:0 auto;border:0;" referrerpolicy="no-referrer">` : '<div style="padding:32px 8px;background:#f4f4f5;color:#71717a;font-size:14px;">No product image</div>'}${c.showTitle ? `<div style="font-size:${s.titleSize}px;line-height:1.3;color:${s.titleColor};padding:12px 0 8px;">${esc(p.title)}</div>` : ''}${c.showPrice ? `<div style="font-size:${s.priceSize}px;line-height:1.4;color:${s.priceColor};padding:0 0 12px;">${price(p.price)}</div>` : ''}${c.showButton ? `<span style="display:inline-block;font-size:${s.buttonSize}px;line-height:1.3;padding:12px 20px;color:${s.buttonColor};background:${s.buttonBackground};border-radius:${s.buttonRadius}px;">${esc(c.buttonText)}</span>` : ''}</div></div>`).join('')}</div></div>`
}
// Explicitly map supported public ProductBlockStyles. No static subblocks.
export function nativeProductStyles(raw) {
  if (!raw) return {}
  const s = productStyle(raw)
  return { item_text_alignment:s.align, button_alignment:s.align, item_max_height:s.imageHeight,
    ...Object.fromEntries(['top','right','bottom','left'].map(side => [`item_padding_${side}`,s.padding])),
    item_border_width:s.borderWidth,item_border_style:s.borderWidth?'solid':'none',item_border_color:s.borderColor,
    title_font_size:s.titleSize,title_font_color:s.titleColor,title_font_family:'Arial',title_font_weight:'normal',title_padding_top:12,title_padding_bottom:8,
    price_font_size:s.priceSize,price_font_color:s.priceColor,price_font_family:'Arial',price_padding_top:0,price_padding_bottom:12,
    button_font_size:s.buttonSize,button_font_color:s.buttonColor,button_background_color:s.buttonBackground,button_border_radius:s.buttonRadius,button_font_family:'Arial',button_font_weight:'normal',button_border_width:0,button_padding_top:12,button_padding_bottom:12,button_padding_left:20,button_padding_right:20 }
}
