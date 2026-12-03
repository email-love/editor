// What the canvas has to redo after a render of the editor around it. It keeps three things in step with the editor:
//   the document   the email's sections and styles (parse the render, match sections, rebuild what changed)
//   the words      each section's typed-in values and what may be typed in (cheap, but it reads every section)
//   the selection  which section is selected, its outline, name tab and toolbar
// Selecting a section, or moving the caret to another part, changes none of the first two: only a document or render
// change rebuilds the document. syncPlan says which a render needs.

// The props the document is drawn from. Functions are left out: the editors pass new ones on every render. What a
// function reads that isn't here (a draft the editor keeps to itself) is named by syncKey, any value that changes with it.
export const DOCUMENT_PROPS = ['html', 'fieldMap', 'tokens', 'canModify', 'readOnly', 'rendering', 'renderError', 'layoutPreviewCurrent',
  'mobileBreakpoint', 'preparedRevision', 'preparedContextKey', 'contentColor', 'dark', 'syncKey']

/** The same sections in the same order, each with the same values (the editors wrap each block anew on every render). */
export function sameBlocks(a, b) {
  if (a === b) return true
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    const x = a[i], y = b[i]
    if (x === y) continue
    if (!x || !y) return false
    const keys = Object.keys(x)
    if (keys.length !== Object.keys(y).length) return false
    for (const key of keys) if (x[key] !== y[key]) return false
  }
  return true
}

/** What a render gave the canvas to draw: kept to compare with the next render's. */
export function syncInputs(props) {
  const inputs = { blocks: props.blocks, selected: props.selected ?? null, focusPath: props.focusPath ?? null }
  for (const key of DOCUMENT_PROPS) inputs[key] = props[key]
  return inputs
}

export function sameDocument(previous, next) {
  if (!previous || !next) return false
  for (const key of DOCUMENT_PROPS) if (previous[key] !== next[key]) return false
  return sameBlocks(previous.blocks, next.blocks)
}

/**
 * What the canvas does after a render:
 *   'document'   the document or its render changed: sync the document (then the words and the selection)
 *   'selection'  only the selection or the focused part changed: show it, and touch nothing else
 *   'words'      neither changed (the editor rendered for a reason of its own): refresh the words only
 */
export function syncPlan(previous, next) {
  if (!sameDocument(previous, next)) return 'document'
  return previous.selected !== next.selected || previous.focusPath !== next.focusPath ? 'selection' : 'words'
}

/** A section's content as one string: the same string means nothing about it changed, whichever object holds it. */
export function blockContentKey(block) {
  return `${block?.component}@${block?.version}:${JSON.stringify(block?.fields ?? null)}`
}

/**
 * Remember fn(block) per section while its content and `scope` (anything else fn reads: the brand's tokens, the
 * editor's own draft) stay the same. The editors copy the whole document on every edit, so sections are compared by
 * content, never by object. forget(ids) drops sections that are gone.
 */
export function memoPerBlock() {
  const kept = new Map()
  return {
    read(block, scope, fn) {
      const key = blockContentKey(block), entry = kept.get(block.id)
      if (entry && entry.key === key && entry.scope.length === scope.length && entry.scope.every((value, index) => value === scope[index])) return entry.value
      const value = fn(block)
      kept.set(block.id, { key, scope, value })
      return value
    },
    forget(ids) { for (const id of [...kept.keys()]) if (!ids.has(id)) kept.delete(id) },
    get size() { return kept.size },
  }
}

/** Models (or anything with get('edsBlockId')) by section id, in one pass. A second model with the same id is left out. */
export function byBlockId(models) {
  const index = new Map()
  for (const model of models) { const id = model.get('edsBlockId'); if (!index.has(id)) index.set(id, model) }
  return index
}

// What about a section's model can change after it is made (canvasModules.js sectionValues sets the rest once).
export const MODEL_VALUES = ['name', 'attributes', 'movable', 'edsCanDuplicate', 'edsLocal', 'edsLocalStructure', 'previewHtml']

/**
 * The MODEL_VALUES of `wanted` that `model` doesn't already have, or null when it has them all. Compared by identity
 * (the small attributes object by content), so an unchanged section costs a few comparisons and raises no events.
 */
export function changedValues(model, wanted) {
  let changed = null
  for (const key of MODEL_VALUES) {
    const have = model.get(key), want = wanted[key]
    if (have === want) continue
    if (key === 'attributes' && have && want && JSON.stringify(have) === JSON.stringify(want)) continue
    ;(changed ||= {})[key] = want
  }
  return changed
}
