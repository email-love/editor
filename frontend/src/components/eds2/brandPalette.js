import { designPalette } from '../../../../shared/edsColorPalette.mjs'
// A design system's colours, two ways: the palette (each colour once, with what it's used
// for) and the roles behind it (tokens.color: which colour is the button, the text…).
// The Brand page and the brand styles editor both show the palette first.

/** Each role: its name, what it colours in a few words, and in a sentence. */
export const COLOUR_ROLES = [
  ['primary', 'Brand', 'brand moments', 'Brand moments and highlights'],
  ['button_bg', 'Button', 'buttons', 'The main button’s fill'],
  ['button_text', 'Button text', 'button labels', 'The label on the main button'],
  ['text', 'Text', 'text', 'Headlines and body copy'],
  ['text_muted', 'Muted text', 'muted text', 'Captions, notes and legal copy'],
  ['link', 'Links', 'links', 'Text links'],
  ['background', 'Page background', 'page background', 'Behind the email'],
  ['surface', 'Component background', 'module backgrounds', 'Behind each module'],
  ['inverse', 'Dark background', 'dark sections', 'Dark sections and footers'],
  ['secondary', 'Secondary', 'secondary panels', 'Secondary panels'],
  ['accent', 'Accent', 'accents', 'Accents and details'],
  ['border', 'Borders', 'borders', 'Dividers and borders'],
]
const ROLE = Object.fromEntries(COLOUR_ROLES.map(([role, name, uses, sentence]) => [role, { name, uses, sentence }]))
const HEX = /^#[0-9a-f]{6}$/i

export const colourName = role => ROLE[role]?.name || String(role).replace(/_/g, ' ').replace(/^./, first => first.toUpperCase())
export const colourSentence = role => ROLE[role]?.sentence || colourName(role)

/** Every role with a colour: the standard ones in order, then any the design system adds. */
export function colourRoles(color = {}) {
  return [...COLOUR_ROLES.map(([role]) => role), ...Object.keys(color).filter(role => !ROLE[role])]
    .filter(role => HEX.test(color[role] || ''))
    .map(role => [role, color[role].toUpperCase()])
}

/** Each colour once, in the order the roles use them: [{ hex, roles }]. */
export function paletteOf(color = {}) {
  const palette = []
  for (const [role, hex] of colourRoles(color)) {
    const entry = palette.find(item => item.hex === hex)
    if (entry) entry.roles.push(role)
    else palette.push({ hex, roles: [role] })
  }
  return palette
}

/**
 * The palette as colour-picker swatches: [{ hex, roles, name, value }], named by the roles that use each colour
 * ("Brand, Button"). `value` is what picking one stores: its hex unless `valueOf` says otherwise.
 */
export function paletteSwatches(color, valueOf = swatch => swatch.hex, usage) {
  if (color?.color) return designPalette(color).filter(c => !usage || c.uses.includes(usage)).map(c => {
    const swatch = { hex: c.hex, roles: c.roles, name: c.label }
    return { ...swatch, value: valueOf(swatch) }
  })
  return paletteOf(color || {}).map(({ hex, roles }) => {
    const swatch = { hex, roles, name: roles.map(colourName).join(', ') }
    return { ...swatch, value: valueOf(swatch) }
  })
}

/** "Buttons, accents and brand moments" */
export function usedFor(roles) {
  const words = roles.map(role => ROLE[role]?.uses || colourName(role).toLowerCase())
  const text = words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words[0] || ''
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** Change one palette colour: every role, and every button style, that used it. */
export function recolour(tokens, from, to) {
  const same = value => typeof value === 'string' && value.toUpperCase() === from.toUpperCase()
  const color = Object.fromEntries(Object.entries(tokens.color || {}).map(([role, value]) => [role, same(value) ? to : value]))
  const buttonStyles = Array.isArray(tokens.button_styles)
    ? tokens.button_styles.map(style => ({ ...style, ...(same(style.bg) ? { bg: to } : {}), ...(same(style.text) ? { text: to } : {}), ...(same(style.border) ? { border: to } : {}) }))
    : tokens.button_styles
  return { ...tokens, color, ...(buttonStyles ? { button_styles: buttonStyles } : {}) }
}
