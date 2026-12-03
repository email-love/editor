import { useEffect, useRef, useState } from 'react'
import { Bold, Italic, Link2, Unlink } from 'lucide-react'
import { cleanInlineHTML, safeInlineLink } from '../previewEditing'
import { linkProblem } from '../../../../../shared/edsLinkTags.mjs'

const clean = html => cleanInlineHTML(document, html, { preserve: true })

/**
 * Rich text as it reads, never its source: for the Content panel, and for a field the canvas
 * can't reach (empty, or hidden by a condition). What goes in and comes out passes cleanInlineHTML,
 * so an unedited value is never rewritten and scripts or unknown markup can't reach this page.
 */
export default function RichTextField({ field, value, onChange, disabled = false }) {
  const box = useRef(null), shown = useRef(null), range = useRef(null)
  const [link, setLink] = useState(null) // { href, error } while the link box is open
  const expected = clean(value)
  useEffect(() => {
    if (!box.current || expected === shown.current) return
    shown.current = expected
    if (clean(box.current.innerHTML) !== expected) box.current.innerHTML = expected
  }, [expected])
  useEffect(() => {
    const remember = () => {
      const selection = document.getSelection()
      if (selection?.rangeCount && box.current?.contains(selection.anchorNode) && box.current.contains(selection.focusNode)) range.current = selection.getRangeAt(0).cloneRange()
    }
    document.addEventListener('selectionchange', remember)
    return () => document.removeEventListener('selectionchange', remember)
  }, [])
  const emit = () => {
    const next = clean(box.current.innerHTML)
    shown.current = next
    if (next !== expected) onChange(next)
  }
  const restore = () => {
    box.current.focus()
    if (!range.current) return
    const selection = document.getSelection()
    selection.removeAllRanges(); selection.addRange(range.current)
  }
  const command = (name, argument) => { restore(); document.execCommand(name, false, argument); emit() }
  const caretLink = () => {
    const node = range.current?.commonAncestorContainer
    const anchor = (node?.nodeType === 1 ? node : node?.parentElement)?.closest('a')
    return anchor && box.current.contains(anchor) ? anchor : null
  }
  const applyLink = () => {
    const href = safeInlineLink(link.href)
    if (!href) { setLink({ ...link, error: linkProblem(String(link.href || '').trim()) || 'Use an https, http, mailto or tel link.' }); return }
    const anchor = range.current?.collapsed ? caretLink() : null
    if (!anchor && (!range.current || range.current.collapsed)) { setLink({ ...link, error: 'Select the words to link first.' }); return }
    if (anchor) { anchor.setAttribute('href', href); emit() } else command('createLink', href)
    setLink(null)
  }
  const removeLink = () => {
    const anchor = range.current?.collapsed ? caretLink() : null
    if (anchor) { range.current = document.createRange(); range.current.selectNodeContents(anchor) }
    command('unlink')
    setLink(null)
  }
  const tool = (label, Icon, onClick) => <button type="button" aria-label={label} title={label} disabled={disabled} onMouseDown={event => event.preventDefault()} onClick={onClick}><Icon size={14} aria-hidden="true" /></button>
  return <div className="studio-rich-text">
    <div className="studio-rich-text-tools" role="toolbar" aria-label={`${field.label} formatting`}>
      {tool('Bold', Bold, () => command('bold'))}
      {tool('Italic', Italic, () => command('italic'))}
      {tool('Link', Link2, () => setLink({ href: caretLink()?.getAttribute('href') || '', error: '' }))}
      {tool('Remove link', Unlink, removeLink)}
    </div>
    <div ref={box} role="textbox" aria-multiline="true" aria-label={`Content: ${field.label}`} contentEditable={!disabled} suppressContentEditableWarning className="studio-rich-text-box" onInput={emit}
      onClick={event => { if (event.target.closest?.('a')) event.preventDefault() }}
      onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); document.execCommand('insertLineBreak') } }}
      onPaste={event => { event.preventDefault(); document.execCommand('insertText', false, event.clipboardData?.getData('text/plain') || '') }}
      onDrop={event => event.preventDefault()} />
    {link && <div className="studio-rich-text-link">
      <input type="text" aria-label="Link address" placeholder="https://… or a merge tag" autoFocus value={link.href} onChange={event => setLink({ href: event.target.value, error: '' })}
        onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); applyLink() } if (event.key === 'Escape') { event.preventDefault(); setLink(null); restore() } }} />
      <button type="button" className="ui-button ui-button-secondary" onClick={applyLink}>Apply</button>
      {link.error && <p role="alert">{link.error}</p>}
    </div>}
  </div>
}

/** While the page can't take edits: a fieldset disables buttons and inputs, not contenteditable. */
export const ReadOnlyRichText = props => <RichTextField {...props} disabled />
