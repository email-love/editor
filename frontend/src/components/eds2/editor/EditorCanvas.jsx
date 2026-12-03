import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { sectionStyle, spaceAbove } from '../../../../../shared/edsSectionSpace.mjs'
import { createPortal } from 'react-dom'
import { createEmailCanvas } from './emailCanvas'
import { ArrowUp, ArrowDown, ArrowDownToLine, Bookmark, Braces, Copy, Trash2, Lock, Loader2, Move, Smartphone, MonitorOff } from 'lucide-react'
import { sectionValues, dispatchModuleAction, insertionIndexAtPoint } from './canvasModules'
import { canvasRowDrag, rowMoveAtBoundary } from './canvasRowDrag'
import { canvasHoldDrag } from './canvasHoldDrag'
import { CONTENT_HANDLE, contentHandleLeft, contentHandleTop, rowHandleLeft, rowHandleShown, rowHandleTop } from './canvasHandles'
import { ROW_HOVER_STYLE, rowAtCanvasPoint } from './canvasHover'
import { REMOTE_EDITING_STYLE, SHOW_ON_STYLE, VERSION_OFF_STYLE, remoteBoxes, paintRemoteEditing, paintVersionOff, showOnTags, showWhenTags, paintShowOn, toolbarRects, setToolbarKeepOut } from './remoteSelections'
import { buttonPart, canvasSelection } from './canvasSelection'
import { BAR_HEIGHT, placeSelectionBar, selectionBarWidth, typedTextRects } from './selectionBar'
import { layoutPathInfo } from './layoutContent'
import { localLayoutCSS } from './localLayoutProjection'
import { decorateHTMLBlocks, HTML_BLOCK_STYLE } from './htmlBlockChrome'
import { setupPreview } from '../previewEditing'
import { projectionForDraft, preparedModuleProjection } from './canvasProjection'
import { canvasContentDrag, layoutMoveOperation } from './canvasContentDrag'
import { createAutoScroll } from './canvasAutoScroll'
import { ComponentIcon, COMPONENT_ICON_URI } from './componentIcon'
import SectionImageButton from './SectionImageButton'
import { EMPTY_STATE_STYLE, decorateEmptyStates } from './canvasEmptyStates'
import { blockImages, decorativeLookup } from '../canvas/imagesBlocked'
import { clearAiImages, paintAiImages } from '../canvas/aiImageLayer'
import { countCanvas, timeCanvas } from './canvasStats'
import { byBlockId, changedValues, memoPerBlock, syncInputs, syncPlan } from './canvasSync'
import { stableHouseClasses } from './stableClasses'
import './editor-canvas.css'
import { frameColorScheme } from '../../../../../shared/edsFrameColorScheme.mjs'
import { sanitizeEmailDocument as safePreviewDocument } from '../../../utils/scriptlessEmail.js'

// The in-frame drop bar is drawn with inline styles so it matches .eds-canvas-drop-line
// without injecting a stylesheet into the email preview.
const LAYOUT_KEY = /^ueds_layout_[1-6]$/
const COLUMN_SELECTOR = '[data-eds-column-path], [class*="eds-layout-column-"]'
const ITEM_SELECTOR = '[data-eds-item-path], [class*="eds-layout-item-"]'
const columnAddress = element => element?.dataset?.edsColumnPath || (element?.className?.match?.(/(?:^|\s)eds-layout-column-([1-6])(?:\s|$)/)?.[1] ? `column_${element.className.match(/eds-layout-column-([1-6])/)[1]}` : null)
const itemAddress = element => {
  const path = layoutPathInfo(element?.dataset?.edsItemPath)
  if (path?.index !== undefined) return path
  const match = element?.className?.match?.(/(?:^|\s)eds-layout-item-([1-6])-(\d+)(?:\s|$)/)
  return match ? { column: `column_${match[1]}`, index: Number(match[2]) } : null
}

const COMPONENT_LABEL_STYLE = `.eds-canvas-module[data-eds-component][data-eds-row-hover="label"]::before { padding-left:calc(27px * var(--eds-ui, 1)); background:#9747FF url("${COMPONENT_ICON_URI}") no-repeat calc(9px * var(--eds-ui, 1)) center / calc(12px * var(--eds-ui, 1)); }`
const COMMENT_PIN_STYLE = '.eds-comment-pins { position:absolute; top:10px; left:10px; z-index:7; display:flex; padding:0; border:0; background:none; cursor:pointer; } .eds-comment-pins span { display:inline-flex; align-items:center; justify-content:center; width:26px; height:26px; margin-left:-8px; border-radius:50%; border:2px solid #fff; color:#fff; font:700 10px/1 Inter,Arial,sans-serif; box-shadow:0 2px 6px rgba(0,0,0,.25); } .eds-comment-pins span:first-child { margin-left:0; } .eds-comment-pins:hover span, .eds-comment-pins:focus-visible span { box-shadow:0 0 0 2px #18A0FB, 0 2px 6px rgba(0,0,0,.25); } .eds-comment-pins:focus-visible { outline:none; }'

/** Commenters' avatars on a module, whichever panel is open (like Figma's pins). A click opens the Comments panel at that block. */
function paintCommentPins(el, people, onOpen) {
  el.querySelector(':scope > .eds-comment-pins')?.remove()
  if (!people?.length) return
  const pins = el.ownerDocument.createElement('button')
  pins.type = 'button'
  pins.className = 'eds-comment-pins'
  pins.setAttribute('data-eds-comment-pins', '')
  pins.setAttribute('aria-label', `Comments from ${people.map(person => person.name).join(', ')}`)
  pins.title = 'Open comments'
  for (const person of people.slice(0, 3)) {
    const dot = el.ownerDocument.createElement('span')
    dot.textContent = person.initials
    dot.style.background = person.color
    pins.appendChild(dot)
  }
  pins.addEventListener('pointerdown', event => event.stopPropagation())
  pins.addEventListener('click', event => { event.preventDefault(); event.stopPropagation(); onOpen?.() })
  el.appendChild(pins)
}
const DROP_CAP = 'position:absolute;top:50%;width:8px;height:8px;margin-top:-4px;box-sizing:border-box;border-radius:50%;background:#fff;border:2px solid #18A0FB'
const BLOCKED_LABEL = 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:999px;background:#9747FF;color:#fff;font:600 12px/16px Inter,system-ui,sans-serif;white-space:nowrap;box-shadow:0 0 0 2px #fff,0 6px 16px rgba(151,71,255,.35)'

const FRAME_CONTENT = '<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="script-src \'none\'; object-src \'none\'; base-uri \'none\'; form-action \'none\'"></head><body></body></html>'
const cloneIds = blocks => blocks.map(block => block.id)
const escapeLabel = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]))
const pendingModule = (block, failed) => `<div data-eds-pending-module role="status" aria-busy="${!failed}" style="padding:18px 24px;min-height:64px;box-sizing:border-box;background:#f8fafc;color:#64748b;font:13px Arial,sans-serif">${failed ? 'Preview unavailable' : 'Loading component'} · ${escapeLabel(block.name || block.component || 'Component')}</div>`
// A content item's move handle is drawn on the board (.eds-content-move-handle, with the row's handle), on the item's
// right edge; the row's own is on the left (canvasHandles.js). Never clipped by the email's edge. In the frame, items
// only mark themselves as hosts.
/** Which neighbor's color each of the server render's gaps shows (sectionLayout.js: class eds-gap-above, -below or
 * -canvas), by the id of the section below it (sectionGapCSS). → Map */
function gapTakes(doc) {
  const takes = new Map()
  for (const row of doc?.querySelectorAll?.('.eds-gap') || []) {
    let next = row.nextElementSibling
    while (next && !next.classList?.contains?.('eds-block')) next = next.nextElementSibling
    const id = next && [...next.classList].find(name => name.startsWith('eds-block-'))?.slice('eds-block-'.length)
    if (!id) continue
    const take = ['above', 'below', 'canvas'].find(name => row.classList.contains(`eds-gap-${name}`))
    if (take) takes.set(id, take)
  }
  return takes
}

const CONTENT_HANDLE_STYLE = '[data-eds-content-host] { position: relative; }'
const CONTENT_HANDLE_ICON = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 2v20"/><path d="m15 19-3 3-3-3"/><path d="m19 9 3 3-3 3"/><path d="M2 12h20"/><path d="m5 9-3 3 3 3"/><path d="m9 5 3-3 3 3"/></svg>


// Defense in depth alongside the scriptless sandbox: safePreviewDocument (utils/scriptlessEmail.js, shared with the
// legacy editor and the picture frame) keeps email markup and styling, but never active documents or event handlers.

// Space between sections (Brand styles › Layout, and each section's own: shared/edsSectionSpace.mjs). The canvas takes each
// section on its own, so the gap row the server render puts above a section isn't among them: the canvas draws it here, as
// space above the section in the color the server's gap shows (backend sectionLayout.js gapColor), or the page with
// rounded sections, as the export shows it. takes: which neighbor's color each gap shows, by the id of the section below it
// (gapTakes, read from the server's render): 'below' extends that section's own color up over the gap, 'above' the one
// before it down, and 'canvas' (or nothing known) leaves the canvas behind the email to show. Each is drawn from the
// section's own background, so dark mode follows it.
export function sectionGapCSS(blocks = [], tokens = {}, takes = null) {
  const style = sectionStyle(tokens)
  const clean = id => String(id).replace(/[^\w-]/g, '')
  return blocks.map((block, index) => {
    const space = spaceAbove(block, index, style)
    if (!space?.desktop) return ''
    const id = clean(block.id)
    const margin = `.eds-block-${id}{margin-top:${space.desktop}px !important;}`
    if (style.corners === 'sections') return margin
    const take = takes?.get?.(String(block.id))
    const band = (selector, edge) => `${selector}{position:relative;}${selector}::${edge === 'top' ? 'before' : 'after'}{content:'';position:absolute;left:0;right:0;${edge}:-${space.desktop}px;height:${space.desktop}px;background-color:inherit;pointer-events:none;}`
    if (take === 'below') return margin + band(`.eds-block-${id}`, 'top')
    if (take === 'above' && blocks[index - 1]) return margin + band(`.eds-block-${clean(blocks[index - 1].id)}`, 'bottom')
    return margin
  }).join('')
}

// The email's content area (Email settings › Content background), drawn as the server render draws it: its colour at
// email width down the canvas, behind rows with no colour of their own. Rows with a colour paint over it.
export function contentAreaCSS(color, width) {
  const half = (Number(width) > 0 ? Number(width) : 600) / 2
  if (!/^#[0-9a-f]{6}$/i.test(color || '')) return ''
  return `[data-eds-canvas-root] { background-image: linear-gradient(90deg, transparent calc(50% - ${half}px), ${color} calc(50% - ${half}px), ${color} calc(50% + ${half}px), transparent calc(50% + ${half}px)) !important; }`
}

// An empty picture's Upload: the inspector's file chooser, opened from the editor's own page (the canvas frame runs no scripts).
const IMAGE_TYPES = 'image/png,image/jpeg,image/gif,image/webp'
function chooseImageFile(done) {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = IMAGE_TYPES
  input.hidden = true
  input.addEventListener('change', () => { const file = input.files?.[0]; input.remove(); if (file) done(file) }, { once: true })
  input.addEventListener('cancel', () => input.remove(), { once: true })
  document.body.appendChild(input)
  input.click()
}

/**
 * The email's sections on the canvas (emailCanvas.js). The React document, version pins, policy and save
 * pipeline remain authoritative; nothing of the canvas's own is persisted.
 * Annotated text binds to canonical fields locally; server renders reconcile in
 * the background. No canvas HTML is used as the saved document.
 *
 * liveStyles(element, renderedBlock, block), optional: draws a change to a section's styles on what's already drawn of it
 * (its element in the frame, the block it was drawn from, the block as it is now) until the server's render arrives.
 */
export default function EditorCanvas(props) {
  const { html, blocks = [], selected, width = 600, fullWidth = false, frameColor = '#ffffff', rendering, renderError, canModify, readOnly, canDuplicate, dropRef, dragPoint, banner, empty, pageColor = '#f7f7f9' } = props
  // Desktop shows the whole canvas width, so rows read as full-width bands (Beefree's model)
  // and a row's outer background is visible and selectable beside the email-width content.
  const frameWidth = fullWidth ? '100%' : width
  const host = useRef(null)
  const editorRef = useRef(null)
  const propsRef = useRef(props)
  propsRef.current = props
  // The area the email is seen through: this component's own scroll box, or, embedded in the
  // campaign canvas, the canvas viewport that pans and zooms around it.
  const viewportRect = () => (propsRef.current.viewportEl || host.current?.closest('.eds-canvas-scroll'))?.getBoundingClientRect()
  // Holding a drag near the board's top or bottom edge moves the board: the campaign canvas pans,
  // or this canvas scrolls on its own. It stops once the email's end is in view.
  const autoScroll = useRef(null)
  if (!autoScroll.current) autoScroll.current = createAutoScroll({
    viewport: () => viewportRect(),
    pan: dy => {
      if (propsRef.current.onReveal) { propsRef.current.onReveal(dy); return }
      const area = host.current?.closest('.eds-canvas-scroll')
      if (area) area.scrollTop += dy
    },
    canPan: direction => {
      const frame = editorRef.current?.frameElement?.()?.getBoundingClientRect(), view = viewportRect()
      if (!frame || !view) return false
      return direction > 0 ? frame.bottom > view.bottom - 120 : frame.top < view.top + 120
    },
  })
  useEffect(() => () => autoScroll.current.stop(), [])
  const syncRef = useRef(() => {}) // the document (and with it the words and the selection)
  const syncWordsRef = useRef(() => {}) // the words only
  const syncSelectionRef = useRef(() => {}) // the selection only
  const measureRef = useRef(() => {})
  const selectionRef = useRef(() => {})
  const selectionBoxRef = useRef(() => {})
  const [selectionBox, setSelectionBox] = useState(null)
  const barRef = useRef({ label: null, actions: null }) // the drawn label and actions, measured to place the bar while typing
  const typingBarRect = useRef(null) // where that bar is while typing (screen px), for teammates' name tags to keep off
  const [remote, setRemote] = useState([]) // teammates' selections on this email
  const [deviceTags, setDeviceTags] = useState([]) // rows shown on one device only
  const lastEditing = useRef(false)
  const [hoverBox, setHoverBox] = useState(null)
  const hoverId = useRef(null)
  const hoverPoint = useRef(null)
  const hoverRef = useRef(() => {})
  const rowDragRef = useRef(null)
  const rowDragHandlers = useRef({})
  // Click and hold on the selected section, then move it: the same carry and drop as its move handle (canvasHoldDrag.js).
  const holdDragRef = useRef(null)
  const clickAfterDrag = useRef(0)
  const [movingRow, setMovingRow] = useState(false)
  // A content item's move handle, on the board beside the item under the pointer (or the selected item):
  // { key, blockId, column, index, left, top, stays, label, title, viewportLeft, viewportTop }. Its gesture lives in contentGestures.
  const [contentHandle, setContentHandle] = useState(null)
  const contentGestures = useRef(new Map())
  const contentHoverEl = useRef(null) // { el, key }: the item (frame element) under the pointer
  const contentDragging = useRef(false)
  const overContentHandle = useRef(false)
  const overRowHandle = useRef(false) // on the row's handle the content handle stays, so the row's doesn't shift under the pointer
  const contentHandleShown = useRef(null) // where the handle is drawn now (after keeping clear of the row's)
  const contentHandleRef = useRef(() => {})
  // The handle travels with the pointer while a row is carried, so it stays put (and keeps the
  // pointer) even when the board moves the row itself out of view.
  const [carried, setCarried] = useState(null)
  const syncLock = useRef(false)
  const dragging = useRef(false)
  // Esc steps outward like Figma: the first leaves the text (the text editor blurs it), the next selects its row.
  useEffect(() => {
    const key = event => {
      if (event.key !== 'Escape' || event.defaultPrevented || dragging.current) return
      // The canvas passes the frame's keys on from its iframe element (frameEvent is the original): judge where it was pressed.
      const origin = event.frameEvent?.target || event.target
      if (origin?.closest?.('[contenteditable], input, textarea, select, [role=dialog], [role=menu], [data-eds-inline-toolbar]')) return
      const current = propsRef.current
      if (!current.selected || !current.focusPath || !current.onSelectLayer) return
      event.preventDefault()
      current.onSelectLayer(current.selected, null)
    }
    let frameDocument = null
    const bind = () => {
      const next = editorRef.current?.frameDocument?.()
      if (!next || next === frameDocument) return
      frameDocument?.removeEventListener('keydown', key)
      next.addEventListener('keydown', key)
      frameDocument = next
    }
    document.addEventListener('keydown', key)
    bind()
    const timer = setInterval(bind, 1000)
    return () => { clearInterval(timer); document.removeEventListener('keydown', key); frameDocument?.removeEventListener('keydown', key) }
  }, [])
  const projectionCache = useRef(new Map())
  const preparedStyles = useRef('')
  const [height, setHeight] = useState(600)
  const [frameRoom, setFrameRoom] = useState(0)
  const [error, setError] = useState('')
  const [waiting, setWaiting] = useState(false)
  // A section with nothing of it drawn yet (just added, its render on the way): only then does the canvas say it's updating.
  // Every other change keeps showing the section until its render arrives, and a note above it would only push it down.
  const [unpainted, setUnpainted] = useState(false)
  const [inlineReady, setInlineReady] = useState(false)
  const [dropIndex, setDropIndex] = useState(null)
  const [dropMarker, setDropMarker] = useState(null)
  const layoutStateRef = useRef({ error, waiting })
  layoutStateRef.current = { error, waiting }
  const layoutHighlight = useRef(null)
  const layoutInsertion = useRef(null)
  const layoutPlaceholder = useRef(null)
  const layoutTarget = useRef(null)
  const clearLayoutHighlight = () => {
    if (layoutPlaceholder.current) { layoutPlaceholder.current.style.visibility = ''; layoutPlaceholder.current.removeAttribute('data-eds-drop-over') }
    layoutPlaceholder.current = null
    const highlighted = layoutHighlight.current
    if (highlighted) { highlighted.el.style.boxShadow = highlighted.boxShadow; highlighted.el.style.backgroundImage = highlighted.backgroundImage }
    layoutHighlight.current = null
    layoutInsertion.current?.remove()
    layoutInsertion.current = null
  }
  const endLayoutHighlight = () => { clearLayoutHighlight(); layoutTarget.current = null }
  // A row drawn in the browser (the editor's localProjection), remembered while the row's content, the brand's
  // tokens and the editor's own key stay the same: every sync asks for every row, and one typed key changes one row.
  const localProjections = useRef(null)
  if (!localProjections.current) localProjections.current = memoPerBlock()
  const localFor = block => {
    const current = propsRef.current
    if (!block || !current.localProjection) return null
    return localProjections.current.read(block, [current.tokens, current.syncKey], item => propsRef.current.localProjection(item) || null)
  }
  const localModelCurrent = model => {
    const current = propsRef.current.blocks.find(block => block.id === model?.get('edsBlockId'))
    const local = current && localFor(current)
    return !!local && model?.view?.localStructure === local.structure
  }
  const layoutAtPoint = point => {
    clearLayoutHighlight()
    const current = propsRef.current, editor = editorRef.current
    if (!point || !editor || !current.canModify || current.readOnly) return null
    const frame = editor.frameElement(), doc = editor.frameDocument()
    if (!frame || !doc) return null
    const rect = frame.getBoundingClientRect(), scale = rect.width / (frame.clientWidth || rect.width || 1)
    const x = (point.x - rect.left) / scale, y = (point.y - rect.top) / scale
    const node = doc.elementFromPoint(x, y)
    // Short columns still own the blank space beside a taller sibling.
    const hostModule = node?.closest('[data-eds-module-id]')
    const candidates = hostModule ? [...hostModule.querySelectorAll(COLUMN_SELECTOR)] : []
    const column = node?.closest(COLUMN_SELECTOR) || candidates
      .filter(el => { const r = el.getBoundingClientRect(); return x >= r.left && x <= r.right && (!columnAddress(el)?.includes('.') || (y >= r.top && y <= r.bottom)) })
      .sort((a, b) => {
        const distance = el => { const r = el.getBoundingClientRect(); return y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0 }
        return distance(a) - distance(b)
      })[0]
    const columnPath = columnAddress(column)
    const module = column?.closest('[data-eds-module-id]')
    if (!columnPath || !module) {
      const prebuilt = hostModule?.closest('[data-eds-component]')
      if (prebuilt) {
        const bounds = prebuilt.getBoundingClientRect()
        const note = doc.createElement('div')
        note.setAttribute('data-eds-content-insertion', '')
        note.style.cssText = `position:fixed;pointer-events:none;z-index:10;left:${bounds.left}px;top:${bounds.top}px;width:${bounds.width}px;height:${bounds.height}px;box-shadow:inset 0 0 0 2px #9747FF;background:rgba(151,71,255,.06)`
        note.innerHTML = `<span style="${BLOCKED_LABEL}"><img src="${COMPONENT_ICON_URI}" width="12" height="12" alt="" style="display:block" />Pre-built component · drop content into a row</span>`
        doc.body.appendChild(note)
        layoutInsertion.current = note
      }
      return null
    }
    const model = editor.sections().find(m => m.get('edsBlockId') === module.getAttribute('data-eds-module-id'))
    if (!localModelCurrent(model) && (!current.layoutPreviewCurrent || current.rendering || current.renderError || layoutStateRef.current.error || layoutStateRef.current.waiting)) return null
    const items = [...column.querySelectorAll(ITEM_SELECTOR)].filter(item => item.closest(COLUMN_SELECTOR) === column)
    const before = items.find(item => y < item.getBoundingClientRect().top + item.getBoundingClientRect().height / 2)
    const index = before ? itemAddress(before)?.index : items.length
    if (!Number.isSafeInteger(index)) return null
    const target = { blockId: module.getAttribute('data-eds-module-id'), column: columnPath, index }
    const key = `${target.blockId}:${target.column}:${index}`
    // An empty column's own prompt is the target: its fill deepens and its border goes solid.
    const prompt = !items.length && [...column.querySelectorAll('[data-eds-column-empty]')].find(el => el.closest(COLUMN_SELECTOR) === column)
    if (prompt) {
      prompt.setAttribute('data-eds-drop-over', '')
      layoutPlaceholder.current = prompt
      layoutTarget.current = key
      return target
    }
    layoutHighlight.current = { el: column, boxShadow: column.style.boxShadow, backgroundImage: column.style.backgroundImage }
    column.style.boxShadow = 'inset 0 0 0 2px rgba(24,160,251,.55)'
    column.style.backgroundImage = 'linear-gradient(rgba(24,160,251,.06),rgba(24,160,251,.06))'
    const bounds = column.getBoundingClientRect()
    const boundary = before?.getBoundingClientRect().top ?? items.at(-1)?.getBoundingClientRect().bottom ?? bounds.top + bounds.height / 2
    const placeholder = !items.length && column.querySelector('[class*="eds-layout-empty-"]')
    if (placeholder) { placeholder.style.visibility = 'hidden'; layoutPlaceholder.current = placeholder }
    const line = doc.createElement('div')
    line.setAttribute('data-eds-content-insertion', '')
    line.style.cssText = `position:fixed;pointer-events:none;z-index:10;height:2px;margin-top:-1px;border-radius:2px;background:#18A0FB;box-shadow:0 0 0 1px rgba(255,255,255,.85),0 0 10px rgba(24,160,251,.45);left:${bounds.left + 8}px;top:${boundary}px;width:${Math.max(0, bounds.width - 16)}px`
    // Just the line and its end dots between a row's items: a label there sat on the content either side of the spot
    // (24 Nov 2026: the Drop here text covered a button). The words stay where there's room: between rows, an empty column.
    line.innerHTML = `<i style="${DROP_CAP};left:-4px"></i><i style="${DROP_CAP};right:-4px"></i>`
    doc.body.appendChild(line)
    layoutInsertion.current = line
    if (layoutTarget.current !== key) {
      line.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 140, easing: 'ease-out' })
    }
    layoutTarget.current = key
    return target
  }

  const indexAtPoint = point => {
    const editor = editorRef.current
    if (!editor || !propsRef.current.canModify || propsRef.current.readOnly) return null
    // The empty prompt can be taller than the initial iframe. Its whole visible
    // canvas is a drop target, including the space beneath the iframe's bounds.
    if (!propsRef.current.blocks.length) {
      const stage = host.current?.closest('.eds-canvas-stage')
      return insertionIndexAtPoint(point, stage?.getBoundingClientRect(), [])
    }
    const frame = editor.frameElement()
    if (!frame) return null
    const frameRect = frame.getBoundingClientRect()
    const scale = frameRect.height / (frame.clientHeight || frameRect.height || 1)
    const rects = editor.sections().map(model => {
      const rect = model.el?.getBoundingClientRect()
      return rect ? { top: frameRect.top + rect.top * scale, height: rect.height * scale } : null
    })
    if (rects.some(rect => !rect)) return null
    return insertionIndexAtPoint(point, frameRect, rects, 200)
  }

  useEffect(() => {
    let active = true
    let resizeObserver
    let resizeTimer
    let toolbarObserver
    let toolbarFrame = 0
    let hoveredElement = null
    // Our own canvas engine (emailCanvas.js): the frame, one element per section, selection. Its base style is only
    // body { margin: 0 }: no box-sizing:border-box on everything, which real email doesn't have (a button's fixed width
    // would include its padding and the label wrap).
    const editor = createEmailCanvas({
      container: host.current,
      frameContent: FRAME_CONTENT,
      frameStyle: HTML_BLOCK_STYLE + COMPONENT_LABEL_STYLE + COMMENT_PIN_STYLE + VERSION_OFF_STYLE + EMPTY_STATE_STYLE + ' html, body { margin: 0; padding: 0; overscroll-behavior: none; } .eds-canvas-module { position: relative; } .eds-part[contenteditable]:focus:not(.eds-over) { outline:2px solid #18A0FB !important; outline-offset:4px; background:transparent; } [class*="eds-layout-item-"] .eds-part[contenteditable]:focus:not(.eds-over) { outline:none !important; } [data-eds-text-editing] [class*="eds-layout-item-"]:focus-within:not(:has([data-eds-item-path]:focus-within)) { outline:2px solid #18A0FB !important; outline-offset:-2px; } [class*="eds-layout-item-"] .eds-part[contenteditable]:hover { outline-color:transparent !important; } [class*="eds-layout-item-"]:has(> * .eds-part[contenteditable]), [class*="eds-layout-item-"]:has(.eds-part[contenteditable]) { cursor:text; } .eds-local-column:hover:not(:has(.eds-local-column:hover)) { box-shadow:inset 0 0 0 1px #93c5fd; } [data-eds-content-host]:hover:not(:has([data-eds-content-host]:hover)) { outline:1px solid #93c5fd; outline-offset:-1px; }' + CONTENT_HANDLE_STYLE + ROW_HOVER_STYLE + REMOTE_EDITING_STYLE + SHOW_ON_STYLE,
    })
    // Sections move only by the Builder's own carry (the move handle, or a press on the selected section: canvasRowDrag.js,
    // canvasHoldDrag.js). The engine has no drag of its own, and nothing dragged in from outside is a drop on it.
    editorRef.current = editor
    // Sections that were redrawn bind their words a moment later, each on its own: the words are synced once, after the last.
    const binding = { pending: 0, queued: false }
    editor.defineSection({
      defaults: sectionValues([{ id: 'default', name: 'Email module' }])[0],
      setup() {
        this.watch(['previewHtml', 'movable'], () => {
          if (this.inlineController?.isEditing?.() && !propsRef.current.readOnly && (!this.section.get('edsLocal') || this.localStructure === this.section.get('edsLocalStructure'))) this.renderPending = true
          else this.render()
        })
      },
      removed() { this.bindingRevision = (this.bindingRevision || 0) + 1; this.inlineController?.destroy?.(); this.cleanupContent?.() },
      on: {
        click(event) {
          if (event.target.closest('[data-eds-inline-toolbar], [data-eds-content-handle]')) return
          // An empty part's placeholder (previewEditing.js) is typed into wherever it's clicked, its pill's edge too.
          const editable = event.target.closest('[contenteditable]') || event.target.closest('.eds-empty-on:not(.eds-empty-filled)')?.querySelector('.eds-part[contenteditable]')
            || (!event.target.closest('button') && event.target.closest('[data-eds-text-base]')?.querySelector('[contenteditable]'))
          if (editable) {
            event.stopPropagation()
            editor.select(this.section)
            // Selecting focuses the module wrapper. Return focus to
            // the actual text after selection so the first click can type.
            queueMicrotask(() => { if (editable.isConnected && editable.ownerDocument.activeElement !== editable) editable.focus() })
            return
          }
          // A click anywhere in a row's text block edits its words, caret at the click.
          const textHost = !event.target.closest('button, img, a') && event.target.closest(ITEM_SELECTOR)
          const words = textHost ? [...textHost.querySelectorAll('.eds-part[contenteditable]')].filter(part => part.closest(ITEM_SELECTOR) === textHost && part.closest(COLUMN_SELECTOR) === event.target.closest(COLUMN_SELECTOR)) : []
          if (words.length === 1) {
            event.stopPropagation()
            editor.select(this.section)
            const [part] = words, doc = part.ownerDocument, { clientX, clientY } = event
            queueMicrotask(() => {
              if (!part.isConnected) return
              part.focus()
              const hit = doc.caretRangeFromPoint?.(clientX, clientY)
              const caret = hit && part.contains(hit.startContainer) ? hit : doc.createRange()
              if (caret !== hit) { caret.selectNodeContents(part); caret.collapse(false) }
              const selection = doc.getSelection(); selection.removeAllRanges(); selection.addRange(caret)
            })
            return
          }
          event.preventDefault(); editor.select(this.section)
          const item = event.target.closest(ITEM_SELECTOR)
          const address = itemAddress(item)
          const clickedColumn = columnAddress(event.target.closest(COLUMN_SELECTOR))
          if (address && address.column === clickedColumn && (localModelCurrent(this.section) || (propsRef.current.layoutPreviewCurrent && !propsRef.current.rendering && !propsRef.current.renderError))) propsRef.current.onLayoutSelect?.(this.section.get('edsBlockId'), address.column, address.index)
          else {
            const column = columnAddress(event.target.closest(COLUMN_SELECTOR))
            const image = event.target.closest('img.eds-image')
            // A button's edge (around its words) selects the button.
            const part = event.target.closest('.eds-part[data-part]') || buttonPart(event.target)
            const field = part && this.section.get('edsFieldMap')?.[Number(part.dataset.part)]
            propsRef.current.onSelectLayer?.(this.section.get('edsBlockId'), column || image?.dataset.edsPath || field?.path || null)
          }
        },
        dblclick(event) {
          if (!event.target.closest('[contenteditable]')) event.preventDefault()
          event.stopPropagation()
          // Double-clicking a picture (or an empty one) opens the image library for it; the editor checks the picture is editable.
          const image = !event.target.closest('[contenteditable], [data-eds-image-upload]') && (event.target.closest('img') || event.target.closest('[data-eds-image-empty]'))
          const current = propsRef.current
          if (!image || current.readOnly || !current.onImageOpen) return
          const blockId = this.section.get('edsBlockId'), address = itemAddress(event.target.closest(ITEM_SELECTOR))
          if (address?.index !== undefined) current.onImageOpen({ blockId, column: address.column, index: address.index })
          else if (image.matches?.('img.eds-image') && image.dataset.edsPath) current.onImageOpen({ blockId, path: image.dataset.edsPath })
        },
        keydown(event) {
          if (event.target.closest('[contenteditable], [data-eds-inline-toolbar]')) return
          if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); editor.select(this.section) }
        },
      },
      draw() {
        const restoreField = this.inlineController?.isEditing?.() ? this.inlineController?.activeField?.() : null
        this.inlineController?.destroy?.()
        this.el.removeAttribute('data-eds-text-editing')
        this.cleanupContent?.()
        this.renderPending = false
        this.el.innerHTML = this.section.get('previewHtml') || ''
        decorateEmptyStates(this.el)
        this.el.classList.add('eds-canvas-module')
        // Rows take dropped content; pre-built components keep their own layout.
        const shown = propsRef.current.blocks.find(block => block.id === this.section.get('edsBlockId'))
        if (shown) propsRef.current.liveStyles?.(this.el, this.section.get('edsRenderedBlock'), shown)
        const isRow = LAYOUT_KEY.test(shown?.component || '')
        this.el.toggleAttribute('data-eds-component', !isRow)
        this.el.setAttribute('data-eds-label', isRow ? 'Row' : `Component: ${shown?.name || 'Pre-built'}`)
        paintCommentPins(this.el, propsRef.current.commentMarks?.[this.section.get('edsBlockId')], () => propsRef.current.onOpenComments?.(this.section.get('edsBlockId')))
        const bindingRevision = this.bindingRevision = (this.bindingRevision || 0) + 1
        binding.pending++
        // A section is drawn before it is placed in the frame. Bind only once it is
        // there, or focus/selection and the text toolbar attach before it is in the document.
        queueMicrotask(() => {
          binding.pending--
          // Whether or not this view binds now, the words are synced once every redrawn section has had its turn.
          if (active) wordsSoon()
          if (!active || this.bindingRevision !== bindingRevision || !this.el.isConnected) return
          const cleanups = []
          this.cleanupContent = () => cleanups.forEach(cleanup => cleanup())
          const blockId = this.section.get('edsBlockId')
          this.inlineBlock = this.section.get('edsRenderedBlock')
          this.localStructure = this.section.get('edsLocalStructure')
          decorateHTMLBlocks(this.el, propsRef.current.getLayoutFields?.(this.inlineBlock || shown))
          const view = this
          this.inlineController = setupPreview(this.el.ownerDocument, this.section.get('edsFieldMap') || [], {
            ...propsRef.current.inlineOptions,
            root: this.el,
            readOnly: propsRef.current.readOnly,
            canEdit: part => !!propsRef.current.getInlineState?.(part, view.inlineBlock),
            onInput: (part, value) => propsRef.current.onInlineInput?.(part, value, view.inlineBlock),
            getTextStyle: part => propsRef.current.getInlineStyle?.(part, view.inlineBlock),
            getTokens: () => propsRef.current.tokens,
            onTextStyle: (part, patch) => propsRef.current.onInlineStyle?.(part, patch, view.inlineBlock, view.el),
            onPickPart: part => { if (part) propsRef.current.onInlineSelect?.(part) },
            onFocusField: part => { view.el.setAttribute('data-eds-text-editing', ''); if (propsRef.current.textEditRoom) measureRef.current(); editor.select(view.section); propsRef.current.onInlineSelect?.(part); queueMicrotask(() => selectionRef.current()) },
            onBlurField: () => { view.el.removeAttribute('data-eds-text-editing'); if (view.renderPending) view.render(); syncWordsRef.current(); selectionRef.current() },
            getViewport: () => {
              const frame = editor.frameElement(), viewport = viewportRect()
              const bounds = frame?.getBoundingClientRect(), scale = bounds && bounds.width / (frame.clientWidth || bounds.width || 1)
              return bounds && viewport ? { top: Math.max(0, (viewport.top - bounds.top) / scale), bottom: Math.min(frame.clientHeight, (viewport.bottom - bounds.top) / scale),
                left: Math.max(0, (viewport.left - bounds.left) / scale), right: Math.min(frame.clientWidth, (viewport.right - bounds.left) / scale) } : null
            },
            // Where the typed block's bar hangs (under its bottom right, frame px): a toolbar flipped under the text keeps clear of it.
            getBarSpace: span => {
              const block = span.closest(ITEM_SELECTOR) || span.closest('[data-eds-text-base]') || span
              const frame = editor.frameElement(), bounds = frame?.getBoundingClientRect()
              if (!bounds?.width) return null
              const scale = bounds.width / (frame.clientWidth || bounds.width || 1), rect = block.getBoundingClientRect()
              const { label, actions } = barRef.current
              const drawn = label?.isConnected ? label.offsetWidth + (actions?.isConnected ? actions.offsetWidth : 0) : 0
              const width = (drawn || selectionBarWidth('Text', !!span.closest(ITEM_SELECTOR))) / scale
              return { left: rect.right - width, right: rect.right, top: rect.bottom, bottom: rect.bottom + BAR_HEIGHT / scale }
            },
            onHistory: direction => (direction === 'redo' ? propsRef.current.onRedo : propsRef.current.onUndo)?.(),
            getMergeTags: () => propsRef.current.mergeTags || [],
            getBrandColors: () => propsRef.current.brandColors || [],
            getSpecialLinks: () => propsRef.current.specialLinks?.() || [],
          })
          if (restoreField) this.inlineController.focusField(restoreField.block, restoreField.path)
          // An empty picture's Upload button, and an image file dropped on it, go through the editor's own upload.
          for (const empty of this.el.querySelectorAll('[data-eds-image-empty]')) {
            const address = itemAddress(empty.closest(ITEM_SELECTOR))
            const button = empty.querySelector('[data-eds-image-upload]')
            if (!propsRef.current.onImageFile || propsRef.current.readOnly || address?.index === undefined) { button?.remove(); continue }
            const target = { blockId, column: address.column, index: address.index }
            const carriesFile = event => [...(event.dataTransfer?.types || [])].includes('Files')
            const over = event => { if (!carriesFile(event)) return; event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; empty.setAttribute('data-eds-drop-over', '') }
            const leave = event => { if (!empty.contains(event.relatedTarget)) empty.removeAttribute('data-eds-drop-over') }
            const drop = event => {
              if (!carriesFile(event)) return
              event.preventDefault(); event.stopPropagation()
              empty.removeAttribute('data-eds-drop-over')
              const file = [...event.dataTransfer.files].find(entry => IMAGE_TYPES.split(',').includes(entry.type))
              if (file) propsRef.current.onImageFile?.(target, file)
            }
            const choose = event => { event.preventDefault(); event.stopPropagation(); chooseImageFile(file => propsRef.current.onImageFile?.(target, file)) }
            button?.addEventListener('click', choose)
            empty.addEventListener('dragenter', over); empty.addEventListener('dragover', over); empty.addEventListener('dragleave', leave); empty.addEventListener('drop', drop)
          }
          for (const item of this.el.querySelectorAll(ITEM_SELECTOR)) {
            const address = itemAddress(item)
            if (!address) continue
            const { column, index } = address
            // Something that can't move still says so when it's reached for (Component Studio).
            const stays = propsRef.current.contentStays?.(blockId, column, index)
            if (!stays && !propsRef.current.getLayoutDragSource?.(blockId, column, index)) continue
            // The handle itself is drawn on the board (the overlays below) for the item under the pointer; here the item
            // becomes a host and its gesture is kept by address, so the handle finds it.
            const key = `${blockId}:${column}:${index}`
            item.setAttribute('data-eds-content-host', '')
            item.setAttribute('data-eds-content-key', key)
            const select = () => propsRef.current.onLayoutSelect?.(blockId, column, index)
            const label = `Move content ${index + 1} in ${column.includes('.content.') ? 'nested column' : column.replace('_', ' ')}`
            const title = stays || propsRef.current.contentHandleTitle || 'Drag within this row. Click for move controls.'
            if (stays) {
              contentGestures.current.set(key, { blockId, column, index, stays, label, title, select })
              cleanups.push(() => { if (contentGestures.current.get(key)?.select === select) contentGestures.current.delete(key) })
              continue
            }
            const gesture = canvasContentDrag({
              start: () => {
                const current = propsRef.current
                if (current.readOnly || !current.canModify || (!localModelCurrent(view.section) && (!current.layoutPreviewCurrent || current.rendering || current.renderError || layoutStateRef.current.error || layoutStateRef.current.waiting))) return null
                const source = current.getLayoutDragSource?.(blockId, column, index)
                if (source) contentDragging.current = true
                return source
              },
              // The handle is on the board, so its pointer is already in screen px.
              point: event => ({ x: event.clientX, y: event.clientY }),
              targetAt: (point, source) => {
                const targetAt = at => {
                  const target = layoutAtPoint(at)
                  if (!target || (target.blockId !== source.blockId && !propsRef.current.contentCrossesRows) || !propsRef.current.canDropLayout?.(source, target)) { clearLayoutHighlight(); return null }
                  return target
                }
                autoScroll.current.follow(point, targetAt)
                return targetAt(point)
              },
              commit: (source, target) => {
                const moved = propsRef.current.onLayoutOperation?.(blockId, { ...layoutMoveOperation(source, target), ...(target.blockId !== blockId ? { toBlock: target.blockId } : {}) })
                if (moved === true) propsRef.current.onLayoutMoved?.(this.el.ownerDocument, source, target)
              },
              acrossRows: () => !!propsRef.current.contentCrossesRows,
              missed: source => propsRef.current.onLayoutMissed?.(source),
              select, clear: () => { contentDragging.current = false; autoScroll.current.stop(); endLayoutHighlight(); contentHandleRef.current() },
            })
            contentGestures.current.set(key, { blockId, column, index, stays: null, label, title, select, gesture })
            // Escape works even when focus is still on a toolbar outside the iframe.
            document.addEventListener('keydown', gesture.key)
            this.el.ownerDocument.addEventListener('keydown', gesture.key)
            cleanups.push(() => { gesture.cancel(); document.removeEventListener('keydown', gesture.key); this.el.ownerDocument.removeEventListener('keydown', gesture.key); if (contentGestures.current.get(key)?.gesture === gesture) contentGestures.current.delete(key) })
          }
          // The item under the pointer may have been redrawn: place its handle again.
          contentHandleRef.current()
          // Whole-row dragging lives on the outer edge handle, outside the email.
        })
      },
    })

    const measureRemote = () => {
      const models = editor.sections(), selections = propsRef.current.remoteSelections || []
      const modelsById = byBlockId(models)
      paintRemoteEditing(models.map(model => ({ blockId: model.get('edsBlockId'), element: model.el })), selections)
      const frame = editor.frameElement(), bounds = frame?.getBoundingClientRect()
      // Your open text toolbar and its menus: teammates' outlines, tags and pointers stay off them.
      const keepOut = toolbarRects(frame)
      setToolbarKeepOut(keepOut)
      // Their name tags also step off your bar while you type (it sits over them, like the toolbar does).
      const tagKeepOut = typingBarRect.current ? [...keepOut, typingBarRect.current] : keepOut
      const next = remoteBoxes(selections, { frame: bounds, scale: bounds ? bounds.width / (frame.clientWidth || bounds.width || 1) : 1, viewport: viewportRect(), keepOut, tagKeepOut,
        rectFor: id => modelsById.get(id)?.el?.getBoundingClientRect() || null })
      setRemote(previous => JSON.stringify(previous) === JSON.stringify(next) ? previous : next)
      paintShowOn(models.map(model => ({ blockId: model.get('edsBlockId'), element: model.el })), propsRef.current.blocks)
      paintVersionOff(models.map(model => ({ blockId: model.get('edsBlockId'), element: model.el })), propsRef.current.versionOff)
      const tags = remoteBoxes([...showOnTags(propsRef.current.blocks), ...showWhenTags(propsRef.current.blocks)], { frame: bounds, scale: bounds ? bounds.width / (frame.clientWidth || bounds.width || 1) : 1, viewport: viewportRect(),
        rectFor: id => modelsById.get(id)?.el?.getBoundingClientRect() || null })
      setDeviceTags(previous => JSON.stringify(previous) === JSON.stringify(tags) ? previous : tags)
    }
    const measureSelection = () => {
      hoverRef.current(hoverId.current)
      for (const model of editor.sections()) model.view?.inlineController?.reposition?.()
      // Teammates see when this person is typing, so they leave that block alone.
      const typing = !!editor.frameElement()?.contentDocument?.querySelector?.('[data-eds-text-editing]')
      if (typing !== lastEditing.current) { lastEditing.current = typing; propsRef.current.onEditingChange?.(typing) }
      measureSelectionBox()
      measureRemote()
    }
    // Your selection's outline, label and actions. Also run when the text toolbar moves or opens a menu, so the bar keeps clear of it.
    const measureSelectionBox = () => {
      const current = propsRef.current
      const block = current.blocks.find(b => b.id === current.selected)
      const model = editor.sections().find(m => m.get('edsBlockId') === current.selected)
      const target = canvasSelection(model?.el, block, current.focusPath, model?.get('edsFieldMap'), block && current.getLayoutFields?.(block), block && current.partLabel && (path => current.partLabel(block.id, path)))
      const frame = editor.frameElement()
      typingBarRect.current = null
      if (!target || !frame) { setSelectionBox(null); return }
      const bounds = target.element.getBoundingClientRect(), frameBounds = frame.getBoundingClientRect()
      const scale = frameBounds.width / (frame.clientWidth || frameBounds.width || 1)
      const viewport = viewportRect()
      const top = frameBounds.top + bounds.top * scale, bottom = frameBounds.top + bounds.bottom * scale
      if (!bounds.width || !bounds.height || (viewport && (bottom < viewport.top || top > viewport.bottom))) { setSelectionBox(null); return }
      const { element, ...info } = target
      const editing = !!frame.contentDocument?.querySelector?.('[data-eds-text-editing]')
      const next = { ...info, editing, left: frameBounds.left + bounds.left * scale, top, width: bounds.width * scale, height: bounds.height * scale,
        handleLeft: rowHandleLeft(frameBounds.left + bounds.left * scale),
        handleTop: rowHandleTop(top, bottom), handleShown: rowHandleShown(rowHandleLeft(frameBounds.left + bounds.left * scale), rowHandleTop(top, bottom), viewport),
        toolsTop: Math.min(bottom, (viewport?.bottom || window.innerHeight) - 30), labelTop: Math.max(top - 20, viewport?.top || 0) }
      // Typing in a content block keeps its bar, moved only where it would cover the text toolbar, its menus, the words or the caret.
      if (editing && info.type !== 'row') {
        const actions = info.type === 'content' && !!current.getLayoutDragSource?.(current.selected, info.column, info.index)
        const drawn = barRef.current
        const width = drawn.label?.isConnected ? drawn.label.offsetWidth + (actions ? 64 : 0) : selectionBarWidth(info.label, actions)
        const place = placeSelectionBar({ box: next, width, keepOut: toolbarRects(frame), words: typedTextRects(frame),
          viewport: { top: viewport?.top ?? 0, bottom: viewport?.bottom ?? window.innerHeight } })
        Object.assign(next, { barWidth: width, toolsTop: place ? place.top : null, toolsPlace: place?.place || null })
        if (place) typingBarRect.current = { left: next.left + next.width - width, right: next.left + next.width, top: place.top, bottom: place.top + BAR_HEIGHT }
      }
      setSelectionBox(previous => JSON.stringify(previous) === JSON.stringify(next) ? previous : next)
    }
    const measureHover = id => {
      hoverId.current = id
      const model = editor.sections().find(m => m.get('edsBlockId') === id)
      const frame = editor.frameElement(), rect = model?.el?.getBoundingClientRect()
      const viewport = viewportRect()
      const element = model?.el
      if (hoveredElement && hoveredElement !== element) hoveredElement.removeAttribute('data-eds-row-hover')
      hoveredElement = element || null
      if (!rect || !frame || !viewport) { hoveredElement?.removeAttribute('data-eds-row-hover'); setHoverBox(null); return }
      const f = frame.getBoundingClientRect(), scale = f.width / (frame.clientWidth || f.width || 1)
      const top = f.top + rect.top * scale, bottom = f.top + rect.bottom * scale
      if (bottom <= viewport.top || top >= viewport.bottom) { hoveredElement?.removeAttribute('data-eds-row-hover'); setHoverBox(null); return }
      // The row being typed in keeps its handle but no outline or label over the words.
      if (hoveredElement.hasAttribute('data-eds-text-editing')) hoveredElement.removeAttribute('data-eds-row-hover')
      else hoveredElement.setAttribute('data-eds-row-hover', propsRef.current.selected === id && !propsRef.current.focusPath ? '' : 'label')
      frame.contentDocument?.documentElement?.style.setProperty('--eds-ui', String(Math.round(1000 / (scale || 1)) / 1000))
      const next = { blockId:id, left:f.left + rect.left * scale, top:Math.max(top, viewport.top), width:rect.width * scale, height:Math.min(bottom, viewport.bottom) - Math.max(top, viewport.top),
        handleLeft: rowHandleLeft(f.left + rect.left * scale),
        handleTop: rowHandleTop(top, bottom), handleShown: rowHandleShown(rowHandleLeft(f.left + rect.left * scale), rowHandleTop(top, bottom), viewport),
        labelTop: Math.max(top - 22, viewport.top) - Math.max(top, viewport.top) }
      setHoverBox(previous => JSON.stringify(previous) === JSON.stringify(next) ? previous : next)
    }
    // The content handle: beside the item under the pointer, else beside the selected content item, else none.
    const measureContentHandle = () => {
      const frame = editor.frameElement(), doc = frame?.contentDocument
      const hovered = contentHoverEl.current
      if (hovered && !hovered.el?.isConnected) hovered.el = doc?.querySelector?.(`[data-eds-content-key="${hovered.key}"]`) || null
      // Nothing under the pointer: the selected content item keeps its handle.
      const current = propsRef.current, block = current.blocks.find(b => b.id === current.selected)
      const model = block && editor.sections().find(m => m.get('edsBlockId') === current.selected)
      const picked = model && canvasSelection(model.el, block, current.focusPath, model.get('edsFieldMap'), current.getLayoutFields?.(block))
      const el = hovered?.el || (picked?.type === 'content' ? picked.element.closest?.('[data-eds-content-host]') : null)
      const entry = el && contentGestures.current.get(el.getAttribute('data-eds-content-key'))
      const viewport = viewportRect()
      if (!el || !entry || !frame || !viewport || propsRef.current.readOnly || !propsRef.current.canModify) { setContentHandle(null); return }
      const f = frame.getBoundingClientRect(), scale = f.width / (frame.clientWidth || f.width || 1), rect = el.getBoundingClientRect()
      const top = f.top + rect.top * scale, bottom = f.top + rect.bottom * scale, right = f.left + rect.right * scale
      if (!rect.width || !rect.height || bottom <= viewport.top || top >= viewport.bottom) { setContentHandle(null); return }
      const next = { key: el.getAttribute('data-eds-content-key'), blockId: entry.blockId, column: entry.column, index: entry.index, stays: entry.stays, label: entry.label, title: entry.title,
        left: contentHandleLeft(right, viewport), top: Math.max(viewport.top + 19, Math.min((Math.max(top, viewport.top) + Math.min(bottom, viewport.bottom)) / 2, viewport.bottom - 19)), viewportLeft: viewport.left, viewportTop: viewport.top }
      setContentHandle(previous => JSON.stringify(previous) === JSON.stringify(next) ? previous : next)
    }
    contentHandleRef.current = measureContentHandle
    hoverRef.current = measureHover
    selectionRef.current = () => { measureSelection(); measureContentHandle() }
    selectionBoxRef.current = measureSelectionBox
    const onCanvasScroll = () => {
      if (!dragging.current) {
        const frame = editor.frameElement()
        hoverRef.current(rowAtCanvasPoint(hoverPoint.current, frame?.getBoundingClientRect(), frame?.clientWidth,
          viewportRect(),
          editor.sections().map(model => ({ id: model.get('edsBlockId'), rect: model.el?.getBoundingClientRect() }))))
      }
      measureSelection()
      measureContentHandle()
    }
    const measure = () => {
      if (!active || dragging.current) return
      const element = editor.sectionsEl()
      if (!element) return
      // The standalone scroll view keeps room under the last row for its actions bar. On the board that bar
      // hangs below the email freely, and extra height would show the email's background as a band under the footer.
      const height = element.getBoundingClientRect().height
      const content = Math.max(propsRef.current.minFrameHeight ?? 200, propsRef.current.embedded ? Math.round(height) : Math.ceil(height) + 34)
      // Room for the text toolbar in a frame only as tall as its content; it reaches over what's below, not pushing it down.
      const room = propsRef.current.textEditRoom && element.ownerDocument?.querySelector?.('[data-eds-text-editing]') ? propsRef.current.textEditRoom : 0
      const next = content + room
      setHeight(value => value === next ? value : next)
      setFrameRoom(room)
      // Now, not at the next render: the toolbar is placed straight after this, while the pointer is still down.
      if (room && host.current) { host.current.style.height = `${next}px`; host.current.style.marginBottom = `-${room}px` }
      editor.setFrameHeight(next)
      measureSelection()
      measureContentHandle()
    }
    measureRef.current = measure
    const sync = () => {
      if (!active || !editor.frameDocument()?.body || dragging.current) return
      timeCanvas('documentSync', syncDocument)
    }
    // The last render, parsed and sanitized once, with its styles settled for the frame's appearance (light or dark:
    // shared/edsFrameColorScheme.mjs), not the viewer's computer. The same HTML for the same appearance is never parsed
    // again: a selection, a typed key or a second look at the same render all read this. Its sections are kept as their
    // class names and their HTML, the random classes each render gives them renamed (stableClasses.js) so a section
    // that didn't change reads the same.
    const render = { html: null, appearance: null, sections: [], gaps: new Map(), styleNodes: [], styles: '', bodyStyle: '' }
    const readRender = (html, appearance) => {
      if (render.html === html && render.appearance === appearance) return render
      const doc = safePreviewDocument(frameColorScheme(html || '<html><body></body></html>', appearance))
      countCanvas('parses')
      stableHouseClasses(doc)
      render.html = html
      render.appearance = appearance
      render.sections = [...doc.querySelectorAll('.eds-block')].map(el => ({ classList: [...el.classList], outerHTML: el.outerHTML }))
      render.gaps = gapTakes(doc)
      const nodes = [...doc.head.querySelectorAll('style, link[rel="stylesheet"]')].filter(node => node.tagName !== 'LINK' || /^https?:\/\//i.test(node.getAttribute('href') || ''))
      render.styles = nodes.map(node => node.outerHTML).join('\n')
      // Copies that belong to this page, so the parsed document itself can go.
      render.styleNodes = nodes.map(node => document.importNode(node, true))
      render.bodyStyle = doc.body.getAttribute('style') || ''
      return render
    }
    // What is installed in the frame now: styles go in again only when they changed.
    const installed = { styles: null, bodyStyle: null, doc: null, appearance: null }
    const syncDocument = () => {
      const current = propsRef.current
      try {
        const frameDoc = editor.frameDocument()
        let gapStyle = null
        const responsiveStyle = frameDoc?.querySelector?.('[data-eds-local-layout-css]')
        const responsiveCSS = localLayoutCSS(current.mobileBreakpoint)
        if (responsiveStyle && responsiveStyle.textContent !== responsiveCSS) responsiveStyle.textContent = responsiveCSS
        if (frameDoc?.head?.querySelector) {
          let areaStyle = frameDoc.head.querySelector('[data-eds-content-area]')
          if (!areaStyle) { areaStyle = frameDoc.createElement('style'); areaStyle.setAttribute('data-eds-content-area', ''); frameDoc.head.appendChild(areaStyle) }
          const areaCSS = contentAreaCSS(current.contentColor, current.tokens?.layout?.width)
          if (areaStyle.textContent !== areaCSS) areaStyle.textContent = areaCSS
          gapStyle = frameDoc.head.querySelector('[data-eds-section-gaps]')
          if (!gapStyle) { gapStyle = frameDoc.createElement('style'); gapStyle.setAttribute('data-eds-section-gaps', ''); frameDoc.head.appendChild(gapStyle) }
        }
        // The draft changes before React's debounced request effect runs. Its
        // signature, never the spinner flag, decides which pixels belong to it.
        const fresh = current.layoutPreviewCurrent === true
        // The email's own styles are copied into this frame: settled for the frame's appearance, not the viewer's computer.
        const appearance = current.dark ? 'dark' : 'light'
        const rendered = fresh && !current.renderError ? readRender(current.html, appearance) : null
        // The space between sections, in the colors the server's gaps show: this render's, else the last one read (by
        // section id, while the next render comes). Nothing is parsed for it.
        if (gapStyle) {
          const gapCSS = sectionGapCSS(current.blocks, current.tokens, rendered?.gaps || render.gaps)
          if (gapStyle.textContent !== gapCSS) gapStyle.textContent = gapCSS
        }
        // Prepared markup is scoped to the email's exact foundations and versions.
        for (const [id, entry] of projectionCache.current) if (entry.preparedContext && entry.preparedContext !== current.preparedContextKey) projectionCache.current.delete(id)
        const projection = projectionForDraft(current.blocks, {
          isCurrent: fresh, renderError: current.renderError,
          elements: rendered ? rendered.sections : [],
        }, projectionCache.current)
        if (fresh && projection.status === 'ready') for (const block of current.blocks) {
          const entry = projection.cache.get(block.id)
          entry.fieldMap = current.fieldMap || []
          entry.renderedBlock = block
        }
        const locals = new Map(current.blocks.map(block => [block.id, localFor(block)]))
        localProjections.current.forget(locals)
        for (const block of current.blocks) if (!projection.map.get(block.id) && !locals.get(block.id)) {
          const prepared = preparedModuleProjection(current.preparedProjection?.(block), block, safePreviewDocument)
          if (prepared) {
            projection.map.set(block.id, prepared.html)
            projection.cache.set(block.id, { ...prepared, preparedContext: current.preparedContextKey })
          }
        }
        projectionCache.current = projection.cache
        const definitions = sectionValues(current.blocks, current).map((model, index) => {
          const local = locals.get(model.edsBlockId)
          return { ...model, edsLocal: !!local, edsLocalStructure: local?.structure,
            edsFieldMap: local?.fieldMap || projection.cache.get(model.edsBlockId)?.fieldMap,
            edsRenderedBlock: local?.renderedBlock || projection.cache.get(model.edsBlockId)?.renderedBlock,
            previewHtml: local?.html || projection.map.get(model.edsBlockId) || pendingModule(current.blocks[index], projection.status === 'error') }
        })
        syncLock.current = true
        // Keep unaffected views alive: adding/reordering a row must not tear down
        // every text caret, toolbar and pointer listener in the email.
        // Each section's model is found by its id (one pass to index them), and told only what changed about it.
        const desiredIds = new Set(current.blocks.map(block => block.id))
        for (const model of [...editor.sections()]) if (!desiredIds.has(model.get('edsBlockId'))) model.remove()
        const models = byBlockId(editor.sections())
        definitions.forEach((definition, index) => {
          const model = models.get(definition.edsBlockId)
          if (!model) { editor.add(definition, index); return }
          // What the section was rendered from is read when its view next draws: kept current without an event.
          model.keep({ edsFieldMap: definition.edsFieldMap, edsRenderedBlock: definition.edsRenderedBlock })
          const changed = changedValues(model, definition)
          if (changed) model.set(changed)
          if (editor.sections()[index] !== model) model.moveTo(index)
        })
        const styles = [...new Set([...projection.cache.values()].flatMap(entry => entry.styles || []))].join('\n')
        if (styles !== preparedStyles.current || installed.doc !== frameDoc || installed.appearance !== appearance) {
          frameDoc.head.querySelectorAll('[data-eds-prepared-style]').forEach(el => el.remove())
          if (styles) for (const node of safePreviewDocument(frameColorScheme(`<html><head>${styles}</head><body></body></html>`, appearance)).head.querySelectorAll('style, link[rel="stylesheet"]')) {
            if (node.tagName === 'LINK' && !/^https?:\/\//i.test(node.getAttribute('href') || '')) continue
            const copy = frameDoc.importNode(node, true)
            copy.setAttribute('data-eds-prepared-style', '')
            frameDoc.head.appendChild(copy)
          }
          preparedStyles.current = styles
        }
        installed.appearance = appearance
        // The render's own styles: installed again only when they differ from what the frame has.
        if (rendered && projection.status === 'ready' && (installed.styles !== rendered.styles || installed.bodyStyle !== rendered.bodyStyle || installed.doc !== frameDoc)) {
          frameDoc.head.querySelectorAll('[data-eds-preview-style]').forEach(el => el.remove())
          for (const node of rendered.styleNodes) {
            const copy = frameDoc.importNode(node, true)
            copy.setAttribute('data-eds-preview-style', '')
            frameDoc.head.appendChild(copy)
          }
          frameDoc.body.style.cssText = rendered.bodyStyle
          frameDoc.body.style.margin = '0'
          countCanvas('styleInstalls')
          Object.assign(installed, { styles: rendered.styles, bodyStyle: rendered.bodyStyle })
        }
        installed.doc = frameDoc
        // A section drawn from an older render shows the styles changed since on what's there (a color picked).
        if (current.liveStyles) {
          const byId = new Map(current.blocks.map(block => [block.id, block]))
          for (const model of editor.sections()) {
            const element = model.view?.el, block = byId.get(model.get('edsBlockId'))
            if (element && block) current.liveStyles(element, model.get('edsRenderedBlock'), block)
          }
        }
        // A section redrawn just now binds its words in a moment, and asks for them then (once for all of them).
        if (!binding.pending) syncWords()
        selectModel()
        setError(projection.error); setWaiting(projection.status === 'pending')
        setUnpainted(projection.status === 'pending' && current.blocks.some(block => !locals.get(block.id) && !projection.map.get(block.id)))
        measure()
        clearTimeout(resizeTimer)
        resizeTimer = setTimeout(measure, 200)
      } catch (err) { setError(err.message || 'This email could not be shown in the editor.'); setWaiting(false) }
      finally { syncLock.current = false }
    }
    // The words: each section's typed-in values and what may be typed in, from the editor's draft. Nothing is parsed or rebuilt.
    const syncWords = () => {
      if (!active) return
      countCanvas('wordSyncs')
      const current = propsRef.current
      let textReady = current.blocks.length > 0
      const editableFields = []
      for (const model of editor.sections()) {
        const view = model.view
        view?.inlineController?.patch?.(part => current.getInlineState?.(part, view.inlineBlock)?.value)
        const bindings = view?.inlineController?.editableFields?.() || []
        editableFields.push(...bindings)
        if (!localModelCurrent(model) && !current.inlineProjectionMatches?.(view?.inlineBlock, bindings)) textReady = false
      }
      setInlineReady(textReady)
      current.onInlineFields?.(editableFields)
    }
    const wordsSoon = () => {
      if (binding.queued) return
      binding.queued = true
      queueMicrotask(() => {
        binding.queued = false
        if (!active || dragging.current) return
        syncWords()
        measure()
      })
    }
    // The canvas's selection, without telling the editor what it already knows.
    const selectModel = () => {
      const selected = propsRef.current.selected
      const model = selected == null ? null : editor.sections().find(item => item.get('edsBlockId') === selected)
      const locked = syncLock.current
      syncLock.current = true
      try { editor.select(model || null) } finally { syncLock.current = locked }
    }
    // A selection or focus change on its own: the selected section, its outline, name tab and toolbar. No document work.
    const syncSelection = () => {
      if (!active || !editor.frameDocument()?.body || dragging.current) return
      countCanvas('selectionSyncs')
      selectModel()
      measureSelection()
      measureContentHandle()
    }
    syncSelectionRef.current = syncSelection
    syncWordsRef.current = () => { if (active && editor.frameDocument()?.body && !dragging.current) { syncWords(); measureSelection() } }
    syncRef.current = sync

    editor.on('sectionselect', model => {
      if (!syncLock.current) propsRef.current.onSelect?.(model.get('edsBlockId'))
    })
    editor.on('sectionschange', () => {
      if (!syncLock.current && !dragging.current) queueMicrotask(() => { if (active) sync() })
    })
    // The engine has no clipboard, deletion or undo of its own: those go through the editor (its keys are handled below).
    editor.on('frameready', ({ el, window: frameWindow }) => {
      if (!active) return
      const frameDoc = el?.contentDocument || frameWindow?.document
      if (!frameDoc) return
      // The page was written anew: whatever was installed in it is gone, even where the document is the same object.
      Object.assign(installed, { styles: null, bodyStyle: null, doc: null, appearance: null })
      const localStyles = frameDoc.createElement('style')
      localStyles.setAttribute('data-eds-local-layout-css', '')
      localStyles.textContent = localLayoutCSS(propsRef.current.mobileBreakpoint)
      frameDoc.head.appendChild(localStyles)
      if (propsRef.current.frameCss) {
        const frameCss = frameDoc.createElement('style')
        frameCss.textContent = propsRef.current.frameCss
        frameDoc.head.appendChild(frameCss)
      }
      // Click and hold on the selected section (not while typing in it), then move: the section moves as with its handle.
      // The press becomes a drag only after it has been held still; a quicker press or move is a click or a word selection.
      const boardPoint = event => {
        const frame = editor.frameElement(), bounds = frame?.getBoundingClientRect()
        const scale = bounds ? bounds.width / (frame.clientWidth || bounds.width || 1) : 1
        return bounds ? { clientX: bounds.left + event.clientX * scale, clientY: bounds.top + event.clientY * scale } : null
      }
      frameDoc.addEventListener('pointerdown', event => {
        const current = propsRef.current, hold = holdDragRef.current
        // A layout row's own item (a column's text, picture or button) moves with its own handle; anything else in the
        // selected section, a component's headline or picture included, carries the whole section.
        if (!hold || event.button !== 0 || event.isPrimary === false || layoutPathInfo(current.focusPath) || !current.canModify || current.readOnly) return
        const id = event.target.closest?.('[data-eds-module-id]')?.getAttribute('data-eds-module-id')
        if (!id || id !== current.selected || event.target.closest?.('[data-eds-inline-toolbar]')) return
        const typing = frameDoc.activeElement?.isContentEditable && frameDoc.activeElement.contains(event.target)
        const point = !typing && boardPoint(event)
        // On words a press that moves selects them, and a finger that moves pans: those wait for the hold. Anywhere else
        // in the section, moving the mouse is the drag.
        const waits = event.pointerType === 'touch' || !!event.target.closest?.('.eds-part, [contenteditable], [data-eds-text-base]')
        if (point) hold.down(id, { ...point, target: event.target }, event.pointerId, { waits })
      }, true)
      frameDoc.addEventListener('pointermove', event => {
        const point = holdDragRef.current && boardPoint(event)
        if (point && holdDragRef.current.move(point, event.pointerId)) { event.preventDefault(); event.stopPropagation() }
      }, true)
      frameDoc.addEventListener('pointerup', event => {
        const point = holdDragRef.current && boardPoint(event)
        if (point && holdDragRef.current.up(point, event.pointerId)) { event.preventDefault(); event.stopPropagation(); clickAfterDrag.current = Date.now() }
      }, true)
      frameDoc.addEventListener('pointercancel', () => holdDragRef.current?.cancel(), true)
      // The click that ends a drag is the drag's: it doesn't place the caret or select anything.
      frameDoc.addEventListener('click', event => { if (Date.now() - clickAfterDrag.current < 500) { event.preventDefault(); event.stopPropagation() } }, true)
      frameDoc.addEventListener('pointermove', event => {
        if (dragging.current || event.target.closest?.('[data-eds-inline-toolbar]')) return
        const frame = editor.frameElement(), bounds = frame?.getBoundingClientRect()
        const scale = bounds && bounds.width / (frame.clientWidth || bounds.width || 1)
        hoverPoint.current = bounds ? { x:bounds.left + event.clientX * scale, y:bounds.top + event.clientY * scale } : null
        measureHover(event.target.closest?.('[data-eds-module-id]')?.getAttribute('data-eds-module-id') || null)
        if (contentDragging.current) return
        // The item under the pointer gets the handle. On the way to a handle that sits over a neighbouring item
        // (a second column's), the pointer crosses that item: within the handle's own lane the hover holds.
        const shown = contentHandleShown.current, point = hoverPoint.current
        const inLane = shown && point && point.x >= shown.left - 8 && point.x <= shown.left + 42 && Math.abs(point.y - shown.top) <= 24
        const item = inLane ? contentHoverEl.current?.el : event.target.closest?.('[data-eds-content-host]')
        if ((item || null) !== (contentHoverEl.current?.el || null)) { contentHoverEl.current = item ? { el: item, key: item.getAttribute('data-eds-content-key') } : null; measureContentHandle() }
      })
      // Leaving the email for its handle on the board keeps the handle; leaving for anything else lets it go.
      frameDoc.documentElement?.addEventListener?.('mouseleave', () => {
        setTimeout(() => { if (!active || overContentHandle.current || overRowHandle.current || contentDragging.current || !contentHoverEl.current) return; contentHoverEl.current = null; measureContentHandle() }, 250)
      })
      frameDoc.addEventListener('scroll', onCanvasScroll, true)
      // Embedded in the campaign canvas, scrolling over the email pans or zooms the canvas.
      frameDoc.addEventListener('wheel', event => {
        const forward = propsRef.current.onFrameWheel
        if (!forward) return
        event.preventDefault()
        const frame = editor.frameElement(), bounds = frame?.getBoundingClientRect()
        const scale = bounds ? bounds.width / (frame.clientWidth || bounds.width || 1) : 1
        forward({ deltaX: event.deltaX, deltaY: event.deltaY, ctrlKey: event.ctrlKey, metaKey: event.metaKey, shiftKey: event.shiftKey,
          clientX: (bounds?.left || 0) + event.clientX * scale, clientY: (bounds?.top || 0) + event.clientY * scale })
      }, { passive: false })
      frameDoc.addEventListener('keydown', event => {
        rowDragRef.current?.key(event)
        if (event.key === 'Escape' && holdDragRef.current?.active()) { event.preventDefault(); event.stopPropagation(); holdDragRef.current.cancel() }
      }, true)
      // On the board, zoom keys pressed inside the email reach the board (the canvas passes keys up
      // to the page), so stop the browser zooming as well.
      frameDoc.addEventListener('keydown', event => {
        if (propsRef.current.onFrameWheel && (event.ctrlKey || event.metaKey) && ['=', '+', '-'].includes(event.key)) event.preventDefault()
      }, true)
      frameDoc.addEventListener('click', event => { if (event.target.closest('a')) event.preventDefault() }, true)
      frameDoc.addEventListener('keydown', event => {
        if (event.target?.closest?.('[contenteditable], [data-eds-inline-toolbar]')) return
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
          event.preventDefault(); event.stopPropagation()
          if (!propsRef.current.readOnly) (event.shiftKey ? propsRef.current.onRedo : propsRef.current.onUndo)?.()
        } else if (['Delete', 'Backspace'].includes(event.key)) {
          event.preventDefault(); event.stopPropagation()
          // Keyboard deletion must never remove a whole row while a nested
          // content item or column is selected. Use its scoped canvas action.
          if (event.target.closest?.('[data-eds-content-handle]') || propsRef.current.focusPath) return
          dispatchModuleAction('remove', propsRef.current.selected, propsRef.current)
        }
      }, true)
      queueMicrotask(() => { if (active) sync() })
      resizeObserver?.disconnect()
      resizeObserver = new ResizeObserver(measure)
      if (editor.sectionsEl()) resizeObserver.observe(editor.sectionsEl())
      // The text toolbar opens, moves and opens menus inside the frame; teammates' presence and your selection's bar make room each time.
      toolbarObserver?.disconnect()
      toolbarObserver = new MutationObserver(records => {
        if (toolbarFrame || !records.some(record => record.target.closest?.('[data-eds-inline-toolbar]'))) return
        toolbarFrame = requestAnimationFrame(() => { toolbarFrame = 0; if (active) { measureSelectionBox(); measureRemote() } })
      })
      if (frameDoc.body) toolbarObserver.observe(frameDoc.body, { subtree: true, attributes: true, attributeFilter: ['hidden', 'style', 'class', 'data-compact'] })
    })
    const scrollArea = host.current?.closest('.eds-canvas-scroll')
    scrollArea?.addEventListener('scroll', onCanvasScroll, { passive: true })
    window.addEventListener('resize', measureSelection)
    editor.mount()
    return () => {
      scrollArea?.removeEventListener('scroll', onCanvasScroll)
      window.removeEventListener('resize', measureSelection)
      selectionRef.current = () => {}
      selectionBoxRef.current = () => {}
      hoveredElement?.removeAttribute('data-eds-row-hover')
      hoverPoint.current = null
      hoverRef.current = () => {}
      rowDragRef.current?.cancel()
      holdDragRef.current?.cancel()
      active = false
      clearTimeout(resizeTimer)
      resizeObserver?.disconnect()
      toolbarObserver?.disconnect()
      cancelAnimationFrame(toolbarFrame)
      setToolbarKeepOut([])
      editorRef.current = null
      syncRef.current = () => {}
      syncWordsRef.current = () => {}
      syncSelectionRef.current = () => {}
      measureRef.current = () => {}
      contentHandleRef.current = () => {}
      contentGestures.current.clear()
      editor.sections().forEach(model => { model.view?.inlineController?.destroy?.(); model.view?.cleanupContent?.() })
      editor.destroy()
    }
  }, [])

  // After each render of the editor around it, the canvas redoes only what that render changed (canvasSync.js syncPlan):
  // the document when the document or its render changed, the selection alone when only that changed (before the
  // next paint, so the outline arrives with the click), and otherwise just the words.
  // props is the same object when only the canvas's own state changed (a measured outline, a hover): nothing to redo then.
  const lastInputs = useRef(null)
  const planned = useRef(null)
  useLayoutEffect(() => {
    const inputs = syncInputs(props)
    const plan = syncPlan(lastInputs.current, inputs)
    lastInputs.current = inputs
    if (plan === 'selection') syncSelectionRef.current()
    else if (planned.current !== 'document') planned.current = plan
  }, [props])
  useEffect(() => {
    const plan = planned.current
    planned.current = null
    if (plan === 'document') syncRef.current()
    else if (plan === 'words') syncWordsRef.current()
  }, [props])
  // The board's images blocked preview (canvas/imagesBlocked.js): drawn over this frame, never into the modules,
  // so editing works as usual and nothing reaches the document. The frame can be replaced; follow it.
  useEffect(() => {
    if (!props.imagesBlocked) return
    let frameDocument = null, stop = null
    const isDecorative = img => decorativeLookup(propsRef.current.blocks, propsRef.current.fieldMap)(img)
    const attach = () => {
      const next = editorRef.current?.frameDocument?.()
      if (!next?.body || next === frameDocument) return
      stop?.()
      frameDocument = next
      stop = blockImages(next, { isDecorative })
    }
    attach()
    const timer = setInterval(attach, 1000)
    return () => { clearInterval(timer); stop?.() }
  }, [props.imagesBlocked])
  // AI images (canvas/aiImageLayer.js): the pictures a draft is getting, drawn over their placeholders, never into the
  // email. Repainted as the email moves under them; the frame can be replaced, so it's found each time.
  const aiImagesRef = useRef(null)
  aiImagesRef.current = props.aiImages || null
  const aiImagesOn = !!props.aiImages
  useEffect(() => {
    if (!aiImagesOn) return undefined
    const paint = () => { const doc = editorRef.current?.frameDocument?.(); const state = aiImagesRef.current; if (doc?.body && state) paintAiImages(doc, state.slots, state) }
    paint()
    const timer = setInterval(paint, 500)
    return () => { clearInterval(timer); clearAiImages(editorRef.current?.frameDocument?.()) }
  }, [aiImagesOn])
  useEffect(() => { const doc = editorRef.current?.frameDocument?.(); if (doc?.body && props.aiImages) paintAiImages(doc, props.aiImages.slots, props.aiImages) }, [props.aiImages])
  useEffect(() => { measureRef.current() }, [width])
  useEffect(() => { selectionRef.current() }, [(props.versionOff || []).join(',')])
  useEffect(() => { selectionRef.current() }, [JSON.stringify(props.remoteSelections || [])])
  // Panning or zooming the campaign canvas moves the frame without scrolling anything.
  useEffect(() => {
    const id = requestAnimationFrame(() => selectionRef.current())
    return () => cancelAnimationFrame(id)
  }, [props.viewVersion])
  useEffect(() => {
    for (const model of editorRef.current?.sections() || []) {
      const el = model.el
      if (el) paintCommentPins(el, props.commentMarks?.[model.get('edsBlockId')], () => propsRef.current.onOpenComments?.(model.get('edsBlockId')))
    }
  }, [props.commentMarks, html])
  useEffect(() => {
    const ref = props.layerRevealRef
    if (ref) ref.current = (id, path) => {
      const model = editorRef.current?.sections().find(model => model.get('edsBlockId') === id)
      const block = propsRef.current.blocks.find(b => b.id === id)
      const target = canvasSelection(model?.el, block, path, model?.get('edsFieldMap'), block && propsRef.current.getLayoutFields?.(block))
      const area = host.current?.closest('.eds-canvas-scroll'), frame = editorRef.current?.frameElement()
      if (target && area && frame) {
        const r = target.element.getBoundingClientRect(), f = frame.getBoundingClientRect(), a = viewportRect() || area.getBoundingClientRect()
        const scale = f.width / (frame.clientWidth || f.width || 1)
        const y = f.top + r.top * scale, bottom = y + r.height * scale
        if (y < a.top + 35 || bottom > a.bottom - 45) {
          if (propsRef.current.onReveal) propsRef.current.onReveal(y - a.top - 55)
          else area.scrollBy({ top: y - a.top - 55, behavior: 'smooth' })
        }
      }
    }
    return () => { if (ref) ref.current = null }
  }, [props.layerRevealRef])
  useEffect(() => {
    const ref = props.inlineFocusRef
    if (ref) ref.current = (block, path) => {
      const model = editorRef.current?.sections().find(model => model.get('edsBlockId') === block)
      return model?.view?.inlineController?.focusField(block, path) || false
    }
    return () => { if (ref) ref.current = null }
  }, [props.inlineFocusRef])
  useEffect(() => {
    const ref = props.layoutDropRef
    // Content dragged from the library or the inspector: hover with current(point), clear() when it ends.
    if (ref) { ref.current = point => { autoScroll.current.follow(point, layoutAtPoint); return layoutAtPoint(point) }; ref.clear = () => { autoScroll.current.stop(); endLayoutHighlight() } }
    return () => { autoScroll.current.stop(); endLayoutHighlight(); if (ref) { ref.current = null; ref.clear = null } }
  }, [props.layoutDropRef])
  // The insertion bar sits at the exact boundary the drop will use, in viewport
  // coordinates — the same measurement indexAtPoint makes, converted to a line.
  const markerFor = index => {
    if (index === null) return null
    const editor = editorRef.current
    if (!propsRef.current.blocks.length) {
      const rect = host.current?.closest('.eds-canvas-stage')?.getBoundingClientRect()
      return rect ? { top: rect.top + 6, left: rect.left, width: rect.width } : null
    }
    const frame = editor?.frameElement()
    if (!frame) return null
    const frameRect = frame.getBoundingClientRect()
    const scale = frameRect.height / (frame.clientHeight || frameRect.height || 1)
    const rects = editor.sections().map(model => model.el?.getBoundingClientRect())
    if (!rects.length || rects.some(rect => !rect)) return null
    const boundary = index < rects.length ? rects[index].top : rects.at(-1).top + rects.at(-1).height
    return { top: frameRect.top + boundary * scale - 1, left: frameRect.left, width: frameRect.width }
  }
  const componentDrag = useRef(false)
  useEffect(() => {
    // Asked once, on drop: the board stops moving then, not a frame later when dragPoint clears.
    if (dropRef) dropRef.current = point => { if (componentDrag.current) { componentDrag.current = false; autoScroll.current.stop() } return indexAtPoint(point) }
    // A row being carried owns the drop line; re-renders while the board moves must not clear it.
    if (dragPoint || !dragging.current) {
      const index = indexAtPoint(dragPoint)
      setDropIndex(index)
      setDropMarker(markerFor(index))
    }
    // A component dragged from the library: the drop line follows the board as it moves.
    if (dragPoint) {
      componentDrag.current = true
      autoScroll.current.follow(dragPoint, point => { const next = indexAtPoint(point); setDropIndex(next); setDropMarker(markerFor(next)) })
    } else if (componentDrag.current) { componentDrag.current = false; autoScroll.current.stop() }
    return () => { if (dropRef) dropRef.current = null }
  }, [dragPoint, canModify, readOnly, blocks, dropRef])
  useEffect(() => {
    // The palette clears dragPoint on a handled drop; dragend covers drags the
    // drop targets never saw, so no marker survives a finished drag.
    if (dropIndex === null) return
    const clear = () => { setDropIndex(null); setDropMarker(null) }
    window.addEventListener('dragend', clear)
    window.addEventListener('drop', clear)
    return () => { window.removeEventListener('dragend', clear); window.removeEventListener('drop', clear) }
  }, [dropIndex === null])

  const current = blocks.find(block => block.id === selected)
  const index = blocks.findIndex(block => block.id === selected)
  const displayError = renderError || error
  const editable = canModify && !readOnly
  // Duplicate or Delete pressed while typing: the text is left first (its words are already in the draft, so leaving it
  // commits them and closes the text toolbar), then the action runs on the block as it is now, as an undo step of its own.
  const afterTyping = run => {
    const typing = editorRef.current?.frameDocument?.()?.activeElement?.closest?.('[contenteditable]')
    if (!typing) { run(); return }
    typing.blur()
    setTimeout(run, 0) // after the text editor has handled the blur (previewEditing.js finishBlur)
  }
  const action = name => { const id = selected; afterTyping(() => dispatchModuleAction(name, id, propsRef.current)) }
  const prebuilt = !!current && !LAYOUT_KEY.test(current.component || '')
  const selectedSource = selectionBox?.type === 'content' && selectionBox.blockId === selected && props.getLayoutDragSource?.(selected, selectionBox.column, selectionBox.index)
  const contentAction = type => {
    const { blockId, column, index, itemId } = selectionBox
    afterTyping(() => {
      // Read now, not from the last render: the words just typed changed the item.
      const now = propsRef.current, source = now.getLayoutDragSource?.(blockId, column, index)
      if (!source || source.item.id !== itemId || now.selected !== blockId) return
      now.onLayoutOperation?.(blockId, { type, column: source.column, index: source.index, expectedFields: source.fields, expectedItem: source.item })
    })
  }
  // While typing in a content block its bar stays (placed by selectionBar.js); with nowhere clear to go it waits.
  const typingBar = !!selectionBox?.editing && selectionBox.type !== 'row'
  const showTools = !!selectionBox && !movingRow && (typingBar ? selectionBox.toolsTop != null : !selectionBox.editing)
  // Pressing the bar keeps the caret where it is until the action leaves the text itself.
  const keepCaret = event => { if (typingBar) event.preventDefault() }
  // The bar was placed by an estimate of its width (selectionBar.js) the first time it is drawn for this text: place it again by its real width.
  useLayoutEffect(() => {
    if (!typingBar || selectionBox.toolsTop == null || !barRef.current.label?.isConnected) return
    const drawn = barRef.current.label.offsetWidth + (selectedSource ? 64 : 0)
    if (Math.abs(drawn - selectionBox.barWidth) > 1) selectionBoxRef.current()
  })
  const rowAtMargin = event => {
    if (event.target !== event.currentTarget) return null
    const editor = editorRef.current, frame = editor?.frameElement()
    if (!frame) return
    const bounds = frame.getBoundingClientRect()
    const y = (event.clientY - bounds.top) / (bounds.width / (frame.clientWidth || bounds.width || 1))
    const model = editor.sections().find(m => { const r = m.el?.getBoundingClientRect(); return r && y >= r.top && y <= r.bottom })
    return model?.get('edsBlockId') || null
  }
  const pickRowAtMargin = event => { const id = rowAtMargin(event); if (id) props.onSelectLayer?.(id, null) }
  rowDragHandlers.current = {
    start: id => {
      const current = propsRef.current
      if (!current.canModify || current.readOnly || !current.blocks.some(b => b.id === id)) return null
      const stays = current.rowStays?.(id)
      if (stays) { current.onContentStays?.(stays); return null }
      // The press on the handle is cancelled, so typing has to end here for the row to move cleanly.
      editorRef.current?.frameDocument?.()?.activeElement?.closest?.('[contenteditable]')?.blur()
      return { id, ids: cloneIds(current.blocks) }
    },
    targetAt: (event, source) => {
      dragging.current = true; setMovingRow(true)
      setCarried(previous => ({ blockId: source?.id ?? previous?.blockId, x: event.clientX, y: event.clientY }))
      const frame = editorRef.current?.frameElement()?.getBoundingClientRect()
      // The edge handle sits beside the frame; keep that gutter a valid drag lane.
      const point = frame && event.clientX >= frame.left - 42 && event.clientX <= frame.right + 42
        ? { x: Math.max(frame.left, Math.min(frame.right, event.clientX)), y: event.clientY } : null
      const boundary = indexAtPoint(point)
      setDropIndex(boundary); setDropMarker(markerFor(boundary))
      autoScroll.current.follow({ x: event.clientX, y: event.clientY }, at => rowDragHandlers.current.targetAt({ clientX: at.x, clientY: at.y }))
      return boundary
    },
    commit: (source, boundary) => {
      const current = propsRef.current
      const move = current.canModify && !current.readOnly && rowMoveAtBoundary(cloneIds(current.blocks), source, boundary)
      if (move) { current.onMove?.(move.id, move.to); current.onSelectLayer?.(move.id, null) }
    },
    select: id => propsRef.current.onSelectLayer?.(id, null),
    clear: () => { autoScroll.current.stop(); dragging.current = false; setMovingRow(false); setCarried(null); setDropIndex(null); setDropMarker(null); queueMicrotask(() => syncRef.current()) },
  }
  if (!rowDragRef.current) rowDragRef.current = canvasRowDrag(Object.fromEntries(['start','targetAt','commit','select','clear'].map(key => [key, (...args) => rowDragHandlers.current[key](...args)])))
  // The held press, carried by the same handlers. While it is carried, the email's words can't be selected and the pointer
  // shows it is holding; both go back when it's dropped or Escape ends it.
  const holdStyle = on => {
    const doc = editorRef.current?.frameDocument?.()
    if (!doc?.body) return
    if (on) doc.getSelection?.()?.removeAllRanges?.()
    for (const name of ['userSelect', 'webkitUserSelect']) doc.body.style[name] = on ? 'none' : ''
    doc.body.style.cursor = on ? 'grabbing' : ''
  }
  if (!holdDragRef.current) holdDragRef.current = canvasHoldDrag({
    start: id => rowDragHandlers.current.start(id),
    targetAt: (point, source) => rowDragHandlers.current.targetAt(point, source),
    commit: (source, boundary) => rowDragHandlers.current.commit(source, boundary),
    clear: () => { holdStyle(false); rowDragHandlers.current.clear() },
    onActive: press => { holdStyle(true); try { press.point.target?.setPointerCapture?.(press.pointerId) } catch { /* the press already ended */ } },
  })
  useEffect(() => {
    const key = event => {
      rowDragRef.current?.key(event)
      if (event.key === 'Escape' && holdDragRef.current?.active()) { event.preventDefault(); event.stopPropagation(); holdDragRef.current.cancel() }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [])
  const visibleRow = hoverBox || (selectionBox?.type === 'row' && !selectionBox.editing ? selectionBox : null)
  let handleRow = movingRow && carried?.blockId ? { blockId: carried.blockId, handleLeft: carried.x - 17, handleTop: carried.y } : visibleRow
  let contentBox = contentHandle && editable && !movingRow ? contentHandle : null
  // The selection's bar hangs from its bottom right (an item's label, Duplicate and Delete; a row's actions), where the
  // handle of a short item would be: the handle steps clear of it (canvasHandles.js).
  if (contentBox && showTools && selectionBox.toolsTop != null) {
    const { label, actions } = barRef.current
    const width = selectionBox.type === 'row' ? (actions?.isConnected ? actions.offsetWidth : 160)
      : selectionBox.barWidth ?? (label?.isConnected ? label.offsetWidth : selectionBarWidth(selectionBox.label, false)) + (selectedSource ? 64 : 0)
    const right = selectionBox.left + selectionBox.width
    contentBox = { ...contentBox, top: contentHandleTop(contentBox, { left: right - width, right, top: selectionBox.toolsTop, height: BAR_HEIGHT }, contentBox.viewportTop) }
  }
  // The content handle (30px, on its item's right edge) and the row's (38px, left of the row) never overlap: where they
  // would, the row's steps one lane further out, and if the board's edge leaves no lane, it steps above (or below) the
  // content handle, which stays on its own item.
  if (contentBox && handleRow && Math.abs(contentBox.left + 15 - (handleRow.handleLeft + 19)) < 36 && Math.abs(contentBox.top - handleRow.handleTop) < 36) {
    const out = handleRow.handleLeft - 44
    if (out >= contentBox.viewportLeft + 4) handleRow = { ...handleRow, handleLeft: out }
    else handleRow = { ...handleRow, handleTop: contentBox.top - 38 - 19 >= contentBox.viewportTop ? contentBox.top - 38 : contentBox.top + 38 }
  }
  contentHandleShown.current = contentBox
  // The handle's pointer goes to its item's gesture (canvasContentDrag); a blocked item says why instead.
  const contentAct = (name, event) => {
    const entry = contentGestures.current.get(contentBox?.key)
    if (!entry) return
    if (entry.stays) { if (name === 'down') { event.preventDefault(); event.stopPropagation(); entry.select(); propsRef.current.onContentStays?.(entry.stays) } return }
    entry.gesture[name]?.(event)
  }
  const overlays = <>
    {/* Show when sits top right, clear of the block's name label (top left); below a device tag if there is one. */}
    {deviceTags.filter(box => box.tag && box.when).map(box => <div key={box.id} className="eds-when-tag" style={{ left:box.left + box.width - 8, top:Math.max(box.top, box.tagTop - 22) + 8 + (deviceTags.some(other => other.tag && !other.when && other.blockId === box.blockId) ? 26 : 0) }} title={box.name} aria-hidden="true">
      <Braces size={11} /><span>{box.name}</span></div>)}
    {deviceTags.filter(box => box.tag && !box.when).map(box => <div key={box.id} className={`eds-device-tag is-${box.showOn}`} style={{ left:box.left + box.width - 8, top:Math.max(box.top, box.tagTop - 22) + 8 }} aria-hidden="true">
      {box.showOn === 'phone' ? <Smartphone size={11} /> : <MonitorOff size={11} />}{box.name}</div>)}
    {remote.map(box => <div key={box.id} className={`eds-remote-box${box.editing ? ' is-editing' : ''}`} style={{ left:box.left, top:box.top, width:box.width, height:box.height, clipPath:box.clip, '--remote-color': box.color }} aria-hidden="true" />)}
    {remote.filter(box => box.tag).map(box => <div key={`${box.id}:tag`} className={`eds-remote-tag${box.tagInside ? ' is-inside' : ''}`} style={{ left:box.left + box.width, top:box.tagTop, '--remote-color': box.color }} role="status">{box.name}{box.editing ? ' is editing' : ''}</div>)}
    {handleRow && handleRow.handleShown !== false && editable && !props.noRowHandle?.(handleRow.blockId) && <button type="button" className={`eds-row-move-handle${movingRow ? ' is-dragging' : ''}${blocks.find(block => block.id === handleRow.blockId) && !LAYOUT_KEY.test(blocks.find(block => block.id === handleRow.blockId).component || '') ? ' is-component' : ''}`} data-eds-row-handle="" data-row-id={handleRow.blockId}
      aria-label="Drag row to reorder" title="Drag row to reorder" style={{ left:handleRow.handleLeft, top:handleRow.handleTop - 17 }}
      onPointerEnter={() => { overRowHandle.current = true }}
      onPointerLeave={() => { overRowHandle.current = false; setTimeout(() => { if (overContentHandle.current || overRowHandle.current || contentDragging.current || !contentHoverEl.current) return; contentHoverEl.current = null; contentHandleRef.current() }, 250) }}
      onPointerDown={rowDragRef.current.down} onPointerMove={rowDragRef.current.move} onPointerUp={rowDragRef.current.up}
      onPointerCancel={rowDragRef.current.cancel} onLostPointerCapture={rowDragRef.current.cancel} onClick={rowDragRef.current.click}>
      <Move size={19}/>
    </button>}
    {contentBox && <button type="button" className={`eds-content-move-handle${contentBox.stays ? ' is-stays' : ''}${contentDragging.current ? ' is-dragging' : ''}`} data-eds-content-handle="" data-content-key={contentBox.key}
      aria-label={contentBox.label} title={contentBox.title} style={{ left:contentBox.left, top:contentBox.top - CONTENT_HANDLE / 2 }}
      onPointerEnter={() => { overContentHandle.current = true }}
      onPointerLeave={() => { overContentHandle.current = false; if (!contentDragging.current && contentHoverEl.current) { contentHoverEl.current = null; contentHandleRef.current() } }}
      onPointerDown={event => contentAct('down', event)} onPointerMove={event => contentAct('move', event)} onPointerUp={event => contentAct('up', event)}
      onPointerCancel={event => contentAct('cancel', event)} onLostPointerCapture={event => contentAct('cancel', event)} onClick={event => contentAct('click', event)} onKeyDown={event => contentAct('key', event)}>
      {CONTENT_HANDLE_ICON}
    </button>}
    {selectionBox && !selectionBox.editing && <div className={`eds-selection-box is-${selectionBox.type}${prebuilt ? ' is-component' : ''}`} style={{ left:selectionBox.left, top:selectionBox.top, width:selectionBox.width, height:selectionBox.height }} aria-hidden="true" />}
    {/* A row's label (top left) is hidden while typing: the text toolbar sits there. A content block's breadcrumb and actions stay under it. */}
    {showTools && <div ref={el => { barRef.current.label = el }} onMouseDown={keepCaret} className={`eds-selection-label${selectionBox.type === 'row' ? '' : ' is-content'}${prebuilt ? ' is-component' : ''}${selectionBox.toolsPlace === 'above' ? ' is-above' : ''}`} style={selectionBox.type === 'row' ? { left:selectionBox.left, top:selectionBox.top } : { left:selectionBox.left + selectionBox.width - (selectedSource ? 64 : 0), top:selectionBox.toolsTop }}>
      {selectionBox.type !== 'row' && <button type="button" onPointerDown={event => event.preventDefault()} onClick={() => {
        // Leaving the text first, or its focus would keep typing in the row the chip just selected.
        editorRef.current?.frameDocument?.()?.activeElement?.closest?.('[contenteditable]')?.blur()
        props.onSelectLayer?.(selected, null)
      }} title="Select the row (Esc)">Row</button>}
      {selectionBox.type === 'row' && prebuilt && <ComponentIcon size={12} />}
      <span role="status">{selectionBox.type !== 'row' && '› '}{selectionBox.type === 'row' ? (prebuilt ? `Component: ${current?.name || 'Pre-built'}` : 'Row') : selectionBox.label}</span>
    </div>}
    {showTools && (selectionBox.type === 'row' || selectedSource) && <div ref={el => { barRef.current.actions = el }} onMouseDown={keepCaret} className={`eds-selection-actions${prebuilt ? ' is-component' : ''}${selectionBox.toolsPlace === 'above' ? ' is-above' : ''}`} role="toolbar" aria-label={`Selected ${selectionBox.type === 'row' ? 'row' : 'content'} actions`} style={{ left:selectionBox.left + selectionBox.width, top:selectionBox.toolsTop }}>
      {selectionBox.type === 'row' && <>
        <SectionImageButton sectionId={selected} picture={props.sectionPicture} />
        {props.onSaveComponent && <button type="button" title="Save as component" aria-label="Save selected row as a component" onClick={() => props.onSaveComponent(selected)}><Bookmark size={14}/></button>}
        <button type="button" title="Move row up" aria-label="Move selected row up" disabled={!editable || index === 0} onClick={() => action('up')}><ArrowUp size={14}/></button>
        <button type="button" title="Move row down" aria-label="Move selected row down" disabled={!editable || index === blocks.length - 1} onClick={() => action('down')}><ArrowDown size={14}/></button>
      </>}
      <button type="button" title="Duplicate" aria-label={`Duplicate selected ${selectionBox.type === 'row' ? 'row' : 'content'}`} disabled={!editable || (selectionBox.type === 'row' && !canDuplicate?.(selected))} onClick={() => selectionBox.type === 'row' ? action('duplicate') : contentAction('duplicate')}><Copy size={14}/></button>
      <button type="button" title="Delete" aria-label={`Delete selected ${selectionBox.type === 'row' ? 'row' : 'content'}`} disabled={!editable} onClick={() => selectionBox.type === 'row' ? action('remove') : contentAction('remove')}><Trash2 size={14}/></button>
    </div>}
    {dropIndex !== null && dropMarker && <div key={dropIndex} className="eds-canvas-drop-line" aria-hidden="true" style={{ top: dropMarker.top, left: dropMarker.left, width: dropMarker.width }}><i /><i /><span><ArrowDownToLine size={12} strokeWidth={2.6} />Drop here</span></div>}
  </>
  return <div className={`eds-canvas-scroll${props.embedded ? ' is-embedded' : ''}`} style={{ background: pageColor }} data-editor-engine="email-love" onClick={pickRowAtMargin}
    onPointerMove={event => { if (event.target === event.currentTarget && !dragging.current) { hoverPoint.current = { x:event.clientX, y:event.clientY }; hoverRef.current(rowAtMargin(event)) } }}
    onPointerLeave={event => { if (!dragging.current && !event.relatedTarget?.closest?.('[data-eds-row-handle], [data-eds-content-handle]')) { hoverPoint.current = null; hoverRef.current(null) } }}>
    {props.overlayRoot ? createPortal(overlays, props.overlayRoot) : overlays}
    {props.metadata}
    {banner}
    {props.showActions !== false && (current || rendering || (waiting && !displayError)) && <div className="eds-canvas-module-actions" role="toolbar" aria-label="Selected module actions">
      <span className="eds-canvas-selected-name">{current?.name || 'Select a module'}{current?.locked && <Lock size={13} aria-label="Some fields are locked" />}</span>
      {current && <>
        <SectionImageButton sectionId={selected} picture={props.sectionPicture} />
        {props.onSaveComponent && <button type="button" onClick={() => props.onSaveComponent(selected)} aria-label="Save as component" title="Save as component"><Bookmark size={15} /></button>}
        <button type="button" disabled={!editable || index === 0} onClick={() => action('up')} aria-label="Move up" title="Move up"><ArrowUp size={15} /></button>
        <button type="button" disabled={!editable || index === blocks.length - 1} onClick={() => action('down')} aria-label="Move down" title="Move down"><ArrowDown size={15} /></button>
        <button type="button" disabled={!editable || !canDuplicate?.(selected)} onClick={() => action('duplicate')} aria-label="Duplicate" title="Duplicate"><Copy size={15} /></button>
        <button type="button" disabled={!editable} onClick={() => action('remove')} aria-label="Remove" title="Remove"><Trash2 size={15} /></button>
      </>}
      {!displayError && !inlineReady && (rendering || waiting) && <span className="eds-canvas-render-status" role="status"><Loader2 className="animate-spin" size={14} /> Updating preview…</span>}
    </div>}
    {displayError && <p className="eds-canvas-error" role="alert">Preview unavailable. Your draft is still editable below. {props.onRetry && <button type="button" className="ui-button ui-button-ghost" disabled={rendering} onClick={props.onRetry}>{rendering ? 'Retrying…' : 'Retry preview'}</button>}</p>}
    {dropIndex !== null && <div className="sr-only" role="status">Drop to insert {dropIndex === blocks.length ? 'at the end of the email' : `before ${blocks[dropIndex]?.name || 'the next section'}`}</div>}
    {!displayError && !inlineReady && waiting && unpainted && <p className="eds-canvas-pending" role="status">Updating preview. You can keep adding components and editing their fields.</p>}
    <div className={`eds-canvas-stage${fullWidth ? ' is-full' : ''}`} style={{ width: frameWidth, maxWidth: '100%', '--eds-frame-bg': frameColor }}>
    {!blocks.length && <div className="eds-canvas-empty">{empty || 'Drag a component here to begin, or click one in the Components panel.'}</div>}
    <div className="eds-canvas-host" ref={host} style={{ width: frameWidth, maxWidth: '100%', height, ...(props.minFrameHeight !== undefined ? { minHeight: props.minFrameHeight } : {}), ...(props.textEditRoom ? { marginBottom: -frameRoom } : {}) }} />
    </div>
  </div>
}
