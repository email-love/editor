import { useEffect, useRef, useState } from 'react'
import { AlignCenter, AlignJustify, AlignLeft, AlignRight, ArrowDown, ArrowUp, Copy, GripVertical, Lock, Sparkles, Trash2, Smartphone, X } from 'lucide-react'
import { FieldInput } from './fields'
import { LAYOUT_FONT_FAMILIES, layoutContentColumns, normalizedLayoutTextStyle } from './layoutContent'
import FontPicker from './FontPicker'
import { ColorPicker, ColorPopover, usePopover } from '../ColorPicker'
import { paletteSwatches } from '../brandPalette'
import { googleFont } from '../../../../../shared/edsFonts.mjs'
import { buttonStyleOf } from '../../../../../shared/edsButtonStyles.mjs'
import { brandBindingLabel, brandPlatformsOf, brandReference, dynamicColourChoices, isColourReference, resolveColour } from '../../../../../shared/edsDynamicBranding.mjs'
import { useBlockDrag } from '../studio/useBlockDrag'
import { rowTextPlain } from './richText'
import { CONTENT_LABELS, rowColumnOnly } from '../../../../../shared/edsContent.mjs'
import AdvancedContentSettings from './AdvancedContentSettings'
import { ShowOn, PhoneReset } from './PhoneControls'
import { SpacingField, SpacingSides } from '../../ui/SpacingInput'
import './layout-content.css'

const labels = CONTENT_LABELS
// A block's name inside a sentence ("Add text to…"): lower case, but a name in title case (Klaviyo Feed) keeps its capitals.
const inSentence = label => /\s[A-Z]/.test(label) ? label : label.toLowerCase()
const keys = { text: ['text'], image: ['image', 'url'], button: ['label', 'url'], divider: [], spacer: ['height'] }
// A picture's link is the item's link field, which the row's template names for buttons.
const itemField = (field, kind) => field && kind === 'image' && field.key === 'url' ? { ...field, label: 'Image link', required_if: undefined } : field

/** Typed row content, persisted only through the email's canonical field updates. */
export default function LayoutContentPanel({ block, component, tokens, canChangeLayout, canEditField, onOperation, onSelectPath, canvasDropRef, focusPath, fieldError, hideAddControls = false, selectedItemOnly = false, onAskAssistant, canChangeFonts = false, onEditTextStyles = null, newButtonStyles = 0, onUpdateBrandStyles = null, hide = [], mobileLocked = false, productFeeds }) {
  const columns = layoutContentColumns(component, block.fields || {})
  const [activeColumn, setActiveColumn] = useState('column_1')
  const [openItem, setOpenItem] = useState(null)
  const [hover, setHover] = useState(null)
  const drag = useRef(null)
  useEffect(() => { setOpenItem(null) }, [focusPath])
  const focusColumn = [...columns].sort((a, b) => b.key.length - a.key.length).find(column => focusPath === column.key || focusPath?.startsWith(`${column.key}[`))
  const focusIndex = focusColumn ? /^\[(\d+)\]/.exec(focusPath.slice(focusColumn.key.length))?.[1] : undefined
  const focus = focusColumn ? [focusPath, focusColumn.key, focusIndex] : null
  const targetAt = point => {
    const element = document.elementFromPoint(point.x, point.y)
    const column = element?.closest('[data-layout-column]')
    if (column?.dataset.layoutBlock === block.id) {
      const key = column.dataset.layoutColumn
      const rows = [...column.querySelectorAll('[data-layout-index]')]
      const row = rows.find(node => point.y < node.getBoundingClientRect().top + node.getBoundingClientRect().height / 2)
      return { blockId: block.id, column: key, index: row ? Number(row.dataset.layoutIndex) : rows.length }
    }
    const target = canvasDropRef?.current?.(point)
    return target?.blockId === block.id ? target : null
  }
  const operation = (op) => onOperation(block.id, op)
  const bindDrag = useBlockDrag({
    onStart(payload) { drag.current = { ...payload, blockId: block.id, expectedFields: block.fields }; setOpenItem(null) },
    onHover(point) { setHover(targetAt(point)) },
    onDrop(point) {
      const source = drag.current, target = targetAt(point)
      if (!source || source.blockId !== block.id || !target) return
      if (source.kind) operation({ type: 'insert', kind: source.kind, column: target.column, index: target.index, expectedFields: source.expectedFields })
      else operation({ type: 'move', fromColumn: source.column, fromIndex: source.index, toColumn: target.column,
        toIndex: target.index - (source.column === target.column && source.index < target.index ? 1 : 0), expectedItem: source.item, expectedFields: source.expectedFields })
    },
    onEnd() { drag.current = null; setHover(null); canvasDropRef?.clear?.() },
  })
  const selectedColumn = columns.find(column => column.key === activeColumn) || columns[0]
  if (!columns.length) return <p role="alert">This row's saved content needs repair before it can be edited.</p>
  // A selected block shows its settings; its words are edited on the canvas.
  const focusedColumn = focus?.[2] !== undefined ? columns.find(column => column.key === focus[1]) : null
  const focusedIndex = focusedColumn ? Number(focus[2]) : null
  const focusedItem = focusedColumn?.items[focusedIndex]
  if (focusedItem) return <ItemSettings key={focusedItem.id} item={focusedItem} index={focusedIndex} column={focusedColumn} columns={columns} tokens={tokens}
    editable={canEditField(focusedColumn.field)} structural={canEditField(focusedColumn.field) && canChangeLayout} canEditField={canEditField} operation={operation} fieldError={fieldError} onAskAssistant={onAskAssistant}
    mobileLocked={mobileLocked} canChangeFonts={canChangeFonts} onEditTextStyles={onEditTextStyles} newButtonStyles={newButtonStyles} onUpdateBrandStyles={onUpdateBrandStyles} hide={hide} productFeeds={productFeeds} />
  if (selectedItemOnly) return null
  return <div className="eds-layout-content">
    <p className="text-caption text-zinc-500">{hideAddControls ? 'Select content below to edit it. Add new blocks from Content in the left library.' : 'Add content to a column, then click it to edit. Drag blocks into the email or between columns below.'}</p>
    {canChangeLayout && !hideAddControls && <div className="eds-layout-add">
      <label>Add to <select aria-label="Add content to column" value={selectedColumn.key} onChange={event => setActiveColumn(event.target.value)}>
        {columns.map(column => <option key={column.key} value={column.key}>{column.field.label}</option>)}
      </select></label>
      <div className="eds-layout-palette">{Object.entries(labels).filter(([kind]) => !hide.includes(kind)).map(([kind, label]) => <button key={kind} type="button"
        disabled={!canEditField(selectedColumn.field) || selectedColumn.items.length >= 12 || (rowColumnOnly(kind) && selectedColumn.nested)}
        {...bindDrag({ kind })} onClick={() => operation({ type: 'insert', column: selectedColumn.key, kind })}
        aria-label={`Add ${inSentence(label)} to ${selectedColumn.field.label.toLowerCase()}`}>{label}</button>)}</div>
    </div>}
    {columns.filter(column => !focus || column.key === focus[1]).map(column => <section key={column.key} className={`eds-layout-column ${hover?.column === column.key ? 'is-drop-target' : ''}`}
      data-layout-block={block.id} data-layout-column={column.key}>
      <h3>{column.field.label}<span>{column.items.length}/12{!canEditField(column.field) ? ' · Locked' : ''}</span></h3>
      {!column.items.length && <p className="eds-layout-empty">{hideAddControls ? 'Use Content in the left library to add a block.' : 'Drop content here or use the buttons above.'}</p>}
      {column.items.map((item, index) => {
        // A valid item focus already returned ItemSettings above. If undo removed
        // that item, show the surviving column contents instead of an empty list.
        const editable = canEditField(column.field), structural = editable && canChangeLayout
        const itemKey = `${column.key}:${item.id || index}`
        const expanded = openItem === itemKey || (openItem === null && focus?.[1] === column.key && Number(focus[2]) === index)
        const title = rowTextPlain(item.text).trim() || item.label || item.image?.alt || labels[item.kind]
        return <div key={itemKey} className={`eds-layout-item ${hover?.column === column.key && hover.index === index ? 'is-insertion' : ''}`} data-layout-index={index}>
          <div className="eds-layout-item-heading">
            {structural && <button type="button" className="eds-layout-grip" aria-label={`Drag ${inSentence(labels[item.kind])} ${index + 1} in ${column.field.label.toLowerCase()}`} {...bindDrag({ column: column.key, index, item })}><GripVertical size={14} /></button>}
            <button type="button" className="eds-layout-item-title" aria-expanded={expanded} onClick={() => { setOpenItem(expanded ? '' : itemKey); onSelectPath?.(`${column.key}[${index}]`) }}><strong>{labels[item.kind]}</strong><span className={title === labels[item.kind] ? 'sr-only' : undefined}>{title}</span></button>
          </div>
          {expanded && <div className="eds-layout-item-body">
            <fieldset disabled={!editable}>{(keys[item.kind] || []).map(key => {
              const field = itemField(column.field.item_fields.find(f => f.key === key), item.kind)
              return field && <FieldInput key={key} field={field} value={item[key] ?? field.default} tokens={tokens}
                error={fieldError?.(`${column.key}[${index}].${key}`)}
                onChange={value => operation({ type: 'update', column: column.key, index, patch: { [key]: key === 'image' ? { src: value.src || '', alt: value.alt || '', decorative: !!value.decorative } : value }, expectedItem: item })} />
            })}
              <AdvancedContentSettings item={item} disabled={!editable} structural={structural} palette={paletteSwatches(tokens?.color)} error={fieldError?.(`${column.key}[${index}].content`)} productFeeds={productFeeds}
                onChange={content => operation({ type: 'update', column: column.key, index, patch: { content }, expectedItem: item })}
                onConfigure={patch => operation({ type: 'configureNested', column: column.key, index, ...patch, expectedItem: item })} />
            </fieldset>
            {structural && <div className="eds-layout-item-actions">
              <button type="button" aria-label="Move content up" disabled={!index} onClick={() => operation({ type: 'move', fromColumn: column.key, fromIndex: index, toColumn: column.key, toIndex: index - 1, expectedItem: item })}><ArrowUp size={14} /></button>
              <button type="button" aria-label="Move content down" disabled={index === column.items.length - 1} onClick={() => operation({ type: 'move', fromColumn: column.key, fromIndex: index, toColumn: column.key, toIndex: index + 1, expectedItem: item })}><ArrowDown size={14} /></button>
              <button type="button" aria-label="Duplicate content" disabled={column.items.length >= 12} onClick={() => operation({ type: 'duplicate', column: column.key, index, expectedItem: item })}><Copy size={14} /></button>
              <button type="button" aria-label="Remove content" onClick={() => operation({ type: 'remove', column: column.key, index, expectedItem: item })}><Trash2 size={14} /></button>
              {columns.length > 1 && <select aria-label="Move content to column" value="" onChange={event => {
                const target = columns.find(c => c.key === event.target.value)
                if (target) operation({ type: 'move', fromColumn: column.key, fromIndex: index, toColumn: target.key, toIndex: target.items.length, expectedItem: item })
              }}><option value="">Move to…</option>{columns.filter(c => c.key !== column.key).map(c => <option key={c.key} value={c.key} disabled={!canEditField(c.field) || c.items.length >= 12 || (rowColumnOnly(item.kind) && c.nested)}>{c.field.label}</option>)}</select>}
            </div>}
          </div>}
        </div>
      })}
    </section>)}
  </div>
}

const SETTINGS_KEYS = { image: ['image', 'url'], button: ['url'], spacer: ['height'], text: [], divider: [] }
const LINE_HEIGHTS = [1, 1.2, 1.5, 1.8, 2, 2.5, 3]
const SIDES = [['paddingTop', 'Top'], ['paddingRight', 'Right'], ['paddingBottom', 'Bottom'], ['paddingLeft', 'Left']]
const DEFAULT_PADDING = { paddingTop: 12, paddingRight: 16, paddingBottom: 12, paddingLeft: 16 }
const hex = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toUpperCase() : ''

function SettingRow({ label, children, stacked = false }) {
  return <div className={`eds-prop${stacked ? ' is-stacked' : ''}`}><span className="eds-prop-label">{label}</span><div className="eds-prop-control">{children}</div></div>
}

function Stepper({ label, value, placeholder, min, max, start = 0, onChange }) {
  const [draft, setDraft] = useState(null)
  const shown = draft ?? (value ?? '')
  const commit = next => { if (Number.isInteger(next) && next >= min && next <= max) onChange(next) }
  const base = value ?? (placeholder !== '' && Number.isFinite(Number(placeholder)) ? Number(placeholder) : start)
  return <div className="eds-stepper">
    <button type="button" aria-label={`Decrease ${label.toLowerCase()}`} disabled={base <= min} onClick={() => commit(base - 1)}>−</button>
    <input aria-label={label} inputMode="numeric" value={shown} placeholder={placeholder === undefined ? '' : String(placeholder)}
      onChange={event => { setDraft(event.target.value); const next = Number(event.target.value); if (event.target.value.trim() !== '' && Number.isInteger(next)) commit(next) }}
      onBlur={() => setDraft(null)} />
    <button type="button" aria-label={`Increase ${label.toLowerCase()}`} disabled={base >= max} onClick={() => commit(base + 1)}>+</button>
  </div>
}

/**
 * A colour that can also be one of the design system's dynamic colours (Brand styles › Dynamic branding), by the same
 * kind of source choice image and link fields have: own colour, or a dynamic one, which each recipient's platform fills
 * in. With no dynamic colours in the design system it's just the colour field. A brand colour picked from the palette
 * is a reference too, but not a dynamic one, so it stays in the colour field.
 */
function SourcedColorField({ label, value, fallback, palette, onChange, tokens }) {
  const choices = dynamicColourChoices(tokens)
  const reference = choices.some(choice => choice.value === value) ? value : ''
  const field = <ColorField label={label} value={value} fallback={fallback} palette={palette} tokens={tokens} onChange={onChange} />
  if (!choices.length) return field
  const path = brandReference(reference)
  const platforms = path ? brandPlatformsOf(tokens, path) : []
  return <span className="eds-sourced-colour">
    <select aria-label={`${label} source`} value={reference} onChange={event => onChange(event.target.value || null)}>
      <option value="">Own color</option>
      {choices.map(choice => <option key={choice.value} value={choice.value}>{brandBindingLabel(choice.path)} · dynamic</option>)}
    </select>
    {reference ? <span className="cc-field-hint">{platforms.length ? `Each recipient’s color in ${platforms.join(', ')}` : 'Dynamic, with no platform yet'}. Shows {resolveColour(tokens, reference) || 'its fallback'} here.</span>
      : field}
  </span>
}

/**
 * The design system's palette for a text or button colour. A brand colour is stored as a reference to its role
 * ($tokens.color.button_bg), so the email follows the design system when that colour changes; `prefer` picks the role
 * when several share the colour. Roles with a dynamic colour, and colours no role can name, are stored as hex.
 */
function brandSwatches(tokens, prefer = []) {
  const dynamic = new Set(dynamicColourChoices(tokens).map(choice => choice.path))
  const usage = prefer.includes('button_bg') ? 'button' : prefer.includes('border') ? 'border' : prefer.includes('link') ? 'link' : 'text'
  return paletteSwatches(tokens, ({ hex: colour, roles }) => {
    const role = [...prefer, ...roles].find(name => roles.includes(name) && isColourReference(`$tokens.color.${name}`) && !dynamic.has(`color.${name}`))
    return role ? `$tokens.color.${role}` : colour.toLowerCase()
  }, usage)
}

function ColorField({ label, value, fallback, palette, tokens, onChange }) {
  const pop = usePopover()
  const [draft, setDraft] = useState(null)
  // A brand colour shows as its hex code, like any other (24 Nov 2026: not as "Component background").
  const shown = hex(resolveColour(tokens, value)) || hex(fallback) || '#000000'
  return <div className="eds-color-field" ref={pop.box}>
    <button ref={pop.chip} type="button" className="eds-color-chip" aria-label={`Choose ${label.toLowerCase()}`} aria-haspopup="dialog" aria-expanded={pop.open} onClick={pop.toggle}><span style={{ background: shown }} /></button>
    <input aria-label={`${label} hex`} value={draft ?? (hex(resolveColour(tokens, value)) || hex(value) || '')} placeholder={hex(fallback) || 'Brand'}
      onChange={event => { const next = event.target.value.trim(); setDraft(event.target.value); if (/^#[0-9a-f]{6}$/i.test(next)) onChange(next.toLowerCase()) }}
      onBlur={() => setDraft(null)} />
    <ColorPopover pop={pop} label={label}>
      <ColorPicker label={label} value={shown} current={value} palette={palette} onChange={color => onChange(isColourReference(color) ? color : color.toLowerCase())} />
      <div className="eds-color-popover-footer">
        <button type="button" className="eds-setting-link" onClick={() => { onChange(null); pop.close(true) }}>Use brand color</button>
        <button type="button" className="eds-setting-link" onClick={() => pop.close(true)}>Done</button>
      </div>
    </ColorPopover>
  </div>
}

/**
 * Mobile: what a text or button changes on phones only, at the end of its settings and set on the desktop board.
 * Blank values use the desktop ones; × beside a value, or Reset for all of them, goes back to desktop's.
 */
function PhoneItemSettings({ style, isText, brandSize, setStyle, mobileLocked = false }) {
  const phone = style.phone || {}
  const setPhone = (key, value) => {
    const next = { ...phone }
    if (value === null || value === undefined) delete next[key]
    else next[key] = value
    setStyle({ phone: Object.keys(next).length ? next : null })
  }
  const desktopAlign = style.textAlign || 'left'
  // A dot beside the label marks a value that differs on phones; × goes back to desktop's.
  const label = (text, key) => <>{phone[key] !== undefined && <i className="eds-phone-dot" title="Changed on phones" />}{text}</>
  return <section className="cc-sec" aria-label="Mobile settings">
    <h3 className="cc-sec-head">Mobile{Object.keys(phone).length > 0 && <button type="button" className="cc-sec-reset" aria-label="Reset mobile settings" disabled={mobileLocked} onClick={() => setStyle({ phone: null })}>Reset</button>}</h3>
    {mobileLocked && <p className="eds-setting-hint">Mobile styling is locked in Component Studio.</p>}
    <fieldset disabled={mobileLocked} className="eds-phone-settings">
      <BoardProp label={label('Size', 'fontSize')}><span className="cc-prop-control">
        <NumberBox label="Font size on phones" value={phone.fontSize} placeholder={style.fontSize ?? brandSize ?? 16} min={8} max={72} suffix="px" onChange={value => setPhone('fontSize', value)} />
        <PhoneReset label="Font size" value={phone.fontSize} onReset={() => setPhone('fontSize', null)} /></span></BoardProp>
      {isText && <BoardProp label={label('Line height', 'lineHeight')}><span className="cc-prop-control">
        <select aria-label="Line height on phones" value={phone.lineHeight ?? ''} onChange={event => setPhone('lineHeight', event.target.value === '' ? null : Number(event.target.value))}>
          <option value="">Same as desktop</option>{LINE_HEIGHTS.map(value => <option key={value} value={value}>{value.toFixed(1)}</option>)}
        </select>
        <PhoneReset label="Line height" value={phone.lineHeight} onReset={() => setPhone('lineHeight', null)} /></span></BoardProp>}
      <BoardProp label={label('Align', 'textAlign')}><span className="cc-prop-control">
        <div className="eds-segmented">{[['left', AlignLeft], ['center', AlignCenter], ['right', AlignRight], ...(isText ? [['justify', AlignJustify]] : [])].map(([value, Icon]) =>
          <button key={value} type="button" aria-label={`Align ${value} on phones`} aria-pressed={(phone.textAlign ?? desktopAlign) === value} onClick={() => setPhone('textAlign', value === desktopAlign ? null : value)}><Icon size={15} /></button>)}</div>
        <PhoneReset label="Alignment" value={phone.textAlign} onReset={() => setPhone('textAlign', null)} /></span></BoardProp>
      <span className="cc-prop-label">Padding on phones</span>
      <SpacingSides group="Padding on phones" labelOf={side => `${side} padding on phones`} min={0} max={80} valueOf={side => phone[`padding${side}`]}
        placeholderOf={side => style[`padding${side}`] ?? DEFAULT_PADDING[`padding${side}`]} isSet={side => phone[`padding${side}`] !== undefined} onCommit={(side, value) => setPhone(`padding${side}`, value ?? null)}
        afterOf={side => <PhoneReset label={`${side} padding`} value={phone[`padding${side}`]} onReset={() => setPhone(`padding${side}`, null)} />} />
    </fieldset>
  </section>
}

const STYLE_NAMES = { h1: 'Heading 1', h2: 'Heading 2', h3: 'Heading 3', h4: 'Heading 4', h5: 'Heading 5', h6: 'Heading 6', body: 'Body', small: 'Small', nav: 'Navigation', caption: 'Caption', eyebrow: 'Eyebrow', lead: 'Lead', quote: 'Quote' }
// A custom style (Brand styles › Fonts and text) shows its own name.
const textStyleName = (key, value) => (typeof value?.name === 'string' && value.name.trim()) || STYLE_NAMES[key] || key.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase())
/** The design system's named text styles other than body, headings first. */
function designTextStyles(tokens) {
  const rank = key => (/^h(\d)$/.exec(key) ? Number(/^h(\d)$/.exec(key)[1]) : 10)
  return Object.entries(tokens?.type || {}).filter(([key, value]) => key !== 'body' && value && Number.isFinite(value.size)).sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0]))
}

function ItemSettings({ item, index, column, columns, tokens, editable, structural, canEditField, operation, fieldError, onAskAssistant, canChangeFonts = false, onEditTextStyles = null, newButtonStyles = 0, onUpdateBrandStyles = null, hide = [], mobileLocked = false, productFeeds }) {
  const styled = ['text', 'button'].includes(item.kind) && !hide.includes('itemStyle')
  // A row's own picture (a component's, from Component Studio, says where it sits in item.align instead).
  const pictured = item.kind === 'image' && item.align === undefined && !hide.includes('itemStyle')
  const isText = item.kind === 'text'
  const style = normalizedLayoutTextStyle(item)
  const setStyle = patch => operation({ type: 'style', column: column.key, index, patch })
  const update = (key, value) => operation({ type: 'update', column: column.key, index, patch: { [key]: key === 'image' ? { src: value.src || '', alt: value.alt || '', decorative: !!value.decorative } : value }, expectedItem: item })
  // The design system's button styles (Secondary, Outline…): the main button colours are the default.
  const buttonStyles = !isText && Array.isArray(tokens?.button_styles) ? tokens.button_styles : []
  // The chosen style with any dynamic colour shown at its fallback (shared/edsButtonStyles.mjs).
  const chosenButton = buttonStyles.some(candidate => candidate.key === style.buttonStyle) ? buttonStyleOf(tokens, style.buttonStyle) : null
  // The design system's text styles (H1, H3, Small…): body text is the default.
  const textStyles = isText ? designTextStyles(tokens) : []
  const named = style.textStyle ? tokens?.type?.[style.textStyle] : null
  const chooseTextStyle = key => setStyle({ textStyle: key || null, fontFamily: null, fontWeight: null, fontSize: null, lineHeight: null, letterSpacing: null })
  const brandSize = isText ? (named?.size ?? tokens?.type?.body?.size) : tokens?.button?.font_size
  const brandFont = (named?.font || (/^h\d/.test(style.textStyle || '') ? 'heading' : isText ? 'body' : tokens?.button?.font || 'body'))
  const brandFamily = tokens?.font?.[brandFont]?.family || tokens?.font?.body?.family || 'Brand font'
  const phone = style.phone || {}
  // A phone value that differs shows as a teal chip beside the desktop one (the CanvasBlocks board).
  const clearPhone = key => {
    if (mobileLocked) return
    const next = { ...phone }
    delete next[key]
    setStyle({ phone: Object.keys(next).length ? next : null })
  }
  const phonePadding = SIDES.some(([key]) => phone[key] !== undefined)
  const plain = rowTextPlain(item.text).trim()
  return <div className="eds-item-settings cc-board-panel">
    {isText && onAskAssistant && editable && <button type="button" className="eds-write-ai" onClick={() => onAskAssistant(`Rewrite this text so it reads clearly and fits our brand voice. Keep the meaning, roughly the same length and any merge tags:\n\n"${plain}"`)}><Sparkles size={15} aria-hidden="true" />Write with AI</button>}
    {item.kind === 'button' && <p className="eds-setting-lead">Click the button label in the email to edit the words.</p>}
    <fieldset disabled={!editable}>
      {styled && <section className="cc-sec"><h3>Typography</h3>
        {textStyles.length > 0 && <BoardProp label="Style">
          <select aria-label="Text style" value={style.textStyle || ''} onChange={event => chooseTextStyle(event.target.value)}>
            <option value="">Body</option>
            {textStyles.map(([key, value]) => <option key={key} value={key}>{textStyleName(key, value)} · {value.size}px</option>)}
          </select>
        </BoardProp>}
        {textStyles.length > 0 && canChangeFonts && onEditTextStyles && <button type="button" className="cc-sec-link" onClick={onEditTextStyles}>Edit text styles for every email</button>}
        {/* Fonts belong to the design system: people who manage it can override one here. */}
        <BoardProp label="Font">
          {canChangeFonts || style.fontFamily
            ? <FontPicker value={style.fontFamily} brandFamily={brandFamily} disabled={!canChangeFonts}
              onChange={family => setStyle({ fontFamily: family, ...(googleFont(family) ? {} : { fontFallback: null }) })} />
            : <span className="cc-prop-locked" title="Fonts come from the design system. Ask a design system admin to change them."><Lock size={12} aria-hidden="true" />{brandFamily}</span>}
        </BoardProp>
        {/* A Google font needs a web-safe stand-in for inboxes that don't load web fonts (Outlook on Windows, some Gmail). */}
        {googleFont(style.fontFamily) && <BoardProp label="Fallback">
          <select aria-label="Fallback font" value={style.fontFallback || ''} disabled={!canChangeFonts} title="Shown where web fonts don't load, like Outlook on Windows"
            onChange={event => setStyle({ fontFallback: event.target.value || null })}>
            <option value="">{googleFont(style.fontFamily).fallback} (closest match)</option>
            {LAYOUT_FONT_FAMILIES.filter(font => font !== googleFont(style.fontFamily).fallback).map(font => <option key={font} value={font}>{font}</option>)}
          </select>
        </BoardProp>}
        <BoardProp label="Weight">
          <select aria-label="Font weight" value={style.fontWeight || ''} onChange={event => setStyle({ fontWeight: event.target.value || null })}>
            <option value="">{named ? 'From style' : 'Brand weight'}</option><option value="normal">Regular</option><option value="bold">Bold</option>
          </select>
        </BoardProp>
        <BoardProp label="Size"><span className="cc-prop-control">
          <NumberBox label="Font size" value={style.fontSize} placeholder={brandSize ?? 16} min={8} max={72} suffix="px" onChange={value => setStyle({ fontSize: value })} />
          {phone.fontSize !== undefined && <PhoneChip disabled={mobileLocked} value={phone.fontSize} label="size" onReset={() => clearPhone('fontSize')} />}</span></BoardProp>
        {isText && <BoardProp label="Line height"><span className="cc-prop-control">
          {/* An exact line height in px (a detached component's 32px) shows as itself; picking a multiple replaces it. */}
          <select aria-label="Line height" value={style.lineHeightPx !== undefined ? `px:${style.lineHeightPx}` : style.lineHeight ?? ''} onChange={event => { const value = event.target.value; if (value.startsWith('px:')) return; setStyle({ lineHeight: value === '' ? null : Number(value), lineHeightPx: null }) }}>
            <option value="">{named ? 'From style' : 'Brand'}</option>{style.lineHeightPx !== undefined && <option value={`px:${style.lineHeightPx}`}>{style.lineHeightPx}px</option>}{LINE_HEIGHTS.map(value => <option key={value} value={value}>{value.toFixed(1)}</option>)}
          </select>
          {phone.lineHeight !== undefined && <PhoneChip disabled={mobileLocked} value={phone.lineHeight.toFixed(1)} label="line height" onReset={() => clearPhone('lineHeight')} />}</span></BoardProp>}
        <BoardProp label="Align"><span className="cc-prop-control">
          <div className="eds-segmented">{[['left', AlignLeft], ['center', AlignCenter], ['right', AlignRight], ...(isText ? [['justify', AlignJustify]] : [])].map(([value, Icon]) =>
            <button key={value} type="button" aria-label={`Align ${value}`} aria-pressed={(style.textAlign || 'left') === value} onClick={() => setStyle({ textAlign: value })}><Icon size={15} /></button>)}</div>
          {phone.textAlign && <PhoneChip disabled={mobileLocked} value={<AlignIcon value={phone.textAlign} />} label="alignment" onReset={() => clearPhone('textAlign')} />}</span></BoardProp>
        <BoardProp label="Letter spacing"><NumberBox label="Letter spacing" value={style.letterSpacing} placeholder={0} min={-5} max={20} suffix="px" onChange={value => setStyle({ letterSpacing: value })} /></BoardProp>
        {isText && !hide.includes('direction') && <BoardProp label="Direction">
          <div className="eds-segmented">{[['ltr', 'Left to right', 'LTR'], ['rtl', 'Right to left', 'RTL']].map(([value, name, short]) =>
            <button key={value} type="button" aria-label={name} aria-pressed={(style.direction || 'ltr') === value} onClick={() => setStyle({ direction: value === 'ltr' ? null : value })}>{short}</button>)}</div>
        </BoardProp>}
      </section>}
      {styled && (!hide.includes('colors') || buttonStyles.length > 0 || (isText && !hide.includes('linkColor'))) && <section className="cc-sec"><h3>{hide.includes('colors') ? 'Button style' : 'Color'}</h3>
        {buttonStyles.length > 0 && <BoardProp label="Style"><span className="cc-prop-control">
          <select aria-label="Button style" value={chosenButton?.key || ''} onChange={event => setStyle({ buttonStyle: event.target.value || null, color: null })}>
            <option value="">Main</option>{buttonStyles.map(option => <option key={option.key} value={option.key}>{option.name}</option>)}
          </select></span></BoardProp>}
        {!isText && newButtonStyles > 0 && <span className="cc-field-hint eds-brand-update"><span>{newButtonStyles === 1 ? 'A new button style in your design system isn’t' : `${newButtonStyles} new button styles in your design system aren’t`} in this email yet.</span>{onUpdateBrandStyles && <button type="button" className="eds-setting-link" onClick={onUpdateBrandStyles}>Update brand styles</button>}</span>}
        {/* A button's own fill and outline win over its style; each, and its text, can be a dynamic colour. */}
        {!isText && !hide.includes('colors') && <BoardProp label="Fill"><SourcedColorField label="Button fill" value={style.backgroundColor} fallback={chosenButton?.bg || tokens?.color?.button_bg} palette={brandSwatches(tokens, ['button_bg'])} tokens={tokens} onChange={backgroundColor => setStyle({ backgroundColor })} /></BoardProp>}
        {!hide.includes('colors') && <BoardProp label="Text"><SourcedColorField label="Text color" value={style.color} fallback={isText ? tokens?.color?.text : chosenButton?.text || tokens?.color?.button_text} palette={brandSwatches(tokens, [isText ? 'text' : 'button_text'])} tokens={tokens} onChange={color => setStyle({ color })} /></BoardProp>}
        {!isText && !hide.includes('colors') && <BoardProp label="Outline"><SourcedColorField label="Button outline" value={style.borderColor} fallback={chosenButton?.border} palette={brandSwatches(tokens, ['border'])} tokens={tokens} onChange={borderColor => setStyle({ borderColor })} /></BoardProp>}
        {isText && !hide.includes('linkColor') && <BoardProp label="Links"><SourcedColorField label="Link color" value={style.linkColor} fallback={tokens?.color?.link} palette={brandSwatches(tokens, ['link'])} tokens={tokens} onChange={linkColor => setStyle({ linkColor })} /></BoardProp>}
      </section>}
      {(SETTINGS_KEYS[item.kind] || []).some(key => column.field.item_fields.some(f => f.key === key)) && <section className="cc-sec">
        {(SETTINGS_KEYS[item.kind] || []).map(key => {
          const field = itemField(column.field.item_fields.find(f => f.key === key), item.kind)
          return field && <div key={key} className="eds-setting"><FieldInput field={field} value={item[key] ?? field.default} tokens={tokens} error={fieldError?.(`${column.key}[${index}].${key}`)} onChange={value => update(key, value)} /></div>
        })}
      </section>}
      {/* A component's own picture says where it sits across its column (studioCanvas.js readItem). */}
      {item.kind === 'image' && ['left', 'center', 'right'].includes(item.align) && <section className="cc-sec"><h3>Layout</h3>
        <BoardProp label="Align"><div className="eds-segmented" role="group" aria-label="Image alignment">{[['left', AlignLeft], ['center', AlignCenter], ['right', AlignRight]].map(([value, Icon]) =>
          <button key={value} type="button" aria-label={`Align ${value}`} aria-pressed={item.align === value} onClick={() => setStyle({ textAlign: value })}><Icon size={15} /></button>)}</div></BoardProp>
      </section>}
      {/* A row's picture: where it sits, its width (none: the column's), its corners, the space round it (24 Nov 2026). */}
      {pictured && <section className="cc-sec"><h3>Picture</h3>
        <BoardProp label="Align"><div className="eds-segmented" role="group" aria-label="Picture alignment">{[['left', AlignLeft], ['center', AlignCenter], ['right', AlignRight]].map(([value, Icon]) =>
          <button key={value} type="button" aria-label={`Align ${value}`} aria-pressed={(style.textAlign || 'center') === value} onClick={() => setStyle({ textAlign: value === 'center' ? null : value })}><Icon size={15} /></button>)}</div></BoardProp>
        <BoardProp label="Width"><NumberBox label="Picture width" value={style.imageWidth} placeholder="Full" min={16} max={Math.min(1200, Number(tokens?.layout?.width) || 640)} suffix="px" onChange={value => setStyle({ imageWidth: value ?? null })} /></BoardProp>
        <BoardProp label="Corners"><NumberBox label="Picture corners" value={style.borderRadius} placeholder={0} min={0} max={100} suffix="px" onChange={value => setStyle({ borderRadius: value ?? null })} /></BoardProp>
      </section>}
      {pictured && <section className="cc-sec"><h3>Padding</h3>
        <SpacingSides min={0} max={80} valueOf={side => style[`padding${side}`]} placeholderOf={side => DEFAULT_PADDING[`padding${side}`]} onCommit={(side, value) => setStyle({ [`padding${side}`]: value ?? null })} />
      </section>}
      {pictured && !hide.includes('itemShowOn') && <section className="cc-sec"><h3>Show on</h3><ShowOn value={style.showOn} disabled={mobileLocked} onChange={value => setStyle({ showOn: value ?? null })} /></section>}
      <AdvancedContentSettings item={item} disabled={!editable} structural={structural} palette={paletteSwatches(tokens?.color)} error={fieldError?.(`${column.key}[${index}].content`)} productFeeds={productFeeds}
        onChange={content => update('content', content)}
        onConfigure={patch => operation({ type: 'configureNested', column: column.key, index, ...patch, expectedItem: item })} />
      {item.kind === 'divider' && <p className="eds-setting-hint">Dividers use your design system’s line style.</p>}
      {styled && <section className="cc-sec"><h3>Padding</h3>
        <SpacingSides min={0} max={80} valueOf={side => style[`padding${side}`]} placeholderOf={side => DEFAULT_PADDING[`padding${side}`]} onCommit={(side, value) => setStyle({ [`padding${side}`]: value ?? null })} />
        {phonePadding && <div className="cc-phone-note"><Smartphone size={12} aria-hidden="true" />Phones use {SIDES.map(([key]) => phone[key] ?? style[key] ?? DEFAULT_PADDING[key]).join(' · ')}
          <button type="button" aria-label="Use desktop padding on phones" title="Use desktop padding on phones" disabled={mobileLocked} onClick={() => { const next = { ...phone }; SIDES.forEach(([key]) => delete next[key]); setStyle({ phone: Object.keys(next).length ? next : null }) }}><X size={12} /></button></div>}
      </section>}
      {styled && !isText && <ButtonSize style={style} tokens={tokens} setStyle={setStyle} size={item.button_size} />}
      {/* A box round the words, tight to them (a coupon code): its border and the room inside it (24 Nov 2026). */}
      {styled && isText && <section className="cc-sec"><h3>Box</h3>
        <BoardProp label="Border"><select aria-label="Box border" value={style.boxBorderStyle || ''} onChange={event => setStyle(event.target.value ? { boxBorderStyle: event.target.value, boxBorderWidth: style.boxBorderWidth ?? 2 } : { boxBorderStyle: null, boxBorderWidth: null, boxBorderColor: null, boxPaddingY: null, boxPaddingX: null })}>
          <option value="">None</option><option value="solid">Solid</option><option value="dashed">Dashed</option><option value="dotted">Dotted</option></select></BoardProp>
        {style.boxBorderStyle && <BoardProp label="Width"><NumberBox label="Box border width" value={style.boxBorderWidth} placeholder={2} min={1} max={8} suffix="px" onChange={value => setStyle({ boxBorderWidth: value ?? null })} /></BoardProp>}
        {style.boxBorderStyle && !hide.includes('colors') && <BoardProp label="Color"><SourcedColorField label="Box border color" value={style.boxBorderColor} fallback={style.color || tokens?.color?.text} palette={brandSwatches(tokens, ['text'])} tokens={tokens} onChange={boxBorderColor => setStyle({ boxBorderColor })} /></BoardProp>}
        {style.boxBorderStyle && <BoardProp label="Inside"><span className="cc-prop-control">
          <NumberBox label="Box padding top and bottom" value={style.boxPaddingY} placeholder={10} min={0} max={40} suffix="px" onChange={value => setStyle({ boxPaddingY: value ?? null })} />
          <NumberBox label="Box padding sides" value={style.boxPaddingX} placeholder={20} min={0} max={60} suffix="px" onChange={value => setStyle({ boxPaddingX: value ?? null })} /></span></BoardProp>}
      </section>}
      {styled && !hide.includes('itemShowOn') && <section className="cc-sec"><h3>Show on</h3><ShowOn value={style.showOn} disabled={mobileLocked} onChange={value => setStyle({ showOn: value ?? null })} /></section>}
      {styled && !hide.includes('itemPhone') && <PhoneItemSettings style={style} isText={isText} brandSize={brandSize} setStyle={setStyle} mobileLocked={mobileLocked} />}
    </fieldset>
    {!editable && <p className="eds-setting-hint">This column is locked by the template.</p>}
    {structural && <section className="cc-sec"><h3>Arrange</h3>
      <BoardProp label="Order">
        <div className="eds-segmented">
          <button type="button" aria-label="Move content up" disabled={!index} onClick={() => operation({ type: 'move', fromColumn: column.key, fromIndex: index, toColumn: column.key, toIndex: index - 1, expectedItem: item })}><ArrowUp size={15} /></button>
          <button type="button" aria-label="Move content down" disabled={index === column.items.length - 1} onClick={() => operation({ type: 'move', fromColumn: column.key, fromIndex: index, toColumn: column.key, toIndex: index + 1, expectedItem: item })}><ArrowDown size={15} /></button>
        </div>
      </BoardProp>
      {columns.length > 1 && <BoardProp label="Column">
        <select aria-label="Move content to column" value={column.key} onChange={event => {
          const target = columns.find(c => c.key === event.target.value)
          if (target && target.key !== column.key) operation({ type: 'move', fromColumn: column.key, fromIndex: index, toColumn: target.key, toIndex: target.items.length, expectedItem: item })
        }}>{columns.map(c => <option key={c.key} value={c.key} disabled={c.key !== column.key && (!canEditField(c.field) || c.items.length >= 12 || (rowColumnOnly(item.kind) && c.nested))}>{c.field.label}</option>)}</select>
      </BoardProp>}
    </section>}
  </div>
}

/**
 * The button itself: its width, and the room inside it. Padding above is the space around it. Left alone, each follows Brand styles.
 * `size` comes with a component template's button (studioCanvas.js's buttonSizeOf): a width of its own that is neither Auto nor
 * Full width, and its width on phones, set here beside the desktop one.
 */
function ButtonSize({ style, tokens, setStyle, size = null }) {
  const brandWidth = tokens?.button?.width === 'full' ? 'full' : 'auto'
  const width = size?.fixed ? null : style.buttonWidth || brandWidth
  const phone = size?.phone
  return <section className="cc-sec"><h3>Button size</h3>
    <BoardProp label="Width"><div className="eds-show-on" role="group" aria-label="Button width">
      {[['auto', 'Auto'], ['full', 'Full width']].map(([key, label]) => <button key={key} type="button" aria-pressed={width === key}
        onClick={() => setStyle({ buttonWidth: key === brandWidth ? null : key })}>{label}</button>)}
    </div></BoardProp>
    {/^\d+(?:\.\d+)?(?:px|%)$/.test(size?.fixed || '') && <p className="eds-setting-hint">This button is {size.fixed} wide.</p>}
    {phone && <BoardProp label="Full width on phones"><div className="eds-show-on" role="group" aria-label="Full width on phones">
      {[[true, 'Yes'], [false, 'No']].map(([on, label]) => <button key={label} type="button" aria-pressed={phone.full === on} disabled={phone.always || phone.locked}
        title={phone.locked ? 'Mobile styling is locked in Permissions.' : undefined}
        onClick={() => { if (phone.full !== on) setStyle({ phoneButtonWidth: on ? 'full' : null }) }}>{label}</button>)}
    </div></BoardProp>}
    <BoardProp label="Top and bottom"><NumberBox label="Button padding top and bottom" value={style.innerPaddingY ?? size?.own?.y ?? undefined} placeholder={tokens?.button?.padding_y ?? 12} min={4} max={30} suffix="px" onChange={value => setStyle({ innerPaddingY: value })} /></BoardProp>
    <BoardProp label="Sides"><NumberBox label="Button padding sides" value={style.innerPaddingX ?? size?.own?.x ?? undefined} placeholder={tokens?.button?.padding_x ?? 24} min={0} max={60} suffix="px" onChange={value => setStyle({ innerPaddingX: value })} /></BoardProp>
    {size?.own?.y === 0 && style.innerPaddingY === undefined && <p className="eds-setting-hint">This button has no padding top and bottom, so it shows as a thin strip.</p>}
  </section>
}

function BoardProp({ label, children }) {
  return <div className="cc-prop"><span className="cc-prop-label">{label}</span>{children}</div>
}

/** The board's size and spacing boxes (font size, letter spacing, button padding): the shared spacing field. Blank goes back to the brand value. */
function NumberBox({ label, value, placeholder, min, max, suffix, onChange }) {
  return <SpacingField label={label} value={value} placeholder={placeholder} min={min} max={max} suffix={suffix} onCommit={next => onChange(next ?? null)} />
}

function AlignIcon({ value }) {
  const Icon = { left: AlignLeft, center: AlignCenter, right: AlignRight, justify: AlignJustify }[value] || AlignLeft
  return <Icon size={13} aria-label={value} />
}

/** "Different on phones": the phone value in teal, and a way back to the desktop one. */
function PhoneChip({ value, label, onReset, disabled }) {
  return <span className="cc-phone-chip" title="Different on phones"><Smartphone size={12} aria-hidden="true" />{value}
    <button type="button" aria-label={`Use the desktop ${label} on phones`} disabled={disabled} onClick={onReset}><X size={12} /></button></span>
}
