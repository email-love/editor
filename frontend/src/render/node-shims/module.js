// node:module for the browser renderer. housemjml.js and mjmlBodyCompatibility.js reach MJML's parser and component
// list with createRequire; in the browser those are the same packages, imported.
// The whole module, as Node's require returns it (components, registerComponent, default), not only its default export.
import * as mjmlCore from 'mjml-core'
import * as mjmlParserXml from 'mjml-parser-xml'

const PACKAGES = { 'mjml-core': mjmlCore, 'mjml-parser-xml': mjmlParserXml }

export function createRequire() {
  const require = name => {
    if (!(name in PACKAGES)) throw new Error(`The browser renderer can't load ${name}.`)
    return PACKAGES[name]
  }
  require.resolve = name => name
  return require
}

export default { createRequire }
