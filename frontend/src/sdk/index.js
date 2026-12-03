/**
 * @email-love/editor-sdk: the React component, and mountEmailLoveEditor for any other framework or none. Not published.
 */
import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import EmailLoveEditor, { loadStarterDesignSystem } from './EmailLoveEditor'

export { EmailLoveEditor, loadStarterDesignSystem }
export { addComponents, componentProblems, CATEGORIES, FIELD_TYPES } from '../../../packages/core/src/components.js'
export default EmailLoveEditor

/**
 * The editor in `element`, with the component's options:
 *   const editor = mountEmailLoveEditor(document.getElementById('editor'), { designSystem, email, … })
 *   const session = await editor.ready      // session.getHTML(), save(), …
 *   editor.update({ readOnly: true }); await editor.destroy()
 */
export function mountEmailLoveEditor(element, options = {}) {
  if (!element?.appendChild) throw new Error('mountEmailLoveEditor needs an element to put the editor in.')
  const root = createRoot(element)
  let current = options, opened = null, arrived, refused
  const ready = new Promise((resolve, reject) => { arrived = resolve; refused = reject })
  ready.catch(() => {})
  const draw = () => root.render(createElement(EmailLoveEditor, { ...current,
    onOpen: session => { opened = session; arrived(session); current.onOpen?.(session) },
    onError: error => { if (!opened) refused(error); current.onError?.(error) } }))
  draw()
  return {
    ready,
    update(next) { current = { ...current, ...next }; draw() },
    async destroy() { if (opened) await opened.close(); root.unmount() },
  }
}
