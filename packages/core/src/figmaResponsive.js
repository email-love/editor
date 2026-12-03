import { createHash } from 'node:crypto'
import { PHONE_SHARE } from './stackSpacing.js'
import { BUTTON } from './spacingRule.js'
import { rowCell, pictureRow } from './rowCell.js'

const properties = { pt:'padding-top', pr:'padding-right', pb:'padding-bottom', pl:'padding-left', fs:'font-size', lh:'line-height' }
const valid = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1000
// A button with a fixed width over this can't fit a phone column, so phones get it full width.
const WIDE_BUTTON = 300
const wideButton = attrs => { const m = /(?:^|\s)width="(\d+(?:\.\d+)?)px"/.exec(attrs); return !!m && Number(m[1]) > WIDE_BUTTON }
/** A button the phone's full width, by its cell's class: MJML gives the button's link its own fixed width too; both are released.
 * side: the space kept at its label's sides on a phone (fullButtonSide), where its own is more. */
export const phoneFullButton = (cls, side = null) => `td.${cls}>table{width:100%!important;}td.${cls} a,td.${cls} p{display:block!important;width:auto!important;${side !== null ? `padding-left:${side}px!important;padding-right:${side}px!important;` : ''}}`
/**
 * A button full width on a phone keeps no more space at its label's sides than a phone's button does (BUTTON's: 20px).
 * A 548px button drawn as its label with 201px either side kept those 201px inside a 335px phone row: its label had less
 * than nothing, stacked a letter a line, and pushed the page sideways to 454px. → px, or null where its own is no more.
 */
const PHONE_BUTTON_SIDE = Number(String(BUTTON.padding).trim().split(/\s+/).map(v => parseFloat(v))[1]) || 20
const fullButtonSide = attrs => {
  const written = /(?:^|\s)inner-padding="([^"]*)"/.exec(attrs)?.[1] ?? '10px 25px'
  const sides = String(written).trim().split(/\s+/).map(v => /^\d+(?:\.\d+)?(?:px)?$/.test(v) ? parseFloat(v) : null)
  if (sides.some(v => v === null) || sides.length > 4) return null
  const right = sides[1] ?? sides[0], left = sides[3] ?? right
  return Math.max(left, right) > PHONE_BUTTON_SIDE ? PHONE_BUTTON_SIDE : null
}
/**
 * An icon of an icon row (an mj-social-element) on a phone. MJML writes the element's class on its table row: the space
 * at the icon's sides is that row's cell's padding, and the icon's size is its inner table's width, that table's cell's
 * width and height, and the picture's own width. So a row of icons drawn far apart comes closer together on a phone
 * (phoneIconGap) and, only where that isn't enough, each icon is drawn smaller (phoneIconSize), and the row fits one
 * line there (figmaReconstructionLayout.js works the numbers out). Clients that read no phone CSS (Outlook on Windows)
 * draw the row as it is at the email's width, where it fits.
 */
export const phoneIconGap = (cls, spacing) => `tr.${cls}>td{${spacing}}`
export const phoneIconSize = (cls, size) => `tr.${cls}>td>table{width:${size}px!important;}tr.${cls}>td>table td{width:${size}px!important;height:auto!important;}tr.${cls} img{width:${size}px!important;height:auto!important;}`
/**
 * What a frame that came through the plugin's own export with no phone rules is given (pluginPhone.js), each a class on its
 * tag and one rule in the email's phone block. None of them touches what is drawn at the email's width.
 *   figma-mobile-shape           a picture keeps its proportions when a phone makes it narrower. The plugin writes every
 *                                picture a pixel height, and only a picture as wide as its column was let off it: one 4px
 *                                narrower was drawn 375 × 320 where it is 375 × 163.
 *   figma-mobile-image-share-P   a picture narrower than a column that stays beside others on a phone is P% of that column
 *                                there too, so pictures side by side shrink together.
 *   figma-mobile-w-P             a column is P% of its row on a phone: links on one row, tiles two a row. A column is an
 *                                inline block, so columns whose shares pass 100% go on to the next line.
 *   figma-mobile-hide            a column that is only the gap between two tiles isn't shown on a phone.
 *   figma-mobile-order           a row whose columns a phone stacks in another order than they are written, with
 *   figma-mobile-first           the column that goes first there: the row's cell is laid out as a table on a phone and
 *                                that column as its header group. Nothing is moved in the email itself, so what is drawn
 *                                at its width (and what Outlook reads) is the row as written; a phone that doesn't know
 *                                the rule stacks the row in the order written.
 *   figma-mobile-ip-N            the space the icon itself holds at its sides (the plugin's icon-padding), N px a side.
 *   figma-mobile-ta-…            on a picture: where it sits across its column on a phone.
 */
export const phoneShape = cls => `td.${cls} img{height:auto!important;}`
export const phoneColumnWidth = (cls, share) => `div.${cls}{width:${share}%!important;max-width:${share}%!important;}`
export const phoneHidden = cls => `div.${cls}{display:none!important;}`
// (An email's tables collapse their borders, and a table whose borders collapse has no padding: the row's cell keeps its
// own, so it is a table of separate borders with no space between them. Its width counts that padding: without box-sizing,
// a row with 16px at its sides was 32px wider than the phone, and its button and picture ran past the card's edge, 24 Nov.)
export const phoneOrdered = cls => `.${cls}>table>tbody>tr>td{display:table!important;width:100%!important;box-sizing:border-box!important;border-collapse:separate!important;border-spacing:0!important;}`
export const phoneFirst = cls => `div.${cls}{display:table-header-group!important;}`
/**
 * figma-mobile-nb-r / -nb-l: a column's border toward the column beside it (a divider between two stats) isn't shown on a
 * phone, where the two are on different rows and it would be a line down the phone's edge (figmaReconstructionLayout.js).
 * MJML writes a column's border on its table, or on that table's cell when the column has padding of its own.
 */
export const phoneNoBorder = (cls, side) => `div.${cls}>table,div.${cls}>table>tbody>tr>td{border-${side}:none!important;}`
const BORDER_SIDES = { r: 'right', l: 'left' }
/**
 * A table on a phone (pluginPhone.js), where its cells drawn at fixed widths are wider than the phone's row:
 *   figma-mobile-cells        its cells share the row by what is in them, a gap between two (TABLE_GAP), no word broken;
 *   figma-mobile-cells-stack  each cell a row of its own, where they can't share one;
 *   figma-mobile-cfs-N / -clh-N  the size and line height of its cells' words there (the plugin sets them on each cell).
 * MJML writes the table's class on the cell that holds it; its own cells are that cell's table's.
 */
export const TABLE_GAP = 16
export const phoneCells = cls => `td.${cls}>table{table-layout:auto!important;width:100%!important;}td.${cls}>table>tbody>tr>td{width:auto!important;height:auto!important;overflow:visible!important;padding-left:${TABLE_GAP / 2}px!important;padding-right:${TABLE_GAP / 2}px!important;}td.${cls}>table>tbody>tr>td:first-child{padding-left:0px!important;}td.${cls}>table>tbody>tr>td:last-child{padding-right:0px!important;}`
export const phoneCellsStacked = cls => `td.${cls}>table{table-layout:auto!important;width:100%!important;}td.${cls}>table>tbody>tr>td{display:block!important;width:auto!important;height:auto!important;overflow:visible!important;padding:0px 0px 12px 0px!important;}td.${cls}>table>tbody>tr:last-child>td:last-child{padding-bottom:0px!important;}`
export const phoneCellType = (cls, size, line) => `td.${cls} .mj-tb-t,td.${cls} .mj-tb-t *{${size ? `font-size:${size}px!important;` : ''}${line ? `line-height:${line}px!important;` : ''}}`
/** figma-mobile-balance: a short centred line that wraps on a phone wraps into lines of even length, no word left alone on the last (pluginPhone.js). */
export const phoneBalance = cls => `td.${cls}>div{text-wrap:balance!important;}`
export const phoneIconPadding = (cls, side) => `tr.${cls}>td>table td{padding-left:${side}px!important;padding-right:${side}px!important;}`
const ALIGNED = /^figma-mobile-ta-(left|center|right|justify)$/
const cellNumber = (tokens, name) => Number(tokens.map(t => new RegExp(`^figma-mobile-${name}-(\\d+(?:\\.\\d+)?)$`).exec(t)?.[1]).find(Boolean)) || null
const SHARE = /^figma-mobile-(image-share|w)-(\d+(?:\.\d+)?)$/
const share = value => typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 100
// A template's opening tags, one a node. An icon is named whole (mj-social-element), so its phone rules reach it; any
// other tag with a second hyphen is read to its first word, as it always was.
const TAGS = /<(mj-social-element|mj-[a-z]+)\b([^>]*?)(\/?)>/g

/** Store mobile settings on their actual node in the versioned MJML template.
 * They therefore follow copies, reordering and historical component versions. */
export function attachFigmaResponsive(mjml, rules) {
  if (!Array.isArray(rules) || rules.length > 2000) return mjml
  const byIndex = new Map(rules.filter(r=>Number.isInteger(r.index) && r.index>=0).map(r=>[r.index,r]))
  let index = 0
  return mjml.replace(TAGS, (match,tag,attrs,slash) => {
    const rule = byIndex.get(index++)
    if (!rule || rule.tag !== tag) return match
    const classes=Object.entries(properties).filter(([,key])=>valid(rule.values?.[key])).map(([short,key])=>`figma-mobile-${short}-${rule.values[key]}`)
    if(rule.reverseStack && tag==='mj-section')classes.push('figma-mobile-reverse')
    if(rule.fullWidth && tag==='mj-button')classes.push('figma-mobile-full')
    if(rule.phoneGap && ROWS.includes(tag))classes.push('figma-mobile-gap')
    // The gap under a card once it stacks, outside its colour (figmaReconstructionLayout.js).
    if((tag==='mj-column' || tag==='mj-group') && valid(rule.spaceBelow) && rule.spaceBelow>0)classes.push(`figma-mobile-sb-${rule.spaceBelow}`)
    if(tag==='mj-image' && valid(rule.imageMaxWidth) && rule.imageMaxWidth>0)classes.push(`figma-mobile-image-max-${rule.imageMaxWidth}`)
    // An icon drawn smaller on a phone, so its row fits one line there (figmaReconstructionLayout.js).
    if(tag==='mj-social-element' && valid(rule.iconSize) && rule.iconSize>0)classes.push(`figma-mobile-is-${rule.iconSize}`)
    if(tag==='mj-social-element' && valid(rule.iconPadding))classes.push(`figma-mobile-ip-${rule.iconPadding}`)
    if(tag==='mj-section' && rule.phoneOrder)classes.push('figma-mobile-order')
    if(tag==='mj-column' && rule.phoneFirst)classes.push('figma-mobile-first')
    if(tag==='mj-image' && rule.keepShape)classes.push('figma-mobile-shape')
    if(tag==='mj-image' && share(rule.imageShare))classes.push(`figma-mobile-image-share-${rule.imageShare}`)
    if(tag==='mj-column' && share(rule.phoneWidth))classes.push(`figma-mobile-w-${rule.phoneWidth}`)
    if(tag==='mj-column' && rule.hidden)classes.push('figma-mobile-hide')
    if(tag==='mj-table' && (rule.tableFit || rule.tableStack))classes.push(rule.tableStack?'figma-mobile-cells-stack':'figma-mobile-cells')
    if(tag==='mj-table' && valid(rule.cellSize) && rule.cellSize>0)classes.push(`figma-mobile-cfs-${rule.cellSize}`)
    if(tag==='mj-table' && valid(rule.cellLine) && rule.cellLine>0)classes.push(`figma-mobile-clh-${rule.cellLine}`)
    if(tag==='mj-text' && rule.balance)classes.push('figma-mobile-balance')
    if(tag==='mj-column' && Array.isArray(rule.noBorder))for(const [short,side] of Object.entries(BORDER_SIDES))if(rule.noBorder.includes(side))classes.push(`figma-mobile-nb-${short}`)
    if(['mj-image','mj-text','mj-button'].includes(tag) && ['left','center','right'].includes(rule.align))classes.push(`figma-mobile-ta-${rule.align}`)
    if(!classes.length)return match
    // (Beside any class the tag already has, never a second css-class.)
    const existing=/\bcss-class="([^"]*)"/.exec(attrs)
    const combined=[...new Set([...(existing?existing[1].split(/\s+/):[]),...classes])].filter(Boolean).join(' ')
    return `<${tag}${existing?attrs.replace(existing[0],`css-class="${combined}"`):`${attrs} css-class="${combined}"`}${slash}>`
  })
}

/** The rules attachFigmaResponsive takes, read back off an MJML tree whose nodes carry figma-mobile-* classes, so
 * a design's phone settings survive a step that drops css-class. The index is the node's place among the template's
 * tags, in the order serialising writes them. */
export function readFigmaResponsive(tree) {
  const rules = []
  let index = 0
  const walk = node => {
    const tag = /^(?:mj-social-element|mj-[a-z]+)/.exec(node.tagName || '')?.[0]
    if (tag) {
      const tokens = String(node.attributes?.['css-class'] || '').split(/\s+/)
      const values = {}
      for (const token of tokens) {
        const m = /^figma-mobile-(pt|pr|pb|pl|fs|lh)-(\d+(?:\.\d+)?)$/.exec(token)
        if (m) values[properties[m[1]]] = Number(m[2])
      }
      const imageToken = tag === 'mj-image' && tokens.find(token => /^figma-mobile-image-max-\d+(?:\.\d+)?$/.test(token))
      const belowToken = (tag === 'mj-column' || tag === 'mj-group') && tokens.find(token => /^figma-mobile-sb-\d+(?:\.\d+)?$/.test(token))
      const iconToken = tag === 'mj-social-element' && tokens.find(token => /^figma-mobile-is-\d+(?:\.\d+)?$/.test(token))
      const iconPadToken = tag === 'mj-social-element' && tokens.find(token => /^figma-mobile-ip-\d+(?:\.\d+)?$/.test(token))
      const shared = Object.fromEntries(tokens.map(token => SHARE.exec(token)).filter(Boolean).map(m => [m[1], Number(m[2])]))
      const aligned = ['mj-image', 'mj-text', 'mj-button'].includes(tag) && tokens.map(token => ALIGNED.exec(token)?.[1]).find(v => v && v !== 'justify')
      const extra = {
        ...(iconPadToken ? { iconPadding: Number(iconPadToken.slice('figma-mobile-ip-'.length)) } : {}),
        ...(tag === 'mj-section' && tokens.includes('figma-mobile-order') ? { phoneOrder: true } : {}),
        ...(tag === 'mj-column' && tokens.includes('figma-mobile-first') ? { phoneFirst: true } : {}),
        ...(tag === 'mj-image' && tokens.includes('figma-mobile-shape') ? { keepShape: true } : {}),
        ...(tag === 'mj-image' && shared['image-share'] ? { imageShare: shared['image-share'] } : {}),
        ...(tag === 'mj-column' && shared.w ? { phoneWidth: shared.w } : {}),
        ...(tag === 'mj-column' && tokens.includes('figma-mobile-hide') ? { hidden: true } : {}),
        ...(tag === 'mj-table' && tokens.includes('figma-mobile-cells') ? { tableFit: true } : {}),
        ...(tag === 'mj-table' && tokens.includes('figma-mobile-cells-stack') ? { tableStack: true } : {}),
        ...(tag === 'mj-table' && cellNumber(tokens, 'cfs') ? { cellSize: cellNumber(tokens, 'cfs') } : {}),
        ...(tag === 'mj-table' && cellNumber(tokens, 'clh') ? { cellLine: cellNumber(tokens, 'clh') } : {}),
        ...(tag === 'mj-text' && tokens.includes('figma-mobile-balance') ? { balance: true } : {}),
        ...(tag === 'mj-column' && Object.keys(BORDER_SIDES).some(short => tokens.includes(`figma-mobile-nb-${short}`)) ? { noBorder: Object.entries(BORDER_SIDES).filter(([short]) => tokens.includes(`figma-mobile-nb-${short}`)).map(([, side]) => side) } : {}),
        ...(aligned ? { align: aligned } : {}),
      }
      const rule = { index, tag, values, ...(tag === 'mj-section' && node.attributes?.direction === 'rtl' && tokens.includes('figma-mobile-reverse') ? { reverseStack: true } : {}), ...(tokens.includes('figma-mobile-full') ? { fullWidth: true } : {}), ...(imageToken ? { imageMaxWidth: Number(imageToken.slice('figma-mobile-image-max-'.length)) } : {}), ...(tokens.includes('figma-mobile-gap') ? { phoneGap: true } : {}), ...(belowToken ? { spaceBelow: Number(belowToken.slice('figma-mobile-sb-'.length)) } : {}), ...(iconToken ? { iconSize: Number(iconToken.slice('figma-mobile-is-'.length)) } : {}), ...extra }
      if (Object.keys(values).length || rule.fullWidth || rule.imageMaxWidth || rule.reverseStack || rule.phoneGap || rule.spaceBelow || rule.iconSize || Object.keys(extra).length) rules.push(rule)
      index++
    }
    ;(node.children || []).forEach(walk)
  }
  walk(tree)
  return rules
}

// The phone CSS an email carries, as short as it can be. Each different set of an element's phone rules is one class, written once:
// elements whose rules are the same share it. A class is named for its rules, m and a short hash of them (m3k9fz), so the same name
// always means the same rules: two of Builder's emails in one message, as Braze content blocks can be, can't give one name two
// meanings. The hash starts with a digit, so no word anyone would use as a class looks like one (PHONE_CLASS, for lighterHtml.js).
// A shared rule sits where it was first written, before any later section's own rules, as each element's did.
export const PHONE_CLASS = /^m[0-9][0-9a-z]{4,}$/
const NAMES = new WeakMap()
const PLACE = '\u0000'
function phoneClass(phone, rules) {
  let names = NAMES.get(phone.rules)
  if (!names) NAMES.set(phone.rules, names = { byRules: new Map(), byName: new Map() })
  const key = rules.join('')
  let cls = names.byRules.get(key)
  if (!cls) {
    const hex = createHash('sha1').update(key).digest('hex')
    const hash = BigInt(`0x${hex.slice(1, 21)}`).toString(36).padStart(14, '0')
    // Two different sets of rules with the same short hash in one email: the later one's name is a character longer.
    for (let n = 4; !cls || names.byName.has(cls); n++) cls = `m${parseInt(hex[0], 16) % 10}${hash.slice(-n)}`
    names.byRules.set(key, cls)
    names.byName.set(cls, key)
    phone.rules.push(key.split(PLACE).join(cls))
  }
  return cls
}
const ROWS = ['mj-wrapper', 'mj-section', 'mj-column']
// Where a phone value is the same as the element's own, its rule does nothing: an element's own td or text, set by its own attribute,
// and no other class on it whose phone rules could be what that rule was there to overrule.
const OWN_TD = ['mj-text', 'mj-button', 'mj-image', 'mj-divider']
const pxValue = value => { const m = /^\s*(\d+(?:\.\d+)?)(?:px)?\s*$/.exec(value ?? ''); return m ? Number(m[1]) : null }
const attribute = (attrs, name) => new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(attrs)?.[1]
function desktopValue(attrs, key) {
  const side = /^padding-(top|right|bottom|left)$/.exec(key)?.[1]
  if (!side) return pxValue(attribute(attrs, key))
  const own = attribute(attrs, key)
  if (own !== undefined) return pxValue(own)
  const all = attribute(attrs, 'padding')?.trim().split(/\s+/)
  if (!all || all.length > 4) return null
  return pxValue({ top: all[0], right: all[1] ?? all[0], bottom: all[2] ?? all[0], left: all[3] ?? all[1] ?? all[0] }[side])
}

/** Numeric class tokens only; arbitrary source CSS is never executed. */
export function applyFigmaResponsive(mjml, phone) {
  if (!phone) return mjml
  return mjml.replace(TAGS, (match,tag,attrs,slash) => {
    const classes=/\bcss-class="([^"]*)"/.exec(attrs)
    const tokens=classes?classes[1].split(/\s+/):[]
    const fullWidth=tag==='mj-button' && (tokens.includes('figma-mobile-full') || wideButton(attrs))
    // The space between stacked modules, held on a module's outer row (stackSpacing.js): a phone shows PHONE_SHARE of it.
    const gap=ROWS.includes(tag) && tokens.includes('figma-mobile-gap')
    const imageToken=tag==='mj-image' && tokens.find(token=>/^figma-mobile-image-max-\d+(?:\.\d+)?$/.test(token))
    const imageMax=imageToken?Number(imageToken.slice('figma-mobile-image-max-'.length)):null
    const belowToken=(tag==='mj-column' || tag==='mj-group') && tokens.find(token=>/^figma-mobile-sb-\d+(?:\.\d+)?$/.test(token))
    const below=belowToken?Number(belowToken.slice('figma-mobile-sb-'.length)):null
    const iconToken=tag==='mj-social-element' && tokens.find(token=>/^figma-mobile-is-\d+(?:\.\d+)?$/.test(token))
    const iconSize=iconToken?Number(iconToken.slice('figma-mobile-is-'.length)):null
    const iconPadToken=tag==='mj-social-element' && tokens.find(token=>/^figma-mobile-ip-\d+(?:\.\d+)?$/.test(token))
    const iconPad=iconPadToken?Number(iconPadToken.slice('figma-mobile-ip-'.length)):null
    const shared=Object.fromEntries(tokens.map(token=>SHARE.exec(token)).filter(Boolean).map(m=>[m[1],Number(m[2])]))
    const imageShare=tag==='mj-image' && share(shared['image-share'])?shared['image-share']:null
    const columnWidth=tag==='mj-column' && share(shared.w)?shared.w:null
    const hidden=tag==='mj-column' && tokens.includes('figma-mobile-hide')
    const cells=tag==='mj-table'?(tokens.includes('figma-mobile-cells-stack')?'stack':tokens.includes('figma-mobile-cells')?'fit':null):null
    const cellSize=tag==='mj-table'?cellNumber(tokens,'cfs'):null, cellLine=tag==='mj-table'?cellNumber(tokens,'clh'):null, balance=tag==='mj-text' && tokens.includes('figma-mobile-balance')
    const ordered=tag==='mj-section' && tokens.includes('figma-mobile-order'), first=tag==='mj-column' && tokens.includes('figma-mobile-first')
    const noBorder=tag==='mj-column'?Object.entries(BORDER_SIDES).filter(([short])=>tokens.includes(`figma-mobile-nb-${short}`)).map(([,side])=>side):[]
    const keepShape=tag==='mj-image' && tokens.includes('figma-mobile-shape')
    if(!classes && !fullWidth && !gap)return match
    const values={}
    for(const token of tokens) {
      const m=/^figma-mobile-(pt|pr|pb|pl|fs|lh)-(\d+(?:\.\d+)?)$/.exec(token)
      if(m && valid(Number(m[2])))values[properties[m[1]]]=Number(m[2])
    }
    // (With PHONE_SHARE at 1 the phone keeps the desktop gap, and there's nothing to write.)
    if(gap && PHONE_SHARE!==1)for(const key of ['padding-top','padding-bottom']) {
      const desktop=desktopValue(attrs,key)
      if(values[key]===undefined && desktop>0)values[key]=Math.round(desktop*PHONE_SHARE)
    }
    // Lines set closer than their own size draw over each other once they wrap: a phone line height under 0.8 of the
    // font size is a mistake (14px words on 2px lines), so it's set to 1.25 of it instead.
    if(values['line-height']!==undefined) {
      const size=values['font-size']??desktopValue(attrs,'font-size')??14
      if(values['line-height']<size*0.8)values['line-height']=Math.ceil(size*1.25)
    }
    // A value the element already has does nothing on a phone (see OWN_TD).
    if(OWN_TD.includes(tag) && tokens.every(token=>token.startsWith('figma-mobile-')))for(const key of Object.keys(values)) {
      if((key==='font-size' || key==='line-height') && tag!=='mj-text')continue
      if(desktopValue(attrs,key)===values[key])delete values[key]
    }
    const declare=keys=>keys.filter(key=>values[key]!==undefined).map(key=>`${key}:${values[key]}px!important;`).join('')
    const spacing=declare(['padding-top','padding-right','padding-bottom','padding-left']), type=declare(['font-size','line-height'])
    // A row of a layout saved as a component keeps its phone settings: what these three say, a row's own rules say (itemPhoneRules).
    const align=tokens.map(token=>/^figma-mobile-ta-(left|center|right|justify)$/.exec(token)?.[1]).find(Boolean)
    const buttonSize=tag==='mj-button' && tokens.map(token=>/^figma-mobile-bfs-(\d+)$/.exec(token)?.[1]).find(Boolean)
    const buttonLine=tag==='mj-button' && tokens.map(token=>/^figma-mobile-blh-(\d+(?:\.\d+)?)$/.exec(token)?.[1]).find(Boolean)
    if(!spacing && !type && !fullWidth && !(valid(imageMax) && imageMax>0) && !align && !buttonSize && !buttonLine && !(valid(below) && below>0) && !(valid(iconSize) && iconSize>0) && !valid(iconPad) && !imageShare && !columnWidth && !hidden && !keepShape && !ordered && !first && !noBorder.length && !cells && !cellSize && !cellLine && !balance)return match
    // The same rules as one rule each, with this element's class where PLACE is: its spacing and type on the element (a row's on
    // its table's cell), and its type on the text inside it too.
    const X=PLACE, rules=[]
    if(tag==='mj-social-element') {
      // An icon: its class is on its table row (phoneIconGap, phoneIconSize). It has no type of its own to set.
      if(spacing)rules.push(phoneIconGap(X,spacing))
      if(valid(iconPad))rules.push(phoneIconPadding(X,iconPad))
      if(valid(iconSize) && iconSize>0)rules.push(phoneIconSize(X,iconSize))
      if(!rules.length)return match
    } else if(ROWS.includes(tag) || tag==='mj-group') {
      if(spacing||type)rules.push(`${tag==='mj-group'?`.${X}`:rowCell(X,pictureRow(tag,{'background-url':attribute(attrs,'background-url'),'full-width':attribute(attrs,'full-width')}))}{${spacing}${type}}`)
      if(type)rules.push(`td.${X}>div{${type}}`)
      // A card's gap below it on a phone: on the column's (or group's) own box, outside the colour its cell paints.
      if(valid(below) && below>0)rules.push(`div.${X}{padding-bottom:${below}px!important;}`)
      if(columnWidth)rules.push(phoneColumnWidth(X,columnWidth))
      if(hidden)rules.push(phoneHidden(X))
      if(ordered)rules.push(phoneOrdered(X))
      if(first)rules.push(phoneFirst(X))
      for(const side of noBorder)rules.push(phoneNoBorder(X,side))
    } else if(tag==='mj-hero') {
      // A hero's class is on its outer box, as a row's is: its padding is on the cell inside (MJML writes no td of its own class).
      if(spacing)rules.push(`.${X}>table>tbody>tr>td{${spacing}}`)
      if(!rules.length)return match
    } else {
      if(spacing)rules.push(`td.${X}{${spacing}}`)
      if(type)rules.push(`td.${X},td.${X}>div{${type}}`)
      if(cells)rules.push(cells==='stack'?phoneCellsStacked(X):phoneCells(X))
      if(cellSize||cellLine)rules.push(phoneCellType(X,cellSize,cellLine))
      if(balance)rules.push(phoneBalance(X))
    }
    if(fullWidth)rules.push(phoneFullButton(X,fullButtonSide(attrs)))
    if((valid(imageMax) && imageMax>0) || imageShare)rules.push(`td.${X}>table{width:${imageShare||100}%!important;${valid(imageMax) && imageMax>0?`max-width:${imageMax}px!important;`:''}}`)
    if(keepShape)rules.push(phoneShape(X))
    if(align&&tag==='mj-text')rules.push(`td.${X}>div{text-align:${align} !important;}`)
    if(align&&['mj-button','mj-image'].includes(tag)&&align!=='justify')rules.push(`td.${X}{text-align:${align} !important;}td.${X}>table{margin-left:${align==='left'?'0':'auto'} !important;margin-right:${align==='right'?'0':'auto'} !important;}`)
    if(buttonSize||buttonLine)rules.push(`td.${X} a,td.${X} p{${buttonSize?`font-size:${buttonSize}px !important;`:''}${buttonLine?`line-height:${buttonLine} !important;`:''}}`)
    const cls=phoneClass(phone,rules)
    return `<${tag}${classes ? attrs.replace(classes[0], `css-class="${classes[1]} ${cls}"`) : `${attrs} css-class="${cls}"`}${slash}>`
  })
}
