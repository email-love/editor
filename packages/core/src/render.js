import { prepareDynamicBranding, dynamicFieldValues } from './dynamicBranding.js'
import { resolveColour } from './edsDynamicBranding.mjs'
import { applyComponentMobile } from './componentMobile.js'
import { responsiveTemplate, applyResponsiveStyle } from './responsiveStyle.js'
/**
 * EDS renderer: design system + email document → MJML → HTML.
 *
 *   renderEmail(ds, email, { mjml2html, mode })
 *     → { ok, mjml, html, errors, warnings, mjmlErrors }
 *     logic: 'default' in an export shows each condition's default branch, as previews do; 'keep' in a preview
 *            leaves the ESP's code where it is, as exports do (templateLogic.js)
 *
 *   lintComponent(component, tokens, { mjml2html })
 *     → { ok, issues }   (run when a component is created or edited)
 *
 * mjml2html is injected; in Builder it is the same `mjml` package the ESP
 * export already uses. Exports are rewritten into Email Love MJML by
 * housemjml.js (which uses mjml's own parser).
 */

import { advancedRenderValues, applyAdvancedLayoutContent, settleAccordionTextPadding } from './layoutAdvancedContent.js'
import { applyFigmaResponsive } from './figmaResponsive.js'
import { documentGoogleFonts, googleFontHref, googleFont } from './edsFonts.mjs'
import { canonicalLayoutColumns } from './layoutPolicy.js'
import { applyButtonContrast, applyButtonWidth, applyLayoutButtonNames, applyLayoutImageLinks, applyLayoutTextStyles, applySectionButtonStyle } from './layoutTextStyle.js'
import { fitLongWords, fitPhoneWords } from './wordFit.js'
import { applyLayoutRichText } from './layoutRichText.js'
import { applyFluidColumns, applyLayoutStyle, htmlAttributesHead } from './layoutStyle.js'
import { drawsContentArea, emailContentBackground } from './edsLayoutStyle.mjs'
import { toHouseFormat } from './housemjml.js'
import { darkBrand } from './darkColors.js'
import { guardTagQuotes } from './edsLinkTags.mjs'
import { compile, render, escapeHtml, TemplateError } from './template.js'
import { replacePassedThrough } from './textScan.js'
import { validateEmail, validateBlock, isValidLink } from './validate.js'
import { enforcedMaxLength } from './edsFieldLimits.mjs'
import { timed } from './timing.js'
import { createByteLru } from './byteLru.js'
import { guardContrast } from './contrastGuard.js'
import { forceLightMode } from './forceLight.js'
import { sampleHtml } from './edsDesignSlots.mjs'
import { isPlaceholderImage, placeholderShownAlt, shownPlaceholder } from './edsPlaceholderImages.mjs'
import { withTypeScale } from './edsTypeScale.mjs'
import { optionalRender, PARTS_SCOPE } from './optionalParts.js'
import { EMPTY_PART, OPTIONAL_TYPES, PART_CLASS, PART_OFF_RULE, emptyParts, strayProperties, takesProperties, withoutProperties } from './edsOptionalParts.mjs'
import { componentLocked } from './edsComponentEditing.mjs'
import { formattedHtml, isFormattedText, richTextComponent, richTextKeys } from './edsRichTextFields.mjs'
import { resolveLogic } from './templateLogic.js'
import { askSwap, addDarkLogos, swapRowLogos, withDarkLogoHead } from './darkLogoSwap.js'
import { supportsLocalLayout } from './localLayoutSupport.js'
import { placeLogo } from './logoPlacement.js'
import { arrangeSections, withSectionPadding } from './sectionLayout.js'
import { headingLevels } from './headingLevels.js'
import { libraryStockAssets } from './libraryStockAssets.js'
import { columnGround } from './columnGround.js'
import { utf8ByteLength } from './edsBytes.mjs'
import { LTR_ATTRIBUTES, emailDirection, mirrorCss, mirrorMjml, rightToLeftBody } from './rightToLeft.js'

const px = (n) => (typeof n === 'number' ? `${n}px` : n)

const BLEEDS = /<mj-(?:wrapper|section)\b[^>]*\sfull-width="full-width"/

/**
 * The email's content area, as in Beefree: its Content background at email width behind the rows. A transparent row
 * shows it; a row with a colour of its own paints over it. Full-width rows sit outside it, between its pieces.
 * Drawn only for an email with a transparent row or a Content background of its own, so emails made before render
 * exactly as they did. Outlook gets a table with bgcolor; dark mode gives it the dark container colour (housemjml.js).
 */
function withContentArea(parts, blocks, email, tokens) {
  if (!drawsContentArea({ ...email, blocks }, b => b.values?.layout_style)) return parts.join('\n')
  const own = emailContentBackground(email)
  const t = tokenContext(tokens)
  const colour = escapeHtml(own || t.color.surface)
  const width = Number.parseInt(t.layout.width, 10) || 600
  const open = `<mj-raw><!--[if mso | IE]><table align="center" border="0" cellpadding="0" cellspacing="0" role="presentation" width="${width}" style="width:${width}px;" bgcolor="${colour}"><tr><td><![endif]--><div class="eds-content" style="background-color:${colour};margin:0px auto;max-width:${width}px;"></mj-raw>`
  const close = '<mj-raw></div><!--[if mso | IE]></td></tr></table><![endif]--></mj-raw>'
  const out = []
  let inside = false
  for (const part of parts) {
    const bleeds = BLEEDS.test(part)
    if (bleeds && inside) { out.push(close); inside = false }
    if (!bleeds && !inside) { out.push(open); inside = true }
    out.push(part)
  }
  if (inside) out.push(close)
  return out.join('\n')
}

/** Tokens plus a few derived values templates can use directly. */
export function tokenContext(tokens) {
  const font = {}
  for (const [role, f] of Object.entries(tokens.font || {})) {
    font[role] = { ...f, stack: [f.family, f.fallback].filter(Boolean).join(', ') }
  }
  // A saved brand may supply only some dark variants. Resolve the fallback here
  // so footer templates stay within the supported, logic-light lookup syntax.
  const darkIcons = Object.fromEntries(Object.entries(tokens.social_icons_on_dark || {})
    .filter(([, value]) => typeof value === 'string' && value.trim()))
  return { ...tokens, font, social_icons_on_dark: { ...tokens.social_icons, ...darkIcons } }
}

function textColorOn(tokens, role) {
  return tokens.color_on?.[role] ?? tokens.color.text
}

function linkColorOn(tokens, role) {
  if (!role || role === 'surface' || role === 'background') return tokens.color.link
  return textColorOn(tokens, role)
}

/** Resolve colour roles to hex and style links inside rich text. */
function blockScope(component, values, tokens, mode = 'preview') {
  const scope = { ...values }
  const isMergeTag = (s) => typeof s === 'string' && /^(\{\{|\{%|\*\||%%|\[\[)/.test(s.trim())
  // An image's own link goes through the same check as every other link (isValidLink): one that fails, such as
  // javascript:, is left out of what renders. Only the HTML: what's saved is kept as it is.
  const checkedLink = (img) => {
    if (!img || typeof img !== 'object' || !Object.hasOwn(img, 'href') || isValidLink(img.href)) return img
    const { href: _dropped, ...rest } = img
    return rest
  }
  // A Builder placeholder shows its size only (shared/edsPlaceholderImages.mjs): its address carries the drawing's version,
  // so a picture kept for the address before is fetched again, and alt text that says nothing takes its description.
  const shownImage = (img) => {
    if (!img || typeof img !== 'object' || !isPlaceholderImage(img.src)) return img
    // A designer's note left in its alt ("Product photo: …, 1104×1104") made into alt text; what someone wrote, as written.
    const alt = placeholderShownAlt(img)
    return { ...img, src: shownPlaceholder(img.src), ...(alt ? { alt } : {}) }
  }
  const previewImage = (img) =>
    checkedLink(shownImage(img && mode === 'preview' && isMergeTag(img.src) && img.preview_src ? { ...img, src: img.preview_src } : img))
  for (const field of component.fields) {
    if (field.type === 'image') scope[field.key] = previewImage(scope[field.key])
    if (field.type === 'list') {
      const imgKeys = (field.item_fields || []).filter((f) => f.type === 'image').map((f) => f.key)
      if (imgKeys.length) {
        scope[field.key] = scope[field.key].map((item) => {
          const copy = { ...item }
          imgKeys.forEach((k) => (copy[k] = previewImage(copy[k])))
          return copy
        })
      }
    }
  }
  for (const field of component.fields) {
    if (field.type === 'color') {
      const role = values[field.key]
      scope[field.key] = tokens.color[role] ?? role
      scope[`${field.key}_role`] = role
      scope[`${field.key}_on`] = textColorOn(tokens, role)
    }
  }
  const bgRole = values.background
  const link = linkColorOn(tokens, bgRole)
  for (const field of component.fields) {
    if (field.type === 'rich_text' && scope[field.key]) {
      scope[field.key] = scope[field.key].replace(
        /<a href="([^"]*)">/g,
        `<a href="$1" style="color:${link};text-decoration:underline;">`
      )
    }
  }
  return scope
}

// Keyed by the template text, so an edited or older version never reuses another's compiled template
const templateCache = createByteLru({
  maxEntries: 500, maxBytes: 16 * 1024 * 1024,
  sizeOf: (key, ast) => utf8ByteLength(key) + utf8ByteLength(JSON.stringify(ast)),
})
function compiled(component) {
  const key = String(component.template)
  const cached = templateCache.get(key)
  if (cached) return cached
  const ast = compile(key)
  templateCache.set(key, ast)
  return ast
}

export function renderBlock(component, values, tokens, opts = {}) {
  // Only newly published stock footer versions opt in; earlier versions retain their saved artwork.
  ;({ values, tokens } = libraryStockAssets(component, values, tokens, { assetBase: opts.assetBase }))
  const ctx = tokenContext(tokens)
  const mode = opts.mode || 'preview'
  // Optional parts switched off in this section: their elements are left out (optionalParts.js).
  component = responsiveTemplate(component, values, opts)
  // The editor's canvas keeps a switched-off part's element, hidden, so a switch can show it at once (optionalParts.js).
  const optional = optionalRender(component, values, { keep: !!opts.keepParts })
  if (optional) values = optional.values
  const scope = blockScope(component, advancedRenderValues(component, values), tokens, mode)
  if (optional) scope[PARTS_SCOPE] = optional.flags
  const scopes = [{ tokens: ctx, render: { mode } }, scope]
  let body = render(compiled(optional ? { template: optional.template } : component), scopes, opts).trim()
  // A right-to-left design system: the template's own left and right, read from the right; what's set in the editor from
  // here on stays where it was put. mirror.block: an email that reads the other way from its design system (a
  // translation, its own Text direction) has the whole block mirrored, its phone rules too (rightToLeft.js).
  if (opts.mirror?.template) body = mirrorMjml(body)
  const rulesFrom = opts.mirror?.block ? opts.phoneRules?.length ?? 0 : null
  // The section's own padding, on its outer row, before its phone classes become phone CSS (sectionLayout.js).
  if (opts.padding) body = withSectionPadding(body, opts.padding)
  // A saved accordion answer with the old built-in padding gets a gap above it; padding set on purpose stays.
  body = settleAccordionTextPadding(body)
  const layoutColumns = canonicalLayoutColumns(component)
  // Phone-only CSS for this block, gathered into the email's one mobile media query.
  const phone = opts.phoneRules ? { id: opts.id || component.key, rules: opts.phoneRules } : null
  // A row that asks for it keeps its words whole on a phone (wordFit.js fitPhoneWords), before its phone classes are read.
  body = fitPhoneWords(body, ctx)
  body = applyComponentMobile(applyFigmaResponsive(body, phone), phone)
  body = applySectionButtonStyle(body, values.button_style, tokens)
  const background = component.fields.find((field) => field.key === 'background' && field.type === 'color')
  if (background) body = applyButtonContrast(body, (opts.fallbackTokens || tokens).color[values.background] ?? values.background, tokens, opts.fallbackTokens)
  body = applyLayoutTextStyles(body, layoutColumns, values, phone, tokens)
  body = applyLayoutImageLinks(body, layoutColumns, values)
  body = applyLayoutButtonNames(body, layoutColumns, values, opts.htmlAttributes)
  body = applyLayoutRichText(body, layoutColumns, values, tokens)
  body = applyAdvancedLayoutContent(body, component, values, tokens, mode, { sampleProductFeeds: opts.sampleProductFeeds, assetBase: opts.assetBase })
  body = guardTagQuotes(applyLayoutStyle(body, values.layout_style, component, tokens.layout?.width ?? Number.NaN, phone))
  body = applyFluidColumns(body, values.layout_style, component, tokens.layout?.width, opts.id, opts.htmlAttributes)
  body = applyResponsiveStyle(body, values.responsive_style, component, phone)
  // A colored column beside a picture reaches the picture's height: its row takes its color (columnGround.js).
  body = columnGround(body, { width: tokens.layout?.width ?? 600 })
  body = applyButtonWidth(body, tokens)
  if (rulesFrom !== null) {
    body = mirrorMjml(body)
    if (opts.phoneRules) opts.phoneRules.splice(rulesFrom, Infinity, ...opts.phoneRules.slice(rulesFrom).map(mirrorCss))
  }
  // Exported block identities let ESP adapters retain editable regions when
  // blocks move. Do not derive their identity from copy or document position.
  if (opts.annotate || (mode === 'export' && opts.stableExportIds)) body = markBlock(body, opts.id)
  return `<!-- block:${opts.id || component.key} ${component.key}@${component.version} -->\n${body}`
}

// ── Text fields that take formatting (shared/edsRichTextFields.mjs) ──────────
// richTextComponent prints them raw, so each value becomes the HTML the escaped template would have
// printed: plain text through the same escaping, formatted text as it was sanitised. A merge tag in
// formatted text stays as typed, as it does in plain text.
const richTextHtml = (value) => isFormattedText(value)
  ? replacePassedThrough(formattedHtml(value), (tag) => tag.replace(/&amp;/g, '&'))
  : escapeHtml(value)

export function richTextValues(component, values) {
  const keys = richTextKeys(component)
  if (!keys.size) return values
  const convert = (fields, source) => {
    const out = { ...source }
    for (const field of fields || []) {
      if (field.type === 'text' && keys.has(field.key) && Object.hasOwn(out, field.key)) out[field.key] = richTextHtml(out[field.key])
      else if (field.type === 'list' && Array.isArray(out[field.key])) out[field.key] = out[field.key].map((item) => (item && typeof item === 'object' ? convert(field.item_fields, item) : item))
    }
    return out
  }
  return convert(component.fields, values)
}

// ── Editing on the email (preview only) ──────────────────────────────────────
// Each text part is wrapped in invisible characters as it renders: START, its index
// in base 4, SEP, the value, END. The editor turns those into editable spans and
// strips any that landed in attributes. Works with any component template.
export const MARK = { start: '\u2063', sep: '\u2064', end: '\u2062', digits: ['\u200b', '\u200c', '\u200d', '\u2060'] }
const encodeIndex = (n) => n.toString(4).split('').map((d) => MARK.digits[Number(d)]).join('')
const wrap = (value, index) => `${MARK.start}${encodeIndex(index)}${MARK.sep}${value}${MARK.end}`

/**
 * Mark text and rich-text values; returns marked values and appends to fieldMap. empties: the keys of parts that are in
 * the email with nothing in them (emptyParts), marked all the same, with no words, so the editor has somewhere to type.
 */
function markValues(component, values, blockId, fieldMap, empties = null) {
  const out = { ...values }
  const mark = (field, value, path) => {
    if (empties?.has(path)) {
      fieldMap.push({ block: blockId, path, type: field.type, locked: false, max: enforcedMaxLength(field), label: field.label, empty: true })
      return wrap('', fieldMap.length - 1)
    }
    if (typeof value !== 'string' || !value) return value
    // Only a limit a person set is outlined in red (shared/edsFieldLimits.mjs).
    fieldMap.push({ block: blockId, path, type: field.type, locked: !!field.locked, max: enforcedMaxLength(field), label: field.label })
    return wrap(value, fieldMap.length - 1)
  }
  // Images can't carry invisible characters, so their src gets a #eds-img-<n> fragment
  // (ignored when the image loads); the editor strips it and makes the image clickable.
  const markImage = (field, value, path) => {
    if (!value || typeof value !== 'object' || !value.src) return value
    fieldMap.push({ block: blockId, path, type: 'image', locked: !!field.locked, max: null, label: field.label })
    const tag = `#eds-img-${fieldMap.length - 1}`
    return { ...value, src: value.src + tag, ...(value.preview_src ? { preview_src: value.preview_src + tag } : {}) }
  }
  const layoutColumns = canonicalLayoutColumns(component) || []
  for (const f of component.fields) {
    if (f.type === 'text' || f.type === 'rich_text') out[f.key] = mark(f, out[f.key], f.key)
    if (f.type === 'image') out[f.key] = markImage(f, out[f.key], f.key)
    if (f.type === 'list' && Array.isArray(out[f.key])) {
      out[f.key] = out[f.key].map((item, i) => {
        const copy = { ...item }
        for (const sf of f.item_fields || []) {
          // Canonical row text is stored and rendered as sanitized inline HTML.
          const type = sf.key === 'text' && item?.kind === 'text' && layoutColumns.includes(f) ? 'rich_text' : sf.type
          if (sf.type === 'text' || sf.type === 'rich_text') copy[sf.key] = mark({ ...sf, type, locked: f.locked }, copy[sf.key], `${f.key}[${i}].${sf.key}`)
          if (sf.type === 'image') copy[sf.key] = markImage({ ...sf, locked: f.locked }, copy[sf.key], `${f.key}[${i}].${sf.key}`)
        }
        if (item.kind === 'nested' && item.content?.columns) {
          copy.content = { ...item.content, columns: item.content.columns.map((column, columnIndex) => ({ ...column, items: column.items.map((child, itemIndex) => {
            const nestedCopy = { ...child }
            const base = `${f.key}[${i}].content.columns[${columnIndex}].items[${itemIndex}]`
            for (const sf of f.item_fields || []) {
              if (sf.key === 'text' && child.kind === 'text') nestedCopy.text = mark({ ...sf, type: 'rich_text', locked: f.locked || sf.locked }, child.text, `${base}.text`)
              if (sf.key === 'label' && child.kind === 'button') nestedCopy.label = mark({ ...sf, locked: f.locked || sf.locked }, child.label, `${base}.label`)
              if (sf.type === 'image' && child.kind === 'image') nestedCopy.image = markImage({ ...sf, locked: f.locked || sf.locked }, child.image, `${base}.image`)
            }
            return nestedCopy
          }) })) }
        }
        return copy
      })
    }
  }
  return out
}

// ── Parts left empty (the editor's canvas only) ──────────────────────────────
// A button or text that's switched on with nothing in it is drawn nowhere, so there was nothing to click to fill it in. For the editor, its element stays,
// classed eds-empty-part around a mark with no words, and hidden by a rule in the head: the editor's canvas shows it as a
// quiet placeholder to type into (previewEditing.js), and everything else that shows this HTML (the Mobile frame, a
// read-only view) draws the email as it will be sent; what reads it takes them out first (withoutEmptyParts). An export, a
// test send and a thumbnail never ask for it.
const EMPTY_MARK = `${MARK.start}[${MARK.digits.join('')}]+${MARK.sep}${MARK.end}`
const EMPTY_HEAD = `<mj-style>.${EMPTY_PART}{display:none !important;}</mj-style>`
function markEmptyParts(mjml) {
  if (!new RegExp(EMPTY_MARK).test(mjml)) return mjml
  const classed = (attrs, cls) => /\scss-class="/.test(attrs) ? attrs.replace(/(\scss-class=")([^"]*)"/, `$1$2 ${cls}"`) : `${attrs} css-class="${cls}"`
  // A button whose words are the empty mark: the button itself is the placeholder.
  mjml = mjml.replace(new RegExp(`<mj-button\\b([^>]*)>(\\s*${EMPTY_MARK}\\s*)</mj-button>`, 'g'), (_all, attrs, inner) => `<mj-button${classed(attrs, `${EMPTY_PART} eds-empty-button`)}>${inner}</mj-button>`)
  // Empty words in a text element: a span of their own (never inside a tag's attributes).
  const piece = new RegExp(`<[^>]*>|${EMPTY_MARK}`, 'g')
  return mjml.replace(/(<mj-text\b[^>]*>)([\s\S]*?)(<\/mj-text>)/g, (_all, open, inner, close) =>
    `${open}${inner.replace(piece, found => found.startsWith('<') ? found : `<span class="${EMPTY_PART}">${found}</span>`)}${close}`)
}
/** Tag a block's outer element so a click in the preview selects it. */
function markBlock(mjml, id) {
  const cls = `eds-block eds-block-${String(id).replace(/[^\w-]/g, '')}`
  return mjml.replace(/^<(mj-wrapper|mj-section)\b([^>]*)>/, (m, tag, attrs) =>
    /css-class="/.test(attrs) ? `<${tag}${attrs.replace(/css-class="([^"]*)"/, `css-class="$1 ${cls}"`)}>` : `<${tag}${attrs} css-class="${cls}">`
  )
}

// QA L3-BUG-02, 25 Nov 2026: MJML keeps one mj-font per name, so a heading and body in one family with links of their own
// (Email Love's starter: Inter at 400;700;800 and at 300;400;700) kept only one, and the body's 300 never loaded.
const GOOGLE_LINK = /^https:\/\/fonts\.googleapis\.com\/css2\?family=([^:&]+):wght@(\d+(?:;\d+)*)&display=swap$/
/** The design system's fonts with one link per family: every weight its links ask for, when they're Google links. */
export function oneLinkPerFamily(fonts) {
  const byFamily = new Map()
  for (const font of fonts) {
    const seen = byFamily.get(font.family)
    const [a, b] = [GOOGLE_LINK.exec(seen?.webfont_url || ''), GOOGLE_LINK.exec(font.webfont_url)]
    if (seen && a && b && a[1] === b[1]) {
      const weights = [...new Set([...a[2].split(';'), ...b[2].split(';')].map(Number))].sort((x, y) => x - y)
      byFamily.set(font.family, { ...seen, webfont_url: `https://fonts.googleapis.com/css2?family=${a[1]}:wght@${weights.join(';')}&display=swap` })
    } else byFamily.set(font.family, seen && seen.webfont_url === font.webfont_url ? seen : font)
  }
  return [...byFamily.values()]
}

// QA L3-BUG-02, 25 Nov 2026: a mail app draws <b> one step bolder than its words, which from a light weight (the starter's
// 300 body) is only 400 and looks the same. Bold in text lighter than regular is written at 700; the saved text stays <b>.
const lightWeight = weight => weight === 'lighter' || Number(weight) < 400
export function boldInLightText(mjml) {
  if (!/<(?:b|strong)>/.test(mjml)) return mjml
  const classes = new Map([...mjml.matchAll(/<mj-class\b[^>]*>/g)].map(([tag]) => [/\bname="([^"]*)"/.exec(tag)?.[1], /\bfont-weight="([^"]*)"/.exec(tag)?.[1]]))
  return mjml.replace(/(<mj-text\b([^>]*)>)([\s\S]*?)(<\/mj-text>)/g, (all, open, attrs, inner, close) => {
    const weight = /\bfont-weight="([^"]*)"/.exec(attrs)?.[1] ?? (/\bmj-class="([^"]*)"/.exec(attrs)?.[1] || '').split(/\s+/).map(name => classes.get(name)).filter(Boolean).pop()
    return weight && lightWeight(weight) ? `${open}${inner.replace(/<(b|strong)>/g, '<$1 style="font-weight:700;">')}${close}` : all
  })
}

/** The <mjml> shell: head built entirely from tokens. */
/** Google fonts a component's own markup names first in a font-family (a Figma rebuild keeps the file's fonts, such as a
 * signature's script face), so they load like the design system's: without them the inbox shows the fallback. */
export function componentGoogleFonts(mjml) {
  const found = new Set()
  for (const m of String(mjml || '').matchAll(/font-family\s*(?:=\s*"|:\s*)([^",;]+)/gi)) {
    const family = m[1].trim().replace(/^['"]|['"]$/g, '').replace(/&#39;|&quot;/g, '')
    if (family && googleFont(family)) found.add(family)
  }
  return [...found]
}

export function shell(tokens, email, bodyMjml, phoneRules = []) {
  const t = tokenContext(tokens)
  const c = t.color
  const type = t.type
  // One mj-class per type style. Styles named h* use the heading font unless they say otherwise.
  const textClass = (name) => {
    const s = type[name]
    const fontRole = s.font || (/^h\d/.test(name) ? 'heading' : 'body')
    return `<mj-class name="${name}" font-family="${escapeHtml(t.font[fontRole].stack)}" font-size="${px(s.size)}" line-height="${px(s.line_height)}" font-weight="${s.weight ?? t.font[fontRole].weight}"${s.letter_spacing != null ? ` letter-spacing="${px(s.letter_spacing)}"` : ''}${s.transform ? ` text-transform="${s.transform}"` : ''} padding="0 0 ${px(s.space_after ?? 12)} 0" />`
  }
  const brandFonts = oneLinkPerFamily(Object.values(t.font).filter((f) => f.webfont_url))
  // Google fonts picked on text in this email; their web-safe fallback is already in each font-family.
  const pickedFonts = [...new Set([...documentGoogleFonts(email), ...componentGoogleFonts(bodyMjml)])].filter((family) => !brandFonts.some((f) => f.family === family))
    .map((family) => ({ family, webfont_url: googleFontHref(family) }))
  const fonts = [...brandFonts, ...pickedFonts]
    .map((f) => `<mj-font name="${escapeHtml(f.family)}" href="${escapeHtml(f.webfont_url)}" />`)
    .join('\n    ')
  const b = t.button
  const mobileVisibility = /eds-mobile-show-(?:phone|desktop)\b/.test(bodyMjml)
  return `<mjml lang="${escapeHtml(email.lang || 'en')}"${email.dir ? ` dir="${escapeHtml(email.dir)}"` : ''}>
  <mj-head>
    <mj-title>${escapeHtml(email.subject || '')}</mj-title>
    ${email.preheader ? `<mj-preview>${escapeHtml(email.preheader)}</mj-preview>` : ''}
    ${fonts}
    <mj-attributes>
      <mj-all font-family="${escapeHtml(t.font.body.stack)}" />
      <mj-wrapper padding="0" />
      <mj-section padding="0" />
      <mj-column padding="0" />
      <mj-text padding="0 0 12px 0" color="${c.text}" font-size="${px(type.body.size)}" line-height="${px(type.body.line_height)}" />
      <mj-image padding="0" />
      <mj-button background-color="${c.button_bg}" color="${c.button_text}" border-radius="${px(b.radius)}" font-family="${escapeHtml(t.font[b.font || 'body'].stack)}" font-size="${px(b.font_size)}" font-weight="${b.weight}" text-transform="${b.transform || 'none'}" inner-padding="${px(b.padding_y)} ${px(b.padding_x)}" padding="8px 0 0 0" />
      ${Object.keys(type).map(textClass).join('\n      ')}
    </mj-attributes>
    ${mobileVisibility ? '<mj-style inline="inline">.dhi { display:none; mso-hide:all; }</mj-style>' : ''}
    <mj-style>
      a { color: ${c.link}; }
      sup { line-height: 0; }
      @media only screen and (max-width: 480px) {
        .eds-nested-stack { display: block !important; width: 100% !important; }
        .eds-gutter > table > tbody > tr > td { padding-left: ${px(t.layout.gutter_mobile ?? 20)} !important; padding-right: ${px(t.layout.gutter_mobile ?? 20)} !important; }
        ${mobileVisibility ? '.dh{display:block !important;}.mh{display:none !important;mso-hide:all !important;}.mh table,.mh td,.mh div,.mh a{mso-hide:all !important;}' : ''}
        ${phoneRules.join('')}
      }
    </mj-style>
  </mj-head>
  <mj-body width="${px(t.layout.width)}" background-color="${c.background}">
${bodyMjml}
  </mj-body>
</mjml>`
}

// A section that leaves as a picture of itself (editing.asImage; componentPictures.js makes and hosts the picture): the
// Image block's own markup (eds2-seed ueds_basic_image), so its address, alt text and link are written as every image's
// are. The email's width, no padding, full width on a phone.
const SECTION_PICTURE = { key: 'section_picture', name: 'Section picture', version: 1,
  fields: [{ key: 'image', type: 'image' }, { key: 'image_link', type: 'link' }, { key: 'width', type: 'number' }],
  template: `<mj-wrapper padding="0">
  <mj-section padding="0">
    <mj-column>
      <mj-image src="{{image.src}}" alt="{{image.alt}}" width="{{width}}px" align="center" padding="0" fluid-on-mobile="true" {{#if image_link}}href="{{image_link}}"{{/if}} />
    </mj-column>
  </mj-section>
</mj-wrapper>` }

/**
 * format: 'house' (Email Love MJML, same as the Figma plugin writes) is the default for previews
 *         and exports alike, so what the editor shows is what ships. 'legacy' (the token shell
 *         with mj-attributes) is kept for comparisons in tests.
 */
export async function renderEmail(ds, email, options = {}) {
  return timed('render', () => renderEmailWithOptions(ds, email, options))
}

async function renderEmailWithOptions(ds, email, { mjml2html, mode = 'preview', format = 'house', annotate = false, placeholders = false, onValidated, conditions = false, sectionId, dynamicBranding, measure = false, logic, pictures, headingFrom, stableExportIds = false, classSeed, sampleProductFeeds = false, lenient = false, assetBase } = {}) {
  // Every design system renders with the full type scale (H1–H4, paragraph, small print).
  ds = { ...ds, tokens: { ...ds.tokens, type: withTypeScale(ds.tokens?.type) } }
  const validation = validateEmail(ds, email)
  const { blocks, errors, warnings } = validation
  onValidated?.(validation)
  let branding
  try { if (mode === 'export' && dynamicBranding) branding = prepareDynamicBranding(ds.tokens, email, dynamicBranding, blocks.map(b => b.component)) }
  catch (error) {
    if (error.code !== 'DYNAMIC_BRANDING_INVALID') throw error
    return { ok: false, html: null, mjml: null, errors: [...errors, { code: error.code, message: error.message }], warnings, mjmlErrors: [] }
  }
  const renderTokens = branding?.tokens || ds.tokens
  // Which way the email reads, and which way its design system does (rightToLeft.js): templates follow the email; what
  // was set in the editor is as the design system has it, and mirrored in an email that reads the other way.
  const direction = emailDirection(email, ds.tokens)
  const from = ds.tokens?.direction === 'rtl' ? 'rtl' : 'ltr'
  const mirror = from === 'rtl' || direction !== from ? { template: from === 'rtl', block: direction !== from } : null
  const fieldMap = []
  const marking = annotate && mode === 'preview'
  // placeholders: the editor's canvas asks for parts left empty to stay where they can be filled in (markEmptyParts).
  let emptyShown = false
  const phoneRules = []
  // Attributes for elements by selector, written into the head as MJML's mj-html-attributes (a fluid row's columns).
  const htmlAttributes = []
  // A saved condition's code comes worked out for this platform (shared/edsConditions.mjs); a section it can't go with stays out.
  let leaving = conditions && mode === 'export' ? blocks.filter(b => !b.showWhen?.saved || (conditions.code?.[b.id] && !conditions.code[b.id].omit)) : blocks
  // Section images keep the full document's validation and token shell. Filtering the
  // input document would lose required-component checks and change its rendering context.
  if (sectionId !== undefined) {
    leaving = leaving.filter(b => b.id === sectionId)
    if (leaving.length !== 1) errors.push({ block: sectionId, field: null, message: 'Choose a section in this email to export' })
  }
  const raw = code => code ? `<mj-raw>${code}</mj-raw>\n` : ''
  // Real headings (document.headings, set by the Assistant's drafts and stored with the email): the first listed section's
  // headline is the H1, later ones H2, in the email's order. Marked here, written as tags once the MJML is made
  // (semanticHeadings), the same in the editor's marked-up preview as in the export: run 4's canvas showed an 18px headline
  // while the export sent a 40px H1. In the preview the heading goes round the editable part, so editing stays the words.
  const headingOf = headingLevels(leaving, email, headingFrom)
  const parts = leaving.map((b) => {
    // A header's logo, marked for the design system's dark mode logo where it has one (darkLogoSwap.js).
    // The header's logo: placed and linked as Brand styles says (logoPlacement.js).
    const component = askSwap(placeLogo(richTextComponent(b.component), b.values, ds.tokens, phoneRules), b.values, ds.tokens)
    let values = richTextValues(b.component, branding?.manifest.length ? dynamicFieldValues(b.component, b.values, email.blocks.find(block => block.id === b.id)?.fields, renderTokens, ds.tokens) : b.values)
    const heading = headingOf.get(b.id)
    // Parts someone can fill in: not a locked component's, nor a part its template locks.
    const empties = marking && placeholders && !componentLocked(b.component)
      ? new Set(emptyParts(component, b.values).map(part => part.key).filter(key => !component.fields.find(field => field.key === key)?.locked)) : null
    let shown = marking ? markValues(component, values, b.id, fieldMap, empties?.size ? empties : null) : values
    if (heading) shown = { ...shown, [heading.key]: `${HEADING.start}${heading.level}${shown[heading.key]}${HEADING.end}` }
    // A section whose component is set to Turn into an image leaves as the picture made of it (pictures, by section).
    const picture = pictures && Object.hasOwn(pictures, b.id) ? pictures[b.id] : null
    let mjml = picture ? renderBlock(SECTION_PICTURE, { image: { src: picture.src, alt: picture.alt || '' }, image_link: picture.link || '', width: picture.width }, renderTokens, { id: b.id, mode, annotate: marking, stableExportIds })
      : renderBlock(component, shown, renderTokens, { id: b.id, mode, annotate: marking, stableExportIds, sampleProductFeeds, assetBase, phoneRules, htmlAttributes, fallbackTokens: ds.tokens, keepParts: marking && placeholders, padding: b.padding || null, ...(mirror ? { mirror } : {}) })
    // A button left without words (a section's second one, say) isn't drawn as an empty pill. In the editor its field's
    // marker is its words, so it's still there to fill in.
    mjml = mjml.replace(/<mj-button\b[^>]*>\s*<\/mj-button>/gi, '')
    // A row's picture of the design system's logo gets its dark mode logo, as a header's does (darkLogoSwap.js).
    if (!picture && mjml.includes('<mj-image') && supportsLocalLayout(b.component)) mjml = swapRowLogos(mjml, ds.tokens)
    // In the editor's canvas a part that's on and empty keeps its place, as a placeholder to fill in.
    if (empties?.size) { const marked = markEmptyParts(mjml); if (marked !== mjml) { mjml = marked; emptyShown = true } }
    // ESP logic inside a component (templateLogic.js): an export keeps it exactly as written, for the ESP to pick the branch.
    // A preview, and anything else that's looked at rather than sent on (logic: 'default', a test send), shows the version
    // for everyone else and none of the code.
    if (logic === 'default' || (mode === 'preview' && logic !== 'keep')) mjml = resolveLogic(mjml)
    // A component made from a brand's website keeps its words readable on whatever's behind them, however its colours and
    // the design system's came together (a cream footer's cream words): at least 4.5:1, never the same (contrastGuard.js).
    if (component.source?.type === 'site') mjml = guardContrast(mjml, ds.tokens?.color?.background)
    // Show when: the ESP's own code around the section, as raw text between modules.
    if (!(conditions && mode === 'export' && b.showWhen)) return mjml
    if (!b.showWhen.saved) return `<mj-raw>${b.showWhen.start}</mj-raw>\n${mjml}\n<mj-raw>${b.showWhen.end}</mj-raw>`
    const { before, after } = conditions.code[b.id]
    return `${raw(before)}${mjml}${after ? `\n<mj-raw>${after}</mj-raw>` : ''}`
  })
  const shownEmail = sectionId === undefined ? email : { ...email, preheader: '' }
  // A right-to-left email says so in its <html>, whatever made it one (its language, its design system).
  const renderedEmail = direction === 'rtl' && shownEmail.dir !== 'rtl' ? { ...shownEmail, dir: 'rtl' } : shownEmail
  // The H1's size: the design system's largest heading, 36–40px, and 28–32px on a phone (the live rerun's H1 was the
  // component's 18px headline).
  const h1 = headingOf.size ? headingSize(renderTokens.type) : null
  // The H2 rule only when an H2 is as big as the phone's H1 (it's written into the email's head otherwise for nothing).
  const bigH2 = h1 && [...headingOf.values()].some(heading => heading.level === 2 && (parseFloat(fontSizeFor(leaving.find(b => headingOf.get(b.id) === heading), heading.key)) || 0) >= h1.mobile)
  if (h1) phoneRules.push(`.eds-h1{font-size:${h1.mobile}px !important;line-height:${h1.mobileLine}px !important;}${bigH2 ? `.eds-h2{font-size:min(1em,${h1.mobileH2}px) !important;line-height:1.2 !important;}` : ''}`)
  // Space between sections and rounded corners, as the design system and each section say (sectionLayout.js). A gap takes
  // a color its neighbors show, and what shows behind a section with none is the content area when the email draws one.
  const area = drawsContentArea({ ...renderedEmail, blocks: leaving }, b => b.values?.layout_style) ? (emailContentBackground(renderedEmail) || tokenContext(renderTokens).color.surface) : null
  const arranged = arrangeSections(parts, leaving, ds.tokens, phoneRules, { canvas: area })
  const body = withContentArea(arranged, leaving, renderedEmail, renderTokens)
  let mjml = shell(renderTokens, renderedEmail, direction === 'rtl' ? rightToLeftBody(body) : body, phoneRules)
  if (format === 'house') mjml = houseEmail(renderTokens, renderedEmail, mjml, phoneRules, classSeed)
  // The dark logo's address in the head, for whatever compiles this MJML later (the export too: darkLogoSwap.js).
  if (format === 'house') mjml = withDarkLogoHead(mjml, ds.tokens)
  // A right-to-left email's fluid columns run right to left too, and its English lines left to right (rightToLeft.js).
  if (direction === 'rtl') {
    for (const entry of htmlAttributes) if (entry.name === 'style') entry.value = entry.value.replace(/(^|;)direction:ltr;/, '$1direction:rtl;')
    if (mjml.includes('eds-ltr')) htmlAttributes.push(...LTR_ATTRIBUTES)
  }
  if (htmlAttributes.length) mjml = mjml.replace('</mj-head>', `${htmlAttributesHead(htmlAttributes)}</mj-head>`)
  if (emptyShown) mjml = mjml.replace('</mj-head>', `${EMPTY_HEAD}</mj-head>`)
  // The canvas's parts that can be switched (optionalParts.js keep): the rule that hides one switched off.
  if (marking && placeholders && mjml.includes(PART_CLASS)) mjml = mjml.replace('</mj-head>', `<mj-style>${PART_OFF_RULE}</mj-style></mj-head>`)
  // A button with no link: MJML writes <p href> for an empty href (the house format gives every button one), so an
  // empty one goes and the button is a plain <p>.
  mjml = mjml.replace(/(<mj-button\b[^>]*?)\s+href="\s*"/g, '$1')
  if (headingOf.size) mjml = semanticHeadings(mjml, { h1 })
  // A big word wider than its column is set smaller, never cut mid-word (wordFit.js). After the headings, so an H2 keeps the
  // phone size its section was written at.
  mjml = fitLongWords(mjml, renderTokens.layout?.width)
  mjml = boldInLightText(mjml)
  // An email someone chose to pin to light (Force light mode): no dark styles in any preview or export of it (forceLight.js).
  // A component made to keep its colours (source.keepColors) no longer pins its email: dark mode is worked out colour by
  // colour (darkByColour.js), so its saturated bands, pills and cards stay and nothing over a picture changes.
  if (email.forceLight === true) mjml = forceLightMode(mjml)
  const result = { ok: errors.length === 0, mjml, format, errors, warnings, html: null, mjmlErrors: [], ...(branding ? { brandBindings: branding.manifest, brandFallbacks: branding.fallbacks } : {}), ...(marking ? { fieldMap } : {}) }
  // Never export an invalid email. measure: the size check still weighs one that can't leave yet (an image not chosen), as
  // the export would build it, so its size isn't the editor's unminified preview (one empty image read 111 KB, 64 sent).
  // lenient: a test send builds it anyway, with the problems still listed (alt text or a long
  // paragraph shouldn't stop a test). Exports keep refusing.
  if (mode === 'export' && errors.length && !measure && !lenient) return result
  if (mjml2html) {
    const out = await timed('mjml', () => mjml2html(mjml, { validationLevel: 'soft' }))
    // A preview shows a sample where a designed email has a slot; the MJML keeps the slot, and an export compiles it.
    // Each swapped logo's hidden dark mode logo beside it (darkLogoSwap.js).
    const html = addDarkLogos(out.html, ds.tokens)
    result.html = mode === 'preview' ? sampleHtml(html) : html
    result.mjmlErrors = out.errors.map((e) => e.formattedMessage || e.message)
    if (mode === 'export' && result.mjmlErrors.length) result.ok = false
  }
  return result
}

// A headline's start (with its level after it) and end, in characters no copy uses.
export const HEADING = { start: '\uE030', end: '\uE031' }
const attr = (tag, name) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1]
// The font size a field's words are written at in its component ("{{headline}}" in an mj-text with font-size="32px").
function fontSizeFor(block, key) {
  const template = String(block?.component?.template || '')
  const at = template.search(new RegExp(`\\{\\{\\{?\\s*${String(key).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\}?\\}\\}`))
  const open = at < 0 ? -1 : template.lastIndexOf('<mj-text', at)
  return open < 0 ? null : /\sfont-size="([\d.]+)px"/.exec(template.slice(open, template.indexOf('>', open) + 1))?.[1] || null
}

/** The H1's size from a design system's type scale: { size, line, weight, mobile, mobileLine } in px. */
export function headingSize(type = {}) {
  const largest = type?.h1 && Number(type.h1.size) > 0 ? type.h1 : { size: 40, line_height: 46, weight: 700 }
  // 40px on a desktop and 31px on a phone, the design system's weight and line spacing (held between 1.1 and 1.3 so two
  // lines don't touch): an H1 came out at 36px from a 24px heading style.
  const ratio = Number(largest.line_height) > 0 ? Number(largest.line_height) / Number(largest.size) : 1.15
  const size = 40, mobile = 31
  const spacing = Math.min(1.3, Math.max(1.1, ratio))
  const weight = /^\d{3}$/.test(String(largest.weight)) ? String(largest.weight) : '700'
  return { size, line: Math.round(size * spacing), weight, mobile, mobileLine: Math.round(mobile * spacing), mobileH2: Math.round(mobile * 0.8) }
}

/**
 * Marked headlines as <h1>/<h2>, inside their text's own element. The H1 takes the design system's largest heading
 * (h1: headingSize()), class eds-h1 for its phone size. No heading below it is bigger: an H2 written larger than the H1
 * is brought down to seven tenths of it; otherwise an H2 keeps its text's size (1em). On a phone, an H2 as big as the
 * phone's H1 (class eds-h2) is held to four fifths of it (a 32px headline under a 31px phone H1). Without h1, an H1 keeps its text's
 * size too. Outlook's Word engine gives headings its own fonts and spacing, so it reads the words without the tag. A
 * mark that isn't in a text element's words (an attribute, a button) is dropped.
 */
export function semanticHeadings(mjml, { h1 = null } = {}) {
  return String(mjml).replace(new RegExp(`${HEADING.start}([12])([\\s\\S]*?)${HEADING.end}`, 'g'), (whole, level, words, at, all) => {
    const inTag = all.lastIndexOf('<', at) > all.lastIndexOf('>', at)
    const open = all.lastIndexOf('<mj-text', at)
    if (inTag || open < 0 || all.lastIndexOf('</mj-text>', at) > open) return words
    const tag = all.slice(open, all.indexOf('>', open) + 1)
    const weight = /^(?:\d{3}|bold|normal)$/.test(attr(tag, 'font-weight') || '') ? attr(tag, 'font-weight') : 'inherit'
    const own = parseFloat(attr(tag, 'font-size') || '') || null
    let style = `margin:0;padding:0;font-size:1em;font-weight:${weight};`, cls = ''
    if (h1 && level === '1') { style = `margin:0;padding:0;font-size:${h1.size}px;line-height:${h1.line}px;font-weight:${h1.weight};`; cls = ' class="eds-h1"' }
    else if (h1 && own && own >= h1.size) { const size = Math.round(h1.size * 0.7); style = `margin:0;padding:0;font-size:${size}px;line-height:${Math.round(size * 1.2)}px;font-weight:${weight};` }
    if (h1 && level === '2' && own && own >= h1.mobile) cls = ' class="eds-h2"'
    return `<!--[if !mso]><!--><h${level}${cls} style="${style}"><!--<![endif]-->${words}<!--[if !mso]><!--></h${level}><!--<![endif]-->`
  })
}

/** The token shell rewritten as Email Love MJML. Hashes are stable for the same email. */
function houseEmail(tokens, email, legacyMjml, phoneRules = [], classSeed) {
  const t = tokenContext(tokens)
  const brand = darkBrand(tokens)
  const key = String(email.id ?? '') + '|' + (email.subject || '') + '|' + JSON.stringify(email.blocks || [])
  let seed = 2166136261
  for (let i = 0; i < key.length; i++) seed = Math.imul(seed ^ key.charCodeAt(i), 16777619) >>> 0
  return toHouseFormat(legacyMjml, {
    // Related native content versions share a class namespace. Normal renders
    // retain the document-derived seed; this override is server-controlled.
    seed: Number.isInteger(classSeed) && classSeed >= 0 && classSeed <= 0xffffffff ? classSeed : seed,
    linkColor: t.color.link,
    gutterMobile: t.layout.gutter_mobile ?? 20,
    pageColor: t.color.background,
    // A dark-mode colour may be a design-system colour by reference: in an export, its marker, so dark-mode rules in <head> follow it.
    dark: tokens.dark ? Object.fromEntries(Object.entries(tokens.dark).map(([key, value]) => [key, resolveColour(tokens, value)])) : undefined,
    // An email with no language set is in English, as translations and the legacy format already take it. Without one, mjml writes "und".
    lang: email.lang || 'en',
    // The page title a browser and an inbox's own preview show. House format that comes in from elsewhere, as the plugin's does, has none added.
    title: email.subject ? escapeHtml(email.subject) : undefined,
    dir: email.dir || undefined,
    extraMobile: phoneRules,
    // Dark mode worked out colour by colour from the email's own colours and those dark tokens (darkByColour.js).
    darkByColour: true,
    // The design system's own dark colors (Brand styles › Dark mode, darkColors.js), only when it has any.
    ...(brand ? { darkBrand: brand } : {}),
  })
}

/**
 * Check a component before it's saved: template compiles, only known fields
 * are referenced, raw output is limited to rich_text, and its default render
 * is valid MJML.
 */
export async function lintComponent(component, tokens, { mjml2html } = {}) {
  const issues = []
  let ast
  try {
    ast = compile(component.template)
  } catch (e) {
    return { ok: false, issues: [e instanceof TemplateError ? e.message : String(e)] }
  }
  // A list's rows can hold rich text too: it's sanitized like any other (validate.js).
  const richIn = (fields) => (fields || []).flatMap((f) => (f.type === 'list' ? richIn(f.item_fields) : f.type === 'rich_text' || f.type === 'code' ? [f.key] : []))
  const richFields = new Set(richIn(component.fields))
  for (const f of component.fields) {
    // Not set: the automatic rule decides (shared/edsOptionalParts.mjs). false: always in the email.
    // A required part can be optional too: it must be filled while it's in the email.
    if (f.optional === undefined || f.optional === null || f.optional === false) continue
    const label = f.label || f.key
    if (f.optional !== 'on' && f.optional !== 'off') issues.push(`"${label}" can be optional "on" or "off" by default, or false, nothing else`)
    else if (!OPTIONAL_TYPES.has(f.type)) issues.push(`"${label}" can't be optional: only text, images, lists and code can be switched off`)
  }
  // Show/hide properties (shared/edsOptionalParts.mjs): never on a standard layout, whose rows each email builds, nor
  // inside a repeated item, where one would hide every item, not one, with no switch to bring them back.
  if (!takesProperties(component) && withoutProperties(component.template) !== String(component.template)) {
    issues.push('Rows in this layout are built in each email, where marketers add, remove and hide items. Remove its show/hide properties.')
  } else for (const key of new Set(strayProperties(component.template))) {
    issues.push(`The show/hide property "${key}" is inside a repeated item, where it would hide every item. Put it on the frame round the list instead.`)
  }
  // A component's default picture needs no alt text to be published.
  // An email using it is still asked for alt text when it's checked or exported.
  const { values, errors } = validateBlock(component, {}, tokens, { altRequired: false })
  errors.forEach((e) => issues.push(`Default for "${e.field}": ${e.message}`))
  const ctx = tokenContext(tokens)
  const scopes = [{ tokens: ctx, render: { mode: 'preview' } }, blockScope(component, values, tokens)]
  const missing = new Set()
  const body = render(ast, scopes, {
    onMissing: (path, line) => missing.add(`${path} (line ${line})`),
    onRaw: (path, line) => {
      if (!richFields.has(path)) issues.push(`{{{${path}}}} on line ${line} outputs raw HTML but "${path}" is not a rich_text or code field`)
    },
  })
  missing.forEach((p) => issues.push(`Unknown reference ${p}`))
  if (!/^\s*<mj-(wrapper|section)\b/.test(body)) issues.push('Template must start with <mj-wrapper> or <mj-section>')
  if (mjml2html) {
    // A button's own Auto is a mark the render takes out (applyButtonWidth), never an MJML attribute.
    const out = await mjml2html(shell(tokens, { subject: 'lint' }, applyButtonWidth(body, null)), { validationLevel: 'soft' })
    out.errors.forEach((e) => issues.push(`MJML: ${e.formattedMessage || e.message}`))
  }
  return { ok: issues.length === 0, issues }
}
