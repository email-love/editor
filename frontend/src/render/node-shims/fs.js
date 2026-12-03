// fs for the browser renderer. Nothing on its path reads files: MJML includes are refused before MJML runs (safeMjml.js).
const unavailable = () => { throw new Error('Files are not available to the browser renderer.') }
export const readFileSync = unavailable
export const readdirSync = unavailable
export const statSync = unavailable
export const existsSync = () => false
export const promises = { readFile: unavailable, stat: unavailable }
export default { readFileSync, readdirSync, statSync, existsSync, promises }
