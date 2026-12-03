/**
 * The Editor SDK as files an app can load:  npm run build:sdk  (from frontend/) → packages/editor-sdk/dist
 * index.js (React is the app's own), style.css and the renderer's worker. Not published; dist/ isn't committed.
 */
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import react from '@vitejs/plugin-react'
import { browserRender } from '../src/render/viteBrowserRender.mjs'
import { scopeCss } from './scopeCss.mjs'

const here = dirname(fileURLToPath(import.meta.url))
// The stylesheet applies only inside the editor: an app's own pages look as they did.
const ownStyles = () => ({ name: 'sdk-own-styles', generateBundle: { order: 'post', handler(_options, bundle) {
  for (const file of Object.values(bundle)) if (file.type === 'asset' && file.fileName.endsWith('.css')) file.source = scopeCss(String(file.source))
} } })
// Every module that ends up in the build, the worker's too, for `modules` (a Set) when the caller asks.
const listModules = modules => ({ name: 'sdk-modules', generateBundle(_options, bundle) {
  for (const file of Object.values(bundle)) if (modules && file.type === 'chunk') for (const id of Object.keys(file.modules)) modules.add(id)
} })
export async function buildSdk({ outDir = join(here, '../../packages/editor-sdk/dist'), logLevel = 'warn', external = ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime'], modules } = {}) {
  await build({
    configFile: false, logLevel, root: join(here, '..'), base: './', plugins: [react(), browserRender(), ownStyles(), listModules(modules)], worker: { format: 'es', plugins: () => [browserRender(), listModules(modules)] },
    define: { 'process.env.NODE_ENV': '"production"' },
    build: { outDir, emptyOutDir: true, target: 'es2022', copyPublicDir: false, cssCodeSplit: false, assetsInlineLimit: 0,
      rollupOptions: { input: { index: join(here, '../src/sdk/index.js'), style: join(here, '../src/sdk/style.js') }, preserveEntrySignatures: 'strict', external,
        output: { format: 'es', entryFileNames: '[name].js', chunkFileNames: 'chunks/[name]-[hash].js', assetFileNames: asset => asset.name?.endsWith('.css') ? 'style.css' : 'assets/[name]-[hash][extname]' } } },
  })
  return outDir
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await buildSdk({ logLevel: 'info' })
