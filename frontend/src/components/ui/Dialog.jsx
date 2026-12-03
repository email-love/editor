import { useContext, useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import { PortalRoot } from './portalRoot'
import { X } from 'lucide-react'

// Native modal dialog provides focus containment, an inert background and Escape.
// Restore the trigger explicitly so conditional mounting is safe in StrictMode too.
// Focus goes to the first field (or the dialog itself), never the close button, so
// opening a dialog doesn't light up a focus ring on its corner.
const FIRST_FIELD = 'input:not([type=hidden]):not(:disabled), select:not(:disabled), textarea:not(:disabled)'
export default function Dialog({ open = true, title, description, children, footer, onClose, initialFocusRef, confirm = false, size = null, className = '' }) {
  const ref = useRef(null)
  const root = useContext(PortalRoot)
  const titleId = useId()
  useEffect(() => {
    if (!open) return
    const trigger = document.activeElement
    const dialog = ref.current
    dialog.showModal()
    const first = initialFocusRef?.current || dialog.querySelector(`.ui-dialog-body :is(${FIRST_FIELD})`)
    if (first) first.focus()
    else dialog.focus()
    return () => { dialog.close(); if (trigger?.isConnected) trigger.focus() }
  }, [open])
  if (!open) return null
  return createPortal(<dialog ref={ref} tabIndex={-1} aria-labelledby={titleId} className={`ui-dialog${confirm ? ' ui-dialog-confirm' : ''}${size === 'wide' ? ' ui-dialog-wide' : ''}${className ? ` ${className}` : ''}`} onCancel={e => { e.preventDefault(); onClose?.() }}>
    <header className="ui-dialog-head">
      <div className="ui-dialog-heading"><h2 id={titleId} className="ui-dialog-title">{title}</h2>{description && <p className="ui-dialog-desc">{description}</p>}</div>
      <button type="button" className="ui-dialog-close" aria-label="Close dialog" title="Close (Esc)" onClick={onClose}><X size={16} /></button>
    </header>
    <div className="ui-dialog-body">{children}</div>
    {footer && <footer className="ui-dialog-foot">{footer}</footer>}
  </dialog>, root?.current || document.body)
}
