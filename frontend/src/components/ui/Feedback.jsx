import { useEffect, useState } from 'react'
import { X, Trash2 } from 'lucide-react'
import Dialog from './Dialog'
import { Button } from './Button'
import { toastText } from '../../utils/toastText'

let nextId = 0
const listeners = new Set()
let items = []
const publish = () => listeners.forEach(fn => fn([...items]))
// detail: words, or an error. Browser and JavaScript exceptions show as plain words, their detail in the console (utils/toastText.js).
// options.action: one button on the note, { label, onClick }, such as Undo. Clicking it closes the note.
export function notify(detail, tone = 'error', title, { action } = {}) {
  const id = ++nextId
  items = [...items.slice(-3), { id, detail: toastText(detail), tone, title: title || (tone === 'success' ? 'All done' : 'Something needs attention'), ...(action?.label && typeof action.onClick === 'function' ? { action } : {}) }]
  publish()
  setTimeout(() => dismiss(id), tone === 'success' ? 6000 : 10000)
}
function dismiss(id) { items = items.filter(item => item.id !== id); publish() }
let confirmListener
const queue = []
export function confirmDelete(name, detail = 'This cannot be undone.') {
  return new Promise(resolve => { queue.push({ name, detail, resolve }); confirmListener?.() })
}
export default function Feedback() {
  const [toasts, setToasts] = useState(items)
  const [request, setRequest] = useState(null)
  const [typed, setTyped] = useState('')
  useEffect(() => {
    listeners.add(setToasts)
    confirmListener = () => setRequest(queue[0] || null)
    confirmListener()
    return () => { listeners.delete(setToasts); confirmListener = null }
  }, [])
  const finish = result => { queue.shift()?.resolve(result); setTyped(''); setRequest(queue[0] || null) }
  return <>
    <div className="ui-toasts" aria-live="polite" aria-atomic="false">{toasts.map(item => <div key={item.id} className={`ui-toast ${item.tone === 'error' ? 'border-danger' : ''}`} role={item.tone === 'error' ? 'alert' : 'status'}>
      <div className="flex-1 min-w-0"><p className="text-small font-semibold text-zinc-900">{item.title}</p><p className="text-caption text-zinc-500 mt-1 break-words">{item.detail}</p>
        {item.action && <Button variant="secondary" className="mt-2" onClick={() => { dismiss(item.id); item.action.onClick() }}>{item.action.label}</Button>}</div>
      <Button variant="ghost" aria-label="Dismiss notification" className="!p-0 !min-h-0 w-7 h-7 shrink-0 text-zinc-400 hover:text-zinc-700" onClick={() => dismiss(item.id)}><X size={16} /></Button>
    </div>)}</div>
    {request && <Dialog title={`Delete ${request.name}?`} confirm onClose={() => finish(false)} footer={<><Button variant="ghost" onClick={() => finish(false)}>Cancel</Button><Button variant="danger-filled" disabled={typed !== request.name} onClick={() => finish(true)}><Trash2 size={16} />Delete</Button></>}>
      <div className="w-10 h-10 bg-danger-tint text-danger rounded flex items-center justify-center mb-4"><Trash2 size={20} /></div>
      <p className="text-body text-zinc-600 mb-4">{request.detail}</p>
      <label className="text-small font-semibold block">Type <strong>{request.name}</strong> to confirm<input className="ui-input mt-2 w-full" autoComplete="off" value={typed} onChange={e => setTyped(e.target.value)} /></label>
    </Dialog>}
  </>
}
