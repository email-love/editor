/**
 * Words to avoid: Knak's Brand Voice Check, rule-based. The list is the "Instead of" side of the
 * Words list in the design system's AI knowledge (say "use" instead of "utilize"), so the Assistant
 * and the check read one list. A word is found case-insensitively and only as a whole word or phrase
 * ("use" doesn't match "user"), in the subject, the preview text and every text part, including the
 * translated copy a language's export or preview is checked on.
 */
import { visitFields } from './checks.js'

const escape = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
// Not part of a word on either side: letters, digits and apostrophes inside words count as the word.
const matcher = avoid => new RegExp(`(?<![\\p{L}\\p{N}'’])${escape(avoid).replace(/\s+/g, '\\s+')}(?![\\p{L}\\p{N}'’])`, 'iu')
const plain = value => String(value || '')
  .replace(/\{\{@@?[^@{}]+@@?\}\}/g, ' ') // merge tags and special links are data, not copy
  .replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;|&#160;/gi, ' ').replace(/&amp;/gi, '&').replace(/&#39;|&apos;/gi, "'").replace(/&quot;/gi, '"')

/** Findings ({ level: 'warning', check: 'words', message, block, field }) for each part using a word to avoid. */
export function avoidedWordFindings(document, blocks = [], words = []) {
  if (!words.length) return []
  const rules = words.map(word => ({ ...word, test: matcher(word.avoid) }))
  const out = []
  const scan = (text, where, block, field) => {
    const hits = rules.filter(rule => rule.test.test(plain(text)))
    if (!hits.length) return
    const advice = hits.map(hit => hit.say ? `“${hit.avoid}” (say “${hit.say}”)` : `“${hit.avoid}”`).join(', ')
    out.push({ level: 'warning', check: 'words', message: `${where}: ${advice}`, block, field, words: hits.map(({ avoid, say }) => ({ avoid, say })) })
  }
  scan(document?.subject, 'Subject', null, 'subject')
  scan(document?.preheader, 'Preview text', null, 'preheader')
  for (const b of blocks) {
    visitFields(b.component, b.values, (f, v, path) => {
      if ((f.type === 'text' || f.type === 'rich_text') && typeof v === 'string') scan(v, `${b.component.name}, ${f.label || f.key}`, b.id, path)
    })
  }
  return out
}
