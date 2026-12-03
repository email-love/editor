export const fileURLToPath = url => decodeURIComponent(String(url).replace(/^file:\/\//, ''))
export const pathToFileURL = path => new URL(`file://${encodeURI(path)}`)
export const URL = globalThis.URL
export default { fileURLToPath, pathToFileURL, URL }
