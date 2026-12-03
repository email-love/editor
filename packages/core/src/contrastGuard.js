/**
 * Words a reader can read, whatever they sit on: in a section's rendered MJML, every text colour and every button's words
 * at least 4.5:1 against what's behind them, and never the same colour. A colour short of it becomes the nearest one that
 * has it (darker on a light ground, lighter on a dark one). Used for the components made from a brand's website
 * (render.js, source.type 'site'), so their starter emails, templates, sample and drafts all get it; and by the website
 * build's design step (siteDesign.js). Words over a picture (a hero's background image) are left as they are.
 */
// WCAG's contrast ratio (as designChecks.js measures it; kept here so the renderer needs nothing else).
const lum = hex => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
export const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }

const HEX6 = /^#[0-9a-f]{6}$/i
export const NEED = 4.5
const mixHex = (hex, toward, t) => `#${[1, 3, 5].map(i => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - t) + toward * t).toString(16).padStart(2, '0')).join('')}`.toUpperCase()

/** The colour nearest to it (darker on a light ground, lighter on a dark one) that reaches the contrast needed. */
export function readableOn(colour, background, need = NEED) {
  if (!HEX6.test(colour || '') || !HEX6.test(background || '')) return null
  const toward = contrast(background, '#000000') > contrast(background, '#FFFFFF') ? 0 : 255
  for (let t = 0.04; t <= 1; t += 0.04) { const next = mixHex(colour, toward, t); if (contrast(next, background) >= need + 0.05) return next }
  return toward ? '#FFFFFF' : '#000000'
}

const fix = (colour, background, need) => {
  if (!HEX6.test(colour || '') || !HEX6.test(background || '')) return colour
  return contrast(colour, background) >= need && colour.toUpperCase() !== background.toUpperCase() ? colour : readableOn(colour, background, need) || colour
}
const attr = (attrs, key) => new RegExp(`\\s${key}="([^"]*)"`, 'i').exec(attrs)?.[1]
const setAttr = (attrs, key, value) => attrs.replace(new RegExp(`(\\s${key}=")[^"]*(")`, 'i'), `$1${value}$2`)
const CONTAINERS = new Set(['mj-wrapper', 'mj-section', 'mj-column', 'mj-group', 'mj-hero'])

/**
 * The section's MJML with its words readable. background: what's behind it when nothing in it sets a colour (the email's).
 */
export function guardContrast(mjml, background = '#FFFFFF', need = NEED) {
  const stack = [HEX6.test(background || '') ? background : null]
  const top = () => stack[stack.length - 1]
  return String(mjml || '').replace(/<(\/?)(mj-[a-z-]+)\b([^>]*?)(\/?)>([\s\S]*?)(?=<\/?mj-|$)/gi, (whole, closing, tag, attrs, self, after) => {
    const name = tag.toLowerCase()
    if (CONTAINERS.has(name)) {
      if (closing) { if (stack.length > 1) stack.pop(); return whole }
      // Words over a picture can't be measured: everything inside it is left as it is.
      const own = attr(attrs, 'background-color')
      const picture = attr(attrs, 'background-url') || (name === 'mj-hero' && attr(attrs, 'background-url'))
      const next = picture ? null : HEX6.test(own || '') ? own : top()
      if (!self) stack.push(next)
      return whole
    }
    if (closing) return whole
    if (name === 'mj-text') {
      const ground = HEX6.test(attr(attrs, 'container-background-color') || '') ? attr(attrs, 'container-background-color') : top()
      if (!ground) return whole
      let a = attrs
      const ink = attr(a, 'color')
      if (ink) a = setAttr(a, 'color', fix(ink, ground, need))
      // Inline colours in its words (a link, a span), against the same ground.
      const words = after.replace(/(style="(?:[^"]*?[;\s])?color\s*:\s*)(#[0-9a-f]{6})/gi, (m, pre, hex) => pre + fix(hex, ground, need))
      return `<${tag}${a}${self ? '/' : ''}>${words}`
    }
    if (name === 'mj-button') {
      const fill = attr(attrs, 'background-color')
      const ground = HEX6.test(fill || '') ? fill : top()
      const ink = attr(attrs, 'color')
      if (!ground || !ink) return whole
      return `<${tag}${setAttr(attrs, 'color', fix(ink, ground, need))}${self ? '/' : ''}>${after}`
    }
    return whole
  })
}
