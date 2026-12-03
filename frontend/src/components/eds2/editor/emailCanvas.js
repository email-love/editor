/**
 * The email canvas: an iframe that shows the email, one element per section, and which section is selected.
 *
 * It does only what the editor's canvas (EditorCanvas.jsx) needs. Emails are never stored here: each section carries the
 * HTML to show and the editor's own facts about it (canvasModules.js sectionValues), and the editor says what changed.
 * Editing, dragging, undo and saving all live in the editor.
 *
 * - createEmailCanvas({ container, frameContent, frameStyle, baseStyle }); mount() draws the frame.
 * - defineSection({ defaults, setup, draw, removed, on }): what every section shares. `on` is its DOM events.
 * - on(name, handler): 'frameready' ({ el, window }: the email's page is in the frame), 'sectionselect' (a section),
 *   'sectionschange' (one was added or removed).
 * - sections(), add(values, at), sectionsEl() (the element that holds them), select(section | null), selected().
 * - A section: get(key), set(values), keep(values) (tells nobody), el, view, moveTo(index), remove().
 * - frameElement(), setFrameHeight(px), destroy(); frameDocument(): the frame's document once it holds the email's
 *   page, null until then.
 *
 * What happens inside an iframe isn't heard by the page around it, so keys, the mouse, the pointer and the wheel are
 * passed on: the iframe element gets an event of the same kind, whose `frameEvent` is the email's own.
 */

const KINDS = [['KeyboardEvent', 'keydown keyup'], ['MouseEvent', 'mousedown mousemove mouseup'], ['PointerEvent', 'pointerdown pointermove pointerup'], ['WheelEvent', 'wheel']]
const PASSED_ON = KINDS.flatMap(([kind, types]) => types.split(' ').map(type => ({ kind, type })))
const DETAILS = ['bubbles', 'cancelable', 'composed', 'detail', 'altKey', 'ctrlKey', 'metaKey', 'shiftKey',
  'key', 'code', 'location', 'repeat', 'isComposing', 'clientX', 'clientY', 'screenX', 'screenY', 'movementX', 'movementY', 'button', 'buttons',
  'pointerId', 'pointerType', 'isPrimary', 'width', 'height', 'pressure', 'deltaX', 'deltaY', 'deltaZ', 'deltaMode']

/** The event the page around the email hears for one inside it. */
export function passedOn(event, kind, win = window) {
  const details = Object.fromEntries(DETAILS.filter(name => event[name] !== undefined).map(name => [name, event[name]]))
  return Object.assign(new win[kind](event.type, details), { frameEvent: event })
}

const announcer = () => {
  const heard = {}
  return { on(name, handler) { (heard[name] ||= []).push(handler) }, say(name, value) { for (const handler of heard[name] || []) handler(value) }, clear() { for (const name of Object.keys(heard)) delete heard[name] } }
}

/** One section of the email: the editor's values for it, and `view`, what draws it once the frame is there. */
class Section {
  #values
  #watchers = new Set()
  #list
  constructor(values, list) { this.#values = { ...values }; this.#list = list; this.view = null }
  get el() { return this.view?.el || null }
  get(key) { return this.#values[key] }
  keep(values) { Object.assign(this.#values, values) }
  set(values) {
    const changed = Object.keys(values).filter(key => this.#values[key] !== values[key])
    this.keep(values)
    if (changed.length) for (const watcher of [...this.#watchers]) watcher(changed)
  }
  watch(watcher) { this.#watchers.add(watcher); return () => this.#watchers.delete(watcher) }
  moveTo(index) { this.#list.move(this, index) }
  remove() { this.#list.remove(this) }
}

/** Draws one section: `draw` fills its element, which starts each time with only the section's own attributes. */
class SectionView {
  #stops = []
  constructor(section, doc, { setup, draw, removed, on = {} }) {
    Object.assign(this, { section, draw, removed, el: doc.createElement('div') })
    section.view = this
    for (const [when, handler] of Object.entries(on)) this.#hear(when, handler)
    this.watch(['attributes'], () => this.#attributes())
    setup?.call(this)
  }

  /** Runs `handler` when one of the section's `keys` changes, for as long as it is drawn here. */
  watch(keys, handler) { this.#stops.push(this.section.watch(changed => { if (keys.some(key => changed.includes(key))) handler() })) }

  // `on` names an event, or an event and the part of the section it has to happen in: 'mousedown [data-handle]'.
  #hear(when, handler) {
    const [type, within] = when.split(/\s+(.*)/)
    const listener = event => {
      const part = within && event.target?.closest?.(within)
      if (!within || (part && this.el.contains(part))) handler.call(this, event)
    }
    this.el.addEventListener(type, listener)
    this.#stops.push(() => this.el.removeEventListener(type, listener))
  }

  #attributes() {
    for (const [name, value] of Object.entries(this.section.get('attributes') || {})) {
      if (value == null || value === false) this.el.removeAttribute(name)
      else this.el.setAttribute(name, value === true ? '' : String(value))
    }
  }

  render() {
    for (const name of [...this.el.getAttributeNames()]) this.el.removeAttribute(name)
    this.#attributes()
    this.el.innerHTML = ''
    this.draw?.()
  }

  destroy() {
    this.removed?.()
    for (const stop of this.#stops) stop()
    this.el.remove()
    this.section.view = null
  }
}

export function createEmailCanvas({ container, frameContent = '<!doctype html><html><head></head><body></body></html>', frameStyle = '', baseStyle = 'body { margin: 0; }', sandbox = 'allow-same-origin', title = 'Email editor' } = {}) {
  const events = announcer()
  const sections = []
  let shared = {}, shell = null, iframe = null, sectionsEl = null, selected = null, destroyed = false
  const stops = []

  const listen = (target, type, handler, options) => {
    target.addEventListener(type, handler, options)
    stops.push(() => target.removeEventListener(type, handler, options))
  }
  // The frame keeps the sections' order: each is put before the next one already drawn.
  const place = section => {
    const after = sections.slice(sections.indexOf(section) + 1).find(item => item.el?.parentNode === sectionsEl)
    sectionsEl.insertBefore(section.el, after?.el || null)
  }
  const show = section => {
    if (!sectionsEl || !iframe?.contentDocument?.body) return
    if (!section.view) new SectionView(section, iframe.contentDocument, shared)
    section.view.render()
    place(section)
  }
  const list = {
    move(section, index) {
      const from = sections.indexOf(section)
      if (from < 0) return
      sections.splice(from, 1)
      sections.splice(Math.min(Math.max(index, 0), sections.length), 0, section)
      if (section.el?.parentNode === sectionsEl) place(section)
    },
    remove(section) {
      const index = sections.indexOf(section)
      if (index < 0) return
      sections.splice(index, 1)
      if (selected === section) selected = null
      section.view?.destroy()
      events.say('sectionschange')
    },
  }

  // The email's page goes into the frame, then its sections. Run again if the browser loads the frame again.
  function fill() {
    if (destroyed) return
    const page = iframe.contentDocument
    page.open(); page.write(frameContent); page.close()
    const style = page.createElement('style')
    style.textContent = `${frameStyle}\n${baseStyle}`
    sectionsEl = page.createElement('div')
    sectionsEl.setAttribute('data-eds-canvas-root', '')
    page.body.appendChild(style)
    page.body.appendChild(sectionsEl)
    sections.forEach(show)
    // A click selects the section it's in. Links and forms never take the frame anywhere.
    listen(page.body, 'click', event => {
      event.preventDefault(); event.stopPropagation()
      const id = event.target?.closest?.('[data-eds-module-id]')?.getAttribute('data-eds-module-id')
      const section = id && sections.find(item => item.get('edsBlockId') === id)
      if (section) canvas.select(section)
    })
    listen(page.body, 'submit', event => event.preventDefault())
    for (const { kind, type } of PASSED_ON) listen(page, type, event => iframe?.dispatchEvent(passedOn(event, kind)), type === 'wheel' ? { passive: true } : undefined)
    events.say('frameready', { el: iframe, window: iframe.contentWindow })
  }

  const canvas = {
    on: events.on,
    defineSection(definition) { shared = definition },
    sections: () => sections,
    sectionsEl: () => sectionsEl,
    add(values, at = sections.length) {
      const section = new Section({ ...shared.defaults, ...values }, list)
      sections.splice(Math.min(Math.max(at, 0), sections.length), 0, section)
      show(section)
      events.say('sectionschange')
      return section
    },
    select(section) {
      const next = sections.includes(section) ? section : null
      if (next === selected) return
      selected = next
      if (next) events.say('sectionselect', next)
    },
    selected: () => selected,
    frameElement: () => iframe,
    // A browser may load the frame a moment after it is attached: until then its document is an empty one that loading
    // writes over, so anything put in it is lost (the Desktop canvas kept the sections but not the email's styles, and
    // its columns stacked: 2 Dec 2026). Not the page's until this canvas has written it, and again after a reload.
    frameDocument: () => (sectionsEl && sectionsEl.ownerDocument === iframe?.contentDocument ? sectionsEl.ownerDocument : null),
    setFrameHeight(px) { if (iframe && iframe.style.height !== `${px}px`) iframe.style.height = `${px}px` },

    mount() {
      if (!container || iframe || destroyed) return
      shell = document.createElement('div')
      shell.className = 'eds-canvas'
      iframe = document.createElement('iframe')
      iframe.className = 'eds-canvas-frame'
      // No scripts ever run in the email: the sandbox is set before the frame is attached, so it never loads without it.
      iframe.setAttribute('sandbox', sandbox)
      iframe.setAttribute('title', title)
      iframe.onload = fill
      shell.appendChild(iframe)
      container.appendChild(shell)
    },

    destroy() {
      destroyed = true
      for (const stop of stops.splice(0)) stop()
      for (const section of sections.splice(0)) section.view?.destroy()
      events.clear()
      shell?.remove()
      selected = shell = iframe = sectionsEl = null
    },
  }
  return canvas
}
