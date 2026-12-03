/** The canvas (emailCanvas.js) is a projection and interaction engine, never the stored email format. */
export function sectionValues(blocks, { canModify = false, readOnly = true, canDuplicate } = {}) {
  const ids = blocks.map(block => block.id)
  if (ids.some(id => typeof id !== 'string' || !id) || new Set(ids).size !== ids.length) {
    throw new Error('Email modules need unique, stable IDs before opening this editor.')
  }
  return blocks.map(block => ({
    edsBlockId: block.id,
    name: block.name || block.component || 'Email module',
    attributes: { 'data-eds-module-id': block.id, role: 'button', tabindex: '0', 'aria-label': `Select ${block.name || block.component || 'email module'}` },
    movable: !!canModify && !readOnly,
    // Duplication is canonical and produces a fresh ID through the existing handler.
    edsCanDuplicate: !!canModify && !readOnly && !!canDuplicate?.(block.id),
  }))
}

/** Accept only the exact permutation caused by moving one existing module. */
export function moveFromProjection(before, after, movedId) {
  if (before.length !== after.length || new Set(before).size !== before.length || new Set(after).size !== after.length || after.some(id => !before.includes(id))) {
    throw new Error('The editor attempted to change module identity. The saved email was not changed.')
  }
  const from = before.indexOf(movedId)
  const to = after.indexOf(movedId)
  if (from < 0) throw new Error('The moved module is not in this email.')
  if (before.every((id, index) => id === after[index])) return null
  const expected = [...before]
  expected.splice(to, 0, ...expected.splice(from, 1))
  if (expected.some((id, index) => id !== after[index])) throw new Error('The editor attempted more than one move at once. Please try again.')
  return { id: movedId, to }
}

export function dispatchModuleAction(action, id, props) {
  const { blocks = [], canModify, readOnly, canDuplicate, onMove, onDuplicate, onRemove } = props
  if (!canModify || readOnly) return false
  const index = blocks.findIndex(block => block.id === id)
  if (index < 0) return false
  if (action === 'duplicate' && canDuplicate?.(id)) { onDuplicate?.(id); return true }
  if (action === 'remove') { onRemove?.(id); return true }
  if (action === 'up' && index > 0) { onMove?.(id, index - 1); return true }
  if (action === 'down' && index < blocks.length - 1) { onMove?.(id, index + 1); return true }
  return false
}

/**
 * Geometry is in the parent viewport, including the iframe's actual displayed scale. Within
 * `reach` px below the email's end (or above its start) the drop goes at the end (or start):
 * where a drag held at the board's edge leaves the pointer once the email's end scrolls into view.
 */
export function insertionIndexAtPoint(point, frameRect, moduleRects, reach = 0) {
  if (!point || !frameRect || point.x < frameRect.left || point.x > frameRect.right) return null
  if (point.y < frameRect.top) return reach > 0 && point.y >= frameRect.top - reach ? 0 : null
  if (point.y > frameRect.bottom) return reach > 0 && point.y <= frameRect.bottom + reach ? moduleRects.length : null
  return moduleRects.reduce((index, rect) => index + (point.y > rect.top + rect.height / 2 ? 1 : 0), 0)
}

export function blockAnnotationClass(id) {
  return `eds-block-${String(id).replace(/[^\w-]/g, '')}`
}

/** Match the server's annotated roots without ever parsing them into editable HTML models. */
export function renderedModuleMap(blocks, elements) {
  const names = blocks.map(block => blockAnnotationClass(block.id))
  const wanted = new Set(names)
  if (wanted.size !== names.length) throw new Error('Module annotations are ambiguous. Use the standard editor for this email.')
  // One pass over the rendered roots: each root's classes are read once, then every section finds its root by name
  // (a root for each section, searched for each section, was the number of sections squared).
  const roots = new Map()
  for (const element of elements) for (const name of element.classList) if (wanted.has(name)) roots.set(name, roots.has(name) ? null : element)
  return new Map(blocks.map((block, index) => {
    const root = roots.get(names[index])
    // No root, or more than one, carries this section's annotation.
    if (!root) throw new Error(`The rendered preview could not identify “${block.name || block.id}”. Use the standard editor or wait for the preview to finish.`)
    return [block.id, root.outerHTML]
  }))
}
