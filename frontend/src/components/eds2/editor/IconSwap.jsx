import { useContext, useEffect, useId, useRef, useState } from 'react'
import { ChevronDown, ImageIcon, Search, Upload, X } from 'lucide-react'
import { EditorTools } from './fields'
import { brandReference, brandValue } from '../../../../../shared/edsDynamicBranding.mjs'
import { currentIcon, searchIcons, withIcon } from './iconChoices'

/**
 * One icon of a component, as Figma shows an instance swap: its name and a button with the icon on it. The button opens
 * "Choose icon": a search and the icons the design system already has, the current one marked, then Upload and Image
 * Library for anything else. Escape or clicking away closes it, and focus goes back to the button.
 *
 * props: label, value ({ src, alt, ... }), icons ([{ src, alt, name }]), tokens (a brand setting's picture), disabled, onChange(value)
 */
export default function IconSwap({ label, value, icons = [], tokens = {}, disabled = false, onChange }) {
  const preview = src => (brandReference(src) ? brandValue(tokens, brandReference(src)) : src)
  const tools = useContext(EditorTools)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const wrap = useRef(null)
  const button = useRef(null)
  const search = useRef(null)
  const picker = useRef(null)
  const titleId = `icon-swap-${useId().replace(/:/g, '')}`
  const current = currentIcon(icons, value)
  const name = current?.name || value?.alt || (value?.src ? 'Your icon' : 'No icon')
  const close = (focus = true) => { setOpen(false); setQuery(''); if (focus) button.current?.focus?.() }
  const choose = next => { onChange(next); close() }
  useEffect(() => {
    if (!open) return undefined
    // The whole picker in view: the panel scrolls if it opens near the bottom.
    picker.current?.scrollIntoView?.({ block: 'nearest' })
    search.current?.focus?.({ preventScroll: true })
    const away = event => { if (wrap.current && !wrap.current.contains(event.target)) close(false) }
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [open])
  const shown = searchIcons(icons, query)
  return <div className="eds-icon-swap" ref={wrap}>
    <span className="eds-icon-swap-label">{label}</span>
    <button ref={button} type="button" className="eds-icon-swap-button" disabled={disabled} aria-haspopup="dialog" aria-expanded={open}
      aria-label={`${label}: ${name}. Choose another icon`} onClick={() => (open ? close() : setOpen(true))}>
      <span className="eds-icon-tile is-small">{value?.src && <img src={preview(value.src)} alt="" />}</span>
      <span className="eds-icon-swap-name">{name}</span>
      <ChevronDown size={14} aria-hidden="true" />
    </button>
    {open && <div ref={picker} className="eds-icon-picker" role="dialog" aria-labelledby={titleId} onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); close() } }}>
      <div className="eds-icon-picker-head">
        <h5 id={titleId}>Choose icon</h5>
        <button type="button" className="eds-icon-picker-close" aria-label="Close" onClick={() => close()}><X size={16} /></button>
      </div>
      <label className="eds-icon-picker-search">
        <Search size={14} aria-hidden="true" /><span className="sr-only">Search icons</span>
        <input ref={search} type="search" value={query} placeholder="Search icons" onChange={event => setQuery(event.target.value)} />
      </label>
      {shown.length > 0 ? <ul className="eds-icon-picker-list" aria-label="Icons in this design system">
        {shown.map(icon => <li key={icon.src}>
          <button type="button" className={icon === current ? 'is-current' : ''} aria-pressed={icon === current} onClick={() => choose(withIcon(value, icon))}>
            <span className="eds-icon-tile"><img src={preview(icon.src)} alt="" loading="lazy" /></span>
            <span className="eds-icon-picker-name">{icon.name}</span>
          </button>
        </li>)}
      </ul> : <p className="eds-icon-picker-empty">{icons.length ? 'No icons match.' : 'This design system has no other icons yet.'}</p>}
      {(tools.uploadFile || tools.pickImage) && <div className="eds-icon-picker-more">
        {tools.uploadFile && <label className="eds-icon-picker-action">
          <Upload size={13} aria-hidden="true" /> Upload
          <input type="file" accept="image/png,image/jpeg,image/gif,image/webp" className="sr-only" onChange={async event => {
            const file = event.target.files?.[0]
            event.target.value = ''
            const image = file ? await tools.uploadFile(file) : null
            if (image) choose({ ...(value || {}), src: image.src, alt: value?.decorative ? '' : value?.alt || image.alt || '' })
          }} />
        </label>}
        {tools.pickImage && <button type="button" className="eds-icon-picker-action" onClick={() => { close(false); tools.pickImage('library', image => onChange({ ...(value || {}), ...image, alt: value?.decorative ? '' : image.alt || value?.alt || '', decorative: !!value?.decorative })) }}>
          <ImageIcon size={13} aria-hidden="true" /> Image Library
        </button>}
      </div>}
    </div>}
  </div>
}
