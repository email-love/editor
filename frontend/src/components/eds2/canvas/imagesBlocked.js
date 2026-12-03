import { useCallback, useState } from 'react'

/**
 * The canvas's "images blocked" preview: each email as an inbox shows it before its pictures load.
 * Pictures become boxes the same size with their alt text in them, and background images go, so the
 * colour behind them shows. Display only: a class and a stylesheet on the frame's own document, and a
 * layer of boxes drawn over the pictures. The email's elements, its HTML and its saved document are
 * never changed, so saves, exports, test sends and thumbnails are exactly as before.
 *
 * The boxes sit in a layer of their own at the end of the frame's body, not inside the email, and take
 * no pointer events: clicks, text editing and drags reach the email underneath as they always do.
 */

export const BLOCKED_CLASS = 'eds-images-blocked'
const STYLE = 'data-eds-images-blocked'
const LAYER = 'data-eds-alt-layer'
const BOX = 'data-eds-alt-box'
const SESSION_KEY = 'eds-canvas-images-blocked'
// The editor's own controls drawn inside a frame keep their pictures.
const UI = '[data-eds-content-insertion], [data-eds-inline-toolbar], .eds-inline-toolbar'
const DEFAULT_TEXT = { fontFamily: 'Arial, Helvetica, sans-serif', fontSize: '12px', lineHeight: '1.35', color: '#71717A' }

const on = `html.${BLOCKED_CLASS}`
export const BLOCKED_CSS = [
  // Background images go (CSS backgrounds and the background attribute alike); their colour stays.
  `${on} body, ${on} body * { background-image: none !important; list-style-image: none !important; border-image-source: none !important; }`,
  // A picture keeps its place and size (and any background colour of its own) but draws nothing.
  `${on} img:not(:is(${UI}) img) { object-position: -100000px -100000px !important; overflow: clip !important; }`,
  `${on} svg image, ${on} v\\:image, ${on} v\\:fill { visibility: hidden !important; }`,
  // The email's own CSS never reaches the layer: its rules are important where layout depends on them.
  `[${LAYER}] { position: absolute !important; left: 0 !important; top: 0 !important; width: 0 !important; height: 0 !important; margin: 0 !important; padding: 0 !important; z-index: 1; pointer-events: none !important; }`,
  `[${BOX}] { position: absolute !important; box-sizing: border-box !important; display: flex !important; align-items: center; justify-content: center; overflow: hidden !important; margin: 0 !important; padding: 4px 6px; border: 1px solid rgba(113, 113, 122, 0.45); text-align: center; overflow-wrap: anywhere; pointer-events: none !important; }`,
  `[${BOX}][data-eds-alt-fill] { background: rgba(161, 161, 170, 0.16); }`,
  `[${BOX}]::before { content: attr(data-eds-alt); max-width: 100%; max-height: 100%; }`,
  // No alt text, and not marked decorative: the point of the check.
  `[${BOX}][data-eds-alt-missing] { border: 1px dashed #D97706; }`,
  `[${BOX}][data-eds-alt-missing]::after { content: "No alt text"; padding: 2px 7px; border-radius: 999px; background: #FEF3C7; color: #92400E; font: 600 10px/14px Inter, Arial, sans-serif; letter-spacing: 0; white-space: nowrap; text-transform: none; }`,
].join('\n')

const IMG_MARK = /#eds-img-(\d+)/
const valueAt = (fields, path) => String(path || '').match(/[^.[\]]+/g)?.reduce((value, key) => (value == null ? undefined : value[key]), fields)

/**
 * Whether a picture was marked decorative in the email's document: true, false, or null when this
 * frame can't tell. The editor's frames carry the picture's place (#eds-img-<n> in an annotated
 * render, or data-eds-block and data-eds-path once the live editor has bound it).
 */
export function decorativeLookup(blocks, fieldMap) {
  return img => {
    const block = img?.dataset?.edsBlock, path = img?.dataset?.edsPath
    const ref = block && path ? { block, path } : fieldMap?.[Number(IMG_MARK.exec(img?.getAttribute?.('src') || '')?.[1])]
    if (!ref?.path || (ref.type && ref.type !== 'image')) return null
    const owner = (blocks || []).find(item => String(item?.id) === String(ref.block))
    const value = valueAt(owner?.fields, ref.path)
    return value && typeof value === 'object' && 'src' in value ? !!value.decorative : null
  }
}

/**
 * 'text' (it has alt text), 'decorative', or 'missing'. An empty alt is decorative unless the document
 * says otherwise; no alt at all is missing unless the document says it is decorative.
 */
export function altState(img, isDecorative = null) {
  const alt = img.getAttribute('alt')
  if (alt != null && alt.trim()) return 'text'
  if (/^(presentation|none)$/i.test(img.getAttribute('role') || '') || img.getAttribute('aria-hidden') === 'true') return 'decorative'
  const decorative = isDecorative ? isDecorative(img) : null
  if (decorative === true) return 'decorative'
  if (decorative === false) return 'missing'
  return alt == null ? 'missing' : 'decorative'
}

const round = value => Math.round(value * 10) / 10
const transparent = color => !color || color === 'transparent' || /^rgba\(\s*0,\s*0,\s*0,\s*0\s*\)$/.test(color)
const ALIGN = { left: 'flex-start', start: 'flex-start', right: 'flex-end', end: 'flex-end' }

/** The box for each picture showing in the frame, where the layer at `origin` draws it. */
export function altBoxes(doc, isDecorative = null, origin = { left: 0, top: 0 }) {
  const view = doc.defaultView
  const boxes = []
  for (const img of doc.querySelectorAll('img')) {
    if (img.closest?.(UI)) continue
    const rect = img.getBoundingClientRect()
    // Hidden, or a tracking pixel or spacer: nothing an inbox would show.
    if (!(rect.width >= 2 && rect.height >= 2)) continue
    const computed = view?.getComputedStyle?.(img)
    if (computed && computed.visibility && computed.visibility !== 'visible') continue
    const state = altState(img, isDecorative)
    // Alt text takes the picture's own type, as inboxes show it (font, size and colour on the img tag);
    // without a colour of its own, the text colour around it, so it reads on light and dark emails alike.
    const own = img.style || {}
    boxes.push({
      left: round(rect.left - origin.left), top: round(rect.top - origin.top), width: round(rect.width), height: round(rect.height),
      alt: state === 'text' ? img.getAttribute('alt').trim() : '', missing: state === 'missing',
      fill: transparent(computed?.backgroundColor),
      fontFamily: own.fontFamily || DEFAULT_TEXT.fontFamily, fontSize: own.fontSize || DEFAULT_TEXT.fontSize,
      fontWeight: own.fontWeight || '', fontStyle: own.fontStyle || '', lineHeight: own.lineHeight || DEFAULT_TEXT.lineHeight,
      color: own.color || (transparent(computed?.color) ? DEFAULT_TEXT.color : computed.color), align: ALIGN[String(own.textAlign || '').toLowerCase()] || 'center',
    })
  }
  return boxes
}

function drawBoxes(doc, layer, boxes) {
  const made = boxes.map(box => {
    const el = doc.createElement('div')
    el.setAttribute(BOX, '')
    if (box.alt) el.setAttribute('data-eds-alt', box.alt)
    if (box.missing) el.setAttribute('data-eds-alt-missing', '')
    if (box.fill) el.setAttribute('data-eds-alt-fill', '')
    const style = el.style
    style.left = `${box.left}px`; style.top = `${box.top}px`; style.width = `${box.width}px`; style.height = `${box.height}px`
    style.fontFamily = box.fontFamily; style.fontSize = box.fontSize; style.lineHeight = box.lineHeight; style.color = box.color
    if (box.fontWeight) style.fontWeight = box.fontWeight
    if (box.fontStyle) style.fontStyle = box.fontStyle
    style.justifyContent = box.align; style.textAlign = box.align === 'center' ? 'center' : box.align === 'flex-end' ? 'right' : 'left'
    return el
  })
  layer.replaceChildren(...made)
}

const frames = new WeakMap() // document -> stop, one preview per frame
const nextFrame = callback => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(callback) : setTimeout(callback, 16))
const cancelFrame = id => (typeof cancelAnimationFrame === 'function' ? cancelAnimationFrame(id) : clearTimeout(id))

/**
 * Show a frame's document with its images blocked. Returns stop(), which puts it back exactly as it
 * was. Pictures that load, move or change (an edit, a teammate's change) redraw their boxes.
 */
export function blockImages(doc, { isDecorative = null } = {}) {
  if (!doc?.documentElement || !doc.body) return () => {}
  frames.get(doc)?.()
  const root = doc.documentElement
  root.classList.add(BLOCKED_CLASS)
  const style = doc.createElement('style')
  style.setAttribute(STYLE, '')
  style.textContent = BLOCKED_CSS
  ;(doc.head || root).appendChild(style)
  let layer = null, drawn = null, pending = 0, stopped = false
  const paint = () => {
    pending = 0
    if (stopped || !doc.body) return
    if (!layer || layer.parentNode !== doc.body) {
      layer?.remove()
      layer = doc.createElement('div')
      layer.setAttribute(LAYER, '')
      layer.setAttribute('aria-hidden', 'true')
      doc.body.appendChild(layer)
      drawn = null
    }
    const boxes = altBoxes(doc, isDecorative, layer.getBoundingClientRect())
    const signature = JSON.stringify(boxes)
    if (signature === drawn) return
    drawn = signature
    drawBoxes(doc, layer, boxes)
  }
  const schedule = () => { if (!pending && !stopped) pending = nextFrame(paint) }
  // Changes to the layer itself (or adding it) are this preview's own; its removal by anything else is not.
  const ours = record => !!layer && (record.target === layer || layer.contains(record.target) || (record.target === doc.body && !record.removedNodes.length && [...record.addedNodes].every(node => node === layer)))
  const mutations = typeof MutationObserver === 'function' ? new MutationObserver(records => { if (records.some(record => !ours(record))) schedule() }) : null
  mutations?.observe(doc.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['src', 'srcset', 'alt', 'width', 'height', 'style', 'class', 'hidden'] })
  const resizes = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null
  resizes?.observe(root)
  resizes?.observe(doc.body)
  // A picture that loads late changes size; load and error don't bubble, so listen as they pass by.
  doc.addEventListener('load', schedule, true)
  doc.addEventListener('error', schedule, true)
  doc.defaultView?.addEventListener?.('resize', schedule)
  paint()
  const stop = () => {
    if (stopped) return
    stopped = true
    if (pending) cancelFrame(pending)
    mutations?.disconnect()
    resizes?.disconnect()
    doc.removeEventListener('load', schedule, true)
    doc.removeEventListener('error', schedule, true)
    doc.defaultView?.removeEventListener?.('resize', schedule)
    layer?.remove()
    style.remove()
    root.classList.remove(BLOCKED_CLASS)
    if (frames.get(doc) === stop) frames.delete(doc)
  }
  frames.set(doc, stop)
  return stop
}

/** Whether this browser tab last had images blocked on the canvas (remembered for the session). */
export function readImagesBlocked(storage = globalThis.sessionStorage) {
  try { return storage?.getItem(SESSION_KEY) === '1' } catch { return false }
}

export function rememberImagesBlocked(blocked, storage = globalThis.sessionStorage) {
  try { if (blocked) storage?.setItem(SESSION_KEY, '1'); else storage?.removeItem(SESSION_KEY) } catch { /* private mode: off next time */ }
}

/** The toggle, shared by every canvas in this tab. */
export function useImagesBlocked() {
  const [blocked, setBlocked] = useState(() => readImagesBlocked())
  const set = useCallback(next => { setBlocked(next); rememberImagesBlocked(next) }, [])
  return [blocked, set]
}
