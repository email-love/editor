/** Move a whole row through the same canonical history as inspector moves. */
export function rowMoveAtBoundary(ids, source, boundary) {
  if (!source || !Array.isArray(source.ids) || ids.length !== source.ids.length ||
      ids.some((id, i) => id !== source.ids[i]) || new Set(ids).size !== ids.length ||
      !Number.isInteger(boundary) || boundary < 0 || boundary > ids.length) return null
  const from = ids.indexOf(source.id)
  if (from < 0) return null
  const to = boundary > from ? boundary - 1 : boundary
  return to === from ? null : { id: source.id, to }
}

export function canvasRowDrag({ start, targetAt, commit, select, clear }) {
  let gesture = null, suppressClick = false
  const cancel = () => { gesture = null; clear() }
  return {
    down(event) {
      if (event.button !== 0 || gesture) return
      const source = start(event.currentTarget.dataset.rowId)
      if (!source) return
      event.preventDefault(); event.stopPropagation()
      suppressClick = false
      gesture = { source, pointerId: event.pointerId, x: event.clientX, y: event.clientY, active: false }
      event.currentTarget.setPointerCapture(event.pointerId)
    },
    move(event) {
      if (!gesture || gesture.pointerId !== event.pointerId) return
      if (Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > 5) gesture.active = true
      if (gesture.active) { event.preventDefault(); targetAt(event, gesture.source) }
    },
    up(event) {
      const saved = gesture
      if (!saved || saved.pointerId !== event.pointerId) return
      event.preventDefault(); event.stopPropagation()
      const boundary = saved.active ? targetAt(event, saved.source) : null
      suppressClick = true
      cancel()
      if (saved.active && boundary !== null) commit(saved.source, boundary)
      else if (!saved.active) select(saved.source.id)
    },
    click(event) {
      event.preventDefault(); event.stopPropagation()
      if (suppressClick) { suppressClick = false; return }
      select(event.currentTarget.dataset.rowId)
    },
    key(event) {
      if (gesture && event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); suppressClick = true; cancel() }
    },
    cancel,
  }
}
