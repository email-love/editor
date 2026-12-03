/**
 * Linear-time clean-up for untrusted text (AI answers, feed values, translations, imported HTML).
 *
 * Patterns such as /<[^>]*>/g, /\s*\n\s*\/g and lazy {{…}} spans backtrack quadratically on input
 * like '<' or '{{' repeated: a 1 MB value blocks the event loop for minutes. Each helper here gives
 * exactly the regular expression's result, named beside it, with every character visited a bounded
 * number of times.
 */

// The first index of `needle` at or after `from`. Asked with increasing `from` values (as every
// scanner here does), the text is searched once in total rather than once per question.
function forwardFinder(text, needle) {
  let searchedFrom = -1, at = -1
  return from => {
    if (searchedFrom >= 0 && from >= searchedFrom && (at === -1 || from <= at)) return at
    searchedFrom = from
    at = typeof needle === 'string' ? text.indexOf(needle, from) : (needle.lastIndex = from, needle.exec(text)?.index ?? -1)
    return at
  }
}

/**
 * text.replace(/<[^>]*>/g, replacement), or /<[^>]+>/g with { nonEmpty: true }.
 * `replacement` may be a function (start, end, text) → string, or null to leave that '<' alone
 * (a tag pattern that also names the tag, as the next '<' is then tried).
 */
export function replaceTags(text, replacement, { nonEmpty = false } = {}) {
  text = String(text ?? '')
  const close = forwardFinder(text, '>')
  let out = '', last = 0, i = text.indexOf('<')
  while (i !== -1) {
    const end = close(i + 1)
    if (end === -1) break // no '>' after this '<', so none after any later one either
    const value = nonEmpty && end === i + 1 ? null : typeof replacement === 'function' ? replacement(i, end, text) : replacement
    if (value === null) { i = text.indexOf('<', i + 1); continue }
    out += text.slice(last, i) + value
    last = end + 1
    i = text.indexOf('<', last)
  }
  return out + text.slice(last)
}

/** text.replace(/<(name|…)[\s\S]*?<\/\1>/gi, replacement): whole script/style elements. */
export function replaceElements(text, names, replacement) {
  text = String(text ?? '')
  const open = new RegExp(`<(${names.join('|')})`, 'gi')
  const closers = new Map(names.map(name => [name.toLowerCase(), forwardFinder(text, new RegExp(`<\\/${name}>`, 'gi'))]))
  let out = '', last = 0, match
  while ((match = open.exec(text))) {
    const name = match[1].toLowerCase()
    const end = closers.get(name)(match.index + match[0].length)
    if (end === -1) { open.lastIndex = match.index + 1; continue }
    out += text.slice(last, match.index) + replacement
    last = open.lastIndex = end + name.length + 3
  }
  return out + text.slice(last)
}

/** text.replace(/\s*\n\s*\/g, '\n'): a run of white space with a line break in it becomes one line break. */
export const collapseLineSpace = text => String(text ?? '').replace(/\s+/g, run => run.includes('\n') ? '\n' : run)

/** value.replace(/\s*!important\s*$/i, ''): a CSS value without its trailing !important. */
export function withoutImportant(value) {
  const trimmed = String(value ?? '').trimEnd()
  return trimmed.slice(-10).toLowerCase() === '!important' ? trimmed.slice(0, -10).trimEnd() : String(value ?? '')
}

/**
 * The spans the translation pattern protects, as [start, end) pairs, leftmost first: exactly the matches of
 *   /%%\[[\s\S]*?\]%%|%%=[\s\S]*?=%%|%%[A-Za-z_][A-Za-z0-9_ .-]*%%|%[A-Z0-9_]+%|\{\{\{[\s\S]*?\}\}\}|\{\{[^{}]*\{[^{}]*\}\}\}
 *    |\{\{[\s\S]*?\}\}|\{%[\s\S]*?%\}|\{\$[A-Za-z0-9_][\s\S]*?\}|\*\|[\s\S]*?\|\*|\[\[(?:data|var):[\s\S]*?\]\]|\[%[A-Z0-9_]+%\]|@[A-Z0-9_]+@
 *    |\{\/?(?:elseif|else|if|foreach)(?:\s[^{}]*)?\}|\{[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z0-9_]+)+\}|<!--[^]*?-->
 *    |<\/?[A-Za-z][^>"']*(?:(?:"[^"]*"|'[^']*')[^>"']*)*>/g
 * QA 27 Nov 2026: the merge tags include every form the merge tag picker writes (espMergeTags/platforms.js): ActiveCampaign's
 * %PERSTAG%, Mailjet's [[data:…]] and [[var:…]], MailerLite's {$key} and Braze's {{custom_attribute.${…}}} among them.
 * A %PERSTAG% is capitals, digits and underscores with no spaces, so "20% off" or "100% cotton" stays text.
 * QA 28 Nov 2026: and the rest of what Builder writes (shared/edsTagSyntax.mjs): Netcore's [%FIRST_NAME%] (brackets and
 * all), Dotdigital's @FIRSTNAME@ (capitals only, so "email me @ home" stays text) and Sailthru's Zephyr, its
 * {profile.vars.first_name} (a dotted name) and {if …}{elseif …}{else}{/if}{foreach …}{/foreach}.
 */
export function protectedSpans(text) {
  text = String(text ?? '')
  const n = text.length, spans = [], finders = new Map()
  const find = (needle, from) => {
    let finder = finders.get(needle)
    if (!finder) finders.set(needle, finder = forwardFinder(text, needle))
    return finder(from)
  }
  // open … the first close after it (a lazy span), or -1.
  const span = (i, open, close) => {
    if (!text.startsWith(open, i)) return -1
    const at = find(close, i + open.length)
    return at === -1 ? -1 : at + close.length
  }
  const nameStart = c => c === 95 || (c >= 65 && c <= 90) || (c >= 97 && c <= 122)
  const nameChar = c => nameStart(c) || (c >= 48 && c <= 57) || c === 32 || c === 46 || c === 45
  // %%Name%%: one name run, then %% (the run can't hold a '%', so there's nothing to backtrack into).
  const percentName = i => {
    if (!text.startsWith('%%', i) || !nameStart(text.charCodeAt(i + 2))) return -1
    let j = i + 3
    while (j < n && nameChar(text.charCodeAt(j))) j++
    return text.startsWith('%%', j) ? j + 2 : -1
  }
  const tagChar = c => c === 95 || (c >= 65 && c <= 90) || (c >= 48 && c <= 57)
  // %PERSTAG%: one run of tag characters, then % (the run can't hold a '%' either).
  const perstag = i => {
    let j = i + 1
    while (j < n && tagChar(text.charCodeAt(j))) j++
    return j > i + 1 && text.charCodeAt(j) === 37 ? j + 1 : -1
  }
  // {{…{…}}}: one brace pair inside, as Braze's {{${first_name}}} has. The lazy {{…}} ends at that pair's '}}' and
  // leaves the tag's last '}' as text. Each run between braces is walked by at most the two '{{' before it.
  const brace = c => c === 123 || c === 125
  const nested = i => {
    if (!text.startsWith('{{', i)) return -1
    let j = i + 2
    while (j < n && !brace(text.charCodeAt(j))) j++
    if (text.charCodeAt(j) !== 123) return -1
    j++
    while (j < n && !brace(text.charCodeAt(j))) j++
    return text.startsWith('}}}', j) ? j + 3 : -1
  }
  // {$key}: MailerLite's tag, to the first '}'.
  const keyChar = c => tagChar(c) || (c >= 97 && c <= 122)
  const dollar = i => {
    if (!text.startsWith('{$', i) || !keyChar(text.charCodeAt(i + 2))) return -1
    const at = find('}', i + 3)
    return at === -1 ? -1 : at + 1
  }
  // [%NAME%]: Netcore's attribute tag, its brackets with it.
  const bracketTag = i => {
    if (text.charCodeAt(i + 1) !== 37) return -1
    const end = perstag(i + 1)
    return end !== -1 && text.charCodeAt(end) === 93 ? end + 1 : -1
  }
  // @NAME@: Dotdigital's data field, one run of tag characters between two '@'.
  const atTag = i => {
    let j = i + 1
    while (j < n && tagChar(text.charCodeAt(j))) j++
    return j > i + 1 && text.charCodeAt(j) === 64 ? j + 1 : -1
  }
  // Sailthru's Zephyr: {if …}, {elseif …}, {else}, {foreach …} and their closing tags, to the first brace after the word.
  const space = ch => /\s/.test(ch)
  const ZEPHYR = ['elseif', 'else', 'if', 'foreach']
  const zephyr = i => {
    let j = i + 1
    if (text.charCodeAt(j) === 47) j++
    for (const word of ZEPHYR) {
      if (!text.startsWith(word, j)) continue
      const k = j + word.length
      if (text.charCodeAt(k) === 125) return k + 1
      if (k >= n || !space(text[k])) continue
      const close = find('}', k + 1), open = find('{', k + 1)
      if (close !== -1 && (open === -1 || close < open)) return close + 1
    }
    return -1
  }
  // {profile.vars.first_name}: a dotted name in single braces (Zephyr's variables).
  const dotted = i => {
    let j = i + 1
    if (!nameStart(text.charCodeAt(j))) return -1
    j++
    while (j < n && keyChar(text.charCodeAt(j))) j++
    let parts = 0
    while (text.charCodeAt(j) === 46) {
      let k = j + 1
      while (k < n && keyChar(text.charCodeAt(k))) k++
      if (k === j + 1) break
      parts++; j = k
    }
    return parts > 0 && text.charCodeAt(j) === 125 ? j + 1 : -1
  }
  // A tag's end from just after its name's first letter: outside quotes, the first '>'; a quote jumps to
  // its closing quote. The walk from a position is the same whichever '<' reached it, so it is memoized.
  const ends = new Int32Array(n + 1).fill(-2)
  const tagEnd = from => {
    const path = []
    let p = from, result
    for (;;) {
      if (p >= n) { result = -1; break }
      if (ends[p] !== -2) { result = ends[p]; break }
      path.push(p)
      const c = text.charCodeAt(p)
      if (c === 62) { result = p; break }
      if (c === 34 || c === 39) {
        const q = text.indexOf(text[p], p + 1)
        if (q === -1) { result = -1; break }
        p = q + 1
      } else p++
    }
    for (const visited of path) ends[visited] = result
    return result
  }
  const tag = i => {
    let j = i + 1
    if (text.charCodeAt(j) === 47) j++
    const c = text.charCodeAt(j)
    if (!((c >= 65 && c <= 90) || (c >= 97 && c <= 122))) return -1
    const end = tagEnd(j + 1)
    return end === -1 ? -1 : end + 1
  }
  let i = 0
  while (i < n) {
    const c = text.charCodeAt(i)
    let end = -1
    if (c === 37) { end = span(i, '%%[', ']%%'); if (end < 0) end = span(i, '%%=', '=%%'); if (end < 0) end = percentName(i); if (end < 0) end = perstag(i) }
    else if (c === 123) {
      end = span(i, '{{{', '}}}'); if (end < 0) end = nested(i); if (end < 0) end = span(i, '{{', '}}'); if (end < 0) end = span(i, '{%', '%}')
      if (end < 0) end = dollar(i); if (end < 0) end = zephyr(i); if (end < 0) end = dotted(i)
    }
    else if (c === 42) end = span(i, '*|', '|*')
    else if (c === 91) { end = span(i, '[[data:', ']]'); if (end < 0) end = span(i, '[[var:', ']]'); if (end < 0) end = bracketTag(i) }
    else if (c === 64) end = atTag(i)
    else if (c === 60) { end = span(i, '<!--', '-->'); if (end < 0) end = tag(i) }
    if (end > i) { spans.push([i, end]); i = end } else i++
  }
  return spans
}

/**
 * The spans escapeHtml passes through unescaped in an imported email's links and alt text (ownEmail.js), as
 * [start, end) pairs, leftmost first: exactly the matches of
 *   /\{\{[^<>]*?\}\}|\{%[^<>]*?%\}|\*\|[^<>]*?\|\*|%%[^<>%]*?%%/g
 * whose lazy spans rescan to the end from every unclosed opening ('{{' repeated took minutes at 256 KB).
 */
export function passedThroughSpans(text) {
  text = String(text ?? '')
  const n = text.length, spans = [], finders = new Map()
  const find = (needle, from) => {
    let finder = finders.get(needle)
    if (!finder) finders.set(needle, finder = forwardFinder(text, needle))
    return finder(from)
  }
  // The first '<' or '>' at or after `from`, or n.
  const angle = from => { const a = find('<', from), b = find('>', from); return Math.min(a === -1 ? n : a, b === -1 ? n : b) }
  // open … close with no '<' or '>' between them: the first close after the opening, as the lazy pattern takes.
  const span = (i, open, close) => {
    if (!text.startsWith(open, i)) return -1
    const at = find(close, i + open.length)
    return at !== -1 && angle(i + open.length) >= at ? at + close.length : -1
  }
  // %% … %% with no '%', '<' or '>' between: the next '%' after the opening must start the closing '%%'.
  const percent = i => {
    if (!text.startsWith('%%', i)) return -1
    const at = find('%', i + 2)
    return at !== -1 && text.charCodeAt(at + 1) === 37 && angle(i + 2) >= at ? at + 2 : -1
  }
  let i = 0
  while (i < n) {
    const c = text.charCodeAt(i)
    const end = c === 123 ? Math.max(span(i, '{{', '}}'), span(i, '{%', '%}')) : c === 42 ? span(i, '*|', '|*') : c === 37 ? percent(i) : -1
    if (end > i) { spans.push([i, end]); i = end } else i++
  }
  return spans
}

/** text.replace(pattern, fn) for the spans passedThroughSpans finds. */
export function replacePassedThrough(text, fn) {
  text = String(text ?? '')
  let out = '', last = 0
  for (const [start, end] of passedThroughSpans(text)) { out += text.slice(last, start) + fn(text.slice(start, end)); last = end }
  return out + text.slice(last)
}
