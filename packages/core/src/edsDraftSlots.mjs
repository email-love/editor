/**
 * Labelled slots: what an Assistant draft writes where the brief asks for something and no fact was supplied, so
 * the item is in the email for someone to fill in instead of left out or made up. A slot is a capitalised label of
 * a few words in square brackets, with what to put there after a colon when that helps:
 *
 *   [Customer quote: paste a real review]   [Benefit 1]   [Price]   [Best seller 2: product name]
 *
 * A product launch email the Assistant drafted had no benefits and no quote, and asked to
 * add them the Assistant refused ("I can't add benefits or a customer quote without supplied facts"). Slots are how
 * it adds them without inventing anything. The email's checks block an export or push while any slot is left
 * (checks.js, 'slots'), and the Assistant's "Before you send" list names them.
 *
 * Merge tags never read as slots: Iterable's [[name]] (two brackets), AMPscript's %%[ ... ]%% (after %%), and a
 * markdown link's [words](address) are left alone.
 */

// The label: a capital, then up to 40 letters, digits, spaces and a little punctuation (no $, no brackets). The hint
// after the colon: up to 120 characters on one line.
const SLOT_SOURCE = String.raw`(?<![[%\w])\[(?![[\s])([A-Z][A-Za-z0-9 '’&/+.,-]{0,40}?)(?::\s*([^\[\]\n]{1,120}?))?\](?![\[\](])`
export const SLOT_PATTERN = new RegExp(SLOT_SOURCE, 'g')
const MAX_TEXT = 20000

/** A slot's text: `[Label]` or `[Label: hint]`. */
export const slot = (label, hint = '') => `[${String(label).trim()}${hint ? `: ${String(hint).trim()}` : ''}]`

/** Every slot in a piece of copy (tags count as spaces): [{ text, label, hint }]. */
export function slotsIn(value) {
  const text = String(value ?? '').slice(0, MAX_TEXT).replace(/<[^<>]{0,2000}>/g, ' ')
  return [...text.matchAll(SLOT_PATTERN)].map(match => ({ text: match[0], label: match[1].trim(), hint: (match[2] || '').trim() }))
}

/** Whether copy has a slot left in it. */
export const hasSlot = value => slotsIn(value).length > 0

/**
 * Slot labels as a short list for a person: "Customer quote, Benefit 1–3, Price". Numbered labels with the same
 * words become one range; repeats count once.
 */
export function slotSummary(labels, max = 6) {
  const seen = new Map()
  for (const label of labels) {
    const numbered = /^(.*?)\s*(\d{1,2})$/.exec(String(label).trim())
    const key = numbered ? numbered[1] : String(label).trim()
    if (!key) continue
    if (!seen.has(key)) seen.set(key, new Set())
    if (numbered) seen.get(key).add(Number(numbered[2]))
  }
  const parts = [...seen].map(([key, numbers]) => {
    if (!numbers.size) return key
    const sorted = [...numbers].sort((a, b) => a - b)
    const contiguous = sorted.every((n, i) => !i || n === sorted[i - 1] + 1)
    return sorted.length === 1 ? `${key} ${sorted[0]}` : contiguous ? `${key} ${sorted[0]}–${sorted.at(-1)}` : `${key} ${sorted.join(', ')}`
  })
  return parts.length > max ? [...parts.slice(0, max), `${parts.length - max} more`].join(', ') : parts.join(', ')
}
