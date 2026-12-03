import { enforcedMaxLength } from '../../../../../shared/edsFieldLimits.mjs'
import { colorFieldOptions, colorLabel, designPalette } from '../../../../../shared/edsColorPalette.mjs'
import { brandValue, brandReference, dynamicBrandOptions, brandBindingLabel, brandPlatformsOf } from '../../../../../shared/edsDynamicBranding.mjs'
import { createContext, useContext, useId, useRef, useState } from 'react'
import { Check, X, Braces, ImageIcon, Upload, Sparkles, Lock, AlertTriangle, Plus, Trash2, ArrowUp, ArrowDown } from 'lucide-react'
import { notify } from '../../ui/Feedback'
import { toastText } from '../../../utils/toastText'
import { productPatch } from './parts'
import { formattedHtml, isFormattedText, markFormatted } from '../../../../../shared/edsRichTextFields.mjs'
import { shownItemFields, withNewRowId } from './listRows.js'
import './ai-helpers.css'
import { lightFrameHtml } from '../../../../../shared/edsFrameColorScheme.mjs'

/** Set a value at a path like "headline" or "links[1].label". */
export function setPath(obj, path, value) {
  const keys = path.replace(/\[(\d+)\]/g, '.$1').split('.')
  let o = obj
  for (let i = 0; i < keys.length - 1; i++) {
    const k = keys[i]
    if (o[k] == null) o[k] = /^\d+$/.test(keys[i + 1]) ? [] : {}
    o = o[k]
  }
  o[keys[keys.length - 1]] = value
}

// The words a notice shows for a failed request. The API's own message shows as it is; a dropped connection, a timeout or a
// server error without a message gets the same plain words a toast does, not the browser's "Network Error" (QA, 25 Nov 2026:
// the save notice showed it).
export const errorText = (err) => toastText(err)
export const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)))

/** Resolve "$tokens.a.b" references in a component default (mirrors the server). */
export function resolveTokens(value, tokens) {
  if (typeof value === 'string' && value.startsWith('$tokens.')) {
    return brandValue(tokens, value.slice(8))
  }
  if (Array.isArray(value)) return value.map((v) => resolveTokens(v, tokens))
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, resolveTokens(v, tokens)]))
  return value
}

/** Image pickers and merge tags, shared with every field (including fields inside list items). */
export const EditorTools = createContext({ tags: [], pickImage: null, uploadFile: null, miseAvailable: false })

export const STATUS = {
  draft: { label: 'Draft', cls: 'bg-zinc-100 text-zinc-700' },
  in_review: { label: 'In review', cls: 'bg-blue-50 text-blue-800' },
  changes_requested: { label: 'Changes requested', cls: 'bg-amber-100 text-amber-900' },
  approved: { label: 'Approved', cls: 'bg-green-100 text-green-800' },
}

export const ESP_OPTIONS = [
  ['html', 'Other / HTML download'],
  ['braze', 'Braze'],
  ['iterable', 'Iterable'],
  ['customerio', 'Customer.io'],
  ['sfmc', 'Salesforce Marketing Cloud'],
  ['marketo', 'Marketo'],
  ['beehiiv', 'Beehiiv'],
  ['dotdigital', 'Dotdigital'],
  // The ESP connectors (Integrations): merge tags in each one's own syntax.
  ['klaviyo', 'Klaviyo'],
  ['mailchimp', 'Mailchimp'],
  ['hubspot', 'HubSpot'],
  ['sendgrid', 'SendGrid'],
  ['brevo', 'Brevo'],
  ['activecampaign', 'ActiveCampaign'],
  ['moengage', 'MoEngage'],
  ['mailjet', 'Mailjet'],
  ['postmark', 'Postmark'],
  ['pardot', 'Pardot'],
  ['airship', 'Airship'],
  ['sailthru', 'Sailthru'],
  ['emarsys', 'Emarsys'],
  ['mailerlite', 'MailerLite'],
  ['mailerliteclassic', 'MailerLite Classic'],
  ['blueshift', 'Blueshift'],
  ['netcore', 'Netcore'],
  ['sendx', 'SendX'],
  ['onesignal', 'OneSignal'],
  ['acoustic', 'Acoustic'],
  ['zeta', 'Zeta'],
  ['insider', 'Insider One'],
]
export const UTM_FIELDS = [
  ['utm_source', 'Source'],
  ['utm_medium', 'Medium'],
  ['utm_campaign', 'Campaign'],
  ['utm_content', 'Content'],
  ['utm_term', 'Term'],
]

/** "{ }" menu that inserts a merge tag ({{@Label@}}) at the cursor of the input it sits beside. */
export function MergeTagButton({ inputRef, value, onChange }) {
  const { tags } = useContext(EditorTools)
  const [open, setOpen] = useState(false)
  if (!tags?.length) return null
  const insert = (label) => {
    const el = inputRef.current
    const tag = `{{@${label}@}}`
    const v = String(value ?? '')
    const at = el && typeof el.selectionStart === 'number' ? el.selectionStart : v.length
    const end = el && typeof el.selectionEnd === 'number' ? el.selectionEnd : at
    onChange(v.slice(0, at) + tag + v.slice(end))
    setOpen(false)
    requestAnimationFrame(() => {
      el?.focus()
      el?.setSelectionRange?.(at + tag.length, at + tag.length)
    })
  }
  return (
    <span className="relative">
      <button type="button" className="text-caption text-zinc-500 hover:text-zinc-900 inline-flex items-center gap-0.5" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label="Insert a merge tag">
        <Braces className="w-3.5 h-3.5" /> Personalize
      </button>
      {open && (
        <span className="absolute right-0 top-5 z-20 w-56 bg-white border border-zinc-200 rounded-lg shadow-md p-1 block">
          {tags.map((t) => (
            <button key={t.label} type="button" className="w-full text-left px-2 py-1.5 rounded hover:bg-zinc-50 text-small block" onClick={() => insert(t.label)}>
              {t.label} <span className="text-caption text-zinc-400">e.g. {t.example_value || t.fallback_value || '…'}</span>
            </button>
          ))}
        </span>
      )}
    </span>
  )
}

export const newId = () => `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`
export const inputCls = 'w-full px-3 py-2 border border-zinc-200 rounded text-sm focus:outline-none focus:ring-2 focus:ring-primary bg-white'

// ── Field inputs ─────────────────────────────────────────────────────────────

/**
 * onChange(value, product?) — an image picked from Mise passes its product details as the
 * second argument so the copy that goes with the image can follow.
 * focusIndex: for a list, show only that item (the one clicked on the email).
 */
/** Choosing Static explicitly detaches a field; editing nearby fields keeps its binding. */
export function BrandValueInput({ value, type, tokens, onChange, label, children }) {
  const path = brandReference(value)
  const options = dynamicBrandOptions(tokens, type)
  if (!options.length && !path) return children
  const fallback = path ? brandValue(tokens, path) : value
  return <div className="space-y-2">
    <label className="block text-caption text-zinc-600">{label} source
      <select className={inputCls} value={path || ''} onChange={event => onChange(event.target.value ? `$tokens.${event.target.value}` : fallback)}>
        <option value="">Static value</option>
        {[...new Set([...options, ...(path ? [path] : [])])].map(key => <option key={key} value={key}>{brandBindingLabel(key)} · design system</option>)}
      </select>
    </label>
    {path ? <div className="rounded-lg bg-blue-50 p-3 text-small">
      <p>{brandBindingLabel(path)} · {tokens?.dynamic_branding?.bindings?.[path] ? (brandPlatformsOf(tokens, path).length ? `Dynamic in ${brandPlatformsOf(tokens, path).join(', ')}` : 'Dynamic, no platform yet') : 'From brand styles'}</p>
      <p className="break-words text-zinc-600">Preview: {fallback || 'No value'}</p>
      <p className="text-caption text-zinc-500">Managed in Brand styles. Choose Static value to edit this field independently.</p>
    </div> : children}
  </div>
}

/** Does this component's template read the image field's own link, {{image.href}}? Most link an image through a link
 * field of their own (image_link, logo_link), where an input here would save a value that never reaches the email. */
export function readsImageLink(template, key) {
  const name = String(key).replace(/[^\w-]/g, '\\$&')
  return new RegExp(`\\{\\{(?!!)[^{}]*(?<![\\w-])${name}\\.href\\b[^{}]*\\}\\}`).test(String(template || ''))
}

export function FieldInput({ field, value, onChange, tokens, error, focusIndex = null, reorder = true, brandPicker = true, template = '' }) {
  const id = `f-${field.key}-${useId().replace(/:/g, '')}`
  const ref = useRef(null)
  const tools = useContext(EditorTools)
  // Alt text the AI wrote for an image: shown to accept or dismiss, never put in the field on its own.
  const [altIdea, setAltIdea] = useState(null)
  const taggable = field.type === 'text' || field.type === 'rich_text' || field.type === 'link'
  const formatted = field.type === 'text' && isFormattedText(value)
  const label = (
    <div className="flex items-center justify-between gap-2 mb-1">
      <label htmlFor={id} className="block text-small font-medium text-zinc-700">
        {field.label}
        {field.required ? <span className="text-primary"> *</span> : null}
      </label>
      {taggable && <MergeTagButton inputRef={ref} value={formatted ? formattedHtml(value) : value} onChange={formatted ? (html) => onChange(markFormatted(html)) : onChange} />}
    </div>
  )
  const hint = (extra) => (
    <>
      {(field.hint || extra) && <p className="text-caption text-zinc-500 mt-1">{field.hint || extra}</p>}
      {error && <p className="text-caption text-red-600 mt-1">{error}</p>}
    </>
  )
  if (brandPicker && ['text', 'rich_text', 'link'].includes(field.type)) return (
    <BrandValueInput value={value} type={field.type === 'link' ? 'url' : 'text'} tokens={tokens} onChange={onChange} label={field.label}>
      <FieldInput field={field} value={value} onChange={onChange} tokens={tokens} error={error} focusIndex={focusIndex} reorder={reorder} brandPicker={false} />
    </BrandValueInput>
  )
  switch (field.type) {
    case 'text':
      // A host can show formatted text as it reads, in a list row too (Component Studio).
      if (formatted && tools.RichTextInput) return (
        <div>
          {label}
          <tools.RichTextInput field={{ ...field, type: 'rich_text' }} value={formattedHtml(value)} onChange={html => onChange(markFormatted(html))} />
          {hint()}
        </div>
      )
      // Formatted on the email: edited as its HTML here, like a rich text field. The marker stays out of sight.
      if (formatted) return (
        <div>
          {label}
          <textarea id={id} ref={ref} rows={4} className={inputCls} value={formattedHtml(value)} onChange={(e) => onChange(markFormatted(e.target.value))} />
          {hint('Bold <b>, italic <i>, links <a href="…"> and line breaks <br> are kept.')}
        </div>
      )
      return (
        <div>
          {label}
          <input id={id} ref={ref} className={inputCls} value={value ?? ''} onChange={(e) => onChange(e.target.value)} />
          {hint(enforcedMaxLength(field) ? `${String(value ?? '').length}/${enforcedMaxLength(field)}` : '')}
        </div>
      )
    case 'rich_text':
      // A host can show rich text as formatted text instead of its source (Component Studio).
      if (tools.RichTextInput) return (
        <div>
          {label}
          <tools.RichTextInput field={field} value={value} onChange={onChange} />
          {hint()}
        </div>
      )
      return (
        <div>
          {label}
          <textarea id={id} ref={ref} rows={4} className={inputCls} value={value ?? ''} onChange={(e) => onChange(e.target.value)} />
          {hint('Bold <b>, italic <i>, links <a href="…"> and line breaks <br> are kept.')}
        </div>
      )
    case 'code':
      return (
        <div>
          {label}
          <textarea id={id} rows={3} className={`${inputCls} font-mono text-xs`} value={value ?? ''} onChange={(e) => onChange(e.target.value)} />
          {hint('ESP code, passed through exactly as written.')}
        </div>
      )
    case 'link':
      return (
        <div>
          {label}
          <input id={id} ref={ref} className={inputCls} value={value ?? ''} placeholder="https://… or a merge tag" onChange={(e) => onChange(e.target.value)} />
          {hint()}
        </div>
      )
    case 'image': {
      const v = value || {}
      const set = (patch) => onChange({ ...v, ...patch })
      const previewSrc = brandReference(v.src) ? brandValue(tokens, brandReference(v.src)) : v.src
      const tagged = /^(\{\{|\{%|\*\||%%)/.test(v.src || '')
      return (
        <div className="eds-image-field">
          <span className="eds-image-field-label">{field.label}{field.required ? <span className="text-primary"> *</span> : null}</span>
          <div className="eds-image-field-preview">
            {previewSrc && !tagged ? <img src={previewSrc} alt="" /> : <span>{tagged ? 'Set by a merge tag when it sends' : 'No image yet'}</span>}
          </div>
          {(tools.pickImage || tools.uploadFile) && <div className="eds-image-field-actions">
            {tools.pickImage && <button type="button" onClick={() => tools.pickImage('library', (img) => set({ ...img, decorative: !!field.background }))}><ImageIcon size={13} aria-hidden="true" /> Library</button>}
            {tools.uploadFile && <label>
              <Upload size={13} aria-hidden="true" /> Upload
              <input type="file" accept="image/png,image/jpeg,image/gif,image/webp" className="sr-only"
                onChange={async (e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (file) {
                    const img = await tools.uploadFile(file)
                    if (img) set({ src: img.src, alt: field.background ? '' : v.alt || img.alt || '', decorative: !!field.background })
                  }
                }} />
            </label>}
            {tools.pickImage && !tools.hideMise && <button type="button" onClick={() => tools.pickImage('mise', (img) => {
              const { product, ...rest } = img
              onChange({ ...v, ...rest, decorative: false }, product || null)
            })}><Sparkles size={13} aria-hidden="true" /> Mise{tools.miseAvailable ? '' : <span className="sr-only"> (not connected)</span>}</button>}
          </div>}
          {!v.decorative && !field.background && <>
            <span className="eds-image-field-sub eds-alt-head"><label htmlFor={`${id}-alt`}>Alt text</label>
              {tools.writeAltText && previewSrc && !tagged && !brandReference(v.alt) && <button type="button" disabled={altIdea === 'writing'} onClick={async () => {
                setAltIdea('writing')
                setAltIdea(await tools.writeAltText(previewSrc, v.alt || '').catch(() => null))
              }}><Sparkles size={12} aria-hidden="true" />{altIdea === 'writing' ? 'Writing…' : 'Write with AI'}</button>}</span>
            <BrandValueInput value={v.alt} type="text" tokens={tokens} onChange={alt => set({ alt })} label="Alt text">
            <input id={`${id}-alt`} className={inputCls} value={v.alt ?? ''} placeholder="What the image shows, for screen readers" onChange={(e) => set({ alt: e.target.value })} />
            </BrandValueInput>
            {altIdea && altIdea !== 'writing' && <div className="eds-alt-idea" role="status">
              <p>{altIdea.decorative ? 'This looks decorative, so it needs no alt text.' : altIdea.alt}</p>
              <span><button type="button" className="ui-button ui-button-primary !h-7" onClick={() => { set(altIdea.decorative ? { decorative: true, alt: '' } : { alt: altIdea.alt }); setAltIdea(null) }}>{altIdea.decorative ? 'Mark decorative' : 'Use this'}</button>
                <button type="button" className="ui-button ui-button-ghost !h-7" onClick={() => setAltIdea(null)}>Dismiss</button></span>
            </div>}
          </>}
          {!field.background && <label className="cc-prop eds-image-field-switch">
            <span>Decorative (no alt text)</span>
            <input type="checkbox" role="switch" checked={!!v.decorative} onChange={(e) => set({ decorative: e.target.checked, alt: e.target.checked ? '' : v.alt })} />
          </label>}
          <label className="eds-image-field-sub" htmlFor={`${id}-src`}>Image address</label>
          <BrandValueInput value={v.src} type="url" tokens={tokens} onChange={src => set({ src })} label="Image address">
          <input id={`${id}-src`} className={inputCls} value={v.src ?? ''} placeholder="https://… or a merge tag" onChange={(e) => set({ src: e.target.value })} />
          </BrandValueInput>
          {readsImageLink(template, field.key) && <>
            <label className="eds-image-field-sub" htmlFor={`${id}-href`}>Image link</label>
            <BrandValueInput value={v.href} type="url" tokens={tokens} onChange={href => set({ href })} label="Image link">
              <input id={`${id}-href`} className={inputCls} value={v.href ?? ''} placeholder="https://…" onChange={event => set({ href: event.target.value })} />
            </BrandValueInput>
          </>}
          {hint()}
        </div>
      )
    }
    case 'select':
      return (
        <div>
          {label}
          <select id={id} className={inputCls} value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
            {(field.options || []).map((o) => {
              const val = typeof o === 'object' ? o.value : o
              return <option key={val} value={val}>{typeof o === 'object' ? o.label : o}</option>
            })}
          </select>
          {hint()}
        </div>
      )
    case 'color': {
      const options = colorFieldOptions(field, tokens)
      const choices = designPalette(tokens).flatMap(c => {
        const role = c.roles.includes(value) && options.includes(value) ? value : c.roles.find(r => options.includes(r))
        return role ? [{ value: role, label: c.label, hex: c.hex }] : []
      })
      if (options.includes('transparent')) choices.unshift({ value: 'transparent', label: 'None' })
      if (!choices.some(c => c.value === value) && value) choices.unshift({ value, label: colorLabel(tokens, value) + ' (current)', disabled: !options.includes(value), hex: /^#[0-9a-f]{6}$/i.test(tokens?.color?.[value] || '') ? tokens.color[value] : /^#[0-9a-f]{6}$/i.test(value) ? value : undefined })
      return <div>
        <label className="cc-field"><span>{field.label}</span><select className="studio-input" aria-label={field.label} value={value || ''} onChange={event => onChange(event.target.value)}>
          {choices.map(c => <option value={c.value} key={c.value} disabled={c.disabled} data-swatch={c.value === 'transparent' ? 'none' : ''} style={c.hex ? { '--swatch': c.hex } : undefined}>{c.label}</option>)}
        </select></label>{hint()}
      </div>
    }
    case 'boolean':
      return (
        <label className="cc-prop eds-field-switch">
          <span>{field.label}</span>
          <input type="checkbox" role="switch" checked={!!value} onChange={(e) => onChange(e.target.checked)} />
        </label>
      )
    case 'number':
      return (
        <div>
          {label}
          <input id={id} type="number" className={inputCls} value={value ?? ''} min={field.min} max={field.max} onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))} />
          {hint()}
        </div>
      )
    case 'list': {
      const items = Array.isArray(value) ? value : []
      const setItem = (i, patch) => onChange(items.map((it, j) => (j === i ? { ...it, ...patch } : it)))
      const shown = focusIndex !== null && items[focusIndex] ? [focusIndex] : items.map((_, i) => i)
      const move = (i, d) => {
        const next = [...items]
        const [it] = next.splice(i, 1)
        next.splice(i + d, 0, it)
        onChange(next)
      }
      const blank = Object.fromEntries((field.item_fields || []).map((f) => [f.key, clone(resolveTokens(f.default, tokens)) ?? (f.type === 'image' ? { src: '', alt: '' } : '')]))
      return (
        <fieldset className="border border-zinc-200 rounded p-3 space-y-3">
          <legend className="text-small font-medium text-zinc-700 px-1">{field.label} ({items.length}{field.max_items ? `/${field.max_items}` : ''})</legend>
          {shown.map((i) => { const item = items[i]; return (
            <div key={i} className="border border-zinc-100 rounded p-3 space-y-2 bg-zinc-50">
              <div className="flex items-center justify-between">
                <span className="text-caption font-medium text-zinc-600">Item {i + 1}{focusIndex !== null ? ` of ${items.length}` : ''}</span>
                <div className="flex gap-1">
                  {reorder && <button type="button" className="ui-button ui-button-ghost" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp className="w-3.5 h-3.5" /></button>}
                  {reorder && <button type="button" className="ui-button ui-button-ghost" aria-label="Move down" disabled={i === items.length - 1} onClick={() => move(i, 1)}><ArrowDown className="w-3.5 h-3.5" /></button>}
                  <button type="button" className="ui-button ui-button-ghost" aria-label="Remove item" onClick={() => onChange(items.filter((_, j) => j !== i))}><Trash2 className="w-3.5 h-3.5" /></button>
                </div>
              </div>
              {shownItemFields(field).map((f) => (
                <FieldInput
                  key={f.key}
                  field={f}
                  value={item[f.key]}
                  tokens={tokens}
                  reorder={reorder}
                  template={template}
                  onChange={(v, product) => {
                    if (f.type === 'image' && product) {
                      const { patch, filled } = productPatch(field.item_fields || [], item, f.key, product)
                      setItem(i, { [f.key]: v, ...patch })
                      if (filled.length) notify(`Filled ${filled.join(', ')} from Mise.`, 'success', 'Product copy added')
                    } else setItem(i, { [f.key]: v })
                  }}
                />
              ))}
            </div>
          ) })}
          {focusIndex === null && <button
            type="button"
            className="ui-button ui-button-secondary"
            disabled={field.max_items != null && items.length >= field.max_items}
            onClick={() => onChange([...items, withNewRowId(field, clone(blank))])}
          >
            <Plus className="w-4 h-4" /> Add item
          </button>}
          {hint()}
        </fieldset>
      )
    }
    default:
      return <p className="text-caption text-zinc-500">Unsupported field type: {field.type}</p>
  }
}

/** A part the template sets: shown, not editable, in emails made from it. */
export function LockedField({ field, value, reason = 'Set by the template' }) {
  const shown =
    field.type === 'image' ? value?.alt || value?.src || '' :
    field.type === 'list' ? `${Array.isArray(value) ? value.length : 0} items` :
    field.type === 'boolean' ? (value ? 'On' : 'Off') :
    String(value ?? '').replace(/<[^>]+>/g, ' ')
  return (
    <div className="border border-zinc-200 rounded p-3 bg-zinc-50">
      <div className="flex items-center gap-1.5 text-small font-medium text-zinc-700"><Lock className="w-3.5 h-3.5" /> {field.label}</div>
      <p className="text-caption text-zinc-600 mt-1 line-clamp-3">{shown || 'Empty'}</p>
      <p className="text-caption text-zinc-500 mt-1">{reason}</p>
    </div>
  )
}

/** Before/after of accepting newer component versions. Asks for a say-so only when an update replaces something the person wrote. */
export function UpdateReview({ review, device, onAccept, onCancel, accepting, onSelection, onRefresh, isTemplate = false, stale = false }) {
  const width = device === 'desktop' ? 640 : 390
  const selection = review.selection || { components: true, foundations: false, templatePolicy: false }
  const fieldChanges = review.fieldChanges || []
  // Older responses carry no replacesEdit flag: treat anything but a new part as replacing an edit.
  const replaces = change => change.replacesEdit ?? change.reason !== 'added'
  const replaced = fieldChanges.filter(replaces)
  const placeholders = fieldChanges.filter(change => change.newContent)
  // Content the email never set that follows a new default: shown, nothing to confirm.
  // A lock on a part the email never set shows no Now/After row: the value doesn't move.
  const sameValue = change => JSON.stringify(change.before ?? null) === JSON.stringify(change.after ?? null)
  const moved = fieldChanges.filter(change => !replaces(change) && change.reason !== 'added' && !sameValue(change))
  const lockedOnly = fieldChanges.filter(change => !replaces(change) && sameValue(change) && change.afterLocked && !change.beforeLocked)
  const blocked = accepting || review.loading || stale || !!review.error || review.blocked || !review.hasChanges || !review.proposalHash
  const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
  const listed = items => items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
  const plain = value => String(value).replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim()
  const valueText = value => value == null || value === '' ? 'Empty' : typeof value === 'string' ? `“${plain(value)}”`
    : typeof value === 'boolean' ? (value ? 'On' : 'Off')
    : Array.isArray(value) ? plural(value.length, 'item')
    : typeof value === 'object' && (value.alt || value.src) ? `Image: ${value.alt || value.src}`
    : String(JSON.stringify(value))
  const components = review.changes || []
  const forBlock = (list, blockId) => list.filter(change => change.blockId === blockId)
  const summary = change => {
    const parts = []
    if (change.added?.length) parts.push(`Adds ${listed(change.added)}.`)
    if (change.removed?.length) parts.push(`Removes ${listed(change.removed)}.`)
    if (change.reset?.length) parts.push(`Puts ${listed(change.reset)} back to the design system’s default.`)
    const locks = forBlock(lockedOnly, change.blockId).map(c => c.label || 'A part')
    if (locks.length) parts.push(`${listed(locks)} ${locks.length > 1 ? 'are' : 'is'} now set by the design system.`)
    if (parts.length) return parts.join(' ')
    // Its content changes are listed right below; "design only" would contradict them.
    return forBlock([...replaced, ...moved], change.blockId).length ? null : 'Design changes only.'
  }
  const others = [['foundations', 'brand style', review.foundationChanges], ...(!isTemplate ? [['templatePolicy', 'template rule', review.policyChanges]] : [])]
    .filter(([key]) => !isTemplate && (review.available?.[key] || selection[key]))
  const valueRows = (list, mine) => list.length > 0 && (
    <dl className="mt-2 grid grid-cols-[64px_1fr] gap-x-3 gap-y-1 text-small">
      {list.map((change, index) => [
        <dt key={`l${index}`} className="col-span-2 mt-1 font-medium text-zinc-800">{`${change.label || 'A saved value'} ${!mine ? 'changes' : change.afterLocked && !change.beforeLocked ? 'is now set by the design system' : change.afterPresent === false ? 'is removed' : 'is replaced'}`}</dt>,
        <dt key={`y${index}`} className="text-zinc-500">{mine ? 'Yours' : 'Now'}</dt>, <dd key={`yv${index}`} className="m-0 text-zinc-900 break-words">{valueText(change.before)}</dd>,
        ...(change.afterPresent === false ? [] : [<dt key={`a${index}`} className="text-zinc-500">After</dt>, <dd key={`av${index}`} className="m-0 text-zinc-900 break-words">{valueText(change.after)}</dd>]),
      ])}
    </dl>
  )
  const placeholderNote = list => list.length > 0 && (
    // Named, so it can't be read as being about the replaced edit listed below it.
    <p className="mt-1 text-caption text-amber-800">{`${listed(list.map((change, index) => `${change.label || 'New part'}${index ? '' : ' starts'} as ${valueText(change.after)}`))}. Fill ${list.length > 1 ? 'them' : 'it'} in or switch ${list.length > 1 ? 'them' : 'it'} off before you send.`}</p>
  )
  const loose = list => list.filter(change => !components.some(c => c.blockId === change.blockId))
  const primary = replaced.length ? `Update and replace ${plural(replaced.length, 'edit')}` : isTemplate ? 'Update template' : 'Update email'
  const heading = components.length ? `Updates for ${plural(components.length, 'component')}` : 'Design updates'
  const subline = replaced.length ? `${plural(replaced.length, 'thing')} you wrote will be replaced.` : `Nothing you wrote in this ${isTemplate ? 'template' : 'email'} changes.`
  return (
    <div className="w-full" aria-busy={!!review.loading || accepting}>
      <section className="max-w-[940px] mx-auto mb-6 bg-white border border-zinc-200 rounded-xl px-6 py-5">
        <div className="flex items-start gap-3 flex-wrap">
          <div className="flex-1 min-w-[220px]">
            <h2 className="text-subheading text-zinc-900">{heading}</h2>
            {!review.loading && review.hasChanges && <p className="text-small text-zinc-600 mt-1">{subline}</p>}
          </div>
          <button className="ui-button ui-button-secondary" disabled={accepting} onClick={onCancel}>Not now</button>
          <button className="ui-button ui-button-primary" onClick={() => onAccept(replaced.length > 0)} disabled={!!blocked}>{accepting ? 'Updating…' : primary}</button>
        </div>
        {review.loading && <p role="status" className="text-small text-zinc-600 mt-3">Preparing the updates…</p>}
        {(review.error || stale && !review.loading) && <p role="alert" className="mt-3 text-small text-red-800">{review.error || 'This email changed after the preview.'} <button type="button" className="underline" disabled={accepting || review.loading} onClick={onRefresh}>Check again</button></p>}
        {components.length > 0 && <ul className="mt-4 flex flex-col gap-3.5">
          {components.map(change => (
            <li key={change.blockId}>
              <p className="text-small font-semibold text-zinc-900">{change.name}</p>
              {summary(change) && <p className="text-small text-zinc-600 mt-0.5">{summary(change)}</p>}
              {placeholderNote(forBlock(placeholders, change.blockId))}
              {valueRows(forBlock(replaced, change.blockId), true)}
              {valueRows(forBlock(moved, change.blockId), false)}
              {change.aiInstructions && <details className="mt-1 text-caption"><summary className="cursor-pointer text-zinc-600">AI instructions changed</summary><p className="mt-2 whitespace-pre-wrap"><strong>Before: </strong>{change.aiInstructions.before || 'No component instructions.'}</p><p className="mt-2 whitespace-pre-wrap"><strong>After: </strong>{change.aiInstructions.after || 'No component instructions.'}</p><p className="mt-2 text-zinc-500">Accepting changes the guidance for future suggestions. Existing copy stays unchanged.</p></details>}
            </li>
          ))}
        </ul>}
        {valueRows(loose(replaced), true)}
        {valueRows(loose(moved), false)}
        {others.length > 0 && <div className="mt-4 flex flex-col gap-2">
          {others.map(([key, label, changes]) => (
            <div key={key} className="text-small text-zinc-700">
              <label className="inline-flex items-center gap-2">
                <input type="checkbox" disabled={accepting} checked={!!selection[key]} onChange={event => onSelection({ ...selection, [key]: event.target.checked })} />
                {`Also apply ${label} updates`}
              </label>
              {selection[key] && changes?.length > 0 && <details className="mt-1 ml-6 text-caption text-zinc-600">
                <summary className="cursor-pointer">What changes</summary>
                <ul className="mt-1 flex flex-col gap-1">
                  {changes.map((item, index) => <li key={item.path || index}>{item.path === 'document.blocks' ? 'Locked content and rules from the template. Your layout and editable copy stay.' : `${item.label || String(item.path || 'Change').replaceAll('_', ' ').replaceAll('.', ' · ')}: ${valueText(item.before)} → ${valueText(item.after)}`}</li>)}
                </ul>
              </details>}
            </div>
          ))}
        </div>}
        {review.errors?.length > 0 && <p role="alert" className="mt-3 text-small text-amber-900">{review.blocked ? 'These updates can’t be applied: ' : 'Check before updating: '}{review.errors.map(e => e.message || String(e)).join('; ')}</p>}
        {!review.loading && !review.error && !review.hasChanges && <p className="mt-3 text-small text-zinc-600">Nothing to update with these choices.</p>}
      </section>
      <div className="flex gap-7 justify-center flex-wrap" aria-label="Design update comparison">
        {[['Now', review.before], ['After updating', review.after]].map(([label, html]) => (
          <figure key={label} className="m-0">
            <figcaption className="text-small font-semibold text-zinc-600 mb-2">{label}</figcaption>
            <div className="bg-white shadow-sm" style={{ width, maxWidth: 'calc(100vw - 24px)' }}>
              <iframe title={`${label} preview`} srcDoc={lightFrameHtml(html || '')} className="w-full border-0 block" style={{ height: '70vh' }} sandbox="allow-same-origin" />
            </div>
          </figure>
        ))}
      </div>
    </div>
  )
}

// ── Editor ───────────────────────────────────────────────────────────────────
