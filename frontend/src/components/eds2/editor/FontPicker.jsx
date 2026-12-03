import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, Search } from 'lucide-react'
import { WEB_SAFE_FAMILIES, WEB_SAFE_FONTS, googleFont, searchGoogleFonts } from '../../../../../shared/edsFonts.mjs'
import './font-picker.css'

const previews = new Set()
// Each name is drawn in its own font, loading only the letters of that name.
function loadPreview(family) {
  if (previews.has(family) || !googleFont(family) || typeof document === 'undefined') return
  previews.add(family)
  const link = document.createElement('link')
  link.rel = 'stylesheet'
  link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family).replace(/%20/g, '+')}&text=${encodeURIComponent(family)}&display=swap`
  document.head.appendChild(link)
}


/**
 * A searchable font list: the brand font, the web-safe fonts, then every Google font.
 * onChange(family) gets null for the brand font. On Brand styles (withBrand false) there is no
 * brand-font row, since this is the brand font, and the trigger can read "Change font".
 */
export default function FontPicker({ value, brandFamily = 'Brand font', disabled, onChange, withBrand = true, triggerLabel, className = '' }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [place, setPlace] = useState(null)
  const root = useRef(null), search = useRef(null), list = useRef(null)
  const q = query.trim().toLowerCase()
  const options = useMemo(() => [
    ...(withBrand && (!q || brandFamily.toLowerCase().includes(q)) ? [{ group: 'Brand', family: null, label: brandFamily, note: 'From the design system' }] : []),
    ...WEB_SAFE_FAMILIES.filter(family => !q || family.toLowerCase().includes(q)).map(family => ({ group: 'Web safe', family, label: family, note: 'Every inbox' })),
    ...searchGoogleFonts(query).map(font => ({ group: 'Google Fonts', family: font.family, label: font.family, note: font.category })),
  ], [q, query, brandFamily, withBrand])
  useEffect(() => {
    if (!open) return
    setActive(Math.max(0, options.findIndex(option => option.family === (value || null))))
    const close = event => { if (!root.current?.contains(event.target)) setOpen(false) }
    document.addEventListener('pointerdown', close)
    queueMicrotask(() => search.current?.focus())
    return () => document.removeEventListener('pointerdown', close)
  }, [open])
  useEffect(() => { setActive(0) }, [query])
  // Open toward the side with room inside the panel that scrolls, so the list is never cut off.
  useLayoutEffect(() => {
    if (!open || !root.current) { setPlace(null); return }
    const trigger = root.current.getBoundingClientRect()
    let box = { top: 0, bottom: window.innerHeight }
    for (let node = root.current.parentElement; node; node = node.parentElement) {
      if (/(auto|scroll|hidden)/.test(getComputedStyle(node).overflowY)) { box = node.getBoundingClientRect(); break }
    }
    const below = box.bottom - trigger.bottom - 12, above = trigger.top - box.top - 12
    const up = below < 320 && above > below
    setPlace({ up, maxHeight: Math.max(220, Math.min(420, up ? above : below)) })
  }, [open])
  useEffect(() => { if (open) options.forEach(option => option.family && loadPreview(option.family)) }, [open, options])
  useEffect(() => { list.current?.querySelector('[data-active=true]')?.scrollIntoView?.({ block: 'nearest' }) }, [active])
  const choose = option => { setOpen(false); setQuery(''); onChange(option.family) }
  const keys = event => {
    if (event.key === 'ArrowDown') { event.preventDefault(); setActive(index => Math.min(options.length - 1, index + 1)) }
    else if (event.key === 'ArrowUp') { event.preventDefault(); setActive(index => Math.max(0, index - 1)) }
    else if (event.key === 'Enter' && options[active]) { event.preventDefault(); choose(options[active]) }
    else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setOpen(false) }
  }
  const current = value || null
  const shown = current || brandFamily
  const familyStyle = family => ({ fontFamily: family ? (WEB_SAFE_FONTS[family] || `'${family}', ${WEB_SAFE_FONTS[googleFont(family)?.fallback || 'Arial']}`) : undefined })
  return <div className={`eds-font-picker ${className}`.trim()} ref={root}>
    <button type="button" className="eds-font-trigger" aria-label={triggerLabel ? `${triggerLabel}: ${shown}` : 'Font'} aria-haspopup="listbox" aria-expanded={open} disabled={disabled} onClick={() => setOpen(value => !value)}>
      <span style={triggerLabel ? undefined : familyStyle(current)}>{triggerLabel || shown}</span><ChevronDown size={14} aria-hidden="true" />
    </button>
    {open && <div className={`eds-font-pop${place?.up ? ' is-up' : ''}`} style={place ? { maxHeight: place.maxHeight } : undefined}>
      <label className="eds-font-search"><Search size={14} aria-hidden="true" />
        <input ref={search} value={query} placeholder="Search 1,900+ fonts" aria-label="Search fonts" aria-controls="eds-font-list"
          aria-activedescendant={options[active] ? `eds-font-${active}` : undefined} onChange={event => setQuery(event.target.value)} onKeyDown={keys} />
      </label>
      <ul id="eds-font-list" ref={list} role="listbox" aria-label="Fonts">
        {options.map((option, index) => <li key={`${option.group}:${option.label}`}>
          {(index === 0 || options[index - 1].group !== option.group) && <p className="eds-font-group" role="presentation">{option.group}</p>}
          <button type="button" id={`eds-font-${index}`} role="option" aria-selected={option.family === current} data-active={index === active}
            onPointerEnter={() => setActive(index)} onClick={() => choose(option)}>
            <span style={familyStyle(option.family)}>{option.label}</span><small>{option.note}</small>{option.family === current && <Check size={14} aria-hidden="true" />}
          </button>
        </li>)}
        {!options.length && <li className="eds-font-empty">No font called “{query.trim()}”</li>}
        {!q && <li className="eds-font-more">Type to search every Google font</li>}
      </ul>
    </div>}
  </div>
}
