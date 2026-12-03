/** Stands for the address Email Love's app pictures are served from, in the starter as it's stored. */
export const ASSET_BASE_MARK = '@email-love-asset-base@'

/** `value` with its pictures on `assetBase` (no trailing slash needed). */
export function onAssetBase(value, assetBase) {
  const base = String(assetBase || '').replace(/\/$/, '')
  return JSON.parse(JSON.stringify(value).split(ASSET_BASE_MARK).join(base))
}
