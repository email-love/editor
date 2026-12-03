/**
 * Updated stock artwork for the versioned footer repair. This is a render-only view: design-system tokens and email
 * fields remain unchanged, so emails pinned to an earlier component version keep their original artwork. The rollout
 * adds this marker only to known, unmodified stock footer templates when it publishes a new component version.
 */
export const LIBRARY_LAYOUT_STOCK_ASSETS_MARKER = '{{! email-love:stock-assets-v2 }}'

const FOOTERS = new Set(['ueds_footer_light', 'ueds_footer_dark'])
// Email Love's app, and the address an app serves the starter's pictures from when it says (`assetBase`).
const STOCK_ORIGINS = new Set(['https://app.emaillove.com'])
const ROOT = '/eds2-assets/'
const OLD_IMAGE = /^ueds\/images\/(logo-(?:dark|light)|social-(?:facebook|x|instagram|linkedin|tiktok))\.png$/

/** A precise stock asset match. Keep the address's query/fragment, including the editor's #eds-img-N marker. */
function stockImage(src, dark, origins = STOCK_ORIGINS) {
  if (typeof src !== 'string') return src
  const split = /^([^?#]*)([?#][\s\S]*)?$/.exec(src)
  if (!split) return src
  const [address, suffix = ''] = split.slice(1)
  let base = '', path = address
  if (!address.startsWith(ROOT)) {
    try {
      const url = new URL(address)
      if (!origins.has(url.origin) || url.username || url.password) return src
      base = url.origin
      path = url.pathname
      // Do not normalize a customer-authored address into a stock match (encoded paths, dot segments or whitespace).
      if (address !== base + path) return src
    } catch { return src }
  }
  if (!path.startsWith(ROOT)) return src
  const match = OLD_IMAGE.exec(path.slice(ROOT.length))
  if (!match) return src
  const file = match[1]
  const replacement = file.startsWith('logo-')
    ? `ueds/images/email-love-${file}.png`
    : `social/${dark ? 'white' : 'plain'}/${file.slice('social-'.length)}.png`
  return `${base}${ROOT}${replacement}${suffix}`
}

function stockOrigins(assetBase) {
  try { return assetBase ? new Set([...STOCK_ORIGINS, new URL(assetBase).origin]) : STOCK_ORIGINS } catch { return STOCK_ORIGINS }
}

function icons(map, dark, origins) {
  return Object.fromEntries(Object.entries(map || {}).map(([key, value]) => [key, stockImage(value, dark, origins)]))
}

/**
 * → { values, tokens }, scoped to this component version. `values` has already had defaults/tokens resolved and may
 * carry editor markers. Only the footer's logo image and exact old stock social URLs change; explicit brand artwork,
 * links, copy, colours and all other tokens keep their values. Nonblank custom dark icons beat the normal fallback.
 */
export function libraryStockAssets(component, values, tokens, { assetBase } = {}) {
  if (!FOOTERS.has(component?.key) || !String(component?.template || '').includes(LIBRARY_LAYOUT_STOCK_ASSETS_MARKER)) {
    return { values, tokens }
  }
  const dark = component.key === 'ueds_footer_dark'
  const origins = stockOrigins(assetBase)
  const darkOverrides = Object.fromEntries(Object.entries(tokens.social_icons_on_dark || {})
    .filter(([, value]) => typeof value === 'string' && value.trim()))
  const scopedTokens = {
    ...tokens,
    social_icons: icons(tokens.social_icons, false, origins),
    social_icons_on_dark: icons({ ...tokens.social_icons, ...darkOverrides }, true, origins),
  }
  const logo = values?.logo
  const src = stockImage(logo?.src, dark, origins)
  const preview = stockImage(logo?.preview_src, dark, origins)
  const changed = logo && (src !== logo.src || preview !== logo.preview_src)
  return {
    values: changed ? { ...values, logo: { ...logo, src, ...(Object.hasOwn(logo, 'preview_src') ? { preview_src: preview } : {}) } } : values,
    tokens: scopedTokens,
  }
}
