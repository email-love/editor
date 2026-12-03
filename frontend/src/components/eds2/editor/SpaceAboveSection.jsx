import { SpacingField } from '../../ui/SpacingInput'
import { SPACE_MAX } from '../../../../../shared/edsSectionSpace.mjs'
import './space-above.css'

/**
 * A section's own space above it (block.spaceAbove: { desktop, phone }), or the design system's (Brand styles › Layout ›
 * Space between sections). Shown with the section, like Show when. The first section has nothing above it.
 * value: the section's own, or null; fallback: the design system's { desktop, phone }, or null (none set).
 */
export default function SpaceAboveSection({ value, fallback, first = false, disabled = false, onChange }) {
  if (first) return null
  const own = !!value
  const brand = fallback ? `${fallback.desktop}px, ${fallback.phone}px on phones` : 'none'
  return (
    <section className="cc-space-above" aria-label="Space above this section">
      <div className="cc-space-above-head">
        <strong className="cc-panel-label">Space above</strong>
        <div className="cc-space-seg" role="group" aria-label="Space above this section">
          <button type="button" aria-pressed={!own} disabled={disabled} onClick={() => onChange(null)}>Brand</button>
          <button type="button" aria-pressed={own} disabled={disabled} onClick={() => onChange(fallback ? { desktop: fallback.desktop, phone: fallback.phone } : { desktop: 0 })}>Custom</button>
        </div>
      </div>
      {own ? (
        <div className="cc-space-above-fields">
          <label><span>Desktop</span><SpacingField label="Space above on desktop" value={value.desktop} min={0} max={SPACE_MAX} suffix="px" emptyValue={0} disabled={disabled} onCommit={(desktop) => onChange({ ...value, desktop })} /></label>
          <label><span>Phones</span><SpacingField label="Space above on phones" placeholder={String(value.desktop)} value={value.phone ?? value.desktop} min={0} max={SPACE_MAX} suffix="px" emptyValue={0} disabled={disabled} onCommit={(phone) => onChange({ ...value, phone })} /></label>
        </div>
      ) : <p className="text-small text-zinc-500">From Brand styles: {brand}.</p>}
    </section>
  )
}
