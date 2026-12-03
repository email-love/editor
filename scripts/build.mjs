// npm run build → dist/: index.js (React is your app's own), style.css, the renderer's worker, and
// THIRD_PARTY_NOTICES.md: the licence of every package the build carries inside it.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildSdk } from '../frontend/scripts/build-sdk.mjs'

const ALLOWED = /^(MIT|ISC|0BSD|BSD-[23]-Clause|Apache-2\.0|BlueOak-1\.0\.0|CC0-1\.0|\(MIT OR CC0-1\.0\)|MIT OR Apache-2\.0)$/
const outDir = fileURLToPath(new URL('../dist', import.meta.url))
const modules = new Set()
await buildSdk({ outDir, logLevel: 'info', modules })

const packages = new Map()
for (const id of modules) {
  const file = id.replace(/^\0/, '').split('?')[0]
  const at = file.lastIndexOf('/node_modules/')
  if (at < 0) continue
  const parts = file.slice(at + 14).split('/')
  const name = parts[0].startsWith('@') ? `${parts[0]}/${parts[1]}` : parts[0]
  packages.set(name, join(file.slice(0, at + 14), name))
}
const lines = ['# Third-party notices', '', 'This build includes these packages. Each keeps its own licence, given here in full where the package ships one.', '']
const refused = []
for (const [name, dir] of [...packages].sort(([a], [b]) => a.localeCompare(b))) {
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
  const license = typeof pkg.license === 'string' ? pkg.license.replace(/\s*\(https?:[^)]*\)$/, '') : 'unknown'
  if (!ALLOWED.test(license)) refused.push(`${name} (${license})`)
  const file = readdirSync(dir).find(entry => /^(licen[cs]e|copying)(\.(md|txt))?$/i.test(entry))
  lines.push(`## ${name} ${pkg.version} (${license})`, '', file ? ['```', readFileSync(join(dir, file), 'utf8').trim(), '```'].join('\n') : `The package ships no licence file; its package.json says ${license}.`, '')
}
if (refused.length) throw new Error(`Check these licences before publishing: ${refused.join(', ')}`)
writeFileSync(join(outDir, 'THIRD_PARTY_NOTICES.md'), lines.join('\n'))
console.log(`Built ${outDir}, with ${packages.size} packages' notices`)
