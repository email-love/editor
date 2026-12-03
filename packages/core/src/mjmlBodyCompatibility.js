import { createRequire } from 'node:module'
import 'mjml'

// Resolve through MJML so this also works without npm's dependency hoisting.
const requireFromHere = createRequire(import.meta.url)
const requireFromMjml = createRequire(requireFromHere.resolve('mjml'))
const { components } = requireFromMjml('mjml-core')

/**
 * MJML 5 moved mj-body's css-class to <body>. Existing Email Love templates
 * target the article div (including div.b mobile padding and dark backgrounds).
 * Keep that contract before CSS inlining, through MJML's per-call preset API.
 * Do not rewrite final HTML: doing so can damage ESP tokens and Outlook markup.
 *
 * Based on mjml-body 5.4.1 (MJML contributors, MIT):
 * https://github.com/mjmlio/mjml/blob/v5.4.1/packages/mjml-body/src/index.js
 * Only class placement differs. Remove only after existing templates migrate.
 */
class CompatibleBody extends components['mj-body'] {
  static componentName = 'mj-body'

  render() {
    if (!this.getAttribute('css-class')) return super.render()
    const { lang, dir, title, preview } = this.context.globalData
    return `
      <body ${this.htmlAttributes({
        id: this.getAttribute('id'),
        style: 'body',
      })}>
        ${preview === '' ? '' : `<div style="display:none;font-size:1px;color:#ffffff;line-height:1px;max-height:0px;max-width:0px;opacity:0;overflow:hidden;">${preview}</div>`}
        <div ${this.htmlAttributes({
          ...(title && { 'aria-label': title }),
          'aria-roledescription': 'email',
          class: this.getAttribute('css-class'),
          role: 'article',
          lang,
          dir,
          style: 'div',
        })}>
          ${this.renderChildren()}
        </div>
      </body>
    `
  }
}

/**
 * A right-to-left email (<mjml dir="rtl">, rightToLeft.js): Outlook lays a row's columns out from its own table, which
 * MJML writes with no direction, so they'd read left to right there. Each row's and group's Outlook table says the
 * direction the row itself says (a right-to-left render's rows all do). Every other row, and every other email, renders
 * as MJML writes it: an email that only says dir="rtl" (the plugin's Text direction) is as it was.
 */
const outlookDirection = (component, html, table) => {
  const own = component.context.globalData?.dir === 'rtl' && component.props.rawAttrs?.direction
  return own ? html.replace(table, found => `${found} dir="${own === 'ltr' ? 'ltr' : 'rtl'}"`) : html
}
class CompatibleSection extends components['mj-section'] {
  static componentName = 'mj-section'
  renderSection() { return outlookDirection(this, super.renderSection(), /<!--\[if mso \| IE\]>\s*<table role="presentation" border="0" cellpadding="0" cellspacing="0"(?=>)/) }
}
class CompatibleGroup extends components['mj-group'] {
  static componentName = 'mj-group'
  render() { return outlookDirection(this, super.render(), /<!--\[if mso \| IE\]>\s*<table\b[^>]*role="presentation"/) }
}

export const bodyCompatibilityPreset = { components: [CompatibleBody, CompatibleSection, CompatibleGroup], dependencies: {} }
