// mjml-core's helpers/mjmlconfig for the browser: no .mjmlconfig file to read, no custom components to load from disk.
// After MJML's own browser build (mjml-browser/browser-mocks/mjmlconfig.js, MIT, mjmlio/mjml v5.4.1).
import { registerComponent } from 'mjml-core/lib/components'

export function readMjmlConfig() { return { mjmlConfig: { packages: [], options: {} }, componentRootPath: '.' } }
export function resolveComponentPath() { return null }
export function registerCustomComponent(comp, registerCompFn = registerComponent) {
  if (comp instanceof Function) registerCompFn(comp)
  else if (comp && typeof comp === 'object') Object.keys(comp).forEach(name => registerCustomComponent(comp[name], registerCompFn))
}
export function handleMjmlConfigComponents() { return { success: [], failures: [] } }
export default function handleMjmlConfig() { return handleMjmlConfigComponents() }
