export const COLOR_USES = ['background', 'text', 'button', 'link', 'border']
export const COLOR_USE_LABELS = { background: 'Backgrounds', text: 'Text', button: 'Buttons', link: 'Links', border: 'Borders & dividers' }
const HEX = /^#[0-9a-f]{6}$/i
const safeKey = key => /^[a-z][a-z0-9_]{0,63}$/.test(key) && !['constructor', 'prototype', '__proto__'].includes(key)

// Metadata augments the existing role tokens. Never rename a role: published templates reference it.
export function cleanColorPalette(input, colors) {
  return Object.fromEntries(Object.entries(input || {}).filter(([key, value]) => safeKey(key) && HEX.test(colors?.[key]) && value && typeof value === 'object').slice(0, 64).map(([key, value]) => [key, {
    name: String(value.name || '').replace(/[<>\x00-\x1f]/g, '').trim().slice(0, 60),
    uses: Array.isArray(value.uses) ? COLOR_USES.filter(use => value.uses.includes(use)) : [...COLOR_USES],
  }]))
}
export const colorLabel = (tokens, key) => key === 'transparent' ? 'None' : tokens?.color_palette?.[key]?.name || tokens?.color?.[key]?.toUpperCase() || key

/** Imported duplicate role colors appear once. Explicitly named, distinct colors remain distinct. */
export function designPalette(tokens = {}) {
  const entries = []
  for (const [key, value] of Object.entries(tokens.color || {})) {
    if (!safeKey(key) || !HEX.test(value)) continue
    const hex = value.toUpperCase(), meta = tokens.color_palette?.[key]
    const label = meta?.name || (hex === '#FFFFFF' ? 'White' : hex === '#000000' ? 'Black' : hex)
    const uses = meta?.uses || COLOR_USES
    const existing = entries.find(c => c.hex === hex && c.label === label && JSON.stringify(c.uses) === JSON.stringify(uses))
    if (existing) existing.roles.push(key)
    else entries.push({ key, hex, label, uses: [...uses], roles: [key] })
  }
  return entries
}
export function colorUsage(tag, attribute) {
  return attribute.includes('border') ? 'border' : attribute === 'color' ? 'text' : tag === 'mj-button' ? 'button' : 'background'
}
// New fields follow the palette dynamically; legacy fields retain their explicit choices.
export function colorFieldOptions(field, tokens = {}) {
  if (!COLOR_USES.includes(field.colorUsage)) return field.options || Object.keys(tokens.color || {})
  const options = Object.keys(tokens.color || {}).filter(key => HEX.test(tokens.color[key]) && (tokens.color_palette?.[key]?.uses || COLOR_USES).includes(field.colorUsage))
  if (field.allowTransparent) options.push('transparent')
  // A palette restriction must not invalidate a component's saved starting style.
  if (HEX.test(field.default || '') || HEX.test(tokens.color?.[field.default] || '') || (field.allowTransparent && field.default === 'transparent')) options.push(field.default)
  return [...new Set(options)]
}
export function mergePaletteEdits(baseline, latest, rows) {
  const next = { ...latest, color: { ...latest.color }, color_palette: { ...latest.color_palette } }
  for (const row of rows) for (const key of row.roles) {
    const meta = { name: row.label.trim(), uses: COLOR_USES.filter(use => row.uses.includes(use)) }
    const oldMeta = baseline.color_palette?.[key]
    const changed = baseline.color?.[key]?.toUpperCase() !== row.hex.toUpperCase() || JSON.stringify(oldMeta) !== JSON.stringify(meta)
    if (!changed) continue
    if (latest.color?.[key] !== baseline.color?.[key] || JSON.stringify(latest.color_palette?.[key]) !== JSON.stringify(oldMeta)) throw new Error(`${row.label} changed since you opened Colors. Reload to review the latest palette.`)
    next.color[key] = row.hex.toUpperCase(); next.color_palette[key] = meta
  }
  // The existing Buttons page stores style colors as literals. Keep those connected when
  // all palette aliases of a color are recolored together, preserving unrelated edits.
  const replacements = new Map()
  for (const old of new Set(Object.values(latest.color || {}).map(v => v.toUpperCase()))) {
    const keys = Object.keys(latest.color).filter(k => latest.color[k].toUpperCase() === old)
    const values = new Set(keys.map(k => next.color[k].toUpperCase()))
    if (values.size === 1 && !values.has(old)) replacements.set(old, [...values][0])
  }
  if (latest.button_styles) next.button_styles = latest.button_styles.map(style => Object.fromEntries(Object.entries(style).map(([key, value]) => [key, ['bg', 'text', 'border'].includes(key) ? replacements.get(String(value).toUpperCase()) || value : value])))
  return next
}
