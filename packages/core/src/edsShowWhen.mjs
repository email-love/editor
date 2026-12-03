// "Show when": ESP code that opens and closes around one section of an email, so the ESP
// decides who sees it (an if, or a loop that repeats it). It goes out in real exports and
// pushes only; previews and test sends always show the section, with no code.
//
// Or one version of a condition made of rules (shared/edsConditions.mjs): { saved: { id, branch }, label, condition },
// with no code of its own. Export writes the code for the email's platform, and the condition stays as it was
// when it was chosen, so what was approved is what goes out.
import { conditionSnapshot, conditionVersions, isRuleCondition } from './edsConditions.mjs'

export const SHOW_WHEN_MAX = { start: 500, end: 200 }
const TAG = /<\/?[a-z!]/i // ESP code, never markup: `a < b` is fine, `<div` is not
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/

function cleanSavedVersion(value) {
  const id = Number(value.saved?.id)
  const branch = value.saved?.branch
  if (!Number.isSafeInteger(id) || id <= 0 || typeof branch !== 'string') return { value: null, error: 'Choose the saved condition again.' }
  const snapshot = conditionSnapshot(value.condition)
  if (snapshot.error) return { value: null, error: snapshot.error }
  const version = snapshot.value.branches.find(b => b.key === branch)
  if (!version) return { value: null, error: 'Choose a version of this condition.' }
  return { value: { saved: { id, branch }, label: `${snapshot.value.label}: ${version.label}`, condition: snapshot.value }, error: null }
}

/** One version of a condition made of rules, as a section keeps it. */
export function savedVersionShowWhen(condition, branch) {
  return cleanSavedVersion({ saved: { id: condition?.id, branch }, condition }).value
}

/** { value: { start, end, label? } | { saved, label, condition } | null, error }: null means the section always
 * shows. A label names a saved condition ("Membership tier: Gold") so the board can show it instead of code. */
export function cleanShowWhen(value) {
  if (value == null || value === false) return { value: null, error: null }
  if (typeof value !== 'object' || Array.isArray(value)) return { value: null, error: 'Show when needs its opening and closing code.' }
  if (value.saved) return cleanSavedVersion(value)
  const start = typeof value.start === 'string' ? value.start.trim() : ''
  const end = typeof value.end === 'string' ? value.end.trim() : ''
  if (!start || !end) return { value: null, error: 'Show when needs both its opening and its closing code.' }
  if (start.length > SHOW_WHEN_MAX.start || end.length > SHOW_WHEN_MAX.end) return { value: null, error: `Show when code is too long (${SHOW_WHEN_MAX.start} characters to open, ${SHOW_WHEN_MAX.end} to close).` }
  if (TAG.test(start) || TAG.test(end) || CONTROL.test(start) || CONTROL.test(end)) return { value: null, error: 'Show when takes your ESP’s code only, not HTML tags.' }
  const label = typeof value.label === 'string' ? value.label.replace(CONTROL, '').trim().slice(0, 120) : ''
  return { value: { start, end, ...(label ? { label } : {}) }, error: null }
}

// Saved conditions (Settings → Dynamic content): a name, branches ({ key, label, isDefault })
// and, per ESP, the whole if / else-if / else text with a "<Branch> Branch content" line under
// each branch. One branch on its own becomes a Show when: its line from that text (an else-if
// turned into an if), else the generic lines, else the branch key itself, as the old editor did.
const SAVED_FIELD = { braze: 'braze_syntax', customerio: 'customerio_syntax', iterable: 'iterable_syntax' }
const LIQUID = new Set(['braze', 'customerio', 'html'])
const parse = value => { if (typeof value !== 'string') return value; try { return JSON.parse(value) } catch { return null } }
const asOpening = (line, esp) => {
  const text = String(line || '').trim()
  if (esp === 'iterable') {
    const m = /^\{\{\s*(?:#if|else\s+if)\s+([\s\S]+?)\s*\}\}$/.exec(text)
    return m ? `{{#if ${m[1]}}}` : null
  }
  const m = /^\{%-?\s*(?:if|elsif)\s+([\s\S]+?)\s*-?%\}$/.exec(text)
  return m ? `{% if ${m[1]} %}` : null
}
const CLOSING = { braze: '{% endif %}', customerio: '{% endif %}', html: '{% endif %}', iterable: '{{/if}}', sfmc: '%%[ ENDIF ]%%' }

/** The Show when for one branch of a saved condition in this ESP, or null when it can't stand alone. */
export function savedConditionCode(conditional, branchKey, esp = 'html') {
  const branches = parse(conditional?.branches)
  const branch = Array.isArray(branches) ? branches.find(b => b?.key === branchKey) : null
  if (!branch || !CLOSING[esp]) return null
  const fallback = branches.find(b => b?.isDefault) || branches[branches.length - 1]
  if (branches.length > 1 && branch === fallback) return null // "everyone else" only exists inside the full chain
  const label = `${conditional.label}: ${branch.label}`
  if (esp === 'sfmc') return { start: `%%[ IF @${branch.key} THEN ]%%`, end: CLOSING.sfmc, label }
  const text = conditional[SAVED_FIELD[esp]]
  if (typeof text === 'string' && text.trim()) {
    const lines = text.split('\n')
    const at = lines.findIndex(line => line.trim() === `${branch.label} Branch content`)
    const opening = at > 0 ? asOpening(lines[at - 1], esp) : null
    if (opening) return { start: opening, end: CLOSING[esp], label }
  }
  const generic = (parse(conditional?.default_syntax) || []).find(line => line?.branch_key === branch.key && ['if', 'elsif'].includes(line.type))
  const fromGeneric = LIQUID.has(esp) && generic ? asOpening(generic.syntax, esp) : null
  if (fromGeneric) return { start: fromGeneric, end: CLOSING[esp], label }
  return { start: esp === 'iterable' ? `{{#if ${branch.key}}}` : `{% if ${branch.key} %}`, end: CLOSING[esp], label }
}

/** Every branch of the workspace's saved conditions that can be a Show when in this ESP. */
export function savedConditionOptions(conditionals, esp = 'html') {
  return (conditionals || []).flatMap(conditional => isRuleCondition(conditional) ? conditionVersions(conditional).map(branch => {
    const value = savedVersionShowWhen(conditional, branch.key)
    return value && { id: `${conditional.id}:${branch.key}`, group: conditional.label, name: branch.label, ...value }
  }).filter(Boolean) : (parse(conditional?.branches) || []).map(branch => {
    const code = savedConditionCode(conditional, branch?.key, esp)
    return code && { id: `${conditional.id}:${branch.key}`, group: conditional.label, name: branch.label, ...code }
  }).filter(Boolean))
}

// A starting point in each ESP's own syntax. Marketo and beehiiv have no inline equivalent.
export const SHOW_WHEN_EXAMPLES = {
  braze: { start: '{% if custom_attribute.${vip} == true %}', end: '{% endif %}' },
  customerio: { start: '{% if customer.vip == true %}', end: '{% endif %}' },
  iterable: { start: '{{#if vip}}', end: '{{/if}}' },
  sfmc: { start: '%%[ IF @vip == "true" THEN ]%%', end: '%%[ ENDIF ]%%' },
  html: { start: '{% if customer.vip %}', end: '{% endif %}' },
}
