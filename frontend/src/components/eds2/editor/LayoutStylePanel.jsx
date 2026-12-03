import { useContext, useEffect, useState } from 'react'
import { ChevronRight, Image as ImageIcon, Trash2, Upload, AlignStartHorizontal, AlignCenterHorizontal, AlignEndHorizontal } from 'lucide-react'
import { EditorTools } from './fields'
import { BACKGROUND_POSITIONS } from '../../../../../shared/edsLayoutStyle.mjs'
import { layoutColumns } from './layoutContent'
import { layoutColumnWidths, normalizeLayoutStyle, paddingMax, TRANSPARENT } from './layoutStyle'
import { ShowOn, PhoneReset } from './PhoneControls'
import { SpacingSides } from '../../ui/SpacingInput'
import './layout-content.css'
import { ColorSwatchButton } from '../ColorPicker'
import { paletteSwatches } from '../brandPalette'

const sides = ['Top', 'Right', 'Bottom', 'Left']
const presets = { 2: [[50, 50], [33, 67], [67, 33], [25, 75], [75, 25]], 3: [null, [25, 50, 25], [50, 25, 25], [25, 25, 50]], 4: [[25, 25, 25, 25]] }

// A transparent background has no hex to show: its box is blank, and says Transparent.
const shownText = value => value === undefined || value === TRANSPARENT ? '' : String(value)

function SettingInput({ label, shortLabel, value, placeholder, type = 'text', suffix, min, max, step, onCommit, disabled, palette, onTransparent, transparentHint = '' }) {
  const [draft, setDraft] = useState(shownText(value))
  const [error, setError] = useState('')
  useEffect(() => { setDraft(shownText(value)); setError('') }, [value])
  const save = raw => {
    if (raw === shownText(value)) return
    const result = onCommit(raw.trim() === '' ? undefined : type === 'number' ? Number(raw) : raw.trim())
    setError(typeof result === 'string' ? result : '')
  }
  // Nothing typed and nothing coloured behind it either: a checkerboard, as an empty background is shown elsewhere.
  const clear = type === 'color' && !draft.trim() && (value === TRANSPARENT || placeholder === TRANSPARENT)
  return <label className={`eds-layout-setting ${error ? 'has-error' : ''}`}>
    <span>{shortLabel || label}</span>
    <span className="eds-layout-setting-input">
      {type === 'color' && <ColorSwatchButton label={`${label} picker`} value={/^#[0-9a-f]{6}$/i.test(draft) ? draft : /^#[0-9a-f]{6}$/i.test(placeholder || '') ? placeholder : '#ffffff'} disabled={disabled}
        current={/^#[0-9a-f]{6}$/i.test(draft) ? draft : ''} palette={palette} onChange={color => { setDraft(color.toLowerCase()); save(color.toLowerCase()) }}
        transparent={clear} transparentHint={transparentHint} onTransparent={onTransparent && (() => { setDraft(''); setError(''); const result = onTransparent(); setError(typeof result === 'string' ? result : '') })} />}
      <input type={type === 'color' ? 'text' : type} aria-label={label} aria-invalid={!!error} value={draft} placeholder={clear ? 'Transparent' : placeholder} title={clear && transparentHint ? transparentHint : undefined} min={min} max={max} step={step} disabled={disabled}
        onChange={event => {
          const raw = event.target.value
          setDraft(raw); setError('')
          // Keep incomplete colour/number input local; valid edits draw immediately.
          // Blur still validates incomplete input and clears inherited values.
          if (raw.trim() && (type === 'number' ? Number.isFinite(Number(raw)) : type !== 'color' || /^#[0-9a-f]{6}$/i.test(raw))) save(raw)
        }} onBlur={event => save(event.target.value)}
        onKeyDown={event => {
          if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur() }
          if (event.key === 'Escape') { setDraft(value === undefined ? '' : String(value)); setError(''); event.currentTarget.value = value === undefined ? '' : String(value); event.currentTarget.blur() }
        }} />
      {suffix && <span aria-hidden="true">{suffix}</span>}
    </span>
    {error && <small role="alert">{error}</small>}
  </label>
}


/** Row and column attributes share the canonical document with the canvas and Layers panel. */
export default function LayoutStylePanel({ block, component, tokens, focusPath, canChangeLayout, canEditField, onOperation, onSelectPath, paused = false, onColumns, hide = [], mobileLocked = false, exposeBackground = false, backgroundNote = '' }) {
  const [actionError, setActionError] = useState('')
  useEffect(() => { setActionError('') }, [block.id, block.fields, focusPath])
  const columns = layoutColumns(component, block.fields)
  const result = normalizeLayoutStyle(block.fields?.layout_style, columns.length, tokens?.layout?.width)
  const columnKey = /^(column_[1-6])$/.exec(focusPath || '')?.[1]
  const selected = columns.find(column => column.key === columnKey)
  if (component.localLayoutSupported !== true || !columns.length || (focusPath && !selected)) return null
  if (result.errors.length) return <p className="eds-layout-settings-error" role="alert">This row’s saved settings need repair. Its content has been kept unchanged. {result.errors[0]}</p>
  const style = result.value
  const current = selected ? style.columns?.[selected.key] || {} : style
  const editable = canChangeLayout === true && columns.every(column => canEditField(column.field) === true)
  const widths = layoutColumnWidths(style, columns.length)
  const submit = next => {
    const checked = normalizeLayoutStyle(next, columns.length, tokens?.layout?.width)
    if (checked.errors.length) return checked.errors[0]
    if (onOperation(block.id, { type: 'configure', style: checked.value, expectedFields: block.fields }) === false) return 'The row changed. Select it again to update its settings.'
    return ''
  }
  const patch = (key, value) => {
    setActionError('')
    const target = { ...current }
    if (value === undefined) delete target[key]
    else target[key] = value
    return submit(selected ? { ...style, columns: { ...style.columns, [selected.key]: target } } : target)
  }
  const setWidths = distribution => {
    const next = { ...style, columns: { ...style.columns } }
    columns.forEach((column, index) => {
      next.columns[column.key] = { ...next.columns[column.key] }
      if (distribution) next.columns[column.key].width = distribution[index]
      else delete next.columns[column.key].width
    })
    setActionError(submit(next))
  }
  // Phones keep only what differs from desktop; a blank value uses the desktop one.
  // The row's or, with a column selected, the column's (a detached component's columns keep theirs).
  const patchPhone = (key, value) => {
    const phone = { ...(current.phone || {}) }
    if (value === undefined) delete phone[key]
    else phone[key] = value
    return patch('phone', Object.keys(phone).length ? phone : undefined)
  }
  const hasPhonePadding = sides.some(side => current.phone?.[`padding${side}`] !== undefined)
  const stacked = style.stackOnMobile !== false
  const notes = <>
    {!editable && !paused && <p className="eds-layout-settings-note">The template or your workspace role controls these settings.</p>}
    {actionError && <p className="eds-layout-settings-error" role="alert">{actionError}</p>}
  </>
  // Edge to edge picks which background the Fill colour is: the full-width band or the
  // email-width content. Rows saved with both keep the other one untouched.
  const edge = style.backgroundColor !== undefined
  const fill = selected ? current.backgroundColor : edge ? style.backgroundColor : style.contentBackgroundColor
  const setFill = value => selected ? patch('backgroundColor', value) : patch(edge ? 'backgroundColor' : 'contentBackgroundColor', value)
  const setEdge = toEdge => {
    if (toEdge === edge) return
    const next = { ...style }
    const value = next.backgroundColor ?? next.contentBackgroundColor ?? tokens?.color?.surface ?? '#ffffff'
    delete next.backgroundColor; delete next.contentBackgroundColor
    next[toEdge ? 'backgroundColor' : 'contentBackgroundColor'] = value
    setActionError(submit(next))
  }
  // Row and column backgrounds are stored as hex (shared/edsLayoutStyle.mjs), so a brand colour picked here is its hex.
  const swatches = paletteSwatches(tokens, undefined, 'background')
  // A row with no colour of its own shows the design system's Content background (rows made before new rows started
  // transparent); Transparent means none at all. A column with no colour of its own is transparent: the row shows through.
  const placeholderColor = selected ? TRANSPARENT : tokens?.color?.surface ?? '#ffffff'
  const setTransparent = () => selected ? patch('backgroundColor', undefined) : setFill(TRANSPARENT)
  // What Transparent shows: for a row, the email's Content background (Email settings); for a column, its row.
  const transparentHint = selected ? 'Transparent: the row’s background shows through.' : 'Transparent: shows the email’s content background (Email settings).'
  // Layout, Fill, Padding, Show on, and last what differs on phones (Mobile), all set on the desktop board.
  return <div className="eds-layout-settings cc-board-panel">
    {notes}
    {!hide.includes('layout') && <section className="cc-sec">
      <h3>{selected ? selected.field.label || `Column ${columns.indexOf(selected) + 1}` : 'Layout'}</h3>
      {selected && <p className="cc-note">{Number(widths[columns.indexOf(selected)].toFixed(2))}% of the row. Select the row to change column widths.</p>}
      {!selected && onColumns && <Prop label="Columns"><Seg label="Columns" value={columns.length} disabled={!editable} options={[1, 2, 3, 4, 5, 6].map(n => [n, String(n)])} onChange={n => setActionError(onColumns(block.id, n) || '')} /></Prop>}
      {!selected && columns.length > 1 && <Prop label="Widths"><div className="eds-layout-width-presets" role="group" aria-label="Column width presets">
        {(presets[columns.length] || [null]).map((distribution, index) => {
          const equal = index === 0
          const active = equal ? widths.every(width => Math.abs(width - 100 / columns.length) < 0.001) : widths.every((width, i) => width === distribution[i])
          const label = equal ? 'Equal columns' : `${distribution.join(' / ')} columns`
          return <button type="button" key={index} aria-label={label} title={label} aria-pressed={active} disabled={!editable} onClick={() => setWidths(equal ? null : distribution)}>
            <span className="eds-layout-width-preview" aria-hidden="true">{columns.map((column, i) => <i key={column.key} style={{ flex: distribution?.[i] ?? 1 }} />)}</span>
          </button>
        })}
      </div></Prop>}
      <Prop label="Align"><span className="cc-prop-control">
        <Seg label={`${selected ? 'Column' : 'Row'} vertical alignment`} value={current.verticalAlign ?? (selected ? style.verticalAlign ?? 'top' : 'top')} disabled={!editable}
          options={[['top', <AlignStartHorizontal key="t" size={14} aria-label="Top" />], ['middle', <AlignCenterHorizontal key="m" size={14} aria-label="Middle" />], ['bottom', <AlignEndHorizontal key="b" size={14} aria-label="Bottom" />]]}
          onChange={value => setActionError(patch('verticalAlign', value))} />
        {selected && current.verticalAlign !== undefined && <button type="button" className="cc-link" disabled={!editable} onClick={() => setActionError(patch('verticalAlign', undefined))}>Use row's</button>}</span></Prop>
      {!selected && columns.length > 1 && <Prop label="Stack on mobile"><Seg label="Stack on mobile" value={stacked} disabled={!editable || mobileLocked} options={[[true, 'Yes'], [false, 'No']]} onChange={value => setActionError(patch('stackOnMobile', value))} /></Prop>}
      {!selected && columns.length > 1 && <Prop label="Order when stacked"><Seg label="Order when stacked" value={!!style.reverseOnMobile} disabled={!editable || mobileLocked || !stacked} options={[[false, 'Same'], [true, 'Reverse']]} onChange={value => setActionError(patch('reverseOnMobile', value))} /></Prop>}
      {!selected && columns.length > 1 && <div className="eds-layout-column-links">{columns.map((column, index) => <button type="button" key={column.key} onClick={() => onSelectPath?.(column.key)}>
        <span>{column.field.label || `Column ${index + 1}`}</span><span>{Number(widths[index].toFixed(2))}%<ChevronRight size={14} /></span>
      </button>)}</div>}
    </section>}
    {!hide.includes('colors') && <section className="cc-sec"><h3>Fill</h3>
      <Prop label={!selected && style.backgroundImage ? 'Fallback color' : 'Background'}><SettingInput label={selected ? 'Column background' : 'Row background'} type="color" value={fill} placeholder={placeholderColor} palette={swatches} disabled={!editable} onCommit={value => setFill(value)} onTransparent={setTransparent} transparentHint={transparentHint} /></Prop>
      {(selected ? !fill : fill === TRANSPARENT) && <p className="cc-note">{selected ? 'Transparent: the row’s background shows through.' : 'Transparent: shows the email’s content background, set in Email settings.'}</p>}
      {!selected && !hide.includes('edge') && <Prop label="Edge to edge"><Seg label="Edge to edge" value={edge} disabled={!editable} options={[[true, 'Yes'], [false, 'No']]} onChange={setEdge} /></Prop>}
      {/* A column's card: its colour inside the column's padding, and its corners (24 Nov 2026). */}
      {selected && <Prop label="Card"><SettingInput label="Card color" type="color" value={current.cardColor} placeholder="None" palette={swatches} disabled={!editable} onCommit={value => setActionError(patch('cardColor', value || undefined))} /></Prop>}
      {selected && <Prop label="Corners"><SettingInput label="Column corners" type="number" suffix="px" min={0} max={100} value={current.borderRadius} placeholder="0" disabled={!editable} onCommit={value => setActionError(patch('borderRadius', value === '' || value === null || value === undefined ? undefined : Number(value)))} /></Prop>}
      {selected && current.cardColor && <p className="cc-note">The column’s padding is the space round its card.</p>}
    </section>}
    {!selected && !hide.includes('backgroundImage') && <BackgroundImage image={style.backgroundImage} disabled={!editable} expose={exposeBackground} note={backgroundNote} onChange={value => setActionError(patch('backgroundImage', value))} />}
    <section className="cc-sec"><h3>Padding</h3>
      {/* Left and right go as wide as the email (a lone picture placed by its row's sides); top and bottom to 100. */}
      <SpacingSides min={0} maxOf={side => paddingMax(`padding${side}`, tokens?.layout?.width)} disabled={!editable} valueOf={side => current[`padding${side}`]} placeholderOf={() => '0'} onCommit={(side, value) => patch(`padding${side}`, value)} />
    </section>
    {!selected && !hide.includes('rowShowOn') && <section className="cc-sec"><h3>Show on</h3>
      <ShowOn value={style.showOn} disabled={!editable || mobileLocked} onChange={value => setActionError(patch('showOn', value))} />
    </section>}
    {/* Mobile: the row's or the column's padding on phones. Phones keep only what differs from desktop; a blank side shows desktop's. */}
    {!hide.includes(selected ? 'columnPhone' : 'rowPhone') && <section className="cc-sec" aria-label="Mobile settings">
      <h3 className="cc-sec-head">Mobile{hasPhonePadding && <button type="button" className="cc-sec-reset" disabled={!editable || mobileLocked} onClick={() => setActionError(patch('phone', undefined))}>Reset</button>}</h3>
      {mobileLocked && <p className="cc-note">Mobile styling is locked in Component Studio.</p>}
      <span className="cc-prop-label">Padding on phones</span>
      <SpacingSides group="Padding on phones" labelOf={side => `${side} padding on phones`} min={0} max={100} disabled={!editable || mobileLocked}
        valueOf={side => current.phone?.[`padding${side}`]} placeholderOf={side => String(current[`padding${side}`] ?? 0)} isSet={side => current.phone?.[`padding${side}`] !== undefined}
        afterOf={side => <PhoneReset label={`${side} padding`} value={current.phone?.[`padding${side}`]} disabled={!editable || mobileLocked} onReset={() => setActionError(patchPhone(`padding${side}`, undefined))} />}
        onCommit={(side, value) => patchPhone(`padding${side}`, value)} />
    </section>}
  </div>
}

const POSITION_LABELS = { top: 'Top', center: 'Center', bottom: 'Bottom', left: 'left', right: 'right' }
const positionLabel = position => { const [y, x] = position.split(' '); return position === 'center center' ? 'Center' : `${POSITION_LABELS[y]} ${x === 'center' ? 'center' : POSITION_LABELS[x]}` }

/** A row's picture behind its live words and buttons. Its colour above is what shows where images don't load. */
function BackgroundImage({ image, disabled, expose, note, onChange }) {
  const tools = useContext(EditorTools)
  const set = patch => onChange({ position: 'center center', size: 'cover', ...image, ...patch })
  return <section className="cc-sec"><h3>Background image</h3>
    {image?.src && <span className="eds-background-preview" role="img" aria-label="Background image" style={{ backgroundImage: `url("${image.src}")` }} />}
    <div className="eds-social-replace">
      {tools.pickImage && <button type="button" disabled={disabled} onClick={() => tools.pickImage('library', picked => picked?.src && set({ src: picked.src }))}><ImageIcon size={13} aria-hidden="true" />Library</button>}
      {tools.uploadFile && <label className={disabled ? 'is-disabled' : ''}><Upload size={13} aria-hidden="true" />Upload
        <input type="file" accept="image/png,image/jpeg,image/gif,image/webp" className="sr-only" disabled={disabled} onChange={async event => {
          const file = event.target.files?.[0]
          event.target.value = ''
          const uploaded = file && await tools.uploadFile(file)
          if (uploaded?.src) set({ src: uploaded.src })
        }} /></label>}
      {image && <button type="button" disabled={disabled} onClick={() => onChange(undefined)}><Trash2 size={13} aria-hidden="true" />Remove</button>}
    </div>
    <div className="eds-bg-address"><SettingInput label="Background image address" shortLabel="Address" value={image?.src} placeholder="https://" disabled={disabled} onCommit={src => src ? set({ src }) : onChange(undefined)} /></div>
    {image && <>
      <Prop label="Position"><select className="eds-background-select" aria-label="Background position" value={image.position || 'center center'} disabled={disabled} onChange={event => set({ position: event.target.value })}>
        {BACKGROUND_POSITIONS.map(position => <option key={position} value={position}>{positionLabel(position)}</option>)}
      </select></Prop>
      <Prop label="Fill"><Seg label="How the background fills the row" value={image.size || 'cover'} disabled={disabled} options={[['cover', 'Cover'], ['contain', 'Fit'], ['auto', 'Tile']]} onChange={size => set({ size })} /></Prop>
      {expose && <Prop label="Change in emails"><input type="checkbox" role="switch" aria-label="Change this image in emails" checked={!!image.field} disabled={disabled} onChange={event => { const { field, ...rest } = image; onChange(event.target.checked ? { ...rest, field: true } : rest) }} /></Prop>}
    </>}
    {image && note && <p className="cc-note">{note}</p>}
  </section>
}

/** The board's segmented control: a grey track, the chosen option raised and blue. */
function Seg({ label, value, options, onChange, disabled }) {
  return <span className="cc-seg" role="group" aria-label={label}>
    {options.map(([option, content]) => <button type="button" key={String(option)} aria-pressed={value === option} disabled={disabled} onClick={() => value !== option && onChange(option)}>{content}</button>)}
  </span>
}

function Prop({ label, children }) {
  return <div className="cc-prop"><span className="cc-prop-label">{label}</span>{children}</div>
}
