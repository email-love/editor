import ComponentResponsivePanel from './ComponentResponsivePanel'
import { declaresResponsiveStyle } from '../../../../../shared/edsResponsiveStyle.mjs'
import { useContext, useEffect, useRef, useState } from 'react'
import { X, Lock, AlertTriangle, RefreshCw, Copy, Trash2, Code2, Type, Columns2, Rss, ImageIcon, RectangleHorizontal, List, CornerLeftUp, Braces } from 'lucide-react'
import { ComponentIcon } from './componentIcon'
import { EditorTools, FieldInput, LockedField } from './fields'
import { groupKeys, parsePath, productPatch } from './parts'
import LayoutContentPanel from './LayoutContentPanel'
import LayoutStylePanel from './LayoutStylePanel'
import SpaceAboveSection from './SpaceAboveSection'
import PaddingSection from './PaddingSection'
import { isLayoutComponent, layoutContentColumns, layoutPathInfo } from './layoutContent'
import { CONTENT_LABELS } from '../../../../../shared/edsContent.mjs'
import { elementOf, isShowSwitch } from '../../../../../shared/edsOptionalParts.mjs'
import { componentLogic } from '../../../../../shared/edsTemplateLogic.mjs'
import { notify } from '../../ui/Feedback'
import { VariantNote } from './variantNotes'
import IconSwap from './IconSwap'
import { designSystemIcons, isIconField } from './iconChoices'
import { colorPropertyLabel } from '../../../../../shared/edsColorPropertyLabels.mjs'
import { unusedContentKeys } from '../../../../../shared/edsUnusedFields.mjs'

const KIND_ICONS = { image: ImageIcon, button: RectangleHorizontal, text: Type, item: List }

/**
 * The inspector for the selection: a block (its content, which parts show, who sees it) or one
 * element in it clicked on the email (an image, a button, some text), and anything the checks
 * found on the block (Checks). An element reads top down: what it is and the component it's in,
 * its own settings, the block's other content, then the parts that can be switched off.
 *
 * props: block, component, index, ds, valueOf(field), setField(key, value), fieldError(key), visible(field),
 *        lockedHere(field), isTemplate, readOnly, checks: [{level, message}], update: {to} | null, onReviewUpdate, onClose,
 *        focusPath (the element's field path, or null for the block), onSelectPart(path), onClearFocus,
 *        parts: { fields, off: Set, shown(field), disabled(field), onChange(key, shown),
 *                 blocks: [{ key, label, keys, state: 'on' | 'off' | 'some', disabled }], onBlockChange(key, shown),
 *                 ordered: the component names its properties: blocks are its switches, in their order } | null
 */
export default function BlockInspector({ block, component, index, ds, valueOf, setField, setFields, fieldError, visible, lockedHere, isTemplate, readOnly, readOnlyReason = null, layoutFixed = false, checks = [], update, onReviewUpdate, onClose, focusPath = null, onClearFocus, onSelectPart, layoutEditor, onEditCanvas, actions, inlineFields = [], beforeFields = null, footer = null, contextLabel = '', responsive = null, showWhen = null, spaceAbove = null, padding = null, buttonStyle = null, parts = null, note = null }) {
  const { ShowWhen, FillFromFeed } = useContext(EditorTools).features || {}
  const [tab, setTab] = useState('content')
  const [filling, setFilling] = useState(false)
  const scroller = useRef(null)
  const focus = parsePath(focusPath)
  const focusIndex = focus && focus.index !== null ? focus.index : null
  useEffect(() => {
    if (focusPath) setTab('content')
    scroller.current?.scrollTo?.({ top: 0 })
  }, [focusPath])
  const editableRow = isLayoutComponent(component) && layoutEditor
  // A component's phone settings: its Mobile group, at the end of the panel (rows keep theirs in their own settings).
  const responsivePanel = !!responsive && !!layoutEditor && !!component && !editableRow && !declaresResponsiveStyle(component)
  const rowCount = Number(/^ueds_layout_([1-6])$/.exec(block.component || '')?.[1] || 1)
  const rowSelection = editableRow && layoutPathInfo(focusPath)
  const itemColumn = rowSelection && layoutContentColumns(component, block.fields).find(column => column.key === rowSelection.column)
  const selectedItem = rowSelection?.index !== undefined ? itemColumn?.items[rowSelection.index] : null
  const rowSettings = editableRow && component.localLayoutSupported === true && !selectedItem && !itemColumn?.nested
  const selectionTitle = selectedItem ? `${CONTENT_LABELS[selectedItem.kind] || selectedItem.kind} properties` : itemColumn ? itemColumn.field.label : null
  const itemIndex = selectedItem ? rowSelection.index : null
  const itemActions = selectedItem && layoutEditor?.canChangeLayout && layoutEditor.canEditField(itemColumn.field) && !readOnly ? <div className="eds-inspector-actions" role="toolbar" aria-label="Selected content actions">
    <button type="button" className="eds-tool-icon" disabled={itemColumn.items.length >= 12} onClick={() => layoutEditor.onOperation(block.id, { type: 'duplicate', column: itemColumn.key, index: itemIndex, expectedItem: selectedItem })} aria-label="Duplicate this content" title="Duplicate"><Copy size={16} /></button>
    <button type="button" className="eds-tool-icon" onClick={() => layoutEditor.onOperation(block.id, { type: 'remove', column: itemColumn.key, index: itemIndex, expectedItem: selectedItem })} aria-label="Delete this content" title="Delete"><Trash2 size={16} /></button>
  </div> : null
  // A part switched off in this section, and a link only it uses, have nothing to fill in until it's switched back on.
  const off = parts?.off || new Set()
  // Words, pictures and links its design no longer uses (left behind when parts were removed in Component Studio) draw
  // nothing, so they aren't offered (shared/edsUnusedFields.mjs).
  const unused = component ? unusedContentKeys(component) : new Set()
  const shownOrSwitch = component ? component.fields.filter(visible).filter(f => !editableRow || !/^column_\d+$/.test(f.key)).filter(f => !off.has(f.key) && !unused.has(f.key)) : []
  const switchFields = editableRow ? [] : shownOrSwitch.filter(f => isShowSwitch(f, component))
  const allFields = shownOrSwitch.filter(f => !switchFields.includes(f))
  // Show in this email: the optional parts and the component's own switches, in the component's order. A repeated block
  // has one switch, where its first field is; its fields have none of their own (17 Nov).
  const blockOfField = new Map((parts?.blocks || []).flatMap(item => item.keys.map(key => [key, item])))
  const blockToggle = item => ({ key: item.key, label: item.label, on: item.state !== 'off', some: item.state === 'some', keys: item.keys,
    disabled: readOnly || item.disabled, change: on => parts.onBlockChange(item.key, on) })
  const switchToggle = f => {
    const label = (f.label || f.key).replace(/^show\s+/i, '').replace(/^./, letter => letter.toUpperCase())
    return { key: f.key, label, on: !!valueOf(f), disabled: readOnly || lockedHere(f), change: on => setField(f.key, on) }
  }
  // A component that names its properties (Component Studio › Properties): those, in its order, then its own switches.
  const toggles = !component || editableRow ? [] : parts?.ordered ? [...parts.blocks.map(blockToggle), ...component.fields.filter(f => switchFields.includes(f)).map(switchToggle)] : component.fields.flatMap(f => {
    const inBlock = blockOfField.get(f.key)
    if (inBlock) return inBlock.keys[0] !== f.key ? [] : [blockToggle(inBlock)]
    if (parts?.fields.includes(f)) {
      const label = elementOf(component, f.key)?.label || f.label || f.key
      return [{ key: f.key, label, on: parts.shown(f), disabled: readOnly || parts.disabled(f), change: on => parts.onChange(f.key, on) }]
    }
    if (!switchFields.includes(f)) return []
    return [switchToggle(f)]
  })
  // The element clicked on the email: its own settings first, then the rest of the block.
  const focusField = !editableRow && focus && component?.fields.find(f => f.key === focus.key)
  const element = !focusField ? null : focusIndex !== null
    ? { kind: 'item', label: `${focusField.label || focusField.key} · item ${focusIndex + 1}`, main: focusField.key, keys: [focusField.key] }
    : elementOf(component, focusField.key)
  const elementFields = element ? allFields.filter(f => element.keys.includes(f.key)) : []
  const isCanvasField = f => !!onEditCanvas && inlineFields.includes(f.key) && ['text', 'rich_text'].includes(f.type) && !lockedHere(f) && !readOnly
  // Fields with active canvas bindings are edited directly in the email.
  // Fields without a binding keep their sidebar input.
  const canvasFields = (element ? elementFields : allFields).filter(isCanvasField)
  // Icons, as Figma swaps an instance: with the component selected, each icon picture is a row at the top with the design
  // system's icons to choose from. Clicking the icon on the email still opens all its settings (its words, its link).
  const iconFields = !element && component && !editableRow ? allFields.filter(f => isIconField(f, component)) : []
  const shownFields = (element ? elementFields : allFields).filter(f => !canvasFields.includes(f) && !iconFields.includes(f))
  // The block's other content, one row per element (its main part), to select it on the email.
  const otherElements = !element || element.kind === 'item' ? [] : [...new Map(allFields.filter(f => !element.keys.includes(f.key))
    .map(f => [f, elementOf(component, f.key)]).filter(([f, other]) => other && other.kind !== 'part' && other.main === f.key && !element.keys.includes(other.main))
    .map(([f, other]) => [other.main, { ...other, field: f }])).values()]
  // Text is picked by putting the caret in it on the email; anything else is selected.
  const pickOther = other => {
    if (other.kind === 'text' && isCanvasField(other.field) && onEditCanvas(other.main) === true) return
    onSelectPart?.(other.main)
  }
  const onFieldChange = (f) => (v, product) => {
    if (f.type === 'image' && product && setFields) {
      // A Mise product: the name, price, button and link next to the image follow it
      const group = groupKeys(component.fields, f.key)
      const fields = group ? component.fields.filter((x) => group.includes(x.key)) : component.fields
      const values = Object.fromEntries(fields.map((x) => [x.key, valueOf(x)]))
      const { patch, filled } = productPatch(fields.filter((x) => !lockedHere(x)), values, f.key, product)
      setFields({ [f.key]: v, ...patch })
      if (filled.length) notify(`Filled ${filled.join(', ')} from Mise.`, 'success', 'Product copy added')
      return
    }
    setField(f.key, v)
  }
  const fieldBlock = f => lockedHere(f) || readOnly ? (
    <div key={`${block.id}-${f.key}`}><LockedField field={{ ...f, label: colorPropertyLabel(component, f) }} value={valueOf(f)} reason={lockedHere(f) ? 'Set by the template' : 'View only'} /><VariantNote at={`${block.id}/${f.key}`} value={block.fields?.[f.key]} quiet /></div>
  ) : (
    <div key={`${block.id}-${f.key}`}>
      {/* In an email a component's list can gain or lose rows, but only the design system sets their order. */}
      {<FieldInput field={{ ...f, label: colorPropertyLabel(component, f) }} value={valueOf(f)} tokens={ds.tokens} error={fieldError(f.key)} focusIndex={f.type === 'list' && focus?.key === f.key ? focusIndex : null} reorder={false} template={component?.template} onChange={onFieldChange(f)} />}
      <VariantNote at={`${block.id}/${f.key}`} value={block.fields?.[f.key]} />
      {isTemplate && f.locked && (
        <p className="text-caption text-zinc-500 mt-1 flex items-center gap-1"><Lock className="w-3 h-3" /> Locked in emails made from this template: what you set here is what they send</p>
      )}
    </div>
  )
  // A component linked to a data feed (Component Studio › Settings) fills from it, reviewed first.
  const feedLink = FillFromFeed && component && !readOnly && !editableRow ? ds?.feedLinks?.[component.key] : null
  const tabs = [['content', rowSettings ? 'Settings' : 'Fields'], ['checks', `Checks${checks.length ? ` (${checks.length})` : ''}`]]
  const KindIcon = element && KIND_ICONS[element.kind]
  // ESP logic the component holds (a footer by locale): previews show one version, the export keeps the code.
  const logic = component && !editableRow ? componentLogic(component, block.fields) : null
  const elementOff = !!element && off.has(element.main)
  // Show in this email: Figma-style switches for the parts the component lets marketers turn off. With the component
  // selected they come first, under its name, as Figma shows an instance's properties; with one of its elements selected,
  // after that element's own settings.
  const togglesSection = tab === 'content' && toggles.length > 0 && <div className="cc-sec eds-optional-parts">
    <h4>Show in this email</h4>
    {parts && <VariantNote at={`${block.id}/parts`} value={block.fields?.parts} quiet />}
    {toggles.map(({ key, label, on, some, keys, disabled, change }) => (
      <div key={key} className={`eds-optional-part${(keys ? keys.some(item => element?.keys.includes(item)) : element?.keys.includes(key)) ? ' is-current' : ''}`}>
        <span>{label}{!on && <small>Not in this email</small>}{some && <small>Some of its parts are hidden</small>}</span>
        <button type="button" role="switch" aria-checked={on} aria-label={`Show ${label}`} disabled={disabled} className={`eds-part-switch${on ? ' is-on' : ''}`} onClick={() => change(!on)}><span /></button>
      </div>
    ))}
  </div>
  const iconsSection = tab === 'content' && iconFields.length > 0 && <div className="cc-sec eds-icon-swaps">
    <h4>Icons</h4>
    {(() => {
      const icons = designSystemIcons(ds?.components, iconFields.map(f => ({ value: valueOf(f), name: `${component.name} · ${f.label || f.key}` })), ds?.source?.iconLibrary?.items)
      return iconFields.map(f => <IconSwap key={f.key} label={f.label || f.key} value={valueOf(f)} icons={icons} tokens={ds?.tokens}
        disabled={readOnly || lockedHere(f)} onChange={value => setField(f.key, value)} />)
    })()}
  </div>
  return (
    <div className="eds-fields-inspector">
      <div className="eds-fields-header">
        {/* The board's header: what is selected, and where it sits. */}
        <span className={`cc-head-icon${editableRow ? selectedItem ? ' is-item' : '' : element ? ' is-item' : ' is-component'}`} aria-hidden="true">
          {editableRow ? selectedItem ? selectedItem.kind === 'html' ? <Code2 size={14} /> : selectedItem.kind === 'product_feed' ? <Rss size={14} /> : <Type size={14} /> : <Columns2 size={14} /> : KindIcon ? <KindIcon size={14} /> : <ComponentIcon size={13} />}
        </span>
        <div className="flex-1 min-w-0">
          <h2 className="text-title text-zinc-900 truncate">{editableRow && !selectionTitle ? `Row · ${rowCount} ${rowCount === 1 ? 'column' : 'columns'}` : selectionTitle?.replace(/ properties$/, '') || element?.label || component?.name || `Missing module: ${block.component}`}</h2>
          {/* Under the title: where the selection sits. Not the email's name (2026-11-06). */}
          {(!editableRow || selectionTitle) && <p className="eds-fields-meta truncate">{editableRow ? `Row · ${rowCount} ${rowCount === 1 ? 'column' : 'columns'}` : element ? `In ${component.name}` : `${isTemplate ? 'Template section' : 'Component'} · v${block.version || 1}`}</p>}
        </div>
        {actions || itemActions}
        {onClose && (
          <button type="button" className="p-1 rounded hover:bg-zinc-100" aria-label="Close inspector" onClick={onClose}><X className="w-4 h-4 text-zinc-500" /></button>
        )}
      </div>
      {rowSelection && <div className="eds-select-row"><button type="button" onClick={onClearFocus}><span aria-hidden="true">↖</span>Select row</button></div>}
      {element && <div className="eds-select-row"><button type="button" onClick={onClearFocus}><CornerLeftUp size={12} aria-hidden="true" />Select {isTemplate ? 'section' : 'component'}</button></div>}
      {checks.length > 0 && <div className="px-4 flex border-b border-zinc-200" role="tablist" aria-label="Section">
        {tabs.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`px-3 py-2 text-small -mb-px border-b-2 ${tab === k ? 'border-primary text-zinc-900 font-medium' : 'border-transparent text-zinc-500 hover:text-zinc-800'}`}>
            {label}
          </button>
        ))}
      </div>}
      {readOnly && (
        <p className="px-4 py-2 text-caption text-zinc-600 bg-zinc-50 flex items-center gap-1.5"><Lock className="w-3.5 h-3.5" /> {readOnlyReason || 'Your workspace role allows viewing, but not editing.'}</p>
      )}
      {update && (
        <div className="cc-update-note">
          <i aria-hidden="true" />
          <span>Version {update.to} of this component is available.</span>
          <button type="button" onClick={onReviewUpdate}>Review</button>
        </div>
      )}
      <div ref={scroller} className="eds-fields-scroll">
        {/* Show in this email first, whether the whole section or one of its parts is selected (15 Nov). */}
        {togglesSection}
        {iconsSection}
        {tab === 'content' && logic && !focusPath && <div className="eds-logic-note">
          <p><Braces size={12} aria-hidden="true" />{logic.label}</p>
          {logic.branches.length > 1 && <ul aria-label="Versions">{logic.branches.map((branch, i) => <li key={i} className={branch.shown ? 'is-shown' : ''}><span>{branch.label}</span>{branch.shown && <small>In the preview</small>}</li>)}</ul>}
        </div>}
        {tab === 'content' && elementOff && <p className="eds-element-off">{element.label} is switched off in this email.</p>}
        {tab === 'content' && canvasFields.map(f => <VariantNote key={f.key} at={`${block.id}/${f.key}`} value={block.fields?.[f.key]} label={`${f.label}: `} quiet />)}
        {tab === 'content' && !component && (
          <p className="text-small text-red-600">This block uses a module that's no longer in the design system ({block.component}). Remove it or replace it.</p>
        )}
        {tab === 'content' && beforeFields}
        {tab === 'content' && rowSettings && <LayoutStylePanel key={`settings-${block.id}-${focusPath || 'row'}`} block={block} component={component} tokens={ds.tokens} focusPath={focusPath} {...layoutEditor} />}
        {tab === 'content' && editableRow && (!rowSettings || rowSelection) && <LayoutContentPanel key={block.id} block={block} component={component} tokens={ds.tokens} focusPath={focusPath} fieldError={fieldError} {...layoutEditor} />}
        {tab === 'content' && component && !editableRow && !element && shownFields.length === 0 && (
          <p className="text-small text-zinc-500">{canvasFields.length ? 'This section’s layout and styles come from your design system.' : 'This section has no visible fields. Select another section to edit its content.'}</p>
        )}
        {tab === 'content' && feedLink && !focusPath && <div className="cc-sec eds-feed-fill">
          <h4>Data feed</h4>
          <p>Fill this section from {feedLink.feedName}. You see what changes before it’s used.</p>
          <button type="button" className="ui-button ui-button-secondary" onClick={() => setFilling(true)}><Rss size={14} />Fill from feed</button>
        </div>}
        {tab === 'content' && component && !editableRow && !element && shownFields.length > 0 && <div className="cc-sec cc-props-head"><h3>Properties</h3></div>}
        {tab === 'content' && component && shownFields.map(fieldBlock)}
        {/* Every button in the section: the main brand button, or one of the design system's button styles. */}
        {tab === 'content' && buttonStyle && component && !editableRow && (!element || element.kind === 'button') && !elementOff && <div className="cc-sec eds-button-style">
          <h4>{element ? 'Style' : 'Buttons'}</h4>
          {buttonStyle.styles.length > 0 && <label className="cc-field">Style
            <select aria-label="Button style for this section" value={buttonStyle.value} disabled={buttonStyle.disabled || readOnly} onChange={event => buttonStyle.onChange(event.target.value || null)}>
              <option value="">Main</option>{buttonStyle.styles.map(style => <option key={style.key} value={style.key}>{style.name}</option>)}
            </select>
          </label>}
          {buttonStyle.newStyles > 0 && <span className="cc-field-hint eds-brand-update"><span>{buttonStyle.newStyles === 1 ? 'A new button style in your design system isn’t' : `${buttonStyle.newStyles} new button styles in your design system aren’t`} in this email yet.</span>{buttonStyle.onUpdate && <button type="button" className="eds-setting-link" onClick={buttonStyle.onUpdate}>Update brand styles</button>}</span>}
        </div>}
        {/* The rest of the block, one row per element: click to select it, or to type in it. */}
        {tab === 'content' && otherElements.length > 0 && <div className="cc-sec eds-other-content">
          <h4>Other content</h4>
          <ul>{otherElements.map(other => {
            const Icon = KIND_ICONS[other.kind] || Type
            return <li key={other.main}><button type="button" onClick={() => pickOther(other)}>
              <Icon size={13} aria-hidden="true" /><span>{other.label}</span>
            </button></li>
          })}</ul>
        </div>}
        {/* Who sees the whole section: shown with the section itself, not one of its parts. */}
        {tab === 'content' && ShowWhen && showWhen && component && !focusPath && <ShowWhen key={block.id} {...showWhen} disabled={showWhen.disabled || readOnly} />}
        {/* The section's padding: its own sides, else its component's (shared/edsSectionSpace.mjs). */}
        {tab === 'content' && padding && component && !focusPath && <PaddingSection key={`${block.id}-padding`} {...padding} disabled={padding.disabled || readOnly} />}
        {/* The space above the section (the gap between sections) is Brand styles' now; one a section already set keeps its control, to reset it. */}
        {tab === 'content' && spaceAbove?.value && component && !focusPath && <SpaceAboveSection key={`${block.id}-space`} {...spaceAbove} disabled={spaceAbove.disabled || readOnly} />}
        {tab === 'content' && responsivePanel && <ComponentResponsivePanel block={block} component={component} focusPath={focusPath} {...responsive} />}
        {tab === 'content' && footer}
        {tab === 'checks' && checks.length === 0 && <p className="text-small text-zinc-500">Nothing to fix on this section.</p>}
        {tab === 'checks' &&
          checks.map((c, i) => (
            <p key={i} className="text-small text-zinc-800 flex items-start gap-2">
              <AlertTriangle className={`w-4 h-4 flex-shrink-0 mt-0.5 ${c.level === 'error' ? 'text-red-600' : 'text-amber-600'}`} /> {c.message}
            </p>
          ))}
      </div>
      {filling && feedLink && <FillFromFeed dsId={ds.id} component={component} link={feedLink} valueOf={valueOf} lockedHere={lockedHere}
        onApply={patch => { if (setFields) setFields(patch); else Object.entries(patch).forEach(([key, value]) => setField(key, value)); notify(`Filled from ${feedLink.feedName}. Check it, then carry on.`, 'success') }} onClose={() => setFilling(false)} />}
      <div className="eds-fields-footer"><Lock size={14} /><p>{note || (readOnly ? readOnlyReason || 'View only.' : isTemplate ? 'Set the starting content for emails made from this template.' : layoutFixed ? 'The template controls the layout. Fill the open fields; locked content stays unchanged.' : editableRow ? 'Build your layout here. Brand styles come from your design system; every edit can be undone.' : 'Layout and styles come from the component. Fill the fields to make this email your own.')}</p></div>
    </div>
  )
}
