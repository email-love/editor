import { RevisionError } from './revisionError.js'

const record = value => value && typeof value === 'object' && !Array.isArray(value)
const modes = ['off', 'warn', 'block']
/** Builder's own checks (named as checks.js names its findings), each set per design system to Off, Warn or Block export (with ESP pushes and
 * test sends). Contrast is measured in the browser on the rendered preview, so it can warn but not block.
 * Required parts, alt text and a subject line are validation and always block. Every built-in check
 * starts at Warn: nothing new blocks export until a manager chooses Block. */
// words: the words to avoid in AI knowledge's Words list (brandWords.js).
// dates: the footer's small print mentions dates the rest of the email doesn't (another email's promo terms).
// headings, link_match, best_sellers: an Assistant draft's H1, links whose words don't fit, best sellers left empty (run 3);
// repeat_button: two buttons in a row to the same place (run 4).
export const CHECK_DEFAULTS = Object.freeze({ link: 'warn', merge_tag: 'warn', size: 'warn', starter: 'warn', unsubscribe: 'warn', outdated: 'warn', tracking: 'warn', contrast: 'warn', words: 'warn', dates: 'warn', headings: 'warn', link_match: 'warn', best_sellers: 'warn', repeat_button: 'warn' })
export const WARN_ONLY = new Set(['contrast', 'headings', 'link_match', 'best_sellers', 'repeat_button'])
export const defaultTeamRules = () => ({ preheader: 'warn', subjectLength: 'warn', maxSubjectLength: 70, phrase: 'off', requiredPhrase: '', checks: { ...CHECK_DEFAULTS } })
/** The mode of each built-in check: what was saved, else the default (older saved rules have none). */
export const checkModes = pack => ({ ...CHECK_DEFAULTS, ...(record(pack?.rules?.checks) ? pack.rules.checks : {}) })
const validChecks = c => record(c) && Object.entries(c).every(([key, mode]) => Object.hasOwn(CHECK_DEFAULTS, key) && modes.includes(mode) && !(mode === 'block' && WARN_ONLY.has(key)))
const validVersion = value => Number.isSafeInteger(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER
function validRules(r) {
  const keys = Object.keys(r || {})
  return record(r) && (keys.length === 5 || (keys.length === 6 && validChecks(r.checks))) && !keys.some(key => !['preheader', 'subjectLength', 'maxSubjectLength', 'phrase', 'requiredPhrase', 'checks'].includes(key))
    && ['preheader', 'subjectLength', 'phrase'].every(key => modes.includes(r[key]))
    && Number.isInteger(r.maxSubjectLength) && r.maxSubjectLength >= 1 && r.maxSubjectLength <= 300
    && typeof r.requiredPhrase === 'string' && r.requiredPhrase.length <= 120 && (r.phrase === 'off' || !!r.requiredPhrase.trim())
}
export function readTeamChecks(source) {
  if (source == null || (record(source) && !Object.hasOwn(source, 'teamChecks'))) return { version: 0, rules: defaultTeamRules() }
  const pack = source?.teamChecks
  if (!record(source) || !record(pack) || !validVersion(pack.version) || pack.version === 0 || !validRules(pack.rules)
    || typeof pack.updatedAt !== 'string' || !Number.isFinite(Date.parse(pack.updatedAt)) || !pack.updatedBy) {
    throw new RevisionError(422, 'Saved team checks are invalid. Ask support to repair them before exporting.', { code: 'TEAM_CHECKS_INVALID' })
  }
  return pack
}
export function validateTeamCheckUpdate(body) {
  if (!record(body) || !validVersion(body.expectedVersion) || body.expectedVersion === Number.MAX_SAFE_INTEGER || !validRules(body.rules)) {
    throw new RevisionError(400, 'Choose Off, Warn or Block export for each check (contrast can only warn), a subject limit from 1–300, and a phrase of at most 120 characters. An enabled phrase check needs a phrase.')
  }
  const rules = { ...body.rules, requiredPhrase: body.rules.requiredPhrase.trim() }
  if (rules.checks) rules.checks = { ...CHECK_DEFAULTS, ...rules.checks }
  return { expectedVersion: body.expectedVersion, rules }
}

/** Literal metadata checks, never AI judgments or executable customer expressions. */
export function evaluateTeamChecks(pack, document) {
  const r = pack.rules, subject = String(document?.subject || '').trim(), preheader = String(document?.preheader || '').trim()
  const length = Array.from(subject).length
  const normalize = value => value.normalize('NFKC').toLocaleLowerCase('en-US').replace(/\s+/g, ' ').trim()
  const phrase = normalize(r.requiredPhrase)
  return [
    ['preheader', !!preheader, 'Preview text is set', preheader ? 'Preview text is present.' : 'Add preview text.', 'preheader'],
    ['subjectLength', length <= r.maxSubjectLength, `Subject is at most ${r.maxSubjectLength} characters`, `${length} of ${r.maxSubjectLength} characters.`, 'subject'],
    ['phrase', normalize(subject).includes(phrase) || normalize(preheader).includes(phrase), 'Required phrase appears in subject or preview text', `Required phrase: “${r.requiredPhrase}”. Literal, case-insensitive match.`, 'subject'],
  ].filter(([key]) => r[key] !== 'off').map(([key, passed, title, message, field]) => ({
    key, title, message, field, block: null, check: 'team', mode: r[key], passed, level: passed ? 'info' : r[key] === 'block' ? 'error' : 'warning',
  }))
}
