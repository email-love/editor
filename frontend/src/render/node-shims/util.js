// node:util for the browser renderer: isDeepStrictEqual on the plain data it compares (component fields, styles).
function same(a, b, seen) {
  if (Object.is(a, b)) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  if (Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false
  if (a instanceof Date) return Object.is(a.getTime(), b.getTime())
  if (a instanceof RegExp) return String(a) === String(b)
  const pair = seen.get(a)
  if (pair === b) return true
  seen.set(a, b)
  if (Array.isArray(a)) {
    if (a.length !== b.length) return false
    for (let i = 0; i < a.length; i++) if ((i in a) !== (i in b) || !same(a[i], b[i], seen)) return false
    return true
  }
  if (a instanceof Map || a instanceof Set) {
    if (a.size !== b.size) return false
    if (a instanceof Set) return [...a].every(value => b.has(value) || [...b].some(other => same(value, other, seen)))
    return [...a].every(([key, value]) => b.has(key) && same(value, b.get(key), seen))
  }
  const keys = Object.keys(a)
  if (keys.length !== Object.keys(b).length) return false
  return keys.every(key => Object.prototype.hasOwnProperty.call(b, key) && same(a[key], b[key], seen))
}

export const isDeepStrictEqual = (a, b) => same(a, b, new Map())
export const inspect = value => { try { return JSON.stringify(value) } catch { return String(value) } }
export default { isDeepStrictEqual, inspect }
