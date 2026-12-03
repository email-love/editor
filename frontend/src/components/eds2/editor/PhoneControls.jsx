import { Monitor, Smartphone, X } from 'lucide-react'

// Phone settings are set in the Style panel's Mobile group, on the desktop board; the Mobile frame is a preview.
// These are the pieces the groups share.

/** Show on both, Desktop only or Phone only: one choice, like the other segmented controls. */
const SHOW_ON = [[undefined, 'Both', null, 'Show on desktop and phones'], ['desktop', 'Desktop', Monitor, 'Desktop only: hidden on phones'], ['phone', 'Phone', Smartphone, 'Phones only: hidden on desktop']]
export function ShowOn({ value, disabled, onChange }) {
  const current = value === 'desktop' || value === 'phone' ? value : undefined
  return <div className="eds-show-on" role="group" aria-label="Show on">
    {SHOW_ON.map(([key, label, Icon, title]) => <button key={label} type="button" aria-pressed={current === key} disabled={disabled} title={title}
      onClick={() => { if (current !== key) onChange(key) }}>{Icon && <Icon size={14} aria-hidden="true" />}{label}</button>)}
  </div>
}

/** A phone value that differs from desktop: marked, with a way back to the desktop value. */
export function PhoneReset({ label, value, onReset, disabled }) {
  if (value === undefined) return null
  return <button type="button" className="eds-phone-reset" disabled={disabled} aria-label={`Use the desktop ${label.toLowerCase()}`} title="Use the desktop value" onClick={onReset}><X size={12} aria-hidden="true" /></button>
}

const SHOWN = { phone: 'Phone only', desktop: 'Hidden on phones' }
const ALIGN = { left: 'Left', center: 'Centered', right: 'Right', justify: 'Justified' }
const plainText = html => String(html || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim()

/** Every phone-only change in an email, in reading order: rows, then their text and buttons. */
export function phoneChanges(document, nameFor = block => block.component, componentFor = () => null) {
  const out = []
  for (const block of document?.blocks || []) {
    const responsive = componentFor(block)?.fields?.some(field => field.key === 'responsive_style') ? null : block.fields?.responsive_style
    if (responsive?.phone || responsive?.showOn) out.push({ blockId: block.id, path: null, label: nameFor(block), what: [responsive.phone && 'Padding', SHOWN[responsive.showOn]].filter(Boolean).join(', ') })
    for (const [key, setting] of Object.entries(responsive?.fields || {})) {
      const phone = setting.phone || {}
      if (setting.phone || setting.showOn) out.push({ blockId: block.id, path: key, label: key.replace(/_/g, ' '), what: [phone.fontSize !== undefined && `Size ${phone.fontSize}`, phone.lineHeight !== undefined && `Line ${phone.lineHeight}`, phone.textAlign && ALIGN[phone.textAlign], ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'].some(side => phone[side] !== undefined) && 'Padding', SHOWN[setting.showOn]].filter(Boolean).join(', ') })
    }
    const style = block.fields?.layout_style
    if (style && typeof style === 'object' && (style.phone || style.showOn)) {
      out.push({ blockId: block.id, path: null, label: nameFor(block), what: [style.phone && 'Padding', SHOWN[style.showOn]].filter(Boolean).join(', ') })
    }
    // A column's own padding on phones (a detached component's columns keep theirs).
    for (const [key, column] of Object.entries((style && typeof style === 'object' && style.columns) || {})) {
      if (column?.phone && typeof column.phone === 'object') out.push({ blockId: block.id, path: key, label: `Column ${key.slice(7)}`, what: 'Padding' })
    }
    for (const [key, value] of Object.entries(block.fields || {})) {
      if (!/^column_\d+$/.test(key) || !Array.isArray(value)) continue
      value.forEach((item, index) => {
        const ts = item?.text_style
        if (!ts || !(ts.phone || ts.showOn)) return
        const phone = ts.phone || {}
        const words = plainText(item.kind === 'button' ? item.label : item.text)
        out.push({ blockId: block.id, path: `${key}[${index}]`, label: `${item.kind === 'button' ? 'Button' : 'Text'}${words ? ` · ${words.slice(0, 24)}${words.length > 24 ? '…' : ''}` : ''}`,
          what: [phone.fontSize !== undefined && `Size ${phone.fontSize}`, phone.lineHeight !== undefined && `Line ${phone.lineHeight}`, phone.textAlign && ALIGN[phone.textAlign],
            ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'].some(side => phone[side] !== undefined) && 'Padding', SHOWN[ts.showOn]].filter(Boolean).join(', ') })
      })
    }
  }
  return out
}
export const phoneChangeCount = document => phoneChanges(document).length

/** The email with every phone-only change removed: phones look like desktop again. */
export function withoutPhoneChanges(document, componentFor = () => null) {
  const strip = style => {
    if (!style || typeof style !== 'object' || !(style.phone || style.showOn)) return style
    const { phone, showOn, ...rest } = style
    return rest
  }
  return { ...document, blocks: (document?.blocks || []).map(block => {
    const fields = { ...(block.fields || {}) }
    if (fields.layout_style) fields.layout_style = strip(fields.layout_style)
    // Its columns' phone padding too.
    if (fields.layout_style?.columns && Object.values(fields.layout_style.columns).some(column => column?.phone)) {
      fields.layout_style = { ...fields.layout_style, columns: Object.fromEntries(Object.entries(fields.layout_style.columns).map(([key, column]) => {
        const { phone, ...rest } = column || {}
        return [key, rest]
      })) }
    }
    const component = componentFor(block)
    if (fields.responsive_style && !component?.fields?.some(field => field.key === 'responsive_style')) {
      const locked = Object.fromEntries(Object.entries(fields.responsive_style.fields || {}).filter(([key]) => component?.fields?.some(field => field.key === key && field.locked)))
      fields.responsive_style = Object.keys(locked).length ? { fields: locked } : {}
    }
    for (const [key, value] of Object.entries(fields)) {
      if (/^column_\d+$/.test(key) && Array.isArray(value)) fields[key] = value.map(item => item?.text_style ? { ...item, text_style: strip(item.text_style) } : item)
    }
    return { ...block, fields }
  }) }
}

/** The email's Mobile group (Style, nothing selected): what differs on phones, each a way to it, and a way to undo it all. */
export function PhoneChangesSummary({ changes, onSelect, onResetAll, disabled }) {
  return <section className="eds-phone-summary" aria-label="Phone changes in this email">
    <header><span>Mobile</span>{changes.length > 0 && <button type="button" disabled={disabled} onClick={onResetAll}>Reset all</button>}</header>
    {changes.length ? <ul>{changes.map(change => <li key={`${change.blockId}:${change.path || ''}`}>
      <button type="button" onClick={() => onSelect(change.blockId, change.path)}><span>{change.label}</span><span>{change.what}</span></button>
    </li>)}</ul> : <p>None yet. Phones show the desktop design, stacked.</p>}
  </section>
}
