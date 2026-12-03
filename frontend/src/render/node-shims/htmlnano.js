// htmlnano for the browser renderer. Builder renders unminified (safeMjml.js passes minify: false), so this is never asked to minify.
export default { async process(html) { return { html } } }
