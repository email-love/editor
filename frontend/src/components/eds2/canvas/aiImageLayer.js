/**
 * AI images on the canvas (backend/routes/eds2AiImages.js): over each placeholder picture a draft is getting a picture for,
 * a box with what's happening: "Making this picture…", then the candidate with Accept, Regenerate (or Show on a model),
 * Use site photo and Use placeholder, or why it stayed a placeholder. A concept picture says "Concept image: replace
 * before sending". Display only, like the images-blocked preview (imagesBlocked.js): a layer at the end of the frame's body,
 * never inside the email, so editing, saving and exports are as before until someone accepts a picture.
 */

export const LAYER = 'data-eds-ai-images'
const BOX = 'data-eds-ai-image'
export const AI_IMAGE_CSS = [
  `[${LAYER}] { position: absolute !important; left: 0 !important; top: 0 !important; width: 0 !important; height: 0 !important; margin: 0 !important; padding: 0 !important; z-index: 3; pointer-events: none !important; }`,
  `[${BOX}] { position: absolute !important; box-sizing: border-box !important; overflow: hidden !important; margin: 0 !important; padding: 0 !important; font: 500 12px/1.35 Inter, Arial, sans-serif !important; color: #18181B; text-align: left; letter-spacing: 0; text-transform: none; }`,
  `[${BOX}] > img { display: block !important; width: 100% !important; height: 100% !important; object-fit: cover !important; margin: 0 !important; }`,
  `[${BOX}][data-state="working"] { background: rgba(255,255,255,0.35); }`,
  `[${BOX}][data-state="working"]::after { content: ""; position: absolute; inset: 0; background: linear-gradient(100deg, rgba(255,255,255,0) 30%, rgba(255,255,255,0.65) 50%, rgba(255,255,255,0) 70%); background-size: 200% 100%; animation: eds-ai-shimmer 1.4s linear infinite; }`,
  '@keyframes eds-ai-shimmer { from { background-position: 150% 0; } to { background-position: -50% 0; } }',
  `[${BOX}] .eds-ai-badge { position: absolute; left: 8px; top: 8px; max-width: calc(100% - 16px); padding: 3px 8px; border-radius: 999px; background: rgba(24,24,27,0.82); color: #fff; font-weight: 600; font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }`,
  `[${BOX}] .eds-ai-badge[data-concept] { background: #B45309; }`,
  `[${BOX}] .eds-ai-note { position: absolute; left: 8px; right: 8px; bottom: 44px; padding: 6px 8px; border-radius: 6px; background: rgba(255,255,255,0.94); box-shadow: 0 1px 3px rgba(0,0,0,0.18); font-size: 11px; }`,
  `[${BOX}] .eds-ai-note[data-warning] { background: #FEF3C7; color: #92400E; }`,
  `[${BOX}] .eds-ai-note[data-compact] { left: auto; right: 6px; top: 34px; bottom: auto; padding: 3px 7px; border-radius: 999px; font-weight: 600; font-size: 10px; }`,
  `[${BOX}] .eds-ai-actions { position: absolute; left: 6px; right: 6px; bottom: 6px; display: flex; flex-wrap: wrap; gap: 4px; pointer-events: auto; }`,
  `[${BOX}] .eds-ai-actions button { pointer-events: auto; cursor: pointer; border: 0; border-radius: 6px; padding: 5px 9px; background: rgba(255,255,255,0.96); color: #18181B; font: 600 11px/1.2 Inter, Arial, sans-serif; box-shadow: 0 1px 2px rgba(0,0,0,0.2); }`,
  `[${BOX}] .eds-ai-actions button[data-primary] { background: #18A0FB; color: #fff; }`,
  `[${BOX}] .eds-ai-actions button:disabled { opacity: 0.5; cursor: default; }`,
  `[${BOX}] .eds-ai-working { position: absolute; left: 8px; bottom: 8px; padding: 4px 9px; border-radius: 999px; background: rgba(24,24,27,0.82); color: #fff; font-weight: 600; font-size: 11px; z-index: 1; }`,
].join('\n')

// A small picture (a product card in a row) shows Accept and More; More opens the rest, until the next paint of another state.
const opened = new Set()
const COMPACT = 240
const BADGE = { cutout: 'From your site', photo: 'Site photo', library: 'From your Image Library', dam: 'From your DAM', edit: 'AI image', neutral: 'AI image', prompt: 'AI image' }

/** The buttons a slot offers, as [action, label, primary]. A picture from the DAM: Accept, Swap (its next-best match) or the placeholder. */
export function slotActions(slot) {
  if (slot.status === 'ready' && slot.recipe === 'dam') return [['accept', 'Accept', true], ['regenerate', 'Swap'], ['placeholder', 'Use placeholder']]
  if (slot.source === 'dam' && (slot.status === 'failed' || slot.status === 'unavailable')) return [['regenerate', 'Try again'], ['placeholder', 'Keep placeholder']]
  if (slot.status === 'ready') return [['accept', 'Accept', true], slot.canOnModel && slot.recipe === 'cutout' ? ['model', 'Show on a model'] : ['regenerate', 'Regenerate'], ...(slot.sitePhoto && !['cutout', 'photo'].includes(slot.recipe) ? [['site-photo', 'Use site photo']] : []), ['placeholder', 'Use placeholder']]
  if (slot.status === 'failed' || slot.status === 'unavailable') return [...(slot.status === 'failed' ? [['regenerate', 'Try again']] : []), ...(slot.sitePhoto ? [['site-photo', 'Use site photo']] : []), ['placeholder', 'Keep placeholder']]
  return []
}

/** What a slot's box says: { state, badge, note, warning }. */
export function slotLook(slot) {
  if (slot.status === 'queued' || slot.status === 'working') return { state: 'working', badge: slot.concept ? 'Concept image: replace before sending' : null, note: null }
  if (slot.status === 'ready') return { state: 'ready', badge: slot.concept ? 'Concept image: replace before sending' : slot.recipe === 'dam' && slot.damName ? `From ${slot.damName}` : BADGE[slot.recipe] || 'AI image', note: slot.reason || null, warning: (slot.warnings || []).join(' · ') || null }
  if (slot.status === 'failed' || slot.status === 'unavailable') return { state: 'failed', badge: null, note: slot.reason || 'The placeholder stays.' }
  return { state: 'none' }
}

const sameSrc = (img, src) => img.getAttribute('src') === src || img.currentSrc === src || img.src === src

/**
 * Paint the layer on a frame's document: slots [{ id, placeholder, status, … }], previews: slot id → object URL,
 * onAction(slot, action). Answers how many boxes it drew. Called again to repaint (the email moves as it's edited).
 */
export function paintAiImages(doc, slots = [], { previews = {}, onAction = () => {}, busy = {} } = {}) {
  if (!doc?.body) return 0
  if (!doc.head.querySelector(`style[${LAYER}]`)) { const style = doc.createElement('style'); style.setAttribute(LAYER, ''); style.textContent = AI_IMAGE_CSS; doc.head.appendChild(style) }
  let layer = doc.body.querySelector(`:scope > [${LAYER}]`)
  if (!layer) { layer = doc.createElement('div'); layer.setAttribute(LAYER, ''); doc.body.appendChild(layer) }
  const view = doc.defaultView
  const scrollX = view?.scrollX || 0, scrollY = view?.scrollY || 0
  const drawn = new Set()
  let count = 0
  for (const slot of slots) {
    const look = slotLook(slot)
    if (look.state === 'none') continue
    const images = [...doc.images].filter(img => !img.closest(`[${LAYER}]`) && sameSrc(img, slot.placeholder))
    images.forEach((img, index) => {
      const rect = img.getBoundingClientRect()
      if (rect.width < 8 || rect.height < 8) return
      const key = `${slot.id}:${index}`
      drawn.add(key)
      let box = layer.querySelector(`[${BOX}="${key}"]`)
      const compact = rect.width < COMPACT
      const signature = JSON.stringify([look, previews[slot.id] || null, busy[slot.id] || null, slot.status, slot.recipe, compact, opened.has(slot.id)])
      if (!box) { box = doc.createElement('div'); box.setAttribute(BOX, key); layer.appendChild(box) }
      Object.assign(box.style, { left: `${rect.left + scrollX}px`, top: `${rect.top + scrollY}px`, width: `${rect.width}px`, height: `${rect.height}px` })
      if (box.getAttribute('data-signature') === signature) { count++; return }
      box.setAttribute('data-signature', signature)
      box.setAttribute('data-state', look.state)
      box.replaceChildren()
      if (look.state === 'ready' && previews[slot.id]) { const picture = doc.createElement('img'); picture.src = previews[slot.id]; picture.alt = slot.alt || ''; box.appendChild(picture) }
      if (look.badge) { const badge = doc.createElement('span'); badge.className = 'eds-ai-badge'; badge.textContent = look.badge; if (slot.concept) badge.setAttribute('data-concept', ''); box.appendChild(badge) }
      if (look.state === 'working') { const working = doc.createElement('span'); working.className = 'eds-ai-working'; working.textContent = slot.source === 'dam' ? 'Finding a picture in your DAM…' : 'Making this picture…'; box.appendChild(working) }
      const note = look.warning || look.note
      // A note sits above the buttons; on a small picture it's the button's tooltip instead, so the picture shows.
      if (note && !compact) { const el = doc.createElement('span'); el.className = 'eds-ai-note'; el.textContent = note; if (look.warning) el.setAttribute('data-warning', ''); box.appendChild(el) }
      if (note && compact) { box.title = note; if (look.warning) { const el = doc.createElement('span'); el.className = 'eds-ai-note'; el.setAttribute('data-warning', ''); el.setAttribute('data-compact', ''); el.textContent = 'Check before sending'; box.appendChild(el) } }
      const all = slotActions(slot)
      // Compact: the first action and More, until More is pressed.
      const actions = compact && all.length > 2 && !opened.has(slot.id) ? [all[0], ['more', 'More']] : all
      if (actions.length) {
        const bar = doc.createElement('span'); bar.className = 'eds-ai-actions'
        for (const [action, label, primary] of actions) {
          const button = doc.createElement('button'); button.type = 'button'; button.textContent = busy[slot.id] === action ? '…' : label
          button.setAttribute('aria-label', `${label}: ${slot.alt || slot.label || 'picture'}`)
          if (primary) button.setAttribute('data-primary', '')
          if (busy[slot.id]) button.disabled = true
          button.addEventListener('click', event => {
            event.preventDefault(); event.stopPropagation()
            if (action === 'more') { opened.add(slot.id); box.removeAttribute('data-signature'); paintAiImages(doc, slots, { previews, onAction, busy }); return }
            onAction(slot, action)
          })
          button.addEventListener('mousedown', event => event.stopPropagation())
          button.addEventListener('pointerdown', event => event.stopPropagation())
          bar.appendChild(button)
        }
        box.appendChild(bar)
      }
      count++
    })
  }
  for (const box of [...layer.querySelectorAll(`[${BOX}]`)]) if (!drawn.has(box.getAttribute(BOX))) box.remove()
  return count
}

/** Take the layer off a frame. */
export function clearAiImages(doc) {
  doc?.body?.querySelector?.(`:scope > [${LAYER}]`)?.remove()
}
