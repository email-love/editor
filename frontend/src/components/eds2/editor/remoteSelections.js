// Teammates' selections on the email being edited: an outline per person, in screen
// coordinates, measured the same way as this person's own selection box.

// While a teammate types in a block, it can't be clicked here (they keep their cursor).
export const REMOTE_EDITING_STYLE = ' [data-eds-remote-editing] { pointer-events:none !important; } '

/**
 * selections: [{ id, blockId, name, color, editing }]
 * rectFor(blockId): the block's rect inside the frame document, or null
 * frame: the frame's screen rect; scale: screen px per frame px; viewport: the visible area
 * keepOut: screen rects of your open text toolbar and its menus (toolbarRects), which presence
 * must never cover; tagKeepOut: where name tags must not go (keepOut, plus your bar while you type);
 * tagWidth(text): a name tag's width on screen
 */
export function remoteBoxes(selections, { rectFor, frame, scale = 1, viewport, keepOut = [], tagKeepOut = keepOut, tagWidth = remoteTagWidth }) {
  if (!frame) return []
  const boxes = []
  for (const selection of selections || []) {
    const rect = rectFor(selection.blockId)
    if (!rect?.width || !rect?.height) continue
    const top = frame.top + rect.top * scale, bottom = frame.top + rect.bottom * scale
    if (viewport && (bottom < viewport.top || top > viewport.bottom)) continue
    const box = { ...selection, left: frame.left + rect.left * scale, top, width: rect.width * scale, height: rect.height * scale,
      // The name tag stays in view while the block is partly scrolled away.
      tagTop: Math.max(top, (viewport?.top ?? top) + 22),
      // Zoomed far out, a name tag would cover the email; the outline alone shows the spot.
      tag: rect.width * scale >= 200 && rect.height * scale >= 24 }
    // The outline runs under the toolbar: a gap where they cross.
    const clip = clipAround(box, keepOut)
    if (clip) box.clip = clip
    if (box.tag && tagKeepOut.length) {
      const place = placeRemoteTag(box, tagKeepOut, tagWidth(remoteTagText(selection)), { viewport })
      if (!place) box.tag = false
      else if (place.inside) Object.assign(box, { tagTop: place.top, tagInside: true })
    }
    boxes.push(box)
  }
  return boxes
}

// Your text toolbar, and the menus it opens, live inside the email's frame. Everything drawn for
// teammates sits over that frame in the page, where no z-index can lift the toolbar above it.
// So presence makes room instead: outlines leave a gap where they cross the toolbar, name tags
// move out of its way (or hide while it is open), and pointers over it hide.

/** Screen rects of the open text toolbar and any menu open from it, in the email frame `frameEl`. */
export function toolbarRects(frameEl) {
  const doc = frameEl?.contentDocument, bounds = frameEl?.getBoundingClientRect?.()
  if (!doc?.querySelectorAll || !bounds) return []
  const scale = bounds.width / (frameEl.clientWidth || bounds.width || 1)
  const rects = []
  for (const element of doc.querySelectorAll('[data-eds-inline-toolbar], [data-eds-inline-toolbar] .eds-inline-popover')) {
    // Closed bars and menus are display:none, so they measure empty.
    const rect = element.getBoundingClientRect()
    if (!rect.width || !rect.height) continue
    rects.push({ left: bounds.left + rect.left * scale, top: bounds.top + rect.top * scale, right: bounds.left + rect.right * scale, bottom: bounds.top + rect.bottom * scale })
  }
  return rects
}

export const overlaps = (a, b, gap = 0) => a.left < b.right + gap && a.right > b.left - gap && a.top < b.bottom + gap && a.bottom > b.top - gap
// The parts of rect `a` outside rect `b`: up to four rects (above, below, left, right).
function without(a, b) {
  if (!overlaps(a, b)) return [a]
  const top = Math.max(a.top, b.top), bottom = Math.min(a.bottom, b.bottom)
  return [
    { left: a.left, top: a.top, right: a.right, bottom: b.top },
    { left: a.left, top: b.bottom, right: a.right, bottom: a.bottom },
    { left: a.left, top, right: b.left, bottom },
    { left: b.right, top, right: a.right, bottom },
  ].filter(rect => rect.right > rect.left && rect.bottom > rect.top)
}

/** A clip-path that cuts the toolbar (plus a small gap) out of a box drawn at { left, top, width, height }; undefined when they don't meet. */
export function clipAround(box, keepOut = [], gap = 4) {
  // The outline's white edge sits just outside the box, so the clip reaches a little past it.
  const edge = 3, outer = { left: box.left - edge, top: box.top - edge, right: box.left + box.width + edge, bottom: box.top + box.height + edge }
  let holes = []
  for (const rect of keepOut) {
    if (!overlaps(rect, outer, gap)) continue
    const hole = { left: Math.max(outer.left, rect.left - gap), top: Math.max(outer.top, rect.top - gap), right: Math.min(outer.right, rect.right + gap), bottom: Math.min(outer.bottom, rect.bottom + gap) }
    // Holes never overlap (the even-odd rule would fill an overlap back in): a new one adds only what is not cut yet.
    let pieces = [hole]
    for (const cut of holes) pieces = pieces.flatMap(piece => without(piece, cut))
    holes = holes.concat(pieces)
  }
  if (!holes.length) return undefined
  const point = (x, y) => `${Math.round((x - box.left) * 10) / 10}px ${Math.round((y - box.top) * 10) / 10}px`
  const ring = r => [point(r.left, r.top), point(r.right, r.top), point(r.right, r.bottom), point(r.left, r.bottom), point(r.left, r.top)]
  const start = point(outer.left, outer.top)
  // Back to the start after each hole, so the joining lines enclose nothing.
  return `polygon(evenodd, ${[...ring(outer), ...holes.flatMap(hole => [...ring(hole), start])].join(', ')})`
}

export const remoteTagText = selection => `${selection.name}${selection.editing ? ' is editing' : ''}`
let measureContext
/** A name tag's width on screen: its words in the tag's type, plus padding, up to its max width. */
export function remoteTagWidth(text) {
  try {
    measureContext ||= typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null
  } catch { measureContext = null }
  let width = String(text).length * 6.4
  if (measureContext) { measureContext.font = '600 11px Arial, sans-serif'; width = measureContext.measureText(String(text)).width }
  return Math.min(220, Math.ceil(width) + 16)
}

/**
 * Where a teammate's name tag goes so it never covers your toolbar: its usual place above the
 * outline's top right; else just inside, below the outline's top edge; else below the toolbar,
 * still inside the outline. null when there is no room: hidden while the toolbar is open.
 */
export function placeRemoteTag(box, keepOut = [], width = 80, { height = 20, gap = 4, viewport } = {}) {
  const right = box.left + box.width
  const at = top => ({ left: right - width, right, top, bottom: top + height })
  const clashes = rect => keepOut.filter(other => overlaps(rect, other, 2))
  if (!clashes(at(box.tagTop - height)).length) return { top: box.tagTop, inside: false }
  const floor = Math.min(box.top + box.height, viewport?.bottom ?? Infinity)
  let top = Math.max(box.top, viewport?.top ?? box.top)
  for (let step = 0; step <= keepOut.length; step++) {
    if (top + height > floor) return null
    const hit = clashes(at(top))
    if (!hit.length) return { top, inside: true }
    top = Math.max(...hit.map(rect => rect.bottom)) + gap
  }
  return null
}

// Teammates' pointers are drawn on the canvas, apart from the email's own overlays: the email's
// canvas shares where its toolbar is so the pointer layer can stay off it.
let keepOutNow = []
const keepOutListeners = new Set()
export function setToolbarKeepOut(rects) {
  const next = rects || []
  if (JSON.stringify(next) === JSON.stringify(keepOutNow)) return
  keepOutNow = next
  for (const listener of keepOutListeners) listener(keepOutNow)
}
export function subscribeToolbarKeepOut(listener) {
  keepOutListeners.add(listener)
  listener(keepOutNow)
  return () => keepOutListeners.delete(listener)
}

/** Mark the blocks a teammate is typing in, and clear the rest. */
export function paintRemoteEditing(entries, selections) {
  const editing = new Set((selections || []).filter(selection => selection.editing).map(selection => selection.blockId))
  for (const { blockId, element } of entries) {
    if (!element) continue
    if (editing.has(blockId)) element.setAttribute('data-eds-remote-editing', '')
    else element.removeAttribute('data-eds-remote-editing')
  }
}

// Rows shown on one device only. The desktop canvas still shows a phone-only row, faded, so it
// can be selected and edited; the Mobile frame shows the real result.
export const SHOW_ON_STYLE = ' [data-eds-show-on="phone"] > * { opacity:.4; } '
const SHOW_ON_TAGS = { phone: 'Phone only', desktop: 'Hidden on phones' }
export function showOnTags(blocks) {
  return (blocks || []).filter(block => SHOW_ON_TAGS[block.fields?.layout_style?.showOn])
    .map(block => ({ id: `show:${block.id}`, blockId: block.id, name: SHOW_ON_TAGS[block.fields.layout_style.showOn], showOn: block.fields.layout_style.showOn }))
}
// While one version of a condition is being looked at, the others leave the canvas.
export const VERSION_OFF_STYLE = ' [data-eds-version-off] { display:none !important; } '
export function paintVersionOff(entries, off) {
  const hidden = new Set(off || [])
  for (const { blockId, element } of entries) {
    if (!element) continue
    if (hidden.has(blockId)) element.setAttribute('data-eds-version-off', '')
    else element.removeAttribute('data-eds-version-off')
  }
}
// Sections that only some people get (Show when): the saved condition's name, or the opening
// code, on the row's top right.
export function showWhenTags(blocks) {
  return (blocks || []).filter(block => block.showWhen?.start || block.showWhen?.saved)
    .map(block => ({ id: `when:${block.id}`, blockId: block.id, name: block.showWhen.label || block.showWhen.start, when: true }))
}
export function paintShowOn(entries, blocks) {
  const showOn = new Map((blocks || []).map(block => [block.id, block.fields?.layout_style?.showOn]))
  for (const { blockId, element } of entries) {
    if (!element) continue
    if (showOn.get(blockId)) element.setAttribute('data-eds-show-on', showOn.get(blockId))
    else element.removeAttribute('data-eds-show-on')
  }
}
