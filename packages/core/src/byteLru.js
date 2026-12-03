/** Process-local LRU bounded by retained serialized bytes and entry count.
 * The accounting includes keys; JavaScript object/Map overhead is additional.
 * Oversized values can still be used by their caller but are never retained.
 */
export function createByteLru({ maxEntries, maxBytes, sizeOf }) {
  const entries = new Map()
  let bytes = 0
  const remove = key => {
    const existing = entries.get(key)
    if (existing) { bytes -= existing.bytes; entries.delete(key) }
  }
  return {
    get size() { return entries.size },
    get bytes() { return bytes },
    get(key) {
      const entry = entries.get(key)
      if (!entry) return undefined
      entries.delete(key); entries.set(key, entry)
      return entry.value
    },
    set(key, value) {
      const weight = sizeOf(key, value)
      if (!Number.isSafeInteger(weight) || weight < 0) throw new TypeError('Invalid cache byte count')
      remove(key)
      if (maxEntries <= 0 || weight > maxBytes) return false
      while (entries.size && (entries.size >= maxEntries || bytes + weight > maxBytes)) remove(entries.keys().next().value)
      entries.set(key, { value, bytes: weight }); bytes += weight
      return true
    },
    delete: remove,
    clear() { entries.clear(); bytes = 0 },
  }
}
