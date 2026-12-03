/** Where a button or link should go, by its label and the brand’s known pages and products: what the email’s link checks compare with. */
import { plainWords } from './words.js'

export const MERGE = /\{\{|\{%|%%|\*\||\[\[/

export const hostOf = url => { try { const u = new URL(url); return u.protocol === 'https:' || u.protocol === 'http:' ? u.hostname.toLowerCase() : null } catch { return null } }
export const bare = host => String(host || '').replace(/^www\./, '')

/** Every address in some text: https links, and bare domains ("example.com", "shop@example.com"). */
export function addressesIn(text) {
  const out = []
  const value = String(text ?? '').slice(0, 200000)
  for (const match of value.matchAll(/https?:\/\/[^\s"'<>)\]]+/gi)) out.push(match[0].replace(/[.,;:!?]+$/, ''))
  for (const match of value.matchAll(/(?:^|[\s(@"'“])((?:www\.)?[a-z0-9][a-z0-9-]{0,62}\.(?:com|co|io|net|org|shop|store|us|ca|co\.uk|com\.au|de|fr|nl|ie|nz|eu))\b(?![-@\w]|\.\w)/gi)) out.push(`https://${match[1].toLowerCase()}`)
  return out
}

const STOP = new Set(['the', 'and', 'for', 'with', 'our', 'your', 'new', 'in', 'of', 'on', 'to', 'a', 'an'])
export const words = value => String(value ?? '').toLowerCase().replace(/&amp;/g, '&').replace(/[’']/g, '').replace(/[^\p{L}\p{N}&]+/gu, ' ').trim()
const fromSlug = path => { try { return words(decodeURIComponent(String(path).split('/').filter(Boolean).pop() || '').replace(/[-_]+/g, ' ')) } catch { return '' } }
export const protectedPage = /(?:^|[\s/_-])(?:privacy|terms|unsubscribe|preferences|optout|login|logout)(?:$|[\s/?#_-])/i
const suppliedUrl = value => {
  if (typeof value !== 'string' || value.length > 2048 || /[\s<>"'\\\x00-\x1f]|%0[ad]/i.test(value) || MERGE.test(value)) return null
  try { const url = new URL(value); decodeURI(value); return /^https?:$/.test(url.protocol) && !url.username && !url.password && url.hostname.includes('.') && !/(?:^|\.)(?:localhost|invalid|test)$/.test(url.hostname) ? url : null } catch { return null }
}

// Preserve explicit destinations beyond commerce URLs. Nearby words identify the URL's own CTA or title;
// a previous article's summary/button must not become evidence for the next article's destination.
// onSite: whether an address is on the brand's own site, whose product and collection pages are matched by name (linkTargets).
function suppliedPages(brief, onSite = () => false) {
  const found = new Map()
  for (const input of brief.slice(0, 12)) {
    const value = String(input ?? '').slice(0, 60000)
    let end = 0
    for (const match of value.matchAll(/https?:\/\/[^\s"'<>)\]]+/gi)) {
      const before = value.slice(Math.max(end, match.index - 350), match.index)
      end = match.index + match[0].length
      const url = match[0].replace(/[.,;:!?]+$/, ''), parsed = suppliedUrl(url)
      // QA S1-BUG-04, 25 Nov 2026: a product page the brief gives a button ("View print" linking to .../products/camera-print)
      // that isn't on the brand's own site (or no site is known) is that button's destination too: it was left out, and
      // the button stayed empty. The brand's own product pages are matched by product name, as before.
      if (!parsed || (onSite(url) && /\/(?:products?|collections?|shop|category|categories|c)\//i.test(parsed.pathname))
        || protectedPage.test(parsed.pathname) || /\.(?:png|jpe?g|gif|webp|svg|ico)(?:$|[?#])/i.test(url)) continue
      const parts = before.replace(/(^|[\r\n])[ \t]*(?:[-*+][ \t]+|\d{1,3}[.)][ \t]+)/g, '$1').split(/[.!?](?=\s)|[\r\n]/).map(part => part.trim()).filter(Boolean)
      let nearby = parts.at(-1) || ''
      if (/^(?:(?:button|cta|article|story|event|order|registration|workspace|destination|link)\s+)*(?:url|link|destination)\s*:?[\s([]*$/i.test(nearby)) nearby = `${parts.at(-2) || ''} ${nearby}`
      else if (/^(?:(?:button|cta)\s*[:=]?\s*)?["']?(?:read more|learn more|read (?:story|article)(?: \d+)?|view details)["']?\s*:?[\s([]*$/i.test(nearby)) nearby = `${parts.at(-2) || ''} ${nearby}`
      else if (/^its\s+(?:url|link|destination)\b/i.test(nearby)
        && ((parts.at(-2) || '').match(/\b(?:button|cta)\s+(?:label|text)\s*:/gi) || []).length === 1
        && /\b(?:button|cta)\s+(?:label|text)\s*:\s*(?:'[^']{1,120}'|"[^"]{1,120}"|“[^”]{1,120}”)\s*$/i.test(parts.at(-2))) nearby = `${parts.at(-2)} ${nearby}`
      const item = found.get(url) || { url, labels: [] }
      for (const label of [plainWords(nearby), fromSlug(parsed.pathname)]) if (label && !item.labels.includes(label) && item.labels.length < 8) item.labels.push(label)
      found.set(url, item)
      if (found.size >= 60) break
    }
    if (found.size >= 60) break
  }
  return [...found.values()]
}

/**
 * What a link can point at: { home, host, products: [{ name, url }], collections: [{ label, url }], social: [{ network,
 * url }] }. From the site (siteFromContext or the fact sheet's own home), the fact sheet's products and links, and
 * addresses on the brand's site in the brief (a product's or a collection's page, named by its address).
 */
export function linkTargets(site, { facts = null, brief = [] } = {}) {
  const home = facts?.home || site?.home || null
  // QA S1-BUG-04: with no site known, the brief's own destinations still go on the buttons beside them (home: null; any
  // other link stays empty, as before).
  if (!home) { const supplied = suppliedPages(brief); return supplied.length ? { home: null, host: '', products: [], collections: [], social: [], supplied } : null }
  const host = bare(hostOf(home))
  const products = [], collections = [], social = []
  const onSite = url => bare(hostOf(url)) === host
  for (const product of facts?.products || []) if (product?.name && onSite(product.url)) products.push({ name: product.name, url: product.url, ...(product.best ? { best: true } : {}), ...(product.type ? { type: product.type } : {}), ...(product.collection && onSite(product.collection) ? { collection: product.collection } : {}) })
  for (const link of facts?.collections || []) if (link?.label && onSite(link.url) && !collections.some(c => c.url === link.url)) collections.push({ label: link.label, url: link.url })
  for (const link of facts?.links || []) {
    if (link?.social && link.url) social.push({ network: link.network || bare(hostOf(link.url)).split('.')[0], url: link.url })
    else if (link?.label && onSite(link.url) && !collections.some(c => c.url === link.url)) collections.push({ label: link.label, url: link.url })
  }
  for (const text of brief) for (const url of addressesIn(text)) {
    if (!onSite(url)) continue
    const path = new URL(url).pathname
    if (/\/products?\//i.test(path) && !products.some(p => p.url === url)) products.push({ name: fromSlug(path), url })
    else if (/\/(?:collections?|shop|category|categories|c)\//i.test(path) && !collections.some(c => c.url === url)) collections.push({ label: fromSlug(path), url })
  }
  return { home, host, products, collections, social, supplied: suppliedPages(brief, onSite) }
}

// The words of a link's address: "/collections/all-mens-underwear" → "all mens underwear".
const pathWords = url => { try { return words(decodeURIComponent(new URL(url).pathname).replace(/[-_/]+/g, ' ')).replace(/\b(?:collections?|products?|pages?|shop)\b/g, ' ').replace(/\s+/g, ' ').trim() } catch { return '' } }

// ── Matching a link's words to the site (Run 3, 2026-11-07) ─────────────────
// Live drafts sent "SHOP BLACK FRIDAY" to men's sexy terry, "SHOP UNDERWEAR" to women's bikinis and "PARTY CLOTHING" to
// Margaritaville: any shared word (or the section's other words) was enough. Now every distinctive word of the label
// has to be in the collection's or product's name or address, a narrower match loses to a closer one, and a label
// that could mean men's or women's alike goes home. Offers, new arrivals and best sellers go where those words say.
// Words that only ask ("shop now") or are the same for every collection ("clothing") don't decide anything.
const CTA = new Set(['shop', 'buy', 'get', 'see', 'discover', 'explore', 'now', 'here', 'all', 'up', 'off', 'save', 'grab', 'order', 'view', 'browse', 'find', 'start', 'claim', 'unlock', 'more', 'today', 'it', 'them', 'this', 'these', 'that', 'out', 'check', 'go', 'try', 'back', 'my', 'me', 'yours', 'learn', 'read', 'meet', 'only', 'every', 'everything', 'just'])
const GENERIC = new Set(['clothing', 'clothe', 'apparel', 'collection', 'gear', 'stuff', 'product', 'item', 'style', 'piece', 'thing', 'range', 'line', 'sitewide', 'store', 'site', 'look', 'pick', 'favorite', 'favourite', 'essential', 'wear'])
const GENDER = { men: 'men', man: 'men', guy: 'men', him: 'men', his: 'men', boy: 'men', women: 'women', woman: 'women', gal: 'women', lady: 'women', ladie: 'women', her: 'women', girl: 'women' }
const SALE = /\b(?:sale|deals?|clearance|outlet|black friday|cyber monday|sitewide|storewide|\d{1,3} ?% off|\d{1,3} ?%|percent off|half off|save \d|up to \d)/
export const NEW_IN = /\b(?:new arrivals?|new in|just (?:landed|dropped|in)|launch(?:es|ed|ing)?|introducing|now in|new colou?rs?(?:way)?|new drop)\b/
const BEST = /\bbest ?sell/
const SALE_PLACE = /\b(?:sale|deals?|clearance|outlet|black friday|cyber)\b/
export const singular = word => word.length > 3 && !/(?:ss|us|is)$/.test(word) ? word.replace(/s$/, '') : word
export const tokensOf = text => words(String(text ?? '').replace(/\[[^[\]]{1,160}\]/g, ' ')).split(' ').filter(Boolean).map(singular)
// The words that say which collection or product: not asking words, not the same-for-all ones, not men's or women's,
// not numbers, not the brand's own name.
export const distinct = (list, brand = '') => list.filter(word => word.length > 1 && !STOP.has(word) && !CTA.has(word) && !GENERIC.has(word) && !GENDER[word] && !/^\d+$/.test(word) && word !== brand)
export const genderOf = list => new Set(list.map(word => GENDER[word]).filter(Boolean))
// A product's names: the whole one and the part before "|" ("The Mascot | American Flag Ball Hammock® Pouch Underwear").
export const productNames = product => [...new Set([product.name, String(product.name || '').split(/\s+\|\s+/)[0]].map(name => String(name || '').trim()).filter(name => name.length > 2))]

// Where a collection or product sits: its name's words and its address's, each as a set; its gender from either.
const placeOf = (label, url) => { const named = tokensOf(label), path = tokensOf(pathWords(url)); return { sets: [new Set(named), new Set(path)], gender: genderOf([...named, ...path]), best: BEST.test(words(`${label} ${pathWords(url)}`)), sale: SALE_PLACE.test(words(`${label} ${pathWords(url)}`)) } }

// Men's and women's alike, with nothing to choose between them: the home page, not one of either.
export const AMBIGUOUS = Symbol('ambiguous')
/** The closest of `places` ([{ label, url }]) to these words: every distinctive word in its name or address, the fewest extra. */
export function closestPlace(places, wanted, { gender = new Set(), brand = '', bestAsked = false, exact = false } = {}) {
  if (!wanted.length) return null
  const found = []
  for (const item of places) {
    const place = placeOf(item.label ?? item.name, item.url)
    let extra = Infinity
    for (const set of place.sets) if (wanted.every(word => set.has(word))) extra = Math.min(extra, distinct([...set], brand).filter(word => !wanted.includes(word)).length)
    if (extra === Infinity) continue
    // Men's for a men's label, women's for a women's one; either when the label says neither (or both).
    if (gender.size === 1 && place.gender.size && ![...gender].some(g => place.gender.has(g))) continue
    if (!bestAsked && place.best) extra += 0.5
    found.push({ item, place, extra })
  }
  if (!found.length) return null
  const least = Math.min(...found.map(f => f.extra))
  // Exact: a collection named by these words and nothing more ("Men's Underwear" is All Men's Underwear; "Ball Hammock Pouch
  // Underwear" isn't the Magnum Big Pouch collection).
  if (exact && least > 0) return null
  let close = found.filter(f => f.extra === least)
  // A label for men's and women's alike ("SHOP MEN'S & WOMEN'S": it used to go to men's only) is one that
  // says neither: a collection for both, else home.
  if (gender.size !== 1) {
    const neutral = close.filter(f => !f.place.gender.size || f.place.gender.size > 1)
    if (neutral.length) close = neutral
    else if (gender.size > 1 || new Set(close.flatMap(f => [...f.place.gender])).size > 1) return AMBIGUOUS
  } else {
    const same = close.filter(f => [...gender].every(g => f.place.gender.has(g)))
    if (same.length) close = same
  }
  return close.sort((a, b) => String(a.item.label ?? a.item.name).length - String(b.item.label ?? b.item.name).length)[0].item
}
const ctaSubject = text => tokensOf(text).filter(word => !STOP.has(word) && !CTA.has(word))
const phraseIn = (text, name) => {
  const said = ` ${tokensOf(text).join(' ')} `, wanted = tokensOf(name)
  // A full one-word name is still a name: "Shop Drizzle". Never accept one shared word of a longer name.
  return wanted.length >= 2 ? said.includes(` ${wanted.join(' ')} `) : wanted.length === 1 && ctaSubject(text).join(' ') === wanted[0]
}
const oneDestination = products => new Set(products.map(product => product.url)).size > 1 ? AMBIGUOUS : products[0] || null
// A product its words name: the whole name or the part before "|", the longest first.
export const namedProduct = (targets, text) => {
  const found = targets.products.map(product => ({ product, name: productNames(product).map(name => tokensOf(name).join(' '))
    .filter(name => name.includes(' ') || name === tokensOf(product.name).join(' '))
    .sort((a, b) => b.length - a.length).find(name => phraseIn(text, name)) })).filter(found => found.name)
  const longest = Math.max(0, ...found.map(found => found.name.length))
  const closest = found.filter(found => found.name.length === longest)
  const full = closest.filter(found => tokensOf(found.product.name).join(' ') === found.name)
  // Keep the established multi-word short-name ordering (e.g. a site's main variant before its "with fly" variant).
  // Newly supported one-word names and duplicate complete names must not choose between different destinations.
  if (closest[0]?.name.split(' ').length === 1 || full.length > 1) return oneDestination(closest.map(found => found.product))
  return closest[0]?.product || null
}
// "Shop Frizzle" under the exact known heading "Frizzle Squeeze": only when that full name also equals the supplied
// product slug. This does not let "Shop Underwear" pick an Annual Underwear Subscription by a shared category word.
const shortenedNamedProduct = (targets, label, context) => {
  const subject = ctaSubject(label)
  if (subject.length !== 1 || !distinct(subject).length) return null
  const lines = String(context || '').split(/\s*\n\s*/).filter(Boolean).slice(0, 6).map(line => tokensOf(line).join(' '))
  return oneDestination(targets.products.filter(product => {
    let slug
    try { const path = new URL(product.url).pathname; if (!/\/products?\/[^/]+\/?$/i.test(path)) return false; slug = tokensOf(fromSlug(path)).join(' ') } catch { return false }
    return productNames(product).some(name => {
      const tokens = tokensOf(name), full = tokens.join(' ')
      return tokens.length >= 2 && tokens[0] === subject[0] && slug === full && lines.includes(full)
    })
  }))
}
const placeNamed = (targets, test) => targets.collections.find(c => test(words(`${c.label} ${pathWords(c.url)}`))) || null

// Exact CTA text in the brief takes precedence. Otherwise only a generic reading/action label may use
// its own section heading. Never route every empty link to the only URL or break ties by source order.
function suppliedPage(targets, label, context) {
  const pages = targets.supplied || []
  if (!pages.length || protectedPage.test(words(label))) return null
  const phrase = words(label)
  const exact = phrase && pages.filter(page => page.labels.some(value => ` ${words(value)} `.includes(` ${phrase} `)))
  const named = exact?.length ? oneDestination(exact) : null
  if (named && named !== AMBIGUOUS) return named
  const generic = tokensOf(label).filter(word => !STOP.has(word) && !CTA.has(word) && !/^(?:open|continue|story|article|post|detail|guide|update|\d+)$/.test(word))
  // QA S1-BUG-04, 25 Nov 2026: one label on several cards ("View print" on three prints, each with its own page) belongs to
  // its card: the card's heading says which, when every word of the label is in that heading and it says more ("Camera
  // Print", not the eyebrow "Print"). A label that says something else ("Contact support" under "Spacing") still never
  // borrows the heading's page.
  const among = generic.length && named === AMBIGUOUS ? exact : pages
  const matches = []
  for (const line of String(context || '').split(/\s*\n\s*/).filter(Boolean).slice(0, 6)) {
    const said = tokensOf(line)
    const wanted = distinct(said).filter(word => !/^(?:story|article|post)$/.test(word))
    if (!wanted.length || generic.some(word => !said.includes(word)) || (generic.length && wanted.every(word => generic.includes(word)))) continue
    matches.push(...among.filter(page => page.labels.some(value => {
      const evidence = new Set(tokensOf(value)); return wanted.every(word => evidence.has(word))
    })))
  }
  const found = oneDestination(matches)
  return generic.length && (!found || found === AMBIGUOUS) ? named : found
}

/**
 * The address for a link: { url, home }. label: its own words (a button's, a pill's); context: the section's headline;
 * intent: { launch: the product a launch email is about, sale: the brief's offer is sitewide }.
 *   1. a product its words name, then its section's headline names ("→ Shop The Mascot")
 *   2. best sellers → the best-sellers collection; an offer ("60% off", "Black Friday") → a sale collection, else home;
 *      new arrivals or a launch → the launch's product page, else the new-arrivals collection
 *   3. the collection (then product) that has every distinctive word of the label, the fewest extra (men's or women's
 *      as the label says; home when it could be either)
 *   4. a label that names nothing ("Shop now"): the same for the section's headline, then the email's intent
 *   5. the home page
 */
export function linkTarget(targets, { label = '', context = '', logo = false, intent = {}, allowSupplied = true } = {}) {
  const home = { url: targets.home, home: true }
  if (logo) return home
  const supplied = allowSupplied ? suppliedPage(targets, label, context) : null
  if (supplied === AMBIGUOUS) return home
  if (supplied) return { url: supplied.url, home: supplied.url === targets.home }
  const brand = singular(words(String(targets.host || '').split('.')[0]))
  const bestSellers = gender => { const all = targets.collections.filter(c => placeOf(c.label, c.url).best); return all.find(c => gender.size && [...gender].some(g => placeOf(c.label, c.url).gender.has(g))) || all.find(c => !placeOf(c.label, c.url).gender.size) || all.find(c => placeOf(c.label, c.url).gender.has('men')) || all[0] || null }
  const launchPlace = () => {
    if (intent.launch) {
      const product = namedProduct(targets, intent.launch) || closestPlace(targets.products.map(p => ({ ...p, label: p.name })), distinct(tokensOf(intent.launch), brand), { brand })
      if (product && product !== AMBIGUOUS) return { url: product.url, home: false }
    }
    const fresh = placeNamed(targets, text => /\bnew arrivals?\b|\bnew in\b|\bjust in\b/.test(text))
    return fresh ? { url: fresh.url, home: false } : null
  }
  const salePlace = () => { const sale = targets.collections.find(c => placeOf(c.label, c.url).sale); return sale ? { url: sale.url, home: false } : home }
  const decide = (text, { asked, also = new Set() }) => {
    const said = words(text)
    if (!said) return null
    const named = namedProduct(targets, text)
    if (named === AMBIGUOUS) return home
    if (named) return { url: named.url, home: false }
    const list = tokensOf(text)
    const gender = new Set([...genderOf(list), ...also])
    if (BEST.test(said)) { const place = bestSellers(gender); return place ? { url: place.url, home: false } : home }
    if (asked && SALE.test(said)) return salePlace()
    if (asked && NEW_IN.test(said)) { const place = launchPlace(); if (place) return place }
    const wanted = distinct(list, brand)
    if (!wanted.length) return null
    const collection = closestPlace(targets.collections, wanted, { gender, brand })
    if (collection === AMBIGUOUS) return home
    // A product by some of its words only when the label has two or more of them ("Northern Lights"), never by one
    // category word ("Underwear" isn't the Annual Underwear Subscription).
    const product = collection ? null : wanted.length >= 2 ? closestPlace(targets.products.map(p => ({ ...p, label: p.name })), wanted, { gender, brand }) : null
    const place = collection || (product === AMBIGUOUS ? null : product)
    return place ? { url: place.url, home: false } : asked ? 'unmatched' : null
  }
  const own = decide(label, { asked: true })
  if (own && own !== 'unmatched') return own
  const shortened = shortenedNamedProduct(targets, label, context)
  if (shortened === AMBIGUOUS) return home
  if (shortened) return { url: shortened.url, home: false }
  // Words of its own that name nothing on the site ("PARTY CLOTHING" before party suits were read): a launch's place or home.
  if (own === 'unmatched') return (intent.launch && launchPlace()) || home
  // The section's lines in turn (its headline first), with the label's men's or women's ("Shop men's").
  const also = genderOf(tokensOf(label))
  for (const line of String(context || '').split(/\s*\n\s*/).filter(Boolean).slice(0, 6)) {
    const around = decide(line, { asked: false, also })
    if (around && around !== 'unmatched') return around
  }
  if (intent.launch) { const place = launchPlace(); if (place) return place }
  if (intent.sale) return salePlace()
  return home
}

/**
 * Whether a link's words fit where it goes (Insights, checks.js): false when a label names something its address doesn't
 * ("PARTY CLOTHING" → /collections/margaritaville-clothing), an offer button goes to a category page ("SHOP BLACK FRIDAY"
 * → /collections/mens-sexy-terry-collection), or a label for men's and women's alike goes to a narrower one of either
 * ("SHOP UNDERWEAR" → /collections/womens-bikini-underwear). The home page, a merge tag or words that name nothing fit.
 */
export function linkFits(label, url) {
  let path = ''
  try { path = new URL(url).pathname } catch { return true }
  if (!path || path === '/' || MERGE.test(String(url))) return true
  // A slot's label counts as its words ("→ Shop [Best seller 1]").
  const text = String(label).replace(/\[([^\[\]:]{1,40})(?::[^\[\]]*)?\]/g, ' $1 ')
  const said = words(text)
  if (!said) return true
  const pathSaid = words(pathWords(url))
  const where = tokensOf(pathWords(url))
  const place = new Set(where)
  if (BEST.test(said) && BEST.test(pathSaid)) return true
  if (SALE.test(said) && !SALE_PLACE.test(pathSaid) && !/\/products?\//.test(path)) return false
  // New arrivals are where a launch goes when its product page isn't known (linkTarget); a product page's address
  // needn't say its name (Shopify's /products/black-boxer-briefs is The Threat Level Midnight).
  if (/\bnew\b.*\barrival|\bnew in\b|\bjust in\b/.test(pathSaid) || /\/products?\//.test(path)) return true
  const host = (() => { try { return singular(new URL(url).hostname.replace(/^www\./, '').split('.')[0]) } catch { return '' } })()
  const list = tokensOf(text)
  const wanted = distinct(list, host)
  if (wanted.length && !wanted.some(word => place.has(word))) return false
  const gender = genderOf(list), at = genderOf(where)
  if (gender.size && at.size && ![...gender].some(g => at.has(g))) return false
  if (gender.size > 1 && at.size === 1) return false
  if (wanted.length && !gender.size && at.size && distinct(where, host).some(word => !wanted.includes(word))) return false
  return true
}
