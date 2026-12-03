// Mergeable saves for the email editor: the block operations that turn the last saved email
// into the editor's draft (sent to POST /emails/:id/ops), and a local apply of the same
// operations (to replay unsaved edits on top of a newer saved email). Only the operation types
// below are produced; anything else (email settings, block identity changes) needs a whole-email
// save, which documentOps signals by returning null.

const MAX_OPS = 50
const MAX_BYTES = 256 * 1024
const BLOCK_KEYS = new Set(['id', 'component', 'version', 'fields', 'showWhen'])
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

export function documentOps(saved, draft, { savedName, draftName } = {}) {
  if (!saved || !draft) return null
  for (const key of new Set([...Object.keys(saved), ...Object.keys(draft)])) {
    if (!['blocks', 'subject', 'preheader'].includes(key) && !same(saved[key], draft[key])) return null
  }
  const ops = []
  const meta = {}
  if (draftName !== undefined && draftName !== savedName) meta.name = draftName
  if ((draft.subject || '') !== (saved.subject || '')) meta.subject = draft.subject || ''
  if ((draft.preheader || '') !== (saved.preheader || '')) meta.preview = draft.preheader || ''
  if (Object.keys(meta).length) ops.push({ type: 'setMeta', ...meta })

  const before = saved.blocks || [], after = draft.blocks || []
  const previous = new Map(before.map(block => [block.id, block]))
  const kept = new Set(after.map(block => block.id))
  if (kept.size !== after.length) return null
  for (const block of before) if (!kept.has(block.id)) ops.push({ type: 'remove', blockId: block.id })
  const order = before.map(block => block.id).filter(id => kept.has(id))
  for (let i = 0; i < after.length; i++) {
    const block = after[i]
    const anchor = i === 0 ? null : after[i - 1].id
    const place = () => order.splice(anchor === null ? 0 : order.indexOf(anchor) + 1, 0, block.id)
    const old = previous.get(block.id)
    if (!old) { ops.push({ type: 'insert', block, afterBlockId: anchor }); place(); continue }
    if (Object.keys(block).some(key => !BLOCK_KEYS.has(key)) || old.component !== block.component || old.version !== block.version) return null
    const at = order.indexOf(block.id)
    if (!(anchor === null ? at === 0 : order[at - 1] === anchor)) {
      order.splice(at, 1)
      place()
      ops.push({ type: 'move', blockId: block.id, afterBlockId: anchor })
    }
    if (!same(old.showWhen ?? null, block.showWhen ?? null)) ops.push({ type: 'showWhen', blockId: block.id, value: block.showWhen ?? null })
    const fields = old.fields || {}, next = block.fields || {}
    for (const key of new Set([...Object.keys(fields), ...Object.keys(next)])) {
      if (same(fields[key], next[key])) continue
      if (!Object.hasOwn(next, key)) return null
      ops.push({ type: 'set', blockId: block.id, path: key, value: next[key] })
    }
  }
  if (ops.length > MAX_OPS || JSON.stringify(ops).length > MAX_BYTES) return null
  return ops
}

/**
 * A teammate's live edit, as it arrives from another browser: the documentOps shapes only, each
 * checked, at most 50 of them and 256 KB. Anything else is null (the change still arrives when
 * they save). It is shown, never saved by whoever receives it.
 */
const ID = /^[a-zA-Z0-9_-]{1,40}$/
const anchor = value => value === null || (typeof value === 'string' && ID.test(value))
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value)
export function cleanLiveOps(ops) {
  if (!Array.isArray(ops) || !ops.length || ops.length > MAX_OPS) return null
  try { if (JSON.stringify(ops).length > MAX_BYTES) return null } catch { return null }
  for (const op of ops) {
    if (!plain(op)) return null
    if (op.type === 'setMeta') { if (['name', 'subject', 'preview'].some(key => op[key] !== undefined && typeof op[key] !== 'string')) return null; continue }
    if (op.type === 'insert') { if (!plain(op.block) || !ID.test(op.block.id || '') || typeof op.block.component !== 'string' || !plain(op.block.fields || {}) || !anchor(op.afterBlockId ?? null)) return null; continue }
    if (!ID.test(op.blockId || '')) return null
    if (op.type === 'remove') continue
    if (op.type === 'move') { if (!anchor(op.afterBlockId ?? null)) return null; continue }
    if (op.type === 'set') { if (typeof op.path !== 'string' || !/^[a-zA-Z_]\w{0,80}$/.test(op.path) || ['__proto__', 'prototype', 'constructor'].includes(op.path) || !Object.hasOwn(op, 'value')) return null; continue }
    if (op.type === 'showWhen') { if (op.value !== null && !plain(op.value)) return null; continue }
    return null
  }
  return ops
}

/**
 * Apply documentOps output to a document locally. Operations whose block is gone (a teammate
 * removed it) are skipped: the save that follows lets the server decide, and reports conflicts.
 */
export function applyDocumentOps(document, ops, { name } = {}) {
  const next = structuredClone(document)
  next.blocks = next.blocks || []
  let nextName = name
  const index = id => next.blocks.findIndex(block => block.id === id)
  const insertAfter = (block, anchor) => {
    const at = anchor === null ? 0 : index(anchor)
    next.blocks.splice(anchor === null ? 0 : at < 0 ? next.blocks.length : at + 1, 0, block)
  }
  for (const op of ops || []) {
    if (op.type === 'setMeta') {
      if (op.name !== undefined) nextName = op.name
      if (op.subject !== undefined) next.subject = op.subject
      if (op.preview !== undefined) next.preheader = op.preview
    } else if (op.type === 'remove') {
      const at = index(op.blockId)
      if (at >= 0) next.blocks.splice(at, 1)
    } else if (op.type === 'insert') {
      if (index(op.block.id) < 0) insertAfter(structuredClone(op.block), op.afterBlockId)
    } else if (op.type === 'move') {
      const at = index(op.blockId)
      if (at < 0) continue
      const [block] = next.blocks.splice(at, 1)
      insertAfter(block, op.afterBlockId)
    } else if (op.type === 'set') {
      const block = next.blocks[index(op.blockId)]
      if (block) block.fields = { ...(block.fields || {}), [op.path]: structuredClone(op.value) }
    } else if (op.type === 'showWhen') {
      const block = next.blocks[index(op.blockId)]
      if (block && op.value) block.showWhen = structuredClone(op.value)
      else if (block) delete block.showWhen
    }
  }
  return { document: next, name: nextName }
}
