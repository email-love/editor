import { layoutColumnItems, layoutPathInfo } from './layoutContent.js'
import { CONTENT_LABELS } from '../../../../../shared/edsContent.mjs'

/** The link a button's words sit in: it is the button on the email. null for words in a sentence. */
export function buttonLink(part) {
  const link = part?.closest?.('a')
  return link && link.querySelectorAll('.eds-part[data-part]').length === 1 ? link : null
}

/** A click on a button around its words (its padding): the button's text part, else null. Words themselves are typed in. */
export function buttonPart(target) {
  if (!target?.closest || target.closest('[contenteditable]')) return null
  const link = target.closest('a')
  const parts = link ? link.querySelectorAll('.eds-part[data-part]') : []
  return parts.length === 1 ? parts[0] : null
}

/**
 * Resolve a visible selection from the canonical row/path, never the canvas’s own order.
 * labelFor(path): the element's name for a field path ("Button" for its text), when the editor knows it.
 */
export function canvasSelection(root, block, path, fieldMap = [], fields = block?.fields, labelFor = null) {
  if (!root || !block) return null
  const base = { blockId: block.id, type: 'row', label: /^ueds_layout_/.test(block.component) ? 'Row' : (block.name || 'Component'), element: root }
  const address = layoutPathInfo(path)
  if (address) {
    const { column, index } = address, columnNumber = column.slice(-1)
    if (index !== undefined) {
      const item = layoutColumnItems(fields, column)?.[index]
      const itemPath = `${column}[${index}]`
      const element = [...(root.querySelectorAll?.('[data-eds-item-path]') || [])].find(el => el.dataset.edsItemPath === itemPath)
        || (!column.includes('.') ? root.querySelector(`.eds-layout-item-${columnNumber}-${index}`) : null)
      if (item && element) return { ...base, type: 'content', column, index, itemId: item.id, label: CONTENT_LABELS[item.kind] || item.kind, element }
    } else {
      const element = [...(root.querySelectorAll?.('[data-eds-column-path]') || [])].find(el => el.dataset.edsColumnPath === column)
        || (!column.includes('.') ? root.querySelector(`.eds-layout-column-${columnNumber}`) : null)
      if (element) return { ...base, type: 'column', column, label: column.includes('.') ? 'Nested column' : `Column ${columnNumber}`, element }
    }
  } else if (path) {
    const index = fieldMap.findIndex(field => field.block === block.id && field.path === path)
    const field = fieldMap[index]
    const element = (index >= 0 ? root.querySelector(`.eds-part[data-part="${index}"]`) : null)
      || [...(root.querySelectorAll?.('img.eds-image') || [])].find(image => image.dataset.edsBlock === block.id && image.dataset.edsPath === path)
    // A button is outlined whole, not just its words.
    if (element) return { ...base, type: 'field', label: labelFor?.(path) || field?.label || (element.tagName === 'IMG' ? 'Image' : 'Content'), element: element.closest('[data-eds-text-base]') || buttonLink(element) || element }
  }
  return base
}

export function selectionAfterLayoutEdit(operation, before, after) {
  if (operation.type === 'remove') return operation.column
  if (operation.type === 'insert') return `${operation.column}[${operation.index ?? layoutColumnItems(after, operation.column).length - 1}]`
  if (operation.type === 'duplicate') return `${operation.column}[${operation.index + 1}]`
  if (operation.type === 'move') {
    const id = layoutColumnItems(before, operation.fromColumn)?.[operation.fromIndex]?.id
    // Moving into a top-level column may shift the containing nested section's
    // index. Locate the stable item identity in the committed tree, not old paths.
    for (const [column, items] of Object.entries(after)) {
      if (!/^column_[1-6]$/.test(column) || !Array.isArray(items)) continue
      for (let index = 0; index < items.length; index++) {
        if (items[index]?.id === id) return `${column}[${index}]`
        if (items[index]?.kind === 'nested') for (const [childIndex, child] of items[index].content.columns.entries()) {
          const at = child.items.findIndex(item => item.id === id)
          if (at >= 0) return `${column}[${index}].content.columns[${childIndex}].items[${at}]`
        }
      }
    }
    return operation.toColumn
  }
  return undefined
}
