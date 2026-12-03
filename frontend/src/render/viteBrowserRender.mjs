/**
 * Lets the server's email renderer (backend/services/eds2/render.js) and MJML 5 run in the browser, unchanged.
 *
 * The renderer is the server's own code: the same files, the same MJML version, so an email renders the same in the
 * editor as it does on export. What only a server has is swapped, for the renderer's files and MJML's packages only:
 *
 * - node:crypto, node:util, node:module, node:async_hooks, node:perf_hooks → small browser versions (node-shims/).
 * - MJML's file, config and minifier helpers → stand-ins, as in MJML's own browser build (mjml-browser, v5.4.1):
 *   includes are refused before MJML runs (safeMjml.js), there's no .mjmlconfig, and Builder renders unminified.
 * - MJML's process.cwd() and process.env → "/" and { MJML_BROWSER: "true" }, in MJML's files only.
 * - Lighter, for the same output: js-beautify (MJML pretty-prints only with beautify: true, which Builder never asks for)
 *   is left out; and lodash is lodash.min.js everywhere, the same version that lodash/fp already brings, so it's in once.
 *
 * Nothing else in the app is touched. renderParity checks the browser build renders every starter email the same
 * as the server does.
 */
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const shim = name => join(here, 'node-shims', `${name}.js`)

// The renderer's own files (Email Love Core's, and the backend's) and the packages they run on (MJML and what it brings),
// installed at the repository root, wherever that node_modules really is. The app's own packages never are.
const fromRenderer = importer => {
  const file = (importer || '').replace(/\\/g, '/')
  if (/\/frontend\/(node_modules|src)\//.test(file)) return false
  return /\/node_modules\/|\/(backend|shared)\/(services|utils)\/|\/shared\/[^/]+\.mjs$|\/packages\/core\/src\//.test(file)
}
// MJML as the repository root installs it (5.4.1), never one of the app's own packages.
const inMjml = id => { const file = id.replace(/\\/g, '/'); return !file.includes('/frontend/node_modules/') && /\/node_modules\/mjml(-(?!browser\/)[a-z-]+)?\//.test(file) }

const NODE_BUILTINS = { 'node:crypto': 'crypto', 'node:util': 'util', 'node:module': 'module', 'node:async_hooks': 'async_hooks', 'node:perf_hooks': 'perf_hooks', 'node:fs': 'fs', 'node:path': 'path', 'node:url': 'url', 'node:os': 'os' }
const PACKAGE_BUILTINS = { fs: 'fs', 'fs/promises': 'fs', path: 'path', os: 'os', url: 'url', util: 'util', crypto: 'crypto' }
const LEFT_OUT = new Set(['cssnano-preset-lite', 'terser', 'undici', 'cosmiconfig', 'minify'])

/**
 * The same swaps for Vite's development server, which bundles packages (MJML and what it brings) with esbuild before
 * serving them and so never asks the plugin below. Production builds don't use this.
 */
function esbuildSwaps(coreRoot) {
  return {
    name: 'eds-browser-render-deps',
    setup(build) {
      const fromDeps = args => fromRenderer(args.importer)
      // The shims reach MJML from the renderer's packages (one MJML, one component list).
      build.onResolve({ filter: /^mjml/ }, args => {
        if (args.pluginData?.fromShim || !args.importer?.replace(/\\/g, '/').startsWith(join(here, 'node-shims').replace(/\\/g, '/'))) return null
        return build.resolve(args.path, { kind: args.kind, resolveDir: coreRoot, pluginData: { fromShim: true } })
      })
      build.onResolve({ filter: /^(node:)?(fs|fs\/promises|path|os|url|util|crypto|module|async_hooks|perf_hooks)$/ }, args => {
        if (!fromDeps(args)) return null
        const name = args.path.replace(/^node:/, '').replace('fs/promises', 'fs')
        return { path: shim(name) }
      })
      build.onResolve({ filter: /^(cssnano-preset-lite|terser|undici|cosmiconfig|minify)$/ }, args => fromDeps(args) ? { path: shim('empty') } : null)
      build.onResolve({ filter: /^htmlnano$/ }, args => fromDeps(args) ? { path: shim('htmlnano') } : null)
      build.onResolve({ filter: /^js-beautify$/ }, args => fromDeps(args) ? { path: shim('js-beautify') } : null)
      build.onResolve({ filter: /^lodash$/ }, args => fromDeps(args) && !args.pluginData?.lodash ? build.resolve('lodash/lodash.min.js', { kind: args.kind, resolveDir: args.resolveDir, pluginData: { lodash: true } }) : null)
      build.onResolve({ filter: /(^|\/)helpers\/mjmlconfig(\.js)?$/ }, args => /\/mjml-core\//.test(args.importer) ? { path: shim('mjmlconfig') } : null)
      build.onResolve({ filter: /(^|\/)node-only\/skeleton-loader(\.js)?$/ }, args => /\/mjml-core\//.test(args.importer) ? { path: shim('skeleton-loader') } : null)
      build.onLoad({ filter: /\/node_modules\/mjml(-[a-z-]+)?\/.*\.js$/ }, async args => {
        if (!inMjml(args.path)) return null
        const { readFile } = await import('node:fs/promises')
        const code = await readFile(args.path, 'utf8')
        if (!/process\.(cwd|env)/.test(code)) return null
        return { contents: code.replace(/\bprocess\.cwd\(\)/g, '"/"').replace(/\bprocess\.env\b/g, '({ MJML_BROWSER: "true" })'), loader: 'js' }
      })
    },
  }
}

export function browserRender({ coreRoot = join(here, '../../../packages/core/src') } = {}) {
  return {
    name: 'eds-browser-render',
    enforce: 'pre',
    config: () => ({ optimizeDeps: { esbuildOptions: { plugins: [esbuildSwaps(coreRoot)] } } }),
    async resolveId(source, importer, options) {
      // The shims reach MJML as the renderer does, so there is one MJML and one component list.
      if (importer?.replace(/\\/g, '/').startsWith(join(here, 'node-shims').replace(/\\/g, '/')) && source.startsWith('mjml')) {
        return this.resolve(source, join(coreRoot, 'render.js'), { ...options, skipSelf: true })
      }
      if (NODE_BUILTINS[source] && fromRenderer(importer)) return shim(NODE_BUILTINS[source])
      if (!importer || !fromRenderer(importer)) return null
      if (PACKAGE_BUILTINS[source]) return shim(PACKAGE_BUILTINS[source])
      if (LEFT_OUT.has(source)) return shim('empty')
      if (source === 'htmlnano') return shim('htmlnano')
      if (source === 'js-beautify') return shim('js-beautify')
      if (source === 'lodash') return this.resolve('lodash/lodash.min.js', importer, { ...options, skipSelf: true })
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true })
      const id = resolved?.id?.replace(/\\/g, '/') || ''
      if (/\/mjml-core\/lib\/helpers\/mjmlconfig(\.js)?$/.test(id)) return shim('mjmlconfig')
      if (/\/mjml-core\/lib\/node-only\/skeleton-loader(\.js)?$/.test(id)) return shim('skeleton-loader')
      return null
    },
    transform(code, id) {
      if (!inMjml(id) || !/process\.(cwd|env)/.test(code)) return null
      return { code: code.replace(/\bprocess\.cwd\(\)/g, '"/"').replace(/\bprocess\.env\b/g, '({ MJML_BROWSER: "true" })'), map: null }
    },
  }
}
