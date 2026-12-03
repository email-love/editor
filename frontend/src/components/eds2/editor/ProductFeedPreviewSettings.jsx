import { useEffect, useRef, useState } from 'react'
import { Package, RefreshCw, Search, Check } from 'lucide-react'
import Dialog from '../../ui/Dialog'
import { feedPreviewKey, productPreview } from '../../../../../shared/edsProductFeed.mjs'

function checkedCatalog(result, content) {
  const errors = []
  const checked = productPreview({ ...result, binding: feedPreviewKey(content) }, content, errors)
  if (result.accountId !== content.accountId || errors.length) throw new Error('The catalog changed. Try loading it again.')
  return { ...checked, next: result.next }
}

const loadCatalog = (discovery, accountId, search = '', cursor = '', refresh = false) => discovery.catalogSession
  ? discovery.catalogSession.load(discovery.catalog, accountId, search, cursor, { refresh })
  : discovery.catalog(accountId, search, cursor)

export function ProductPicker({ content, discovery, disabled, onApply, onClose }) {
  const limit = content.columns * content.rows
  const [search, setSearch] = useState(''), [page, setPage] = useState(null)
  const [selected, setSelected] = useState((content.preview?.products || []).slice(0, limit))
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const request = useRef(0)
  const load = async (cursor = '', refresh = false) => {
    if (disabled || !discovery?.catalog) return
    const own = ++request.current
    setBusy(true); setError('')
    if (!cursor) setPage(null)
    try {
      const loaded = await loadCatalog(discovery, content.accountId, search.trim(), cursor, refresh)
      if (!loaded || request.current !== own) return
      const result = checkedCatalog(loaded, content)
      setPage(old => ({ ...result, products: [...new Map([...(cursor ? old?.products || [] : []), ...result.products].map(p => [p.id, p])).values()] }))
      setSelected(old => content.preview?.currency && content.preview.currency !== result.currency ? [] : old.map(p => result.products.find(fresh => fresh.id === p.id) || p))
    } catch (e) { if (request.current === own) setError(e?.response?.data?.error || e.message || 'Products could not be loaded.') }
    finally { if (request.current === own) setBusy(false) }
  }
  useEffect(() => {
    request.current++; setBusy(false)
    const timer = setTimeout(() => load(), search ? 300 : 0)
    return () => { clearTimeout(timer); request.current++ }
  }, [search, disabled, discovery?.scope, discovery?.catalogSession, content.accountId])
  const apply = () => {
    if (disabled || busy || !page || !selected.length) return
    onApply({ kind: 'catalog-samples', binding: feedPreviewKey(content), currency: page.currency, fetchedAt: page.fetchedAt, products: selected })
  }
  return <Dialog title="Preview products" description="Choose examples to design with. Your Klaviyo feed still chooses the products when you send." onClose={onClose} footer={<><span className="pf-selection-count" role="status">{selected.length} of {limit} selected</span><button type="button" className="ui-button ui-button-secondary" onClick={onClose}>Cancel</button><button type="button" className="ui-button ui-button-primary" disabled={disabled || busy || !page || !selected.length} onClick={apply}>Use products</button></>}>
    <div className="pf-picker">
      <div className="pf-feed-search"><label className="pf-search"><Search size={16} /><input aria-label="Search preview products" placeholder="Search products" value={search} maxLength={100} onChange={e => { request.current++; setSearch(e.target.value); setPage(null) }} /></label><button type="button" className="pf-refresh" aria-label="Refresh products" title="Refresh products" disabled={disabled || busy} onClick={() => load('', true)}><RefreshCw size={17} /></button></div>
      {busy && <p role="status" className="pf-status">Loading products…</p>}
      {error && <div className="pf-error" role="alert"><p>{error}</p><button type="button" disabled={disabled || busy} onClick={() => load()}>Try again</button></div>}
      {page && <>
        {!page.products.length && !busy && <div className="pf-empty"><Package size={28} /><strong>No products found</strong><p>{search ? 'Try a different product name.' : 'Published products from supported Klaviyo catalogs will appear here.'}</p></div>}
        <div className="pf-product-grid">{page.products.map(p => {
          const checked = selected.some(s => s.id === p.id)
          return <label key={p.id} className={`pf-product${checked ? ' is-selected' : ''}`}>
            <input type="checkbox" aria-label={`Preview ${p.title}`} checked={checked} disabled={disabled || busy || selected.length >= limit && !checked} onChange={e => setSelected(old => e.target.checked ? [...old.filter(s => s.id !== p.id), p].slice(0, limit) : old.filter(s => s.id !== p.id))} />
            <span className="pf-product-check"><Check size={12} /></span>
            <span className="pf-product-image">{p.image ? <img src={p.image} alt="" referrerPolicy="no-referrer" /> : <Package size={30} />}</span>
            <strong>{p.title}</strong><small>{new Intl.NumberFormat('en', { style: 'currency', currency: page.currency }).format(p.price)}</small>
          </label>
        })}</div>
        {page.next && <button type="button" className="ui-button ui-button-secondary" disabled={disabled || busy} onClick={() => load(page.next)}>Show more products</button>}
      </>}
    </div>
  </Dialog>
}

export default function ProductFeedPreviewSettings({ content, onChange, discovery, disabled }) {
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const request = useRef(0), latest = useRef(null)
  latest.current = { content, onChange, disabled }
  const binding = feedPreviewKey(content)
  const loadExamples = async () => {
    if (disabled || !discovery?.catalog) return
    const own = ++request.current
    setBusy(true); setError('')
    try {
      const loaded = await loadCatalog(discovery, content.accountId)
      if (!loaded || request.current !== own || latest.current.disabled || feedPreviewKey(latest.current.content) !== binding) return
      const page = checkedCatalog(loaded, content)
      if (!page.products.length) { setError('No published catalog products are available to preview.'); return }
      const current = latest.current.content
      latest.current.onChange({ ...current, preview: { kind: page.kind, binding, currency: page.currency, fetchedAt: page.fetchedAt, products: page.products.slice(0, current.columns * current.rows) } })
    } catch (e) { if (request.current === own) setError(e?.response?.data?.error || e.message || 'Preview products could not be loaded.') }
    finally { if (request.current === own) setBusy(false) }
  }
  useEffect(() => {
    setBusy(false)
    setOpen(false)
    if (!content.preview?.products?.length) loadExamples()
    return () => { request.current++ }
  }, [binding, disabled, discovery?.scope, discovery?.catalogSession])
  const products = content.preview?.products || []
  return <section className="pf-preview">
    <div className="pf-section-heading"><h3>Preview</h3><button type="button" className="pf-text-button" disabled={disabled || busy} onClick={() => setOpen(true)}>{products.length ? 'Change products' : 'Choose products'}</button></div>
    {products.length > 0 && <div className="pf-preview-strip">{products.slice(0, Math.min(4, content.columns * content.rows)).map(p => <span key={p.id} title={p.title}>{p.image ? <img src={p.image} alt={p.title} referrerPolicy="no-referrer" /> : <Package size={20} />}</span>)}{products.length > 4 && <small>+{products.length - 4}</small>}</div>}
    {busy && <p className="pf-caption" role="status">Loading sample products…</p>}
    {!error && <p className="pf-caption">Sample products for designing. Your feed chooses products at send time.</p>}
    {error && <div className="pf-error" role="alert"><p>{error}</p><button type="button" disabled={disabled || busy} onClick={loadExamples}><RefreshCw size={13} />Try again</button></div>}
    {open && <ProductPicker content={content} discovery={discovery} disabled={disabled} onClose={() => setOpen(false)} onApply={preview => { if (!latest.current.disabled) latest.current.onChange({ ...latest.current.content, preview }); setOpen(false) }} />}
  </section>
}
