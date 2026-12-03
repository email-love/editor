import { SpacingSides } from '../../ui/SpacingInput'
import { SPACE_MAX, sectionPadding } from '../../../../../shared/edsSectionSpace.mjs'
import './space-above.css'

/**
 * A section's padding (block.padding: the sides it sets, shared/edsSectionSpace.mjs), shown with the section: top, right,
 * bottom and left. It's inside the section, so it's drawn in the section's own color. A side left blank keeps the
 * component's own (shown as the field's placeholder). Phones follow it, unless the section's Mobile settings give phones
 * their own padding. Reset takes the section back to the component's padding.
 * value: the section's own sides, or null; template: its component's MJML; tokens: the design system's (for placeholders).
 */
export default function PaddingSection({ value, template, tokens = null, disabled = false, onChange }) {
  const own = value || {}
  const shown = sectionPadding(value, template, tokens)
  const key = side => side.toLowerCase()
  const set = (side, next) => {
    const out = structuredClone(own)
    if (next === undefined || next === null || next === '') delete out[key(side)]
    else out[key(side)] = next
    onChange(Object.keys(out).length ? out : null)
  }
  return (
    <section className="cc-space-above cc-padding" aria-label="Padding of this section">
      <div className="cc-space-above-head">
        <strong className="cc-panel-label">Padding</strong>
        {value && !disabled && <button type="button" className="cc-padding-reset" onClick={() => onChange(null)}>Reset</button>}
      </div>
      <SpacingSides group="Padding" min={0} max={SPACE_MAX} disabled={disabled} valueOf={side => own[key(side)]} placeholderOf={side => shown.desktop[key(side)] ?? '–'}
        isSet={side => own[key(side)] !== undefined} onCommit={(side, next) => set(side, next)} />
      <p className="text-small text-zinc-500">Phones follow it unless set under Mobile.</p>
    </section>
  )
}
