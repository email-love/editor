import { componentMobileLocked } from '../../../../../shared/edsComponentEditing.mjs'
import { useEffect, useState } from 'react'
import { responsiveTargets, normalizeResponsiveStyle } from '../../../../../shared/edsResponsiveStyle.mjs'
import { readPhoneSettings } from '../../../../../shared/edsComponentMobile.mjs'
import { templateLayers } from '../../../../../shared/edsTemplateLayers.mjs'
import { PhoneReset, ShowOn } from './PhoneControls'
import { SpacingSides } from '../../ui/SpacingInput'

function MobileNumber({ label, value, inherited, min, max, step, disabled, onCommit }) {
  const [draft, setDraft] = useState(value === undefined ? '' : String(value))
  useEffect(() => setDraft(value === undefined ? '' : String(value)), [value])
  return <label className="cc-field"><span>{label}</span><input type="number" aria-label={`${label} on phones`} min={min} max={max} step={step}
    value={draft} placeholder={inherited === undefined ? 'Inherited' : String(inherited)} disabled={disabled} onChange={event => setDraft(event.target.value)}
    onBlur={event => onCommit(event.target.value === '' ? undefined : Number(event.target.value))}
    onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }} /></label>
}

// What the component itself does on phones (Component Studio's Mobile settings: eds-mobile-* classes on its template, and
// what the Figma setup gave it, figma-mobile-*, which the canvas, phone preview and export draw): on its outer row, and on the
// element a text or picture field owns. The email's own values are set over these, so the Mobile group shows them where
// nothing is set in the email.
const pixels = value => { const at = /^\s*(\d+(?:\.\d+)?)px\s*$/.exec(value || ''); return at ? Number(at[1]) : undefined }
function componentPhone(component, target) {
  const { layers } = templateLayers(component?.template || '')
  const layer = target ? layers.find(item => item.start === target.elements[0]?.start) : layers.find(item => item.depth === 0 && ['mj-wrapper', 'mj-section'].includes(item.tag))
  return layer ? readPhoneSettings(layer.attributes['css-class']?.value, layer.tag, { fontSize: pixels(layer.attributes['font-size']?.value) }) : {}
}
const ALIGN_NAMES = { left: 'Left', center: 'Center', right: 'Right', justify: 'Justify' }

/**
 * A versioned component's Mobile group, at the end of its Style panel: what it (or the text or image selected in it)
 * does on phones in this email, without detaching or editing its library definition. Set on the desktop board.
 */
export default function ComponentResponsivePanel({ block, component, focusPath, onChange, disabled }) {
  const [error, setError] = useState('')
  useEffect(() => setError(''), [block.id, focusPath])
  const targets = responsiveTargets(component)
  const target = targets.find(item => item.key === focusPath)
  const style = block.fields?.responsive_style || {}
  const current = target ? style.fields?.[target.key] || {} : style
  const own = componentPhone(component, target)
  const locked = componentMobileLocked(component) || disabled || !!target?.field.locked
  const patch = next => {
    if (locked) return
    const result = target ? { ...style, fields: { ...style.fields, [target.key]: next } } : next
    const checked = normalizeResponsiveStyle(result, component)
    if (checked.errors.length) { setError(checked.errors[0]); return }
    setError('')
    onChange(checked.value)
  }
  const phoneChange = (key, value) => {
    const next = { ...current, phone: { ...current.phone } }
    if (value === undefined) delete next.phone[key]
    else next.phone[key] = value
    if (!Object.keys(next.phone).length) delete next.phone
    patch(next)
  }
  const visibility = value => { const next = { ...current }; if (value) next.showOn = value; else delete next.showOn; patch(next) }
  const number = (key, label, min, max, step = 1) => <div className="eds-phone-cell" key={key}>
    <MobileNumber key={`${block.id}:${target?.key || 'component'}:${key}`} label={label} min={min} max={max} step={step}
      value={current.phone?.[key]} inherited={own[key]} disabled={locked} onCommit={value => phoneChange(key, value)} />
    <PhoneReset label={label} value={current.phone?.[key]} disabled={locked} onReset={() => phoneChange(key, undefined)} />
  </div>
  return <section aria-label="Mobile settings" className="cc-sec eds-component-responsive">
    <h3>Mobile</h3>
    {locked && <p className="cc-note">{componentMobileLocked(component) ? 'Mobile styling is locked in Component Studio.' : 'Your role or template controls these settings.'}</p>}
    {target && target.tag !== 'mj-image' && <>
      <div className="eds-layout-padding-grid">{number('fontSize', 'Font size', 8, 72)}{number('lineHeight', 'Line height', 1, 3, 0.1)}</div>
      <label className="cc-field">Alignment<select aria-label="Text alignment on phones" value={current.phone?.textAlign || ''} disabled={locked} onChange={event => phoneChange('textAlign', event.target.value || undefined)}>
        <option value="">{own.textAlign ? `Inherited: ${ALIGN_NAMES[own.textAlign]}` : 'Inherited'}</option>{['left', 'center', 'right', 'justify'].map(value => <option key={value} value={value}>{ALIGN_NAMES[value]}</option>)}
      </select></label>
    </>}
    <span className="cc-prop-label">Padding on phones</span>
    <SpacingSides key={`${block.id}:${target?.key || 'component'}:padding`} group="Padding on phones" labelOf={side => `${side} padding on phones`} min={0} max={100} disabled={locked}
      valueOf={side => current.phone?.[`padding${side}`]} placeholderOf={side => own[`padding${side}`] === undefined ? '–' : String(own[`padding${side}`])} isSet={side => current.phone?.[`padding${side}`] !== undefined}
      afterOf={side => <PhoneReset label={`${side} padding`} value={current.phone?.[`padding${side}`]} disabled={locked} onReset={() => phoneChange(`padding${side}`, undefined)} />}
      onCommit={(side, value) => phoneChange(`padding${side}`, value)} />
    {(!target || target.canHide) && <>
      <span className="cc-prop-label">Show on</span>
      <ShowOn value={current.showOn ?? own.showOn} disabled={locked} onChange={visibility} />
    </>}
    {error && <p className="eds-layout-settings-error" role="alert">{error}</p>}
  </section>
}
