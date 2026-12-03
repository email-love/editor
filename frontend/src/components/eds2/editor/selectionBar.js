// The selected content's bar (Row › Text, Duplicate, Delete) hangs under the block's bottom right. It stays while the
// block's words are typed in. The text toolbar and its menus live inside the email's frame, under everything drawn over
// it, so the bar makes room for them (as teammates' presence does, remoteSelections.js) and never sits on the words or
// the caret either. It moves only where its usual place would cover one of those.
import { overlaps } from './remoteSelections.js'

export const BAR_HEIGHT = 31

/**
 * Where the bar goes while typing, in screen px. null: nowhere is clear (a menu fills the room), so it waits.
 * box: the selected block { left, top, width, height }; width: the bar's width (it ends at the block's right edge)
 * keepOut: the text toolbar and any menu open from it (toolbarRects); words: the typed text's line boxes and the caret
 * viewport: the visible area { top, bottom }
 * place: 'under' (its usual place), 'above' (the block's top right), 'clear' (under the toolbar it would cover), 'pinned' (the view's foot)
 */
export function placeSelectionBar({ box, width, height = BAR_HEIGHT, keepOut = [], words = [], viewport, gap = 4 }) {
  if (!box) return null
  const right = box.left + box.width
  const view = viewport || { top: -Infinity, bottom: Infinity }
  const at = top => ({ left: right - width, right, top, bottom: top + height })
  const hits = top => keepOut.filter(rect => overlaps(at(top), rect, gap))
  const onWords = top => words.some(rect => overlaps(at(top), rect, 1))
  const fits = top => top >= view.top && top + height <= view.bottom && !hits(top).length && !onWords(top)
  const under = box.top + box.height
  if (fits(under)) return { top: under, place: 'under' }
  const above = box.top - height
  if (fits(above)) return { top: above, place: 'above' }
  // The toolbar (or a menu) is where it would hang: just below whatever it would cover, still at the block's right edge.
  let top = under
  for (let step = 0; step <= keepOut.length; step++) {
    const covered = hits(top)
    if (!covered.length) break
    top = Math.max(...covered.map(rect => rect.bottom)) + gap
  }
  if (top !== under && fits(top)) return { top, place: 'clear' }
  // A block running past the view's foot: the bar keeps to the foot, over the block's padding but never its words.
  const pinned = view.bottom - height
  if (Number.isFinite(pinned) && fits(pinned)) return { top: pinned, place: 'pinned' }
  return null
}

/** Screen rects of the words being typed (each line), and the caret, in the frame `frameEl`. */
export function typedTextRects(frameEl) {
  const doc = frameEl?.contentDocument, bounds = frameEl?.getBoundingClientRect?.()
  const field = doc?.activeElement?.closest?.('[contenteditable]')
  if (!field || !bounds || !doc.createRange) return []
  const scale = bounds.width / (frameEl.clientWidth || bounds.width || 1)
  const screen = rect => ({ left: bounds.left + rect.left * scale, top: bounds.top + rect.top * scale, right: bounds.left + rect.right * scale, bottom: bounds.top + rect.bottom * scale })
  const words = doc.createRange()
  words.selectNodeContents(field)
  const rects = [...words.getClientRects()].filter(rect => rect.width > 0 && rect.height > 0)
  // An empty field has no line boxes: the field itself is where the caret is.
  if (!rects.length) rects.push(field.getBoundingClientRect())
  const selection = doc.getSelection?.()
  if (selection?.rangeCount && field.contains(selection.focusNode)) {
    for (const rect of selection.getRangeAt(0).getClientRects()) if (rect.height > 0) rects.push({ left: rect.left - 1, top: rect.top, right: rect.right + 1, bottom: rect.bottom })
  }
  return rects.map(screen)
}

let measureContext
/** The bar's width before it is drawn: the breadcrumb ("Row › Text") plus the two 32px action buttons when shown. */
export function selectionBarWidth(label, actions) {
  try {
    measureContext ||= typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null
  } catch { measureContext = null }
  const words = `Row › ${label}`
  let width = words.length * 7
  if (measureContext) { measureContext.font = '600 12px Inter, system-ui, sans-serif'; width = measureContext.measureText(words).width }
  return Math.min(380, Math.ceil(width) + 26) + (actions ? 64 : 0)
}
