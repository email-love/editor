import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Package, Search, Check, RefreshCw } from 'lucide-react'
import Dialog from '../../ui/Dialog'
import { ColorInput } from '../ColorPicker'
import ProductFeedPreviewSettings from './ProductFeedPreviewSettings'
import { normalizeContent } from '../../../../../shared/edsContent.mjs'
import { PRODUCT_STYLE, feedPreviewKey } from '../../../../../shared/edsProductFeed.mjs'
import { createProductFeedSession } from './productFeedChoices'
import './product-feed.css'

export function FeedPicker({ content, discovery, disabled, onChoose, onClose, session }) {
  const accounts = discovery?.accounts || []
  const [accountId, setAccount] = useState(accounts.some(a => a.id === content.accountId) ? content.accountId : accounts[0]?.id || '')
  const [search, setSearch] = useState(''), [choices, setChoices] = useState([])
  const [next, setNext] = useState(null), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const request = useRef(0)
  const available = accounts.some(a => a.id === accountId)
  const load = async (cursor = '', refresh = false) => {
    if (disabled || !available || !(discovery?.choices || discovery?.list && discovery?.load)) return
    const own = ++request.current
    const show = feeds => setChoices(old => {
      const unique = new Map()
      for (const feed of [...(cursor ? old : []), ...feeds]) if (!unique.has(feed.feed)) unique.set(feed.feed, feed)
      return [...unique.values()]
    })
    setError('')
    setBusy(true)
    if (!cursor) { setChoices([]); setNext(null) }
    try {
      const page = await session.load(discovery, accountId, cursor, { current: () => request.current === own, onProgress: show, refresh })
      if (!page || request.current !== own) return
      show(page.feeds)
      setNext(page.next)
      if (page.failed) setError('Some feeds could not be loaded. Try again to see all feeds.')
    } catch (e) { if (request.current === own) setError(e?.response?.data?.error || e.message || 'Feeds could not be loaded.') }
    finally { if (request.current === own) setBusy(false) }
  }
  useEffect(() => { load(); return () => { request.current++ } }, [accountId, disabled, available])
  const filtered = choices.filter(f => `${f.feed} ${f.templateName}`.toLowerCase().includes(search.toLowerCase()))
  return <Dialog title="Choose a product feed" description="Feeds already used in your Klaviyo templates." onClose={onClose} footer={<button type="button" className="ui-button ui-button-secondary" onClick={onClose}>Cancel</button>}>
    <div className="pf-picker">
      {accounts.length > 1 && <label className="pf-field">Klaviyo account<select aria-label="Product feed account" value={accountId} disabled={disabled} onChange={e => { request.current++; setAccount(e.target.value); setSearch(''); setChoices([]) }}>{accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>}
      {discovery?.error ? <div className="pf-error" role="alert"><p>{discovery.error}</p><button type="button" onClick={discovery.retry}>Try again</button></div> : !available ? <div className="pf-empty"><Package size={28} /><strong>Connect Klaviyo to get started</strong><p>Your product feeds will appear here.</p><a className="ui-button ui-button-primary" href="/integrations/klaviyo">Connect Klaviyo</a></div> : <>
        <div className="pf-feed-search"><label className="pf-search"><Search size={16} /><input aria-label="Search product feeds" placeholder="Find a feed" value={search} onChange={e => setSearch(e.target.value)} /></label><button type="button" className="pf-refresh" aria-label="Refresh feeds" title="Refresh feeds" disabled={busy || disabled} onClick={() => load('', true)}><RefreshCw size={17} /></button></div>
        {busy && <p role="status" className="pf-status">Finding your product feeds…</p>}
        <div className="pf-feed-list">{filtered.map(feed => <button type="button" className="pf-feed-choice" key={feed.feed} disabled={disabled} onClick={() => onChoose(feed)}>
          <span className="pf-choice-icon"><Package size={19} /></span><span><strong>{feed.feed}</strong><small>In {feed.templateName}</small></span>{content.accountId === accountId && content.feed === feed.feed ? <Check size={18} /> : <span className="pf-choice-action">Choose</span>}
        </button>)}</div>
        {!busy && !filtered.length && !error && <div className="pf-empty"><Package size={28} /><strong>{choices.length ? 'No matching feeds' : next ? 'No feeds found so far' : 'No product feeds found yet'}</strong><p>{choices.length ? 'Try another name, or look for more feeds below.' : next ? 'There are older templates we can check for product feeds.' : 'Add a dynamic product block to a Klaviyo template, then come back here.'}</p></div>}
        {next && <button type="button" className="ui-button ui-button-secondary" disabled={busy || disabled} onClick={() => load(next)}>Find more feeds</button>}
        {error && <div className="pf-error" role="alert"><p>{error}</p><button type="button" disabled={busy || disabled} onClick={() => load()}>Try again</button></div>}
      </>}
    </div>
  </Dialog>
}

export default function ProductFeedSettings({ content, onChange, disabled = false, structural = true, discovery }) {
  const [choosing, setChoosing] = useState(false)
  const accounts = discovery?.accounts || []
  const localSession = useRef(null)
  if (!localSession.current) localSession.current = createProductFeedSession()
  const session = discovery?.session || localSession.current
  const sharedSession = !!discovery?.session
  const accountKey = JSON.stringify(accounts.map(a => [a.id, a.name]))
  const previewAccount = accounts.some(a => a.id === content.accountId) ? content.accountId : accounts[0]?.id
  const canPrefetch = !!discovery?.choices
  useEffect(() => {
    if (!sharedSession) session.clear()
    if (!disabled && canPrefetch && previewAccount) session.load(discovery, previewAccount).catch(() => {})
    return () => { if (!sharedSession) session.clear() }
  }, [session, sharedSession, accountKey, disabled, previewAccount, canPrefetch, discovery?.scope])
  const binding = JSON.stringify([content.provider, content.accountId, content.sourceTemplateId, content.sourceBlockId, content.feed])
  useEffect(() => { setChoosing(false) }, [binding, disabled, accountKey, discovery?.scope, session])
  const style = { ...PRODUCT_STYLE, ...content.style }
  const styleDisabled = disabled || !structural
  const changeStyle = (key, value) => !styleDisabled && onChange({ ...content, style: { ...style, [key]: value } })
  const choose = feed => {
    if (disabled || !accounts.some(a => a.id === feed.accountId)) return
    if (['accountId', 'sourceTemplateId', 'sourceBlockId', 'feed'].every(key => content[key] === feed[key])) { setChoosing(false); return }
    const { preview, ...current } = content
    const next = { ...current, provider: 'klaviyo', accountId: feed.accountId, sourceTemplateId: feed.sourceTemplateId, sourceBlockId: feed.sourceBlockId, feed: feed.feed }
    // A feed may be discovered through several templates. Keep its design examples
    // when only that source reference changes, never across feeds or accounts.
    if (preview?.binding === feedPreviewKey(content) && content.provider === next.provider && content.accountId === next.accountId && content.feed === next.feed) {
      next.preview = { ...preview, binding: feedPreviewKey(next) }
    }
    const checked = normalizeContent('product_feed', next)
    if (checked.errors.length) return
    onChange(checked.value); setChoosing(false)
  }
  const number = (key, label, min, max) => <label className="pf-row"><span>{label}</span><span className="pf-number"><input aria-label={label} type="number" disabled={styleDisabled} min={min} max={max} value={style[key]} onChange={e => { const n = Number(e.target.value); if (Number.isInteger(n) && n >= min && n <= max) changeStyle(key, n) }} /><span>px</span></span></label>
  const color = (key, label) => <div className="pf-row"><span>{label}</span><ColorInput label={label} value={style[key]} disabled={styleDisabled} onChange={value => changeStyle(key, value)} /></div>
  const toggle = (key, label) => <label className="pf-row"><span>{label}</span><input className="pf-switch" type="checkbox" role="switch" aria-label={label} checked={content[key]} disabled={styleDisabled} onChange={e => !styleDisabled && onChange({ ...content, [key]: e.target.checked })} /></label>
  return <div className="pf-settings">
    <section className="pf-source">
      <div className="pf-section-heading"><h3>Product feed</h3>{content.feed && <button type="button" className="pf-text-button" disabled={disabled || discovery?.loading} onClick={() => setChoosing(true)}>Change</button>}</div>
      {content.feed ? <div className="pf-feed-card"><span className="pf-choice-icon"><Package size={18} /></span><div><strong title={content.feed}>{content.feed}</strong><small><span className="pf-live-dot" />Dynamic in Klaviyo</small></div></div> : <><p className="pf-caption">Show products from a saved Klaviyo feed.</p><button type="button" className="ui-button ui-button-primary pf-full" disabled={disabled || discovery?.loading} onClick={() => setChoosing(true)}>Choose a product feed</button></>}
    </section>
    {content.feed && !discovery?.loading && !discovery?.error && !accounts.some(a => a.id === content.accountId) && <p className="pf-caption">Reconnect this Klaviyo account to preview products, or choose another feed.</p>}
    {content.feed && <ProductFeedPreviewSettings key={binding} content={content} onChange={onChange} discovery={discovery} disabled={disabled || !accounts.some(a => a.id === content.accountId)} />}
    <section className="pf-section"><h3>Layout</h3>
      <div className="pf-row"><span>Columns</span><div className="pf-segments" role="group" aria-label="Product columns">{[1, 2, 3].map(n => <button type="button" key={n} aria-label={`${n} ${n === 1 ? 'column' : 'columns'}`} aria-pressed={content.columns === n} disabled={styleDisabled} onClick={() => !styleDisabled && onChange({ ...content, columns: n })}>{n}</button>)}</div></div>
      <label className="pf-row"><span>Rows</span><select aria-label="Product rows" disabled={styleDisabled} value={content.rows} onChange={e => !styleDisabled && onChange({ ...content, rows: Number(e.target.value) })}>{[1, 2, 3, 4, 5, 6].map(n => <option key={n}>{n}</option>)}</select></label>
    </section>
    <details className="pf-section pf-disclosure" open><summary>Images<ChevronDown size={15} /></summary>{number('imageHeight', 'Image height', 60, 400)}</details>
    <details className="pf-section pf-disclosure"><summary>Text<ChevronDown size={15} /></summary>{toggle('showTitle', 'Product name')}{content.showTitle && <>{number('titleSize', 'Name size', 10, 48)}{color('titleColor', 'Name color')}</>}{toggle('showPrice', 'Price')}{content.showPrice && <>{number('priceSize', 'Price size', 10, 48)}{color('priceColor', 'Price color')}</>}</details>
    <details className="pf-section pf-disclosure"><summary>Button<ChevronDown size={15} /></summary>{toggle('showButton', 'Show button')}{content.showButton && <><label className="pf-field">Label<input aria-label="Product button text" value={content.buttonText} disabled={disabled} maxLength={80} onChange={e => !disabled && onChange({ ...content, buttonText: e.target.value })} /></label>{color('buttonBackground', 'Fill')}{color('buttonColor', 'Text color')}{number('buttonSize', 'Text size', 10, 48)}{number('buttonRadius', 'Corners', 0, 40)}</>}</details>
    <details className="pf-section pf-disclosure"><summary>Card<ChevronDown size={15} /></summary><label className="pf-row"><span>Alignment</span><select aria-label="Product alignment" value={style.align} disabled={styleDisabled} onChange={e => changeStyle('align', e.target.value)}>{['left','center','right'].map(v => <option key={v} value={v}>{v[0].toUpperCase() + v.slice(1)}</option>)}</select></label>{number('padding', 'Spacing', 0, 40)}{number('borderWidth', 'Border', 0, 4)}{style.borderWidth > 0 && color('borderColor', 'Border color')}</details>
    {choosing && <FeedPicker content={content} discovery={discovery} disabled={disabled} session={session} onChoose={choose} onClose={() => setChoosing(false)} />}
  </div>
}
