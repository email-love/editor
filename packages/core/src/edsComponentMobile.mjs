// Safe, versioned mobile styles on an MJML layer. No arbitrary CSS in these tokens.
export const MOBILE_TAGS = ['mj-wrapper', 'mj-section', 'mj-group', 'mj-column', 'mj-text', 'mj-button', 'mj-image', 'mj-divider', 'mj-spacer']
export const MOBILE_PADDING = ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft']
const codes = { paddingTop: 'pt', paddingRight: 'pr', paddingBottom: 'pb', paddingLeft: 'pl', fontSize: 'fs', lineHeight: 'lh', textAlign: 'ta', showOn: 'show', buttonWidth: 'bw' }
const names = Object.fromEntries(Object.entries(codes).map(([name, code]) => [code, name]))
export function validMobileSetting(tag, key, value) {
  if (!MOBILE_TAGS.includes(tag)) return false
  if (MOBILE_PADDING.includes(key)) return Number.isInteger(value) && value >= 0 && value <= 100
  if (key === 'showOn') return ['desktop', 'phone'].includes(value)
  // A button the phone's full width, whatever its width on desktop.
  if (key === 'buttonWidth') return tag === 'mj-button' && value === 'full'
  if (key === 'textAlign') return ['mj-text', 'mj-button', 'mj-image', 'mj-divider'].includes(tag) && ['left', 'center', 'right', 'justify'].includes(value)
  if (!['mj-text', 'mj-button'].includes(tag)) return false
  return key === 'fontSize' ? Number.isInteger(value) && value >= 8 && value <= 72 : key === 'lineHeight' && Number.isFinite(value) && value >= 1 && value <= 3
}
export function readComponentMobile(classes, tag) {
  const style = {}
  for (const token of String(classes || '').split(/\s+/)) {
    const match = /^eds-mobile-(pt|pr|pb|pl|fs|lh|ta|show|bw)-([a-z]+|\d+(?:\.\d+)?)$/.exec(token)
    if (!match) continue
    const key = names[match[1]], value = ['textAlign', 'showOn', 'buttonWidth'].includes(key) ? match[2] : Number(match[2])
    if (validMobileSetting(tag, key, value)) style[key] = value
  }
  return style
}
export function writeComponentMobile(classes, tag, style) {
  if (Object.entries(style).some(([key, value]) => !validMobileSetting(tag, key, value))) throw new Error('Unsupported mobile style.')
  const tokens = String(classes || '').split(/\s+/).filter(token => token && !token.startsWith('eds-mobile-'))
  return [...tokens, ...Object.entries(style).map(([key, value]) => `eds-mobile-${codes[key]}-${value}`)].join(' ')
}

/*
 * The Figma setup's own phone values (backend figmaResponsive.js) for what the Mobile group shows: on a layer the import
 * placed, phones get these, not desktop's. Each is read as figmaResponsive.js draws it:
 *   figma-mobile-pt|pr|pb|pl-N  padding, on any layer (N px, up to 1000)
 *   figma-mobile-fs-N           a text's font size; figma-mobile-bfs-N a button's
 *   figma-mobile-lh-N           a text's line height in px (lineHeightPx); figma-mobile-blh-N a button's, as a number
 *   figma-mobile-ta-…           where a text, button or picture sits (a text can be justified)
 */
const IMPORTED_PADDING = { pt: 'paddingTop', pr: 'paddingRight', pb: 'paddingBottom', pl: 'paddingLeft' }
const drawn = value => Number.isFinite(value) && value >= 0 && value <= 1000
function importedSetting(token, tag) {
  let match = /^figma-mobile-(pt|pr|pb|pl)-(\d+(?:\.\d+)?)$/.exec(token)
  if (match) return MOBILE_TAGS.includes(tag) && drawn(Number(match[2])) ? { key: IMPORTED_PADDING[match[1]], value: Number(match[2]) } : null
  if ((match = /^figma-mobile-(fs|lh)-(\d+(?:\.\d+)?)$/.exec(token))) return tag === 'mj-text' && drawn(Number(match[2])) ? { key: match[1] === 'fs' ? 'fontSize' : 'lineHeightPx', value: Number(match[2]) } : null
  if ((match = /^figma-mobile-bfs-(\d+)$/.exec(token))) return tag === 'mj-button' ? { key: 'fontSize', value: Number(match[1]), first: true } : null
  if ((match = /^figma-mobile-blh-(\d+(?:\.\d+)?)$/.exec(token))) return tag === 'mj-button' ? { key: 'lineHeight', value: Number(match[1]), first: true } : null
  if ((match = /^figma-mobile-ta-(left|center|right|justify)$/.exec(token))) return tag === 'mj-text' || (['mj-button', 'mj-image'].includes(tag) && match[1] !== 'justify') ? { key: 'textAlign', value: match[1], first: true } : null
  return null
}
const tokensOf = classes => String(classes || '').split(/\s+/).filter(Boolean)
// The Mobile group's setting an imported token is (a text's px line height is its line height).
const settingKey = key => key === 'lineHeightPx' ? 'lineHeight' : key

/**
 * What the Figma setup gives this layer on phones, in the Mobile group's terms: { paddingTop…, fontSize, lineHeight,
 * textAlign }. Values are as drawn, so padding can be over the group's own limit (133). A text's line height is in px
 * there, so it's read against its font size on phones: `phoneFontSize` (its own Mobile setting), else the import's, else
 * `fontSize` (desktop's). It's left out when none is known.
 */
export function readImportedMobile(classes, tag, { fontSize, phoneFontSize } = {}) {
  const style = {}
  for (const token of tokensOf(classes)) {
    const setting = importedSetting(token, tag)
    if (setting && !(setting.first && setting.key in style)) style[setting.key] = setting.value
  }
  if (style.lineHeightPx !== undefined) {
    const size = phoneFontSize ?? style.fontSize ?? fontSize
    if (Number.isFinite(size) && size > 0) style.lineHeight = Math.round(style.lineHeightPx / size * 100) / 100
    delete style.lineHeightPx
  }
  return style
}

/** What a phone gets for this layer: its own Mobile settings (eds-mobile-*), else the Figma setup's (figma-mobile-*). */
export function readPhoneSettings(classes, tag, desktop = {}) {
  const own = readComponentMobile(classes, tag)
  const imported = readImportedMobile(classes, tag, { fontSize: desktop.fontSize, phoneFontSize: own.fontSize })
  return { ...imported, ...own }
}

/**
 * The layer's classes with one Mobile setting changed: written as the group writes it (eds-mobile-*), with the Figma setup's
 * value for the same thing taken off, so one class says it. `value` undefined is desktop's again: neither is left.
 */
export function withPhoneSetting(classes, tag, key, value) {
  const own = readComponentMobile(classes, tag)
  if (value === undefined) delete own[key]
  else own[key] = value
  const kept = tokensOf(classes).filter(token => settingKey(importedSetting(token, tag)?.key) !== key)
  return writeComponentMobile(kept.join(' '), tag, own)
}

/** The layer's classes with every Mobile setting gone, its own and the Figma setup's: phones get desktop's. */
export function withoutPhoneSettings(classes, tag) {
  return writeComponentMobile(tokensOf(classes).filter(token => !importedSetting(token, tag)).join(' '), tag, {})
}
