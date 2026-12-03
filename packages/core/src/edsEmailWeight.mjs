// How heavy an email is, and whether Gmail is likely to clip it. Gmail cuts the HTML off after 102 KB and hides the
// rest behind "View entire message". An ESP's tracking adds to what leaves Builder, so the warning starts before that.
export const GMAIL_CLIP_BYTES = 102 * 1024
export const GMAIL_NEAR_BYTES = GMAIL_CLIP_BYTES * 0.85

/** 'over' past Gmail's limit, 'near' close enough for an ESP's tracking to take it over, otherwise null. */
export const gmailClip = bytes => bytes > GMAIL_CLIP_BYTES ? 'over' : bytes > GMAIL_NEAR_BYTES ? 'near' : null

const kb = bytes => Math.max(1, Math.round(bytes / 1024))

/** The checks' line about size. about: measured from the export while something still stops it (an image not chosen yet). */
export function sizeMessage(bytes, { about = false } = {}) {
  const clip = gmailClip(bytes), size = `${about ? 'about ' : ''}${kb(bytes)} KB`
  if (clip === 'over') return `The email is ${size}; Gmail cuts off anything over 102 KB`
  if (clip === 'near') return `The email is ${size}, close to Gmail's 102 KB limit`
  return `${about ? 'About ' : ''}${kb(bytes)} KB, well under Gmail's 102 KB limit`
}

/**
 * The editor's size check once the email has been weighed, so it can't disagree with the canvas. Export still decides
 * what blocks. A weight measured from the export (measured: true) is used even while the export is refused, said as
 * "about"; one read from the preview (no measured) leaves the check as it was. 11 Nov: the checks list said "Preview
 * estimate: 99 KB" for an email that leaves at 64 KB, because an image not chosen yet made every weight an estimate.
 */
export function withExactSize(check, weight) {
  if (check.check !== 'size' || !Number.isFinite(weight?.bytes) || (weight.estimate && !weight.measured)) return check
  const { basis, ...rest } = check
  return { ...rest, level: gmailClip(weight.bytes) ? 'warning' : 'info', message: sizeMessage(weight.bytes, { about: !!weight.estimate }) }
}
const IMAGES = 'HTML only: images load separately and don’t count.'

/**
 * What the canvas toolbar says about { bytes, adds?, estimate? }, or null with nothing measured.
 * adds: a component's own share of an email, without the head every email has anyway.
 */
export function weightLabel(weight) {
  if (!Number.isFinite(weight?.bytes)) return null
  const clip = gmailClip(weight.bytes), about = weight.estimate ? '~' : ''
  const size = `${about}${kb(weight.bytes)} KB`
  if (clip === 'over') return { level: 'over', text: `${size} · Gmail will clip this`, title: `Gmail cuts off anything over 102 KB and hides the rest behind “View entire message”. ${IMAGES}` }
  if (clip === 'near') return { level: 'near', text: `${size} · Gmail may clip this`, title: `Gmail cuts off anything over 102 KB, and your ESP’s tracking adds to this. ${IMAGES}` }
  if (Number.isFinite(weight.adds)) return { level: 'ok', text: `Adds ${about}${kb(weight.adds)} KB`, title: `What this adds to an email. On its own, with the head every email has, it’s ${size}. ${IMAGES}` }
  return { level: 'ok', text: size, title: `Size of the exported email. ${IMAGES}` }
}
