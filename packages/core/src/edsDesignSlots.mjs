/**
 * The per-recipient parts of a designed email: the coupon code, its expiry date and the sender's postal address. They're stored
 * neutral in the email's fields, like Builder's other placeholders, so it can go to any platform. Each platform's own tag goes in
 * only when the email leaves Builder (backend/services/eds2/designSlots.js). The editor and previews show a sample in their place,
 * and the editor reads a sample back as its slot, so editing the words around one can't lose it (previewEditing.js).
 */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const SOURCE = '\\{\\{@@(coupon|expiry|address)(?::([A-Za-z0-9_-]{1,60}))?@@\\}\\}'
export const designSlotPattern = () => new RegExp(SOURCE, 'g')
export const hasDesignSlot = text => new RegExp(SOURCE).test(String(text ?? ''))
export const designSlot = (slot, arg = '') => `{{@@${slot}${arg === '' ? '' : `:${arg}`}@@}}`

export function designSlotSample(slot, arg, now = Date.now()) {
  if (slot === 'coupon') return `${arg || 'WELCOME'}-XXXXXX`
  if (slot === 'address') return 'Company name, street address, city, state, ZIP'
  const date = new Date(now + (Number(arg) || 14) * 86400000)
  return `${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}`
}

export const slotChip = (slot, arg, now) => `<span data-eds-slot="${slot}${arg ? `:${arg}` : ''}" contenteditable="false">${designSlotSample(slot, arg, now)}</span>`

/** Slots to plain samples: for anything that can't hold markup, like an alt text or a link. */
export const samplePlain = (text, now) => String(text ?? '').replace(designSlotPattern(), (_, slot, arg) => designSlotSample(slot, arg, now))

/** A preview's HTML with samples in place of slots: marked in its text, so the editor knows them, and plain inside a tag's attributes. */
export function sampleHtml(html, now) {
  if (!hasDesignSlot(html)) return html
  return String(html).replace(new RegExp(`<[^>]*>|${SOURCE}`, 'g'), (match, slot, arg) => match[0] === '<' ? samplePlain(match, now) : slotChip(slot, arg, now))
}
