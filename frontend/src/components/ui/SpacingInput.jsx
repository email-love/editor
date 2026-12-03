import { useEffect, useId, useState } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import './spacing-input.css'

/*
 * The Builder's one spacing control: padding, gutters and the room inside buttons and table cells, wherever they're set.
 * Whole pixels between a min and a max. Typing a valid number draws it at once; leaving the field rounds and clamps what
 * was typed. The small arrows and the Up and Down keys step by 1, or by 10 with Shift. A blank field means whatever the
 * caller's blank means (inherit, by default): it is committed when the field is left, so a half-finished edit never draws.
 * Every padding, gutter and spacing number in the Builder uses this (spacingInputGuard.test.js keeps it that way).
 */

export const SPACING_SIDES = ['Top', 'Right', 'Bottom', 'Left']

const shown = value => value === undefined || value === null || value === '' ? '' : String(value)
const numberOr = (value, fallback) => value !== undefined && value !== null && value !== '' && Number.isFinite(Number(value)) ? Number(value) : fallback

/** Whole pixels, kept between min and max. */
export function clampSpacing(value, min = 0, max = 100) {
  return Math.min(max, Math.max(min, Math.round(Number(value))))
}

/** A typed value that may draw now: a whole number inside the limits. */
export function typedSpacing(raw, min = 0, max = 100) {
  const text = String(raw ?? '').trim()
  if (!/^-?\d+$/.test(text)) return undefined
  const value = Number(text)
  return value >= min && value <= max ? value : undefined
}

/** Where an arrow lands: from what's typed, else the saved value, else what shows through (the placeholder), else 0. */
export function stepSpacing({ draft, value, placeholder, min = 0, max = 100, delta }) {
  const typed = String(draft ?? '').trim()
  const base = typed !== '' && Number.isFinite(Number(typed)) ? Number(typed) : numberOr(value, numberOr(placeholder, Math.max(min, 0)))
  return clampSpacing(base + delta, min, max)
}

export function SpacingField({ label, shortLabel, value, placeholder, min = 0, max = 100, suffix, disabled = false, readOnly = false, highlight = false, required = false, emptyValue, after = null, onCommit, className = '' }) {
  const id = useId()
  const [draft, setDraft] = useState(shown(value))
  const [error, setError] = useState('')
  useEffect(() => { setDraft(shown(value)); setError('') }, [value])
  const locked = disabled || readOnly
  const commit = next => {
    if (next === value || (next === undefined && (value === undefined || value === null))) { setError(''); return }
    const result = onCommit(next)
    setError(typeof result === 'string' ? result : '')
  }
  const step = delta => {
    if (locked) return
    const next = stepSpacing({ draft, value, placeholder, min, max, delta })
    setDraft(String(next))
    commit(next)
  }
  const leave = raw => {
    const text = String(raw ?? draft).trim()
    // Left as it was: nothing to save. A value from elsewhere that is past this field's limits (a phone padding the Figma
    // setup wrote, 133) stays what it is until someone changes it.
    if (text !== '' && text === shown(value)) { setDraft(shown(value)); setError(''); return }
    if (text === '') {
      if (required) { setDraft(shown(value)); setError(''); return }
      commit(emptyValue)
      return
    }
    if (!Number.isFinite(Number(text))) { setDraft(shown(value)); setError(''); return }
    const next = clampSpacing(text, min, max)
    setDraft(String(next))
    commit(next)
  }
  const base = stepSpacing({ draft, value, placeholder, min, max, delta: 0 })
  const invalid = !!error || (draft.trim() !== '' && typedSpacing(draft, min, max) === undefined)
  const holdFocus = event => event.preventDefault()
  return <div className={`el-spacing-field${shortLabel ? '' : ' is-single'}${highlight ? ' is-set' : ''}${invalid ? ' has-error' : ''}${locked ? ' is-disabled' : ''}${className ? ` ${className}` : ''}`}>
    {shortLabel && <label className="el-spacing-label" htmlFor={id}>{shortLabel}</label>}
    <span className="el-spacing-box">
      <input id={id} className="el-spacing-input" role="spinbutton" aria-label={label} aria-valuemin={min} aria-valuemax={max} aria-valuenow={typedSpacing(draft, min, max)}
        inputMode="numeric" autoComplete="off" spellCheck={false}
        value={draft} placeholder={shown(placeholder)} disabled={disabled} readOnly={readOnly} aria-invalid={invalid}
        onChange={event => {
          const raw = event.target.value
          setDraft(raw); setError('')
          const next = typedSpacing(raw, min, max)
          if (next !== undefined) commit(next)
        }}
        onBlur={event => leave(event?.target?.value)}
        onKeyDown={event => {
          if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
            event.preventDefault()
            step((event.key === 'ArrowUp' ? 1 : -1) * (event.shiftKey ? 10 : 1))
          } else if (event.key === 'Enter') {
            event.preventDefault()
            event.currentTarget?.blur?.()
          } else if (event.key === 'Escape') {
            setDraft(shown(value)); setError('')
            if (event.currentTarget) event.currentTarget.value = shown(value)
            event.currentTarget?.blur?.()
          }
        }} />
      {suffix && <span className="el-spacing-suffix" aria-hidden="true">{suffix}</span>}
      <span className="el-spacing-arrows">
        <button type="button" tabIndex={-1} aria-label={`Increase ${label}`} title="Increase (Shift for 10)" disabled={locked || base >= max} onMouseDown={holdFocus} onClick={event => step(event?.shiftKey ? 10 : 1)}><ChevronUp size={10} strokeWidth={2.25} aria-hidden="true" /></button>
        <button type="button" tabIndex={-1} aria-label={`Decrease ${label}`} title="Decrease (Shift for 10)" disabled={locked || base <= min} onMouseDown={holdFocus} onClick={event => step(event?.shiftKey ? -10 : -1)}><ChevronDown size={10} strokeWidth={2.25} aria-hidden="true" /></button>
      </span>
    </span>
    {after}
    {error && <small className="el-spacing-error" role="alert">{error}</small>}
  </div>
}

/**
 * Top, Right, Bottom and Left, four across. `valueOf(side)` and `placeholderOf(side)` read each side ('Top'…);
 * `onCommit(side, value)` saves one. `labelOf(side)` names it for screen readers (default "Top padding").
 * `maxOf(side)`, when given, is a side's own limit (a row's left and right go to the email's width); `max` is the rest's.
 */
export function SpacingSides({ valueOf, placeholderOf, isSet, afterOf, labelOf = side => `${side} padding`, min = 0, max = 100, maxOf, disabled = false, readOnly = false, onCommit, group = 'Padding' }) {
  return <div className="el-spacing-sides" role="group" aria-label={group}>
    {SPACING_SIDES.map(side => <SpacingField key={side} label={labelOf(side)} shortLabel={side} value={valueOf(side)} placeholder={placeholderOf?.(side)}
      min={min} max={maxOf?.(side) ?? max} disabled={disabled} readOnly={readOnly} highlight={!!isSet?.(side)} after={afterOf?.(side) ?? null} onCommit={value => onCommit(side, value)} />)}
  </div>
}
