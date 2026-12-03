/**
 * The checks an email is held to before it leaves Builder. One function serves the editor's
 * Insights, the /check route, export, ESP pushes and test sends, so what Insights says will block
 * is exactly what export refuses.
 *
 *   runEmailChecks({ teamPolicy, tags, utmDefaults, components }, document, { validation, html, sizeHtml, basis, extraText })
 *     → { checks, teamChecks: { version, modes, results }, blocking }
 *
 * Each built-in check (link, merge tags, size, starter text, unsubscribe, outdated components,
 * tracking) takes its design system's Off / Warn / Block choice (teamChecks.js); a failure under
 * Block is an error and blocks. Validation (required parts, alt text, subject line) always blocks
 * and is already enforced by rendering. `basis: 'preview'` marks size as an estimate: export
 * measures the real HTML.
 */
import { parseDocument } from 'htmlparser2'
import { emailChecks } from './checks.js'
import { unknownTags, effectiveUtm } from './espIds.js'
import { evaluateTeamChecks, checkModes } from './teamChecks.js'
import { avoidedWordFindings } from './brandWords.js'

const UNSUBSCRIBE_SPECIAL = /\{\{@@(unsubscribe|preferences)@@\}\}/
const UNSUBSCRIBE_WORDS = /unsub|opt[\s_-]?out|preferences|manage[\s_-]?subscription/i

/** An unsubscribe or preferences link: Builder's own special link, or a link whose address or words say so. */
export function hasUnsubscribeLink(html) {
  // This is a link-presence heuristic, not proof that an ESP destination works.
  // Comments, plain tokens and dead/javascript links must not satisfy it.
  const root = parseDocument(String(html || ''), { decodeEntities: true })
  const textOf = node => {
    const text = [], pending = [node]
    while (pending.length) {
      const current = pending.pop()
      if (current.type === 'text') text.push(current.data)
      else for (let i = (current.children?.length || 0) - 1; i >= 0; i--) pending.push(current.children[i])
    }
    return text.join(' ')
  }
  const pending = [...root.children]
  while (pending.length) {
    const node = pending.pop()
    if (node.type === 'tag' && node.name === 'a') {
      const href = String(node.attribs?.href || '').trim()
      const usable = /^(https?:\/\/[^\s]+|\{\{[^\r\n]+\}\}|\{%[^\r\n]+%\}|%%[^\r\n]+%%|\*\|[^\r\n]+\|\*)$/.test(href)
      if (usable && (UNSUBSCRIBE_SPECIAL.test(href) || UNSUBSCRIBE_WORDS.test(href) || UNSUBSCRIBE_WORDS.test(textOf(node)))) return true
    }
    if (node.children) for (const child of node.children) pending.push(child)
  }
  return false
}

/** Blocks on an older version of their component than the design system now has. */
function outdatedBlocks(document, components = []) {
  const current = new Map(components.map(c => [c.key, c]))
  return (document?.blocks || []).flatMap(block => {
    const component = current.get(block.component)
    return component && Number.isInteger(block.version) && Number(component.version) > block.version ? [{ block, component }] : []
  })
}

/** A finding at its design system's level: off hides it, warn makes it advice, block makes a failure an error. */
function leveled(finding, mode) {
  if (mode === 'off') return null
  if (finding.level === 'info') return { ...finding, mode }
  if (mode === 'warn') return { ...finding, level: 'warning', mode }
  // Size near the limit stays advice under Block; only an email over it is blocked.
  if (finding.check === 'size') return { ...finding, mode }
  return { ...finding, level: 'error', mode }
}

export function runEmailChecks(context, document, { validation, html = '', sizeHtml = html, basis = 'export', extraText = '' }) {
  const modes = checkModes(context.teamPolicy)
  const found = emailChecks({ document, blocks: validation.blocks, errors: validation.errors, warnings: validation.warnings, exportHtml: sizeHtml, knownProducts: Number(context.knownProducts) || 0, siteFacts: context.siteFacts || null })
  for (const label of unknownTags(`${html}\n${document.subject || ''}\n${document.preheader || ''}\n${extraText}`, context.tags)) {
    found.push({ level: 'warning', check: 'merge_tag', message: `Merge tag "${label}" isn't set up for this workspace, so it will show as plain text`, block: null, field: null })
  }
  if (html && !hasUnsubscribeLink(html)) found.push({ level: 'warning', check: 'unsubscribe', message: 'No unsubscribe link. Add one to the footer, or use the Unsubscribe special link.', block: null, field: null })
  for (const { block, component } of outdatedBlocks(document, context.components || context.engine?.components)) {
    found.push({ level: 'warning', check: 'outdated', message: `${component.name}: version ${block.version} in this email, version ${component.version} available`, block: block.id, field: null })
  }
  // Words to avoid, from AI knowledge (loadActionContext reads them): subject, preview text and every text part.
  found.push(...avoidedWordFindings(document, validation.blocks, context.voiceWords || []))
  const utm = effectiveUtm(context.utmDefaults, document.utm)
  found.push(Object.keys(utm).length
    ? { level: 'info', check: 'tracking', message: `Links get tracking: ${Object.entries(utm).map(([key, value]) => `${key}=${value}`).join(', ')}`, block: null, field: null }
    : { level: 'warning', check: 'tracking', message: 'Links have no UTM tracking. Add it under Tracking.', block: null, field: null })

  const checks = []
  for (const finding of found) {
    // The design system's choice applies to its own checks; validation findings keep theirs.
    const configurable = Object.hasOwn(modes, finding.check)
    const out = configurable ? leveled(finding, modes[finding.check]) : finding
    if (!out) continue
    if (basis === 'preview' && out.check === 'size') {
      out.level = out.level === 'error' ? 'warning' : out.level
      out.message = `Preview estimate: ${out.message}`
      out.basis = 'preview'
    }
    checks.push(out)
  }
  const results = evaluateTeamChecks(context.teamPolicy, document)
  const blocking = [
    ...checks.filter(check => check.level === 'error' && check.mode === 'block'),
    ...results.filter(rule => !rule.passed && rule.mode === 'block').map(rule => ({ ...rule, message: `${rule.title}: ${rule.message}` })),
  ]
  return { checks, teamChecks: { version: context.teamPolicy.version, modes, results }, blocking }
}
