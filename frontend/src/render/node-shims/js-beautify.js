// js-beautify for the browser renderer. MJML pretty-prints HTML with it only when asked to (beautify: true); Builder
// never asks (safeMjml.js), so it isn't shipped. Asked anyway, this says so instead of returning something different.
const unavailable = () => { throw new Error('The browser renderer does not pretty-print HTML (beautify).') }
export const html = unavailable
export const css = unavailable
export const js = unavailable
export default { html, css, js }
