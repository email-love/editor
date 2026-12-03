/** Pointer gesture for a canvas item. No preview DOM is ever persisted. */
export function canvasContentDrag({ start, targetAt, commit, select, clear, point, acrossRows = () => false, missed = null }) {
  let gesture = null, suppressClick = false
  const cancel = () => { gesture = null; clear() }
  return {
    down(event) {
      if (event.button !== 0 || gesture) return
      const source = start()
      if (!source) return
      event.preventDefault(); event.stopPropagation()
      suppressClick = false
      gesture = { source, pointerId: event.pointerId, x: event.clientX, y: event.clientY, active: false }
      event.currentTarget.setPointerCapture(event.pointerId)
    },
    move(event) {
      if (!gesture || gesture.pointerId !== event.pointerId) return
      if (Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > 5) gesture.active = true
      if (gesture.active) { event.preventDefault(); targetAt(point(event), gesture.source) }
    },
    up(event) {
      const saved = gesture
      if (!saved || saved.pointerId !== event.pointerId) return
      event.preventDefault(); event.stopPropagation()
      const target = saved.active ? targetAt(point(event), saved.source) : null
      suppressClick = true
      cancel()
      if (target && (target.blockId === saved.source.blockId || acrossRows())) commit(saved.source, target)
      else if (!saved.active) select()
      else missed?.(saved.source)
    },
    click(event) {
      event.preventDefault(); event.stopPropagation()
      if (suppressClick) { suppressClick = false; return }
      select()
    },
    key(event) {
      if (gesture && event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); suppressClick = true; cancel() }
    },
    cancel,
  }
}

export function layoutMoveOperation(source, target) {
  return { type: 'move', fromColumn: source.column, fromIndex: source.index,
    toColumn: target.column, toIndex: target.index - (!(target.blockId && target.blockId !== source.blockId) && source.column === target.column && source.index < target.index ? 1 : 0),
    expectedItem: source.item, expectedFields: source.fields }
}
