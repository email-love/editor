import { useRef } from 'react'

// Pointer capture keeps dragging across the sandboxed preview iframe reliable.
// Click/keyboard insertion remains available without precision dragging.
export function useBlockDrag({ onStart, onHover, onDrop, onEnd }) {
  const drag = useRef(null), suppressClick = useRef(false)
  return payload => ({
    draggable: false,
    onPointerDown(event) {
      if (event.button !== 0 || event.currentTarget.disabled || drag.current) return
      suppressClick.current = false
      drag.current = { payload, x: event.clientX, y: event.clientY, pointerId: event.pointerId, active: false }
      event.currentTarget.setPointerCapture(event.pointerId)
    },
    onPointerMove(event) {
      const d = drag.current
      if (!d || d.pointerId !== event.pointerId) return
      if (!d.active && Math.hypot(event.clientX - d.x, event.clientY - d.y) > 5) { d.active = true; suppressClick.current = true; onStart?.(d.payload) }
      if (d.active) { event.preventDefault(); onHover?.({ x:event.clientX, y:event.clientY }) }
    },
    onPointerUp(event) {
      const d = drag.current; if (!d || d.pointerId !== event.pointerId) return; drag.current = null
      if (d?.active) { event.preventDefault(); onDrop?.({ x:event.clientX, y:event.clientY }); onEnd?.() }
    },
    onPointerCancel() { drag.current = null; suppressClick.current = false; onEnd?.() },
    onLostPointerCapture() { if (drag.current) { drag.current = null; suppressClick.current = false; onEnd?.() } },
    onClickCapture(event) { if (suppressClick.current) { event.preventDefault(); event.stopPropagation(); suppressClick.current = false } },
  })
}
