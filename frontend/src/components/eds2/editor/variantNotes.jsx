import { createContext, useContext } from 'react'
import './variants.css'

/**
 * Where a variant's field comes from, under the field: "From Welcome", "Changed in this variant ·
 * Restore", or "Welcome changed this too · Keep mine · Use Welcome's". The editor provides the
 * variant (VariantContext); without one these render nothing. Keys are the server's
 * (services/eds2/variants.js): "<blockId>/<field>", "@subject", "@preheader".
 */
export const VariantContext = createContext(null)
export const SUBJECT = '@subject'
export const PREHEADER = '@preheader'

const normal = value => value === undefined ? null : value
export const sameValue = (a, b) => JSON.stringify(normal(a)) === JSON.stringify(normal(b))

/** The parent's value at a key, from the parent document the server sent with the variant. */
export function parentValueOf(parentDocument, key) {
  if (key === SUBJECT) return parentDocument?.subject ?? ''
  if (key === PREHEADER) return parentDocument?.preheader ?? ''
  const at = key.indexOf('/')
  return (parentDocument?.blocks || []).find(block => block.id === key.slice(0, at))?.fields?.[key.slice(at + 1)]
}

/** 'inherited', 'changed' or 'stale' (the parent changed it too); null when the email isn't a variant. */
export function variantState(variant, key, value) {
  if (!variant?.parentDocument) return null
  if (sameValue(value, parentValueOf(variant.parentDocument, key))) return 'inherited'
  return (variant.stale || []).includes(key) ? 'stale' : 'changed'
}

export function VariantNote({ at, value, label = '', quiet = false }) {
  const tools = useContext(VariantContext)
  const state = variantState(tools, at, value)
  if (!state || (quiet && state === 'inherited')) return null
  const parent = tools.parentName
  if (state === 'inherited') return <p className="eds-variant-note is-inherited">From {parent}</p>
  return <p className={`eds-variant-note is-${state}`}>
    <span>{label && <b>{label}</b>}{state === 'stale' ? `${parent} changed this too` : 'Changed in this variant'}</span>
    {!tools.readOnly && (state === 'stale'
      ? <><button type="button" disabled={tools.busy} title={tools.busy ? 'Saving your changes first' : undefined} onClick={() => tools.keep(at)}>Keep mine</button>
        <button type="button" onClick={() => tools.restore(at)}>Use {parent}’s</button></>
      : <button type="button" onClick={() => tools.restore(at)}>Restore</button>)}
  </p>
}

/** A document with one key set back to the parent's value (or removed, when the parent has none). */
export function withParentValue(doc, parentDocument, key) {
  const value = parentValueOf(parentDocument, key)
  if (key === SUBJECT) return { ...doc, subject: value ?? '' }
  if (key === PREHEADER) return { ...doc, preheader: value ?? '' }
  const at = key.indexOf('/'), blockId = key.slice(0, at), field = key.slice(at + 1)
  return { ...doc, blocks: doc.blocks.map(block => {
    if (block.id !== blockId) return block
    const fields = { ...(block.fields || {}) }
    if (value === undefined) delete fields[field]
    else fields[field] = structuredClone(value)
    return { ...block, fields }
  }) }
}
