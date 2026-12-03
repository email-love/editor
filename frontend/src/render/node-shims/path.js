// path (POSIX) for the browser renderer: MJML names the email's file path "." and resolves nothing from it.
const normalizeParts = (parts, absolute) => {
  const out = []
  for (const part of parts) {
    if (!part || part === '.') continue
    if (part === '..') { if (out.length && out.at(-1) !== '..') out.pop(); else if (!absolute) out.push('..') } else out.push(part)
  }
  return out
}
export const sep = '/'
export const delimiter = ':'
export const isAbsolute = p => String(p).startsWith('/')
export function normalize(p) {
  const absolute = isAbsolute(p), trailing = String(p).endsWith('/')
  const joined = normalizeParts(String(p).split('/'), absolute).join('/')
  return (absolute ? '/' : '') + (joined || (absolute ? '' : '.')) + (trailing && joined ? '/' : '')
}
export const join = (...parts) => normalize(parts.filter(part => part !== '').join('/') || '.')
export function resolve(...parts) {
  let resolved = ''
  for (let i = parts.length - 1; i >= 0 && !isAbsolute(resolved); i--) if (parts[i]) resolved = `${parts[i]}/${resolved}`
  if (!isAbsolute(resolved)) resolved = `/${resolved}`
  return normalize(resolved).replace(/(.)\/$/, '$1')
}
export function dirname(p) {
  if (/^\/+$/.test(String(p))) return '/'
  const s = String(p).replace(/\/+$/, '')
  const i = s.lastIndexOf('/')
  return i < 0 ? '.' : i === 0 ? '/' : s.slice(0, i)
}
export function basename(p, ext) {
  if (/^\/+$/.test(String(p))) return ''
  const base = String(p).replace(/\/+$/, '').split('/').pop()
  return ext && base.endsWith(ext) ? base.slice(0, -ext.length) : base
}
export function extname(p) {
  const base = basename(p), i = base.lastIndexOf('.')
  return i <= 0 ? '' : base.slice(i)
}
export function relative(from, to) {
  const a = resolve(from).split('/').filter(Boolean), b = resolve(to).split('/').filter(Boolean)
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  return [...a.slice(i).map(() => '..'), ...b.slice(i)].join('/')
}
const path = { sep, delimiter, isAbsolute, normalize, join, resolve, dirname, basename, extname, relative }
path.posix = path
export const posix = path
export default path
