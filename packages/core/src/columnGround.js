/**
 * A colored column beside a picture reaches the picture's height.
 *
 * An email's column is as tall as what is in it, so a gray text column beside a taller photo stopped where its words did
 * and left white under them. The library's rows were drawn with a photo as tall as their words; a placeholder or a person's
 * own photo is another shape. Email has no way to stretch one column to its neighbor's height that every inbox reads
 * (Outlook included), so the row is given the column's color instead: the picture covers its own half, and the color
 * fills the other half however tall the row is.
 *
 * Only a row of exactly two columns, with no color or picture of its own, where one column has a color and the other is
 * one picture and nothing else, with no space round it and as wide as its column. Anything else is as it was. Applied
 * when a section is drawn (render.js renderBlock), so sections already saved get it too.
 */

const attribute = (attrs, name) => new RegExp(`\\s${name}="([^"]*)"`).exec(attrs)?.[1]
const px = value => { const m = /^\s*(\d+(?:\.\d+)?)(?:px)?\s*$/.exec(String(value ?? '')); return m ? Number(m[1]) : null }
const share = value => { const m = /^\s*(\d+(?:\.\d+)?)%\s*$/.exec(String(value ?? '')); return m ? Number(m[1]) / 100 : null }
const NONE = /^(?:|none|transparent|rgba\([^)]*,\s*0\))$/i
const colored = value => value != null && !NONE.test(String(value).trim())
// No space round it: every padding it sets is zero.
const tight = attrs => ['padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left'].every(name => {
  const value = attribute(attrs, name)
  return value == null || String(value).trim().split(/\s+/).every(part => px(part) === 0)
})
// Its picture may be up to this much narrower than its column's share of the email (a wrapper's padding at its sides).
const SIDES = 60
const COLUMN = /<mj-column\b([^>]*)>([\s\S]*?)<\/mj-column>/g

/** A column that is one picture as wide as its column, with no space round either. */
function pictureOnly(attrs, inner, width) {
  if (colored(attribute(attrs, 'background-color')) || colored(attribute(attrs, 'inner-background-color')) || !tight(attrs)) return false
  const content = inner.replace(/<!--[\s\S]*?-->/g, '').trim()
  const image = /^<mj-image\b([^>]*?)\/?>(?:\s*<\/mj-image>)?$/.exec(content)
  if (!image || !tight(image[1])) return false
  const drawn = px(attribute(image[1], 'width')), part = share(attribute(attrs, 'width')) ?? 0.5
  return drawn == null || !Number.isFinite(width) || drawn >= part * width - SIDES
}

export function columnGround(mjml, { width = 600 } = {}) {
  return String(mjml ?? '').replace(/<mj-section\b([^>]*)>([\s\S]*?)<\/mj-section>/g, (section, attrs, inner) => {
    if (/<mj-group\b/.test(inner) || colored(attribute(attrs, 'background-color')) || attribute(attrs, 'background-url')) return section
    const columns = [...inner.matchAll(COLUMN)].map(([, columnAttrs, columnInner]) => ({ attrs: columnAttrs, inner: columnInner }))
    if (columns.length !== 2) return section
    const ground = columns.map(column => attribute(column.attrs, 'background-color')).find(colored)
    const [a, b] = columns
    const pair = colored(attribute(a.attrs, 'background-color')) ? [a, b] : [b, a]
    if (!ground || !colored(attribute(pair[0].attrs, 'background-color')) || !pictureOnly(pair[1].attrs, pair[1].inner, width)) return section
    const next = attribute(attrs, 'background-color') != null
      ? attrs.replace(/\sbackground-color="[^"]*"/, () => ` background-color="${ground}"`)
      : `${attrs} background-color="${ground}"`
    return `<mj-section${next}>${inner}</mj-section>`
  })
}
