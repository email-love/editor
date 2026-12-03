/**
 * The Email Love Editor, for an app to embed: the canvas, the palette and the inspector of the Builder's editor on the
 * SDK's session (packages/editor-sdk), which loads, saves and uploads through the app. It reaches no Builder
 * (hooks/editorSdkBoundary.test.js). Not published.
 *
 *   <EmailLoveEditor designSystem={…} components={[…]} email={{ open, save, startFrom }} images={{ upload }}
 *     modules={['ueds_basic_text', …]} readOnly onOpen={session => {}} onChange={document => {}} onError={error => {}} />
 *
 * designSystem: without one, the Ultimate Email Design System (Core's starter). components: your own, in Core's format
 * (packages/core/FORMAT.md), added after the design system's; one that can't be used is left out and reported through
 * onError (error.code 'COMPONENT_PROBLEMS', error.problems). assetBase: where you serve the starter's pictures and the
 * carousel, accordion and social icons; Email Love's app (https://app.emaillove.com) unless you say.
 * designSystem, components, assetBase, email, images and autosaveAfter are read once, when it opens; the callbacks are always the latest.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Copy, Monitor, Redo2, Smartphone, Trash2, Undo2 } from 'lucide-react'
import EditorCanvas from '../components/eds2/editor/EditorCanvas'
import Palette from '../components/eds2/editor/Palette'
import BlockInspector from '../components/eds2/editor/BlockInspector'
import { EditorTools, clone } from '../components/eds2/editor/fields'
import RichTextField from '../components/eds2/studio/RichTextField'
import Feedback, { notify } from '../components/ui/Feedback'
import { PortalRoot } from '../components/ui/portalRoot'
import { layoutContentColumns, layoutPathInfo, normalizedLayoutTextStyle } from '../components/eds2/editor/layoutContent'
import { localLayoutProjection } from '../components/eds2/editor/localLayoutProjection'
import { drawsContentArea, emailContentBackground } from '../components/eds2/editor/layoutStyle'
import { inlinePartState, inlineProjectionMatches } from '../components/eds2/editor/inlineProjection'
import { selectionAfterLayoutEdit } from '../components/eds2/editor/canvasSelection'
import { renderLocalPreview, SUPERSEDED } from '../render/localPreview'
import { brandAwareDefaults } from '../../../shared/edsDynamicBranding.mjs'
import { componentMobileLocked } from '../../../shared/edsComponentEditing.mjs'
import { componentParts, optionalFields, partShown, partsOff } from '../../../shared/edsOptionalParts.mjs'
import { rowColumnOnly } from '../../../shared/edsContent.mjs'
import { sectionStyle } from '../../../shared/edsSectionSpace.mjs'
import { editorComponent } from '../../../packages/core/src/localLayoutSupport.js'
import { createEditorSession } from '../../../packages/editor-sdk/src/session.js'
import { addComponents } from '../../../packages/core/src/components.js'
import { changeBlock, editRow, setOptionalPart, setPart, setResponsiveStyle, setSpaceAbove } from './editorChanges'

export const BADGE_URL = 'https://emaillove.com/?utm_source=editor-sdk&utm_medium=badge&utm_campaign=powered-by'
const STATUS = { loading: 'Opening…', 'load-failed': 'Couldn’t open', saved: 'Saved', unsaved: 'Not saved yet', saving: 'Saving…', 'save-failed': 'Couldn’t save' }
const TABS = [['components', 'Components'], ['layouts', 'Layouts'], ['content', 'Blocks']]
const NONE = []
// Blocks that need the Builder's own connections.
const BUILDER_BLOCKS = ['zembula', 'product_feed']
const NO_DESIGN_SYSTEM = { tokens: {}, components: [] }
const STARTER_ASSET_BASE = 'https://app.emaillove.com' // as Core's starter.js; kept here so the starter itself loads only when needed

/** The Ultimate Email Design System, Core's starter, loaded when it's asked for. Its pictures are on Email Love's app unless `assetBase` says where you serve them. */
export const loadStarterDesignSystem = options => import('../../../packages/core/src/starter.js').then(starter => starter.starterDesignSystem(options))

/** `components` added to `designSystem`, with a COMPONENT_PROBLEMS error when some couldn't be. */
export function withComponents(designSystem, components) {
  const { designSystem: ds, problems } = addComponents(designSystem, components || [])
  if (!problems.length) return { ds, error: null }
  const said = problems.map(({ component, message }) => component ? `${component}: ${message}` : message)
  const error = Object.assign(new Error(`Some components couldn’t be added: ${said.join('; ')}`), { code: 'COMPONENT_PROBLEMS', problems })
  return { ds, error }
}

export default function EmailLoveEditor({ designSystem, components, assetBase, email, images, modules = null, readOnly = false, autosaveAfter, onOpen, onChange, onError }) {
  const latest = useRef({})
  latest.current = { onOpen, onChange, onError }
  // The design system it was given, or the starter once it has loaded; then the app's own components.
  const [base, setBase] = useState(() => designSystem || null)
  const prepared = useMemo(() => base && withComponents(base, components), [base]) // eslint-disable-line react-hooks/exhaustive-deps
  // As the Builder serves a design system: each component says whether its row is one the editor draws itself.
  const ds = useMemo(() => prepared ? { ...prepared.ds, components: prepared.ds.components.map(component => editorComponent({ ...component, version: component.version || 1 })) } : NO_DESIGN_SYSTEM, [prepared])
  const [session, setSession] = useState(null)
  const [state, setState] = useState({ status: 'loading', error: null })
  const [doc, setDoc] = useState(null)
  const [preview, setPreview] = useState(null)
  const [rendering, setRendering] = useState(false)
  const [renderError, setRenderError] = useState('')
  const [selected, setSelected] = useState(null)
  const [focusPath, setFocusPath] = useState(null)
  const [contentColumn, setContentColumn] = useState({ block: null, key: 'column_1' })
  const [tab, setTab] = useState('components')
  const [phone, setPhone] = useState(false)
  const [dragPoint, setDragPoint] = useState(null)
  const [inlineFields, setInlineFields] = useState(NONE)
  const dropRef = useRef(null), layoutDropRef = useRef(null), inlineFocusRef = useRef(null), contentDrag = useRef(null)
  const docRef = useRef(null), rootRef = useRef(null)

  useEffect(() => {
    if (base) return undefined
    let here = true
    loadStarterDesignSystem(assetBase ? { assetBase } : undefined).then(starter => { if (here) setBase(starter) }, error => { if (here) { setState({ status: 'load-failed', error }); latest.current.onError?.(error) } })
    return () => { here = false }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (prepared?.error) latest.current.onError?.(prepared.error) }, [prepared])

  // One session for as long as the editor is on the page. Leaving saves what isn't saved.
  useEffect(() => {
    if (!prepared) return undefined
    const opened = createEditorSession({ designSystem: ds, email, images, assetBase, ...(autosaveAfter === undefined ? {} : { autosaveAfter }) })
    let here = true, stop = () => {}
    const stopState = opened.subscribe(next => { if (here) { setState({ status: next.status, error: next.error }); if (next.error) latest.current.onError?.(next.error) } })
    opened.ready.then(() => {
      if (!here) return
      stop = opened.editor.subscribe(document => { docRef.current = document; setDoc(document); latest.current.onChange?.(document) })
      docRef.current = opened.editor.document
      setDoc(opened.editor.document)
      setSession(opened)
      latest.current.onOpen?.(opened)
    }, () => {})
    return () => { here = false; stop(); stopState(); setSession(null); opened.close().catch(error => latest.current.onError?.(error)) }
  }, [prepared]) // eslint-disable-line react-hooks/exhaustive-deps
  // Closing the page with something not saved yet: the browser asks first.
  useEffect(() => {
    const ask = event => { if (session?.dirty && email?.save) event.preventDefault() }
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [session, email])

  // The email as it's drawn: rendered in the browser's worker, the newest draft only.
  useEffect(() => {
    if (!doc) return undefined
    let here = true
    setRendering(true)
    const timer = setTimeout(async () => {
      try {
        const result = await renderLocalPreview({ ds, pinned: {}, document: doc })
        if (here) { setPreview({ ...result, of: doc }); setRenderError(result.html ? '' : 'The email can’t be shown yet.'); setRendering(false) }
      } catch (error) {
        if (here && error?.code !== SUPERSEDED) { setRenderError(String(error?.message || error)); setRendering(false) }
      }
    }, 16)
    return () => { here = false; clearTimeout(timer) }
  }, [doc, ds])

  const byKey = useMemo(() => new Map(ds.components.map(component => [component.key, component])), [ds])
  const componentFor = useCallback(block => block ? byKey.get(block.component) || null : null, [byKey])
  const allowed = useMemo(() => modules ? new Set(modules) : null, [modules])
  const editor = session?.editor
  const canEdit = !!editor && !readOnly
  const canAdd = key => canEdit && (!allowed || allowed.has(key))
  const resolve = useCallback(value => brandAwareDefaults(clone(value), ds.tokens), [ds])
  const canEditField = field => canEdit && !field?.locked && !field?.componentLocked
  const change = (apply, key) => { if (canEdit) editor.apply(apply, key) }
  const tools = useMemo(() => session ? { ...session.tools({ notify: message => notify(message) }), RichTextInput: RichTextField } : { tags: NONE, features: {}, pickImage: null, uploadFile: null }, [session])
  const brandColors = useMemo(() => [...new Set(Object.values(ds.tokens?.color || {}).filter(value => /^#[0-9a-f]{6}$/i.test(value)).map(value => value.toLowerCase()))], [ds])

  const index = doc ? doc.blocks.findIndex(block => block.id === selected) : -1
  const block = index < 0 ? null : doc.blocks[index]
  const component = componentFor(block)
  useEffect(() => { if (selected && index < 0) { setSelected(null); setFocusPath(null) } }, [selected, index])
  const select = (id, path = null) => { setSelected(id); setFocusPath(path) }
  const row = (id, operation) => {
    if (!canEdit) return false
    const current = docRef.current.blocks.find(item => item.id === id), comp = componentFor(current)
    if (!current) return false
    const result = editRow(docRef.current, id, operation, comp, { canChangeLayout: true, canEditField, layoutWidth: ds.tokens?.layout?.width, assetBase: assetBase || STARTER_ASSET_BASE })
    if (result.error) { notify(result.error); return false }
    if (result.document === docRef.current) return undefined
    const focus = selectionAfterLayoutEdit(operation, Object.fromEntries(layoutContentColumns(comp, current.fields).map(column => [column.key, column.items])), result.fields)
    if (focus !== undefined) setFocusPath(focus)
    change(() => result.document, operation.type === 'update' || operation.type === 'style' ? `${id}:${operation.column}:${operation.index}` : null)
    return true
  }
  const addComponent = (comp, at = null) => {
    if (!canAdd(comp.key)) return
    const id = editor.insert(comp, at ?? (index < 0 ? null : index + 1))
    select(id)
  }
  const insertContent = (kind, target, expectedFields) => {
    const added = row(target.blockId, { type: 'insert', kind, column: target.column, ...(target.index === undefined ? {} : { index: target.index }), expectedFields })
    if (added) { setSelected(target.blockId); setContentColumn({ block: target.blockId, key: target.column }) }
  }
  const remove = id => { if (canEdit) { editor.remove(id); if (id === selected) select(null) } }
  const duplicate = id => { if (canEdit) select(editor.duplicate(id)) }
  const setField = (key, value) => change(document => changeBlock(document, selected, item => ({ ...item, fields: { ...(item.fields || {}), [key]: value } })), `${selected}:${key}`)
  const valueOf = field => block?.fields?.[field.key] !== undefined ? block.fields[field.key] : resolve(field.default)
  const problems = preview?.errors || NONE
  const fieldError = key => problems.find(item => item.block === selected && (item.field === key || item.field?.startsWith(`${key}[`) || item.field?.startsWith(`${key}.`)))?.message

  const onKeyDown = event => {
    if (!(event.metaKey || event.ctrlKey) || event.target.closest?.('input, textarea, select, [contenteditable]')) return
    const key = event.key.toLowerCase()
    if (key === 'z' || key === 'y') { event.preventDefault(); key === 'y' || event.shiftKey ? editor?.redo() : editor?.undo() }
  }

  if (state.status === 'load-failed' && !doc) return <div className="el-editor el-editor-message" role="alert"><p>This email couldn’t be opened.</p><p>{state.error?.message}</p><Badge /></div>
  if (!doc) return <div className="el-editor el-editor-message" role="status"><p>Opening…</p><Badge /></div>

  const columns = block ? layoutContentColumns(component, block.fields).map(column => ({ ...column, editable: canEditField(column.field) })) : NONE
  const focused = layoutPathInfo(focusPath)?.column
  const columnKey = columns.find(column => column.key === (focused || (contentColumn.block === selected ? contentColumn.key.split('[')[0] : 'column_1')))?.key || columns[0]?.key
  const partState = (part, rendered) => {
    const current = docRef.current.blocks.find(item => item.id === part.block)
    return inlinePartState(part, rendered, current, componentFor(current), resolve, canEditField)
  }
  const rowText = (part, rendered) => {
    const current = docRef.current.blocks.find(item => item.id === part.block), comp = componentFor(current)
    if (!canEdit || comp?.localLayoutSupported !== true || !partState(part, rendered)) return null
    const address = layoutPathInfo(part.path)
    const item = address && ['text', 'label'].includes(address.sub) && layoutContentColumns(comp, current.fields).find(column => column.key === address.column)?.items[address.index]
    return item && ['text', 'button'].includes(item.kind) ? { address, item } : null
  }
  const width = phone ? 375 : ds.tokens?.layout?.width || 640
  const background = /^#[0-9a-f]{3,8}$/i.test(ds.tokens?.color?.background || '') ? ds.tokens.color.background : '#ffffff'

  return <PortalRoot.Provider value={rootRef}><EditorTools.Provider value={tools}>
    <div className="el-editor" ref={rootRef} onKeyDown={onKeyDown}>
      <header className="el-editor-bar">
        <div className="el-editor-bar-group">
          <button type="button" className="eds-tool-icon" aria-label="Undo" title="Undo" disabled={!editor?.canUndo || !canEdit} onClick={() => editor.undo()}><Undo2 size={16} /></button>
          <button type="button" className="eds-tool-icon" aria-label="Redo" title="Redo" disabled={!editor?.canRedo || !canEdit} onClick={() => editor.redo()}><Redo2 size={16} /></button>
        </div>
        <div className="ui-segments" role="group" aria-label="Preview size">
          <button type="button" aria-pressed={!phone} onClick={() => setPhone(false)}><Monitor size={14} aria-hidden="true" />Desktop</button>
          <button type="button" aria-pressed={phone} onClick={() => setPhone(true)}><Smartphone size={14} aria-hidden="true" />Mobile</button>
        </div>
        <span className={`el-editor-status is-${state.status}`} role="status">{readOnly ? 'View only' : email?.save ? STATUS[state.status] : ''}{state.status === 'save-failed' && <button type="button" onClick={() => session.save().catch(() => {})}>Try again</button>}</span>
      </header>
      <div className="el-editor-body">
        {!readOnly && <aside className="el-editor-left" aria-label="Add to the email">
          <nav className="el-editor-tabs" role="tablist" aria-label="Palette">{TABS.map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}>{label}</button>)}</nav>
          <Palette board ds={ds} activeTab={tab} hiddenContent={BUILDER_BLOCKS} canAdd={canAdd} onAdd={comp => addComponent(comp)} selectedKey={block?.component}
            onDrag={(comp, point) => setDragPoint(comp ? point : null)}
            onDrop={(comp, point) => { setDragPoint(null); const at = dropRef.current?.(point); if (at !== null && at !== undefined) addComponent(comp, at) }}
            contentTools={{ columns, column: columnKey, canDrag: canEdit,
              onColumn: key => { setContentColumn({ block: selected, key }); setFocusPath(key) },
              onAdd: kind => insertContent(kind, { blockId: selected, column: columnKey }, block?.fields),
              onUnavailable: () => notify('Select a row and column, or drag this content into a row on the email.'),
              onDragStart: () => { contentDrag.current = new Map(docRef.current.blocks.map(item => [item.id, item.fields])) },
              onDragHover: point => layoutDropRef.current?.(point),
              onDrop: (kind, point) => {
                const target = layoutDropRef.current?.(point)
                if (!target || !contentDrag.current?.has(target.blockId)) { notify('Drop content into a row. Components keep their own layout.'); return }
                insertContent(kind, target, contentDrag.current.get(target.blockId))
              },
              onDragEnd: () => { contentDrag.current = null; layoutDropRef.current?.clear?.() } }} />
        </aside>}
        <main className="el-editor-canvas" aria-label="Email">
          <EditorCanvas key={phone ? 'phone' : 'desktop'} tokens={ds.tokens} html={preview?.html || ''} fieldMap={preview?.fieldMap || NONE} width={width} frameColor={background} pageColor="transparent" showActions={false} minFrameHeight={0}
            blocks={doc.blocks.map(item => ({ ...item, name: componentFor(item)?.name || item.component }))} selected={selected} focusPath={focusPath}
            localProjection={item => localLayoutProjection(item, componentFor(item), ds.tokens, normalizedLayoutTextStyle)} syncKey={ds}
            contentColor={drawsContentArea(doc) ? emailContentBackground(doc) || ds.tokens?.color?.surface || '#ffffff' : null}
            rendering={rendering} renderError={renderError} layoutPreviewCurrent={preview?.of === doc}
            mergeTags={NONE} brandColors={brandColors} specialLinks={() => NONE} inlineFocusRef={inlineFocusRef}
            onInlineFields={next => setInlineFields(old => JSON.stringify(old) === JSON.stringify(next) ? old : next)}
            inlineProjectionMatches={(rendered, bindings) => { const current = docRef.current.blocks.find(item => item.id === rendered?.id); return inlineProjectionMatches(rendered, current, componentFor(current), resolve, canEditField, bindings) }}
            getInlineState={partState}
            onInlineInput={(part, value, rendered) => { if (partState(part, rendered)) change(document => setPart(document, part, value, componentFor(document.blocks.find(item => item.id === part.block))), `${part.block}:${part.path}`) }}
            getInlineStyle={(part, rendered) => { const found = rowText(part, rendered); return found ? normalizedLayoutTextStyle(found.item) : null }}
            onInlineStyle={(part, patch, rendered) => { const found = rowText(part, rendered); if (found) row(part.block, { type: 'style', column: found.address.column, index: found.address.index, patch }) }}
            onInlineSelect={part => select(part.block, part.path)} onSelect={id => select(id)} onSelectLayer={select} onLayoutSelect={(id, column, at) => select(id, `${column}[${at}]`)}
            layoutDropRef={layoutDropRef} dragPoint={dragPoint} dropRef={dropRef}
            getLayoutFields={item => Object.fromEntries(layoutContentColumns(componentFor(item), item.fields).map(column => [column.key, column.items]))}
            getLayoutDragSource={(id, column, at) => {
              const current = docRef.current.blocks.find(item => item.id === id), found = current && layoutContentColumns(componentFor(current), current.fields).find(item => item.key === column)
              return canEdit && found?.items[at] && canEditField(found.field) ? { blockId: id, column, index: at, item: found.items[at], fields: current.fields } : null
            }}
            canDropLayout={(source, target) => {
              const current = docRef.current.blocks.find(item => item.id === source.blockId)
              if (!canEdit || !current || current.fields !== source.fields) return false
              const found = layoutContentColumns(componentFor(current), current.fields).find(item => item.key === target.column)
              return !!found && !(found.nested && rowColumnOnly(source.item.kind)) && canEditField(found.field) && (source.column === target.column || found.items.length < 12)
            }}
            onLayoutOperation={row}
            onImageFile={tools.uploadFile ? async (target, file) => { const image = target.index !== undefined && await tools.uploadFile(file); if (image?.src) row(target.blockId, { type: 'update', column: target.column, index: target.index, patch: { image: { src: image.src, alt: image.alt } } }) } : null}
            canModify={canEdit} readOnly={!canEdit} canDuplicate={id => canAdd(docRef.current.blocks.find(item => item.id === id)?.component)}
            onMove={(id, to) => { if (canEdit) editor.moveTo(id, to) }} onDuplicate={duplicate} onRemove={remove} onUndo={() => editor?.undo()} onRedo={() => editor?.redo()}
            empty="Drag a component here, or click one, to start this email." />
          <Badge />
        </main>
        <aside className="el-editor-right eds-prototype-inspector cc-right" aria-label="Settings">
          {block && component ? <BlockInspector block={block} component={component} index={index} ds={ds} valueOf={valueOf} setField={setField}
            setFields={patch => change(document => changeBlock(document, selected, item => ({ ...item, fields: { ...(item.fields || {}), ...patch } })), `${selected}:fields`)}
            fieldError={fieldError} visible={field => { if (!field.visible_if) return true; const on = component.fields.find(item => item.key === field.visible_if), value = on && valueOf(on); return Array.isArray(value) ? value.length > 0 : Boolean(value) }}
            lockedHere={field => !!field?.locked || !!field?.componentLocked} isTemplate={false} readOnly={!canEdit} onClose={() => select(null)}
            actions={canEdit && !focusPath ? <div className="eds-inspector-actions" role="toolbar" aria-label="Selected module actions">
              <button type="button" className="eds-tool-icon" disabled={!canAdd(block.component)} onClick={() => duplicate(selected)} aria-label="Duplicate" title="Duplicate"><Copy size={16} /></button>
              <button type="button" className="eds-tool-icon" onClick={() => remove(selected)} aria-label="Remove" title="Remove"><Trash2 size={16} /></button>
            </div> : null}
            onEditCanvas={path => inlineFocusRef.current?.(selected, path)} inlineFields={inlineFields.filter(part => part.block === selected && !part.path.includes('[')).map(part => part.path)}
            focusPath={focusPath} onClearFocus={() => setFocusPath(null)} onSelectPart={path => select(selected, path)}
            layoutEditor={{ mobileLocked: componentMobileLocked(component), selectedItemOnly: true, canChangeLayout: canEdit, canEditField, onOperation: row, onSelectPath: path => select(selected, path), canvasDropRef: layoutDropRef }}
            responsive={{ disabled: !canEdit || componentMobileLocked(component), onChange: value => change(document => setResponsiveStyle(document, selected, value, component), `${selected}:responsive_style`) }}
            spaceAbove={{ value: block.spaceAbove || null, fallback: sectionStyle(ds.tokens || {}).space, first: index === 0, disabled: !canEdit, onChange: value => change(document => setSpaceAbove(document, selected, value), `${selected}:spaceAbove`) }}
            parts={componentParts(component).length ? { fields: optionalFields(component), off: partsOff(component, block.fields), shown: field => partShown(field, block.fields, component), disabled: field => !canEditField(field),
              onChange: (key, shown) => change(document => setOptionalPart(document, selected, key, shown, component)) } : null} />
            : <EmailDetails doc={doc} readOnly={!canEdit} onChange={meta => editor.setMeta(meta)} />}
        </aside>
      </div>
      <Feedback />
    </div>
  </EditorTools.Provider></PortalRoot.Provider>
}

function EmailDetails({ doc, readOnly, onChange }) {
  return <div className="el-editor-details">
    <h2>Email</h2>
    <label>Subject<input value={doc.subject || ''} disabled={readOnly} onChange={event => onChange({ subject: event.target.value })} /></label>
    <label>Preview text<textarea rows={3} value={doc.preheader || ''} disabled={readOnly} onChange={event => onChange({ preheader: event.target.value })} /></label>
    <p>Select a section on the email to change it.</p>
  </div>
}

function Badge() {
  return <a className="el-editor-badge" href={BADGE_URL} target="_blank" rel="noopener">Powered by Email Love</a>
}
