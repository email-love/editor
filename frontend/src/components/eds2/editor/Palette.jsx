import { useEffect, useRef, useState } from 'react'
import { GripVertical, Layers, Lock, Search, Type, Image, RectangleHorizontal, Minus, MoveVertical, Share2, Table2, LayoutPanelTop, Code2, Zap, ChevronDown, GalleryHorizontal, ListCollapse, Menu } from 'lucide-react'
import { useBlockDrag } from '../studio/useBlockDrag'
import { ComponentIcon } from './componentIcon'
import { inComponentList } from '../../../utils/componentList'
import { rowColumnOnly } from '../../../../../shared/edsContent.mjs'
import { lightFrameHtml } from '../../../../../shared/edsFrameColorScheme.mjs'

/**
 * The Components panel of the email editor: one row per design-system module with a
 * live thumbnail, a hover preview and a drag handle. Dragging onto the canvas inserts
 * a block; clicking inserts after the selected block.
 *
 * props: ds, canAdd(key) → bool, onAdd(component), fixedNote (string | null),
 *        onDrag(component | null, point | null) while a row is dragged (pointer events, so it
 *        works with touch too), onDrop(component, point) when it is let go
 */
const THUMB = { width: 58, height: 41 }
const CARD_THUMB = { width: 198, maxHeight: 96 }
const contentBottom = frame => {
  const body = frame.contentDocument?.body
  const bottom = body ? Math.max(0, ...[...body.children].map(el => el.getBoundingClientRect().bottom)) : 0
  return bottom > 0 ? Math.ceil(bottom) : null
}

function Thumb({ component, previews, width = 600, card = false }) {
  const root = useRef(null)
  const prepare = previews?.prepare
  useEffect(() => {
    if (!prepare) return
    if (typeof IntersectionObserver === 'undefined') { prepare(component); return }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { prepare(component); observer.disconnect() }
    }, { root: root.current?.closest('.eds-component-list'), rootMargin: '160px' })
    if (root.current) observer.observe(root.current)
    return () => observer.disconnect()
  }, [prepare, previews?.contextKey, component.key, component.version])
  const html = previews?.get(component)?.html
  const [contentHeight, setContentHeight] = useState(null)
  useEffect(() => setContentHeight(null), [html])
  // Cards (the canvas's Components tab) fill the card's inside, however wide the panel is.
  const [cardWidth, setCardWidth] = useState(CARD_THUMB.width)
  useEffect(() => {
    const box = card ? root.current?.parentElement : null
    if (!box || typeof ResizeObserver === 'undefined') return
    const measure = () => {
      const style = getComputedStyle(box)
      const inner = Math.floor(box.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight))
      if (inner > 0) setCardWidth(inner)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(box)
    return () => observer.disconnect()
  }, [card])
  const box = card ? { width: cardWidth, height: contentHeight ? Math.min(CARD_THUMB.maxHeight, Math.max(28, Math.round(contentHeight * cardWidth / width))) : 56 } : THUMB
  const scale = contentHeight ? Math.min(box.width / width, box.height / contentHeight) : box.width / width
  return (
    <div ref={root} className="eds-component-thumbnail" style={card ? { width: box.width, height: box.height } : undefined}>
      {html ? (
        <iframe
          srcDoc={lightFrameHtml(html)}
          title=""
          tabIndex={-1}
          aria-hidden="true"
          onLoad={event => setContentHeight(contentBottom(event.currentTarget))}
          className="absolute border-0"
          style={{ left: (box.width - width * scale) / 2, top: contentHeight ? (box.height - contentHeight * scale) / 2 : 0, width, height: contentHeight || 430, transform: `scale(${scale})`, transformOrigin: 'top left', pointerEvents: 'none' }}
          sandbox="allow-same-origin"
        />
      ) : (
        <Layers className="w-4 h-4 text-zinc-400 absolute inset-0 m-auto" />
      )}
    </div>
  )
}

const PREVIEW_WIDTH = 320

// Sized to the component itself: the preview frame is measured after it loads (images
// included) and tall components are scaled down to fit rather than cropped.
function HoverPreview({ component, previews, top, left = 340, width = 600 }) {
  const prepared = previews?.get(component)
  const html = prepared?.html
  const [contentHeight, setContentHeight] = useState(null)
  useEffect(() => setContentHeight(null), [html])
  const measure = event => setContentHeight(contentBottom(event.currentTarget))
  const maxHeight = Math.max(160, Math.min(520, window.innerHeight - 96))
  const scale = contentHeight ? Math.min(PREVIEW_WIDTH / width, maxHeight / contentHeight) : PREVIEW_WIDTH / width
  const frameHeight = contentHeight ? Math.round(contentHeight * scale) : 220
  const boxTop = Math.max(8, Math.min(top, window.innerHeight - frameHeight - 56))
  return (
    <div className="eds-hover-preview" style={{ left, top: boxTop, width: PREVIEW_WIDTH }}>
      <div className="eds-hover-preview-title">{component.name}</div>
      <div className="eds-hover-preview-frame" style={{ height: frameHeight }}>
        {html ? (
          <iframe srcDoc={lightFrameHtml(html)} title="" tabIndex={-1} aria-hidden="true" onLoad={measure} className="absolute top-0 border-0" style={{ left: Math.max(0, (PREVIEW_WIDTH - width * scale) / 2), width, height: contentHeight || 600, transform: `scale(${scale})`, transformOrigin: 'top left', pointerEvents: 'none', visibility: contentHeight ? 'visible' : 'hidden' }} sandbox="allow-same-origin" />
        ) : (
          <div className="h-full flex items-center justify-center text-small text-zinc-400">{prepared?.status === 'error' ? 'Preview unavailable. Hover again to retry.' : 'Preparing preview…'}</div>
        )}
      </div>
    </div>
  )
}

export const DRAG_TYPE = 'application/x-eds2-component'

// Library sections, in reading order of an email
export const BASIC_KEYS = ['ueds_basic_text', 'ueds_basic_image', 'ueds_basic_button', 'ueds_spacer', 'ueds_divider']
const ORDER = ['layouts', 'basics', 'header', 'hero', 'content', 'ecommerce', 'conversion', 'structure', 'footer', 'other']
const LABELS = { layouts: 'Layouts', basics: 'Basics', header: 'Headers', hero: 'Heroes', content: 'Content', ecommerce: 'Commerce', conversion: 'Conversion', structure: 'Structure', footer: 'Footers', other: 'Other' }
export const categoryOf = (c) => {
  if (/^ueds_layout_[1-6]$/.test(c.key)) return 'layouts'
  if (BASIC_KEYS.includes(c.key)) return 'basics'
  const cat = String(c.category || '')
  if (cat === 'layouts') return 'structure' // Custom layout modules remain in Components.
  if (ORDER.includes(cat)) return cat
  if (/column|text|card|content/.test(cat)) return 'content'
  if (/dynamic|product|cart|commerce/.test(cat)) return 'ecommerce'
  return 'other'
}

// A tile's name inside a sentence ("Drag text into…"): lower case, but a name in title case (Klaviyo Feed) keeps its capitals.
const inSentence = label => /\s[A-Z]/.test(label) ? label : label.toLowerCase()
const CONTENT = [['text', 'Text', Type], ['image', 'Image', Image], ['button', 'Button', RectangleHorizontal], ['divider', 'Divider', Minus], ['spacer', 'Spacer', MoveVertical], ['social', 'Social', Share2], ['table', 'Table', Table2], ['carousel', 'Carousel', GalleryHorizontal], ['accordion', 'Accordion', ListCollapse], ['navbar', 'Navbar', Menu], ['nested', 'Nested section', LayoutPanelTop], ['html', 'HTML', Code2], ['zembula', 'Zembula', Zap], ['product_feed', 'Klaviyo Feed', GalleryHorizontal]]
const LAYOUT_NAMES = ['One', 'Two', 'Three', 'Four', 'Five', 'Six']

// Pointer drags never get a native drag image, so the palette draws its own and moves
// it without re-rendering the library on every pointer move.
function useDragGhost() {
  const node = useRef(null), at = useRef(null)
  const [ghost, setGhost] = useState(null)
  const place = point => {
    at.current = point
    if (node.current && point) node.current.style.transform = `translate(${point.x + 16}px, ${point.y + 22}px)`
  }
  const element = ghost && <div ref={node} className="eds-drag-ghost" aria-hidden="true"
    style={{ transform: at.current ? `translate(${at.current.x + 16}px, ${at.current.y + 22}px)` : 'translate(-999px, -999px)' }}>
    {ghost.count ? <span className="eds-structure-icon">{Array.from({ length: ghost.count }, (_, i) => <span key={i} />)}</span> : ghost.Icon && <ghost.Icon size={16} />}
    <span>{ghost.label}</span>
  </div>
  return { element, start: next => { at.current = null; setGhost(next) }, place, end: () => { at.current = null; setGhost(null) } }
}

function PaletteSection({ title, children }) {
  const [open, setOpen] = useState(true)
  return <section className={`eds-palette-section${open ? '' : ' is-collapsed'}`} aria-label={title}>
    <button type="button" className="eds-palette-section-title" aria-expanded={open} onClick={() => setOpen(!open)}>
      <span>{title}</span><ChevronDown size={14} aria-hidden="true" />
    </button>
    {open && children}
  </section>
}

function ContentPalette({ tools, fixedNote, ghost, query = '', board = false, hiddenContent = [] }) {
  const dragged = useRef(null)
  const bindDrag = useBlockDrag({
    onStart(kind) {
      dragged.current = kind
      const [, label, Icon] = CONTENT.find(([key]) => key === kind) || []
      ghost?.start({ label, Icon })
      tools?.onDragStart?.(kind)
    },
    onHover(point) { ghost?.place(point); tools?.onDragHover?.(point) },
    onDrop(point) { if (dragged.current) tools?.onDrop?.(dragged.current, point) },
    onEnd() { dragged.current = null; ghost?.end(); tools?.onDragEnd?.() },
  })
  const columns = tools?.columns || []
  const selected = columns.find(column => column.key === tools?.column)
  const canInsert = tools?.canDrag && selected?.editable && selected.items.length < 12
  return <div className="eds-content-palette">
    {fixedNote && <p>{fixedNote}</p>}
    {columns.length > 0 && <label>Add to <select aria-label="Content destination column" value={tools.column} onChange={event => tools.onColumn(event.target.value)}>
      {columns.map(column => <option key={column.key} value={column.key} disabled={!column.editable || column.items.length >= 12}>{column.field.label}{!column.editable ? ' · Locked' : column.items.length >= 12 ? ' · Full' : ''}</option>)}
    </select></label>}
    <div className="eds-content-blocks">
      {CONTENT.filter(([kind, label]) => !hiddenContent.includes(kind) && (!query || label.toLowerCase().includes(query))).map(([kind, label, Icon]) => <button type="button" key={kind}
        aria-label={`Add ${inSentence(label)} content`} title={`Drag ${inSentence(label)} into a column, or click to add it to the selected column`} disabled={!tools?.canDrag || !!fixedNote}
        {...bindDrag(kind)} onClick={() => { if (canInsert && !(rowColumnOnly(kind) && selected?.nested)) tools.onAdd(kind); else tools?.onUnavailable?.() }}>
        <Icon size={22} aria-hidden="true" /><span>{board && kind === 'nested' ? 'Nested' : label}</span>
      </button>)}
    </div>
    {columns.length > 0 && !canInsert && !fixedNote && <p>Select an unlocked column with room for another block.</p>}
  </div>
}

export default function Palette({ ds, canManage = false, canAdd, onAdd, fixedNote, onDrag, onDrop, selectedKey, contentTools, activeTab, componentPreviews, board = false, usage = () => '', hiddenContent = [] }) {
  const [search, setSearch] = useState('')
  const [chip, setChip] = useState('all') // the board's category chips on Components
  const [localTab, setTab] = useState('content')
  const tab = activeTab || localTab
  const [hover, setHover] = useState(null) // { key, top }
  const timer = useRef(null)
  const drag = useRef(null) // { component, x0, y0, moved }
  const ghost = useDragGhost()
  const permitted = ds.components.filter((c) => canAdd(c.key) && inComponentList(c))
  const query = search.trim().toLowerCase()
  const hasPermittedRows = permitted.some(c => categoryOf(c) === 'layouts')
  const structures = permitted.filter(c => categoryOf(c) === 'layouts').sort((a, b) => a.key.localeCompare(b.key))
  const list = permitted.filter(c => categoryOf(c) !== 'layouts' && (!hasPermittedRows || !BASIC_KEYS.includes(c.key))).filter((c) => `${c.name} ${c.description || ''} ${LABELS[categoryOf(c)]}`.toLowerCase().includes(query))
  const chips = ORDER.filter(cat => list.some(c => categoryOf(c) === cat))
  const cards = list.filter(c => chip === 'all' || categoryOf(c) === chip)
  useEffect(() => () => clearTimeout(timer.current), [])
  const blockTab = tab === 'content' || tab === 'layouts'
  const enter = (c, e) => {
    if (drag.current) return
    componentPreviews?.prepare(c, { priority: true })
    clearTimeout(timer.current)
    const row = e.currentTarget.getBoundingClientRect()
    const panel = e.currentTarget.closest?.('.eds-component-library')?.getBoundingClientRect()
    timer.current = setTimeout(() => setHover({ key: c.key, top: row.top, left: (panel?.right ?? row.right) + 8 }), 200)
  }
  const leave = () => {
    clearTimeout(timer.current)
    setHover(null)
  }
  const down = (c, e) => {
    if (fixedNote || e.button !== 0) return
    componentPreviews?.prepare(c, { priority: true })
    clearTimeout(timer.current)
    setHover(null)
    drag.current = { component: c, x0: e.clientX, y0: e.clientY, moved: false }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const move = (e) => {
    const d = drag.current
    if (!d) return
    if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 6) return
    if (!d.moved) {
      const layout = categoryOf(d.component) === 'layouts' && Number(d.component.key.slice(-1))
      ghost.start(layout ? { label: LAYOUT_NAMES[layout - 1], count: layout } : { label: d.component.name, Icon: Layers })
    }
    d.moved = true
    ghost.place({ x: e.clientX, y: e.clientY })
    onDrag?.(d.component, { x: e.clientX, y: e.clientY })
  }
  const up = (e) => {
    const d = drag.current
    drag.current = null
    if (!d) return
    ghost.end()
    if (d.moved) {
      onDrag?.(null, null)
      onDrop?.(d.component, { x: e.clientX, y: e.clientY })
    } else onAdd(d.component)
  }
  return (
    <div className="eds-component-library">
      <div className="eds-component-heading">
        <span title={ds.name}>{ds.name}</span>
      </div>
      {!activeTab && <div className="eds-library-tabs" role="tablist" aria-label="Builder library">
        {['content', 'components'].map(key => <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => { setTab(key); setSearch(''); leave() }}>{key[0].toUpperCase() + key.slice(1)}</button>)}
      </div>}
      {(board || tab !== 'content') && <label className="eds-component-search">
        <Search size={board ? 13 : 16} aria-hidden="true" />
        <input type="search" value={search} onChange={(e) => { setSearch(e.target.value); leave() }} placeholder={tab === 'content' ? 'Search blocks' : `Search ${tab}`} aria-label={tab === 'content' ? 'Search blocks' : `Search ${tab}`} />
      </label>}
      {board && !blockTab && chips.length > 1 && <div className="eds-component-chips" role="group" aria-label="Filter components">
        {['all', ...chips].map(cat => <button key={cat} type="button" aria-pressed={chip === cat} onClick={() => setChip(cat)}>{cat === 'all' ? 'All' : LABELS[cat]}</button>)}
      </div>}
      <div className="eds-component-list" role="tabpanel" aria-label={tab}>
        {blockTab ? <>
          {tab === 'content' && <PaletteSection title="Content"><ContentPalette tools={contentTools} fixedNote={fixedNote} ghost={ghost} query={board ? query : ''} board={board} hiddenContent={hiddenContent} /></PaletteSection>}
          {/* Layouts has its own tab where the panel names one (activeTab 'layouts'): with more content blocks it was out of
              sight below them. Without activeTab, the panel's own Content tab keeps Layouts so nothing loses them. */}
          {(tab === 'layouts' || !activeTab) && <PaletteSection title="Layouts"><div className="eds-structure-palette">
            <div className="eds-structure-grid">{structures.filter(c => !board || !query || LAYOUT_NAMES[Number(c.key.slice(-1)) - 1].toLowerCase().includes(query)).map(c => {
              const count = Number(c.key.slice(-1))
              return <div key={c.key} role="button" tabIndex={fixedNote ? -1 : 0}
                aria-label={`Add ${count}-column structure`} aria-disabled={!!fixedNote}
                title={fixedNote || `${count === 1 ? 'One column' : `${count} equal columns`}. Drag into the email, or click to add after the selected row.`}
                className="eds-structure-tile" data-draggable={fixedNote ? undefined : 'true'}
                onPointerDown={e => down(c, e)} onPointerMove={move} onPointerUp={up}
                onPointerCancel={() => { drag.current = null; ghost.end(); onDrag?.(null, null) }}
                onKeyDown={e => { if ((e.key === 'Enter' || e.key === ' ') && !fixedNote) { e.preventDefault(); onAdd(c) } }}>
                <span className="eds-structure-icon" aria-hidden="true">{Array.from({ length: count }, (_, i) => <span key={i} />)}</span>
                <span>{LAYOUT_NAMES[count - 1]}</span>
              </div>
            })}</div>
            {!structures.length && <p>No editable layouts are available. Open Components to use your brand’s sections.</p>}
          </div></PaletteSection>}
        </> : <>
        {fixedNote && (
          <p className="text-caption text-zinc-500 flex items-start gap-1.5 bg-zinc-50 rounded p-2"><Lock className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" /> {fixedNote}</p>
        )}
        {/* All: grouped in the order an email reads (Headers first, Footers last), not one long list. */}
        {board && (chip === 'all' ? chips : [chip]).map(cat => {
          const group = cards.filter(c => categoryOf(c) === cat)
          return group.length > 0 && <section key={cat} className="eds-component-group" aria-label={LABELS[cat]}>
            {chip === 'all' && <h4 className="eds-component-group-head">{LABELS[cat]}<span>{group.length}</span></h4>}
            <div className="eds-component-cards">{group.map(c => <div key={c.key} role="button" tabIndex={0}
            data-draggable={fixedNote ? undefined : 'true'} aria-label={fixedNote ? `${c.name}: layout is fixed` : `Add ${c.name}`} aria-disabled={!!fixedNote}
            className={`eds-component-card${selectedKey === c.key ? ' is-selected' : ''}${fixedNote ? ' is-fixed' : ''}`} data-selected={selectedKey === c.key || undefined}
            onFocus={() => componentPreviews?.prepare(c, { priority: true })}
            onPointerDown={(e) => down(c, e)} onPointerMove={move} onPointerUp={up}
            onPointerCancel={() => { drag.current = null; ghost.end(); onDrag?.(null, null) }}
            onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && !fixedNote) { e.preventDefault(); onAdd(c) } }}>
            <span className="eds-component-card-thumb"><Thumb component={c} previews={componentPreviews} width={ds.tokens?.layout?.width || 600} card /></span>
            <span className="eds-component-card-name"><ComponentIcon size={11} /><strong>{c.name}</strong><small>{selectedKey === c.key ? 'Selected' : usage(c)}</small></span>
          </div>)}</div>
          </section>
        })}
        {!board && ORDER.filter((cat) => list.some((c) => categoryOf(c) === cat)).map((cat) => (
          <div key={cat} className="eds-component-category">
            <h4>{LABELS[cat]}</h4>
            {list.filter((c) => categoryOf(c) === cat).map((c) => (
          <div
            key={c.key}
            role="button"
            tabIndex={0}
            data-draggable={fixedNote ? undefined : 'true'}
            aria-label={fixedNote ? `${c.name}: layout is fixed` : `Add ${c.name}`}
            aria-disabled={!!fixedNote}
            className={`eds-component-row ${selectedKey === c.key ? 'is-selected' : ''} ${fixedNote ? 'is-fixed' : ''}`}
            data-selected={selectedKey === c.key || undefined}
            onMouseEnter={(e) => enter(c, e)}
            onMouseLeave={leave}
            onFocus={() => componentPreviews?.prepare(c, { priority: true })}
            onPointerDown={(e) => down(c, e)}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={() => {
              drag.current = null
              ghost.end()
              onDrag?.(null, null)
            }}
            onKeyDown={(e) => {
              if ((e.key === 'Enter' || e.key === ' ') && !fixedNote) {
                e.preventDefault()
                onAdd(c)
              }
            }}
          >
            <span className="eds-component-thumb-wrap"><Thumb component={c} previews={componentPreviews} width={ds.tokens?.layout?.width || 600} /><span className="eds-component-badge" title="Pre-built component: keeps its own layout" aria-hidden="true"><ComponentIcon size={9} /></span></span>
            <span className="eds-component-info">
              <strong>{c.name}</strong>
              <small>{c.fields.some((f) => f.locked) ? <><Lock size={11} /> Has locked parts</> : /^ueds_layout_[1-6]$/.test(c.key) ? 'Drag a row into your email' : `v${c.version} · ${c.fields.length} fields`}</small>
            </span>
            <GripVertical className="eds-component-grip" size={14} />
          </div>
            ))}
          </div>
        ))}
        {list.length === 0 && (query || !fixedNote) && <p className="text-small text-zinc-500">{query ? 'No matches in this tab.' : (ds.components.length ? 'No reusable components are available here. Open Content to build from scratch.' : 'No components in this design system yet.')}</p>}
        </>}
      </div>
      {fixedNote && <p className="eds-component-footer">Preview the components in your design system. This template keeps its existing layout.</p>}
      {ghost.element}
      {hover && list.find((c) => c.key === hover.key) && <HoverPreview component={list.find((c) => c.key === hover.key)} previews={componentPreviews} top={hover.top} left={hover.left} width={ds.tokens?.layout?.width || 600} />}
    </div>
  )
}
