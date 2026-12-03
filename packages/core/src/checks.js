/**
 * Checks before sign-off (Phase 2 campaign editor).
 *
 *   emailChecks({ document, blocks, errors, warnings, exportHtml })
 *     → [{ level: 'error' | 'warning' | 'info', block, field, message, check }]
 *
 * `blocks` are validateEmail's blocks (values with defaults filled in). These are the
 * built-in levels; qaChecks.js applies each design system's Off / Warn / Block choice.
 * Colour contrast is checked in the browser on the rendered preview, where the real
 * colours are known. A placeholder picture left in (shared/edsPlaceholderImages.mjs: the
 * Assistant's checkerboards, the starter's grey pictures) is a warning that never blocks; its
 * label says what goes there. A labelled slot left in the copy (shared/edsDraftSlots.mjs: the
 * Assistant's "[Customer quote: paste a real review]") is starter text, under the design
 * system's 'starter' choice. An empty button or navigation link is a 'link' finding, and so is a button that's in the
 * email with no words on it (it isn't drawn, so nobody sees there's one to fill in or switch off). Dates in the
 * footer's small print that the rest of the email never mentions ('dates': a promotion's terms
 * copied from another email, "Promo valid September 4th–7th") are a warning.
 *
 * Run 3 (2026-11-07) added three, each a warning that never blocks, because the live drafts had none of them flagged:
 *   headings     an Assistant draft (document.headings) with no H1, or its H1 not at the top, or text bigger than it
 *   link_match   a button or link whose words don't fit where it goes ("SHOP BLACK FRIDAY" → men's sexy terry)
 *   best_sellers best-seller slots left empty while the brand guide lists products (knownProducts)
 * Run 4 (2026-11-07) found they never fired on its drafts: their links went home (which always fitted) and a men's-and-women's
 * button went to men's only. Now a link to the home page is checked against the brand's site (siteFacts: the guide's), a
 * label for both to a page for one doesn't fit, and one more:
 *   repeat_button two button sections in a row going to the same place
 */

import { emptyParts, partsOff } from './edsOptionalParts.mjs'
import { gmailClip, sizeMessage } from './edsEmailWeight.mjs'
import { isFormattedText } from './edsRichTextFields.mjs'
import { isPlaceholderImage, placeholderLabel } from './edsPlaceholderImages.mjs'
import { slotsIn, slotSummary } from './edsDraftSlots.mjs'
import { sectionRole } from './sectionContent.js'
import { footerDates } from './footerDates.js'
import { NEW_IN, linkFits, linkTarget, linkTargets } from './linkTargets.js'
import { componentKinds } from './componentKinds.js'
import { headingSize } from './render.js'
import { utf8ByteLength } from './edsBytes.mjs'

const STARTER_TEXT = /lorem ipsum|add your cta|your headline here|placeholder/i
const PLACEHOLDER_LINK = /^(https?:\/\/(www\.)?example\.(com|org)(\/|$)|#$|https?:\/\/$)/i
const isMergeTag = (s) => /^(\{\{|\{%|\*\||%%|\[\[)/.test(String(s || '').trim())
// Tags as spaces, as v.replace(/<[^>]+>/g, ' ') does. A match ends at a >, so none starts after the last
// one: replacing only up to it keeps the result and stops each unclosed < rescanning to the end (review v2 #7).
const tagsAsSpaces = (v) => { const end = v.lastIndexOf('>') + 1; return v.slice(0, end).replace(/<[^>]+>/g, ' ') + v.slice(end) }

/** Placeholder pictures in a value: an image's, or any inside a list, a layout's row, a nested section or a carousel.
 * labels collects what each is for, where it says. */
function placeholdersIn(value, depth = 0, budget = { nodes: 2000 }, labels = []) {
  if (!value || typeof value !== 'object' || depth > 8 || --budget.nodes < 0) return 0
  if (Array.isArray(value)) return value.reduce((n, item) => n + placeholdersIn(item, depth + 1, budget, labels), 0)
  if (isPlaceholderImage(value.src)) { const label = placeholderLabel(value.src); if (label) labels.push(label); return 1 }
  return Object.values(value).reduce((n, item) => n + placeholdersIn(item, depth + 1, budget, labels), 0)
}
// The words of a navigation item or button a link belongs to.
const ITEM_WORDS = /^(?:label|text|title|name|link_text|button_label)$/i
const hasWords = owner => !!owner && Object.entries(owner).some(([key, value]) => ITEM_WORDS.test(key) && typeof value === 'string' && value.replace(/<[^>]+>/g, '').trim())

/** Each part of a section with its value and path, list items included; parts switched off are skipped. */
export function visitFields(component, values, fn, prefix = '') { return visit(component, values, fn, prefix) }
function visit(component, values, fn, prefix = '') {
  // A part switched off in this section isn't in the email, nor is a link only it uses (its button's link).
  const off = prefix ? null : partsOff(component, values)
  for (const f of component.fields || []) {
    if (off?.has(f.key)) continue
    const v = values?.[f.key]
    const path = prefix ? `${prefix}.${f.key}` : f.key
    if (f.type === 'list' && Array.isArray(v)) {
      v.forEach((item, i) => visit({ fields: f.item_fields || [] }, item, fn, `${path}[${i}]`))
    } else fn(f, v, path, values)
  }
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
/** Whether some words mention a date: its month and first day ("Sept 4"), or the same numbers ("9/4"). */
function mentioned(date, words) {
  const text = String(words).toLowerCase()
  const numeric = /^(\d{1,2})\/(\d{1,2})/.exec(date)
  if (numeric) return new RegExp(`(?<![\\d/])0?${Number(numeric[1])}\\/0?${Number(numeric[2])}(?![\\d])`).test(text) || mentioned(`${MONTHS[Number(numeric[1]) - 1] || 'x'} ${numeric[2]}`, words)
  const month = MONTHS.findIndex((m) => date.toLowerCase().startsWith(m))
  const day = /\d{1,2}/.exec(date)?.[0]
  if (month < 0 || !day) return false
  return new RegExp(`\\b${MONTHS[month]}[a-z]*\\.?\\s+0?${Number(day)}(?:st|nd|rd|th)?\\b`).test(text) || new RegExp(`(?<![\\d/])0?${month + 1}\\/0?${Number(day)}(?![\\d])`).test(text)
}

export function emailChecks({ document, blocks = [], errors = [], warnings = [], exportHtml = null, knownProducts = 0, siteFacts = null }) {
  const out = []
  const add = (level, check, message, block = null, field = null) => out.push({ level, check, message, block, field })

  // Slots the Assistant left for facts nobody supplied, in the subject or preview text.
  for (const [key, label] of [['subject', 'Subject line'], ['preheader', 'Preview text']]) {
    const slots = slotsIn(document?.[key])
    if (slots.length) add('warning', 'starter', `${label}: fill in ${slotSummary(slots.map((found) => found.label))}`, null, key)
  }

  for (const e of errors) add('error', 'required', e.message, e.block, e.field)
  for (const w of warnings) if (w.message !== 'Unknown field ignored') add('warning', 'content', w.message, w.block, w.field)

  // Subject length and preview text are team rules (teamChecks.js), set per design system.

  // One line per module and kind of problem, naming the parts, so a header with three
  // starter links reads as one thing to fix rather than six
  const plural = (n, one, many) => (n === 1 ? one : many)
  const names = (list) => [...new Set(list)].join(', ')
  for (const b of blocks) {
    const name = b.component.name
    const starter = []
    const placeholder = []
    const empty = []
    const slots = []
    visit(b.component, b.values, (f, v, path, owner) => {
      if ((f.type === 'text' || f.type === 'rich_text') && typeof v === 'string' && STARTER_TEXT.test(tagsAsSpaces(v))) starter.push([f.label, path])
      if ((f.type === 'text' || f.type === 'rich_text') && typeof v === 'string') for (const found of slotsIn(v)) slots.push([found.label, path])
      if (f.type === 'link' && typeof v === 'string' && v && !isMergeTag(v) && PLACEHOLDER_LINK.test(v.trim())) placeholder.push([f.label, path])
      const named = `${f.key} ${f.label}`
      if (f.type === 'link' && f.required !== true && !String(v || '').trim()) {
        // A button's link, or a navigation item's: a link beside words of its own, in a plain list (a row's items, which
        // have a kind, are buttons only when they are one). A logo with no link is the starter's own header, so it isn't
        // one (the Assistant gives the logo in its new sections a link).
        if ((/button|cta/i.test(named) && (!owner?.kind || owner.kind === 'button')) || (path.includes('[') && !owner?.kind && hasWords(owner) && !/unsub|prefer|social|facebook|instagram|twitter|tiktok|youtube|linkedin|pinterest/i.test(named))) empty.push([f.label, path])
      }
      if ((f.type === 'rich_text' || isFormattedText(v)) && typeof v === 'string') {
        for (const m of v.matchAll(/href="([^"]*)"/g)) if (!isMergeTag(m[1]) && (PLACEHOLDER_LINK.test(m[1]) || !m[1].trim())) placeholder.push([`a link in ${f.label}`, path])
      }
    })
    if (starter.length) add('warning', 'starter', `${name}: starter text in ${names(starter.map((x) => x[0]))}${starter.length > 1 ? ` (${starter.length} parts)` : ''}`, b.id, starter[0][1])
    // Slots: "[Benefit 1]", "[Customer quote: paste a real review]", left for a fact nobody supplied.
    if (slots.length) add('warning', 'starter', `${name}: fill in ${slotSummary(slots.map((x) => x[0]))}`, b.id, slots[0][1])
    // Placeholder pictures still in the email: worth replacing before it goes out, never a reason to stop it.
    const off = partsOff(b.component, b.values)
    const labels = []
    const pictures = (b.component.fields || []).filter((f) => !off.has(f.key)).map((f) => [f.key, placeholdersIn(f.type === 'image' ? { src: b.values?.[f.key]?.src } : b.values?.[f.key], 0, undefined, labels)]).filter(([, n]) => n)
    const shown = pictures.reduce((n, [, count]) => n + count, 0)
    // With what goes there, when the placeholder says: "replace the placeholder image (Hero: product on model, 1200×800)".
    const said = labels.length && labels.length <= 2 ? ` (${labels.join('; ')})` : ''
    if (shown) add('warning', 'placeholder_image', `${name}: replace the ${shown === 1 ? 'placeholder image' : `${shown} placeholder images`}${said}`, b.id, pictures[0][0])
    if (placeholder.length) add('warning', 'link', `${name}: ${placeholder.length} ${plural(placeholder.length, 'link goes', 'links go')} to a placeholder address`, b.id, placeholder[0][1])
    // "Button link is empty (2 parts)", not "Button link are empty", when the parts share a name
    const emptyNames = [...new Set(empty.map((x) => x[0]))]
    if (empty.length) add('warning', 'link', `${name}: ${emptyNames.join(', ')} ${plural(emptyNames.length, 'is', 'are')} empty${empty.length > emptyNames.length ? ` (${empty.length} parts)` : ''}`, b.id, empty[0][1])
    // A button with no words isn't drawn (render.js), so the panel says there's a button and the email shows none. Opening the finding goes to its field: give it words, or switch it off under "Show in this email".
    for (const part of emptyParts(b.component, b.values)) {
      if (part.kind === 'button') add('warning', 'link', `${name}: ${part.optional ? 'Button is switched on but has no text' : 'Button has no text'}`, b.id, part.key)
    }
  }

  // The footer's dates against the rest of the email: a date only the footer has is another email's.
  const textsOf = (b) => { const out = []; visit(b.component, b.values, (f, v, path) => { if ((f.type === 'text' || f.type === 'rich_text') && typeof v === 'string') out.push([path, v.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ')]) }); return out }
  const footerOf = (b) => { try { return sectionRole(b.component, b.values || {}, {}).run } catch { return false } }
  const footers = blocks.filter(footerOf)
  if (footers.length) {
    const rest = [document?.subject, document?.preheader, ...blocks.filter((b) => !footers.includes(b)).flatMap((b) => textsOf(b).map(([, words]) => words))].join(' \n ')
    for (const b of footers) {
      const found = []
      let field = null
      for (const [path, words] of textsOf(b)) for (const date of footerDates(words)) if (!mentioned(date, rest)) { found.push(date); field ??= path }
      if (found.length) add('warning', 'dates', `${b.component.name}: footer mentions dates that don't match this email (${[...new Set(found)].slice(0, 3).join(', ')})`, b.id, field)
    }
  }

  // Phone-only changes live in the head's mobile CSS. Editors that strip head CSS lose them.
  let phoneChanges = 0
  for (const b of blocks) {
    const responsive = b.values?.responsive_style
    if (responsive?.phone || responsive?.showOn) phoneChanges++
    phoneChanges += Object.values(responsive?.fields || {}).filter(setting => setting.phone || setting.showOn).length
    const style = b.values?.layout_style
    if (style && (style.phone || style.showOn)) phoneChanges++
    for (const value of Object.values(b.values || {})) if (Array.isArray(value)) phoneChanges += value.filter((item) => item?.text_style && (item.text_style.phone || item.text_style.showOn)).length
  }
  if (phoneChanges) add('info', 'phone', `${phoneChanges} phone-only ${plural(phoneChanges, 'change uses', 'changes use')} mobile CSS in the email's head. Some ESP editors remove head CSS (Customer.io's Design Studio does), so check a test send on a phone.`)

  // A carousel or accordion needs mail apps that act on CSS. Elsewhere it stays still, and what shows is still sound. Worth seeing, not worth stopping.
  const holding = kind => blocks.find((b) => Object.values(b.values || {}).filter(Array.isArray).flat().some((item) => item?.kind === kind))
  const interactive = (kind, marked, message) => {
    const block = holding(kind)
    if (block || marked.test(exportHtml || '')) out.push({ level: 'warning', check: 'interactive', message, block: block?.id ?? null, field: null, mode: 'warn' })
  }
  interactive('carousel', /class="[^"]*\bmj-carousel\b/, 'Gmail and Outlook show this carousel’s first image, with no arrows.')
  interactive('accordion', /class="[^"]*\bmj-accordion\b/, 'Gmail and Outlook show every row of this accordion open.')

  out.push(...draftChecks({ document, blocks, knownProducts, siteFacts }))

  if (exportHtml != null) {
    const bytes = utf8ByteLength(exportHtml)
    const clip = gmailClip(bytes)
    add(clip === 'over' ? 'error' : clip === 'near' ? 'warning' : 'info', 'size', sizeMessage(bytes))
  }
  return out
}

// The words of a link's own label in a section: its button's or item's (button_url → button_label, a list item's label).
function linkLabels(component, values) {
  const out = []
  visit(component, values, (f, v, path, owner) => {
    if (f.type === 'link' && typeof v === 'string' && /^https?:\/\//.test(v.trim())) {
      const stem = f.key.replace(/_?(?:url|link|href)$/i, '')
      const own = (component.fields || []).find((x) => (x.type === 'text' || x.type === 'rich_text') && x.key !== f.key && stem && x.key.startsWith(stem) && /label|text|title|button|cta/i.test(x.key))
      const label = owner && typeof owner.label === 'string' && path.includes('[') ? owner.label : own && typeof owner?.[own.key] === 'string' ? owner[own.key] : ''
      if (label && !/image|img|picture|photo|logo/i.test(f.key)) out.push([label.replace(/<[^>]+>/g, ' ').trim(), v.trim(), path])
    }
    if ((f.type === 'rich_text') && typeof v === 'string') for (const m of v.matchAll(/<a\b[^>]*href="(https?:\/\/[^"]+)"[^>]*>([\s\S]{0,200}?)<\/a>/gi)) out.push([m[2].replace(/<[^>]+>/g, ' ').trim(), m[1], path])
  })
  return out
}

/**
 * The checks run 3 added (see the top of this file). An email made by hand has no document.headings, so it's never told
 * it has no H1; an Assistant draft always has one.
 */
export function draftChecks({ document, blocks = [], knownProducts = 0, siteFacts = null }) {
  const out = []
  let targets = null
  try { targets = siteFacts ? linkTargets(null, { facts: siteFacts }) : null } catch { targets = null }
  const plainOf = (value) => String(value || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
  // What the email is about, from its own words: a launch ("just landed", "now in") goes to its product or new arrivals.
  const h1Block = blocks.find((b) => typeof document?.headings?.[b.id] === 'string')
  const own = [document?.subject, document?.preheader, h1Block ? plainOf(h1Block.values?.[document.headings[h1Block.id]]) : ''].filter(Boolean).join(' · ')
  const intent = NEW_IN.test(own.toLowerCase().replace(/[’']/g, '')) ? { launch: own } : {}
  // A link that goes home while the site has a page its words name.
  const better = (label, url) => {
    if (!targets) return null
    let path = ''
    try { path = new URL(url).pathname } catch { return null }
    if (path && path !== '/') return null
    try { if (new URL(url).hostname.replace(/^www\./, '') !== String(targets.host || '').replace(/^www\./, '')) return null } catch { return null }
    const found = linkTarget(targets, { label, intent })
    return found.home ? null : found.url
  }
  const add = (check, message, block = null, field = null) => out.push({ level: 'warning', check, message, block, field })
  const run = (b) => { try { return sectionRole(b.component, b.values || {}, {}) } catch { return {} } }
  const slotOnly = (text) => /^\s*\[[A-Z][^\]]{0,160}\]\s*$/.test(String(text || '').replace(/<[^>]+>/g, ''))
  if (document && Object.hasOwn(document, 'headings') && document.headings && typeof document.headings === 'object') {
    const h1 = blocks.find((b) => { const key = document.headings[b.id]; const value = typeof key === 'string' ? b.values?.[key] : null; return typeof value === 'string' && value.trim() && !slotOnly(value) })
    const body = blocks.filter((b) => !run(b).header && !run(b).logoAndLinks && !run(b).run)
    if (!h1) add('headings', 'No H1: the email’s main headline isn’t a heading. Put it in a section with a headline at the top.')
    else if (body.indexOf(h1) > 1) add('headings', `${h1.component.name}: the H1 isn’t at the top of the email`, h1.id, document.headings[h1.id])
    // Text written bigger than the H1 (40px), in the sections' own styles.
    const size = headingSize().size
    for (const b of blocks) {
      const biggest = Math.max(0, ...[...String(b.component.template || '').matchAll(/<mj-text\b[^>]*\sfont-size="([\d.]+)px"/g)].map((m) => Number(m[1])))
      if (biggest > size) add('headings', `${b.component.name}: text at ${biggest}px is bigger than the H1 (${size}px)`, b.id)
    }
  }
  for (const b of blocks) {
    if (run(b).run || run(b).header) continue
    for (const [label, url, path] of linkLabels(b.component, b.values)) {
      if (!linkFits(label, url)) { let where = url; try { where = new URL(url).pathname } catch { /* as written */ } add('link_match', `${b.component.name}: “${label.slice(0, 60)}” goes to ${where}, which its words don’t name`, b.id, path); continue }
      const fits = better(label, url)
      if (fits) { let where = fits; try { where = new URL(fits).pathname } catch { /* as written */ } add('link_match', `${b.component.name}: “${label.slice(0, 60)}” goes to the home page; ${where} fits its words`, b.id, path) }
    }
  }
  // Two button sections in a row going to the same place (run 4: "Shop now" then "SHOP NOW: NEW PRINTS").
  const buttonOf = (b) => { try { return componentKinds(b.component, {}).has('button') ? linkLabels(b.component, b.values)[0] || null : null } catch { return null } }
  for (let i = 1; i < blocks.length; i++) {
    const [a, c] = [buttonOf(blocks[i - 1]), buttonOf(blocks[i])]
    if (a && c && (a[1] === c[1] || a[0].toLowerCase() === c[0].toLowerCase())) add('repeat_button', `Two buttons in a row go to the same place: “${a[0].slice(0, 40)}” and “${c[0].slice(0, 40)}”. Keep one.`, blocks[i].id)
  }
  // The footer's links too: a pill's words against where it goes.
  for (const b of blocks.filter((x) => run(x).run)) for (const [label, url, path] of linkLabels(b.component, b.values)) {
    if (!linkFits(label, url)) { let where = url; try { where = new URL(url).pathname } catch { /* as written */ } add('link_match', `${b.component.name}: “${label.slice(0, 60)}” goes to ${where}, which its words don’t name`, b.id, path) }
  }
  if (knownProducts > 0) {
    const empty = []
    for (const b of blocks) visit(b.component, b.values, (f, v) => { if ((f.type === 'text' || f.type === 'rich_text') && typeof v === 'string') for (const found of slotsIn(v)) if (/^Best seller \d/i.test(found.label) && !/description|price/i.test(found.label)) empty.push(found.label.replace(/:.*$/, '')) })
    if (empty.length) add('best_sellers', `${slotSummary([...new Set(empty)])} ${new Set(empty).size === 1 ? 'is' : 'are'} still empty: the brand guide lists ${knownProducts} products to choose from`)
  }
  return out
}
