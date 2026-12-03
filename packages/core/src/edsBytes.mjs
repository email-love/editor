// Byte counts and hex of text as UTF-8, the same on the server and in the browser (where there is no Buffer).
const encoder = new TextEncoder()

/** Bytes `text` takes as UTF-8: Buffer.byteLength(text). */
export const utf8ByteLength = text => encoder.encode(String(text)).length

/** `text` as UTF-8 bytes in hex: Buffer.from(text).toString('hex'). */
export const utf8Hex = text => Array.from(encoder.encode(String(text)), byte => byte.toString(16).padStart(2, '0')).join('')
