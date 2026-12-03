import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Pipette } from 'lucide-react'
import './color-picker.css'

// Colours are stored as #RRGGBB. The picker works in hue/saturation/brightness so the hue
// survives dragging through greys, and always shows the hex value, never RGB.
const HEX6 = /^#[0-9a-f]{6}$/i
export const toHex = raw => {
  const text = String(raw ?? '').trim().replace(/^#?/, '#')
  if (/^#[0-9a-f]{3}$/i.test(text)) return `#${text.slice(1).split('').map(c => c + c).join('')}`.toUpperCase()
  return HEX6.test(text) ? text.toUpperCase() : null
}
export function hexToHsv(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b)
  const h = d === 0 ? 0 : max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return { h: (h * 60 + 360) % 360, s: max === 0 ? 0 : d / max, v: max }
}
export function hsvToHex({ h, s, v }) {
  const f = n => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)) }
  return `#${[f(5), f(3), f(1)].map(x => Math.round(x * 255).toString(16).padStart(2, '0')).join('')}`.toUpperCase()
}
const clamp = n => Math.min(1, Math.max(0, n))

/** Drag (or arrow keys) on an area; reports the pointer as 0–1 fractions of its width and height. */
function useDrag(onMove) {
  const ref = useRef(null)
  const move = event => {
    const box = ref.current.getBoundingClientRect()
    onMove(clamp((event.clientX - box.left) / box.width), clamp((event.clientY - box.top) / box.height))
  }
  return {
    ref,
    onPointerDown: event => { event.preventDefault(); ref.current.setPointerCapture?.(event.pointerId); move(event) },
    onPointerMove: event => { if (ref.current.hasPointerCapture?.(event.pointerId)) move(event) },
  }
}

/**
 * The design system's colours (paletteSwatches in brandPalette.js) above a saturation and brightness square, hue strip
 * and hex field. `value` is the colour shown; `current` is what's stored, which may be a palette swatch's own value
 * (a design-system reference) rather than a hex. The swatch whose value is stored has a blue ring.
 * `onTransparent`, where no colour is a choice (a row's background), adds Transparent above them; `transparent` says it's chosen.
 */
export function ColorPicker({ label, value, current, palette = [], onChange, onTransparent = null, transparent = false, transparentHint = '' }) {
  const hex = toHex(value) || '#000000'
  const [hsv, setHsv] = useState(() => hexToHsv(hex))
  const [draft, setDraft] = useState(null)
  const [pointed, setPointed] = useState(null)
  // Follow outside changes, but keep our own hue while the colour is grey.
  useEffect(() => { if (hsvToHex(hsv) !== hex) setHsv(hexToHsv(hex)) }, [hex])
  const commit = next => { setHsv(next); onChange(hsvToHex(next)) }
  const area = useDrag((x, y) => commit({ ...hsv, s: x, v: 1 - y }))
  const strip = useDrag(x => commit({ ...hsv, h: Math.min(359.9, x * 360) }))
  const step = (event, apply) => {
    const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key]
    if (!delta) return
    event.preventDefault()
    apply(delta.map(d => d * (event.shiftKey ? 0.1 : 0.01)))
  }
  const stored = String(current ?? '').toUpperCase()
  const chosen = stored ? palette.find(swatch => String(swatch.value).toUpperCase() === stored) : null
  const named = pointed || chosen
  const eyedropper = typeof window !== 'undefined' && 'EyeDropper' in window
  return <div className="color-picker">
    {onTransparent && <button type="button" className="color-picker-none" aria-pressed={!!transparent} title={transparentHint || undefined} onClick={onTransparent}>
      <span className="color-checker" aria-hidden="true" />Transparent</button>}
    {palette.length > 0 && <div className="color-picker-palette" role="group" aria-label="Brand colors" onPointerLeave={() => setPointed(null)}>
      {/* Names the colour pointed at, or the one chosen; screen readers get each swatch's own label. */}
      <div className="color-picker-palette-head" aria-hidden="true">{named ? <span className="is-named" title={named.name}>{named.name}</span> : <span>Brand colors</span>}</div>
      <div className="color-picker-swatches">
        {palette.map(swatch => <button key={swatch.hex} type="button" aria-label={`${swatch.name} ${swatch.hex}`} aria-pressed={swatch === chosen} style={{ background: swatch.hex }}
          onPointerEnter={() => setPointed(swatch)} onFocus={() => setPointed(swatch)} onBlur={() => setPointed(null)}
          onClick={() => { setHsv(hexToHsv(swatch.hex)); onChange(swatch.value) }} />)}
      </div>
    </div>}
    <div className="color-picker-area" {...area} style={{ backgroundColor: `hsl(${hsv.h} 100% 50%)` }}
      role="slider" tabIndex={0} aria-label={`${label}: saturation and brightness`} aria-valuetext={hex}
      onKeyDown={event => step(event, ([dx, dy]) => commit({ ...hsv, s: clamp(hsv.s + dx), v: clamp(hsv.v - dy) }))}>
      <span className="color-picker-thumb" style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, background: hex }} />
    </div>
    <div className="color-picker-row">
      {eyedropper && <button type="button" className="color-picker-eyedropper" aria-label="Pick a color from the screen" title="Pick a color from the screen"
        onClick={() => new window.EyeDropper().open().then(result => { const picked = toHex(result.sRGBHex); if (picked) { setHsv(hexToHsv(picked)); onChange(picked) } }).catch(() => {})}><Pipette size={14} /></button>}
      <div className="color-picker-hue" {...strip} role="slider" tabIndex={0} aria-label={`${label}: hue`} aria-valuemin={0} aria-valuemax={360} aria-valuenow={Math.round(hsv.h)}
        onKeyDown={event => step(event, ([dx, dy]) => commit({ ...hsv, h: (hsv.h + (dx - dy) * 360 + 360) % 360 }))}>
        <span className="color-picker-thumb" style={{ left: `${(hsv.h / 360) * 100}%`, background: `hsl(${hsv.h} 100% 50%)` }} />
      </div>
    </div>
    <label className="color-picker-hex"><span>Hex</span>
      <input aria-label={`${label} hex value`} value={draft ?? hex} spellCheck={false}
        onChange={event => { setDraft(event.target.value); const next = toHex(event.target.value); if (next && next.length === 7 && event.target.value.replace('#', '').length === 6) { setHsv(hexToHsv(next)); onChange(next) } }}
        onBlur={event => { const next = toHex(event.target.value); if (next) { setHsv(hexToHsv(next)); onChange(next) } setDraft(null) }}
        onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }} />
    </label>
  </div>
}

const GAP = 6, EDGE = 8
/**
 * Where the popover goes, in viewport pixels: below its field with their right edges lined up, or above when only
 * above has room. On a screen too short for either it sits beside the field instead (left, then right), so the field
 * stays in view. Then it's nudged so every side is on screen, and capped at the screen's height. Fixed to the
 * viewport, so the narrow inspector or any scrolling panel around the field can't cut it off.
 */
export function popoverPlace(anchor, size, viewport) {
  const width = Math.min(size.width, viewport.width - EDGE * 2)
  const fits = viewport.height - EDGE * 2
  const height = Math.min(size.height, fits)
  const cap = size.height > fits ? { maxHeight: fits } : {}
  const onScreen = (top, left) => ({ top: Math.round(Math.min(Math.max(top, EDGE), viewport.height - EDGE - height)), left: Math.round(Math.min(Math.max(left, EDGE), viewport.width - EDGE - width)) })
  const below = viewport.height - anchor.bottom - GAP - EDGE, above = anchor.top - GAP - EDGE
  if (height > below && height > above) {
    if (anchor.left - GAP - EDGE >= width) return { ...onScreen(anchor.top, anchor.left - GAP - width), up: false, side: 'left', ...cap }
    if (viewport.width - anchor.right - GAP - EDGE >= width) return { ...onScreen(anchor.top, anchor.right + GAP), up: false, side: 'right', ...cap }
  }
  const up = height > below && above > below
  return { ...onScreen(up ? anchor.top - GAP - height : anchor.bottom + GAP, anchor.right - width), up, ...cap }
}

const FOCUSABLE = 'button:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])'

/**
 * A picker popover's open state. It closes on Escape (focus goes back to the chip), a click outside it or its
 * field, a click into the email (an iframe), or Tab past either end. `anchorOf` picks the element it lines up with.
 */
export function usePopover(anchorOf = box => box) {
  const [open, setOpen] = useState(false)
  const [place, setPlace] = useState(null)
  const box = useRef(null), chip = useRef(null), panel = useRef(null), focused = useRef(false)
  const close = refocus => { setOpen(false); setPlace(null); focused.current = false; if (refocus) chip.current?.focus?.() }
  const toggle = () => open ? close(false) : setOpen(true)
  useLayoutEffect(() => {
    if (!open || typeof window === 'undefined') return
    // Measured on opening and when the page scrolls or resizes, never while a drag moves the colour.
    const measure = () => {
      const anchor = box.current && anchorOf(box.current)?.getBoundingClientRect?.(), node = panel.current
      if (!anchor || !node) return
      setPlace(popoverPlace(anchor, { width: node.offsetWidth, height: node.scrollHeight }, { width: window.innerWidth, height: window.innerHeight }))
    }
    measure()
    const scrolled = event => { if (!panel.current?.contains?.(event.target)) measure() }
    window.addEventListener?.('resize', measure)
    window.addEventListener?.('scroll', scrolled, true)
    return () => { window.removeEventListener?.('resize', measure); window.removeEventListener?.('scroll', scrolled, true) }
  }, [open])
  useEffect(() => {
    if (!open) return
    const inside = target => !!(box.current?.contains?.(target) || panel.current?.contains?.(target))
    const away = event => { if (!inside(event.target)) close(false) }
    // First in line for Escape, so it closes only the picker, not the dialog or the selection behind it.
    const escape = event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(true) } }
    const frame = () => setTimeout(() => { if (document.activeElement?.tagName === 'IFRAME') close(false) })
    document.addEventListener('pointerdown', away, true)
    document.addEventListener('keydown', escape, true)
    if (typeof window !== 'undefined') window.addEventListener?.('blur', frame)
    return () => {
      document.removeEventListener('pointerdown', away, true)
      document.removeEventListener('keydown', escape, true)
      if (typeof window !== 'undefined') window.removeEventListener?.('blur', frame)
    }
  }, [open])
  // Once it's on screen, focus moves in: to the chosen brand colour, else the popover itself (Tab reaches the rest).
  useEffect(() => {
    if (!open || !place || focused.current) return
    focused.current = true
    const node = panel.current
    ;(node?.querySelector?.('[aria-pressed="true"]') || node)?.focus?.({ preventScroll: true })
  }, [open, place])
  const onKeyDown = event => {
    if (event.key !== 'Tab' || !panel.current?.querySelectorAll) return
    const items = [...panel.current.querySelectorAll(FOCUSABLE)]
    const edge = event.shiftKey ? items[0] : items.at(-1)
    if (!items.length || document.activeElement === edge || (event.shiftKey && document.activeElement === panel.current)) { event.preventDefault(); close(true) }
  }
  return { open, toggle, close, box, chip, panel, place, onKeyDown }
}

/** The popover itself, drawn at the end of the page (or of the open dialog it's in) so nothing around the field clips it. */
export function ColorPopover({ pop, label, children }) {
  if (!pop.open) return null
  const host = pop.box.current?.closest?.('dialog') || (typeof document !== 'undefined' ? document.body : null)
  const style = pop.place ? { top: pop.place.top, left: pop.place.left, ...(pop.place.maxHeight ? { maxHeight: pop.place.maxHeight, overflowY: 'auto' } : {}) } : { top: 0, left: 0, visibility: 'hidden' }
  return createPortal(<div ref={pop.panel} className="color-input-popover" role="dialog" aria-label={label} tabIndex={-1} style={style} onKeyDown={pop.onKeyDown}>{children}</div>, host)
}

/** A colour chip and its hex value; the chip opens the picker. */
export function ColorInput({ label, value, palette = [], placeholder = '', onChange, disabled = false }) {
  const pop = usePopover()
  const [draft, setDraft] = useState(null)
  const hex = toHex(value)
  return <div className={`color-input${pop.open ? ' is-open' : ''}`} ref={pop.box}>
    <button ref={pop.chip} type="button" className="color-input-chip" aria-label={`Choose ${label.toLowerCase()}`} aria-haspopup="dialog" aria-expanded={pop.open} disabled={disabled} onClick={pop.toggle}>
      <span style={{ background: hex || toHex(placeholder) || 'transparent' }} />
    </button>
    <input aria-label={label} value={draft ?? (hex || '')} placeholder={toHex(placeholder) || placeholder} disabled={disabled} spellCheck={false}
      onChange={event => { setDraft(event.target.value); const next = toHex(event.target.value); if (next && event.target.value.replace('#', '').length === 6) onChange(next) }}
      onBlur={event => { const next = toHex(event.target.value); if (next && next !== hex) onChange(next); setDraft(null) }}
      onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }} />
    {!disabled && <ColorPopover pop={pop} label={label}>
      <ColorPicker label={label} value={hex || placeholder} current={value} palette={palette} onChange={onChange} />
    </ColorPopover>}
  </div>
}

/**
 * Just the chip, for fields that keep their own text box (blank means the default colour). It lines up with that field.
 * `transparent` shows the chip as a checkerboard; `onTransparent` offers Transparent in the picker.
 */
export function ColorSwatchButton({ label, value, current, palette = [], onChange, disabled = false, transparent = false, onTransparent = null, transparentHint = '' }) {
  const pop = usePopover(box => box.parentElement || box)
  const hex = toHex(value) || '#FFFFFF'
  return <span className="color-swatch-button" ref={pop.box}>
    <button ref={pop.chip} type="button" className="color-input-chip" aria-label={`Choose ${label.toLowerCase()}`} aria-haspopup="dialog" aria-expanded={pop.open} disabled={disabled} onClick={pop.toggle}>
      {transparent ? <span className="color-checker" /> : <span style={{ background: hex }} />}
    </button>
    {!disabled && <ColorPopover pop={pop} label={label}>
      <ColorPicker label={label} value={hex} current={transparent ? '' : current} palette={palette} onChange={onChange}
        transparent={transparent} transparentHint={transparentHint} onTransparent={onTransparent && (() => { onTransparent(); pop.close(true) })} />
    </ColorPopover>}
  </span>
}
