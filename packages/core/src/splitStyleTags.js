// Ported from Email Love's plugin export service. Keep this compatibility behavior aligned with the
// Figma plugin renderer. This changes head stylesheet boundaries only, never body
// markup, declarations, ESP tokens or Outlook conditional guards.
/**
 * One <style> tag per @media block in the compiled email's <head>.
 *
 * The Outlook for Mac desktop app applies ONLY the first @media block inside a
 * <style> tag and silently ignores the rest (proven 2026-09-27 with a
 * diagnostic email: byte-identical rules failed as the 2nd block of a shared
 * tag and passed in their own tag). The Figma plugin already emits one tag per
 * block, but MJML itself does not: it bundles every component's head style into
 * ONE tag (e.g. mj-image fluid-on-mobile + mj-navbar hamburger, both
 * `max-width:479px`), and a non-inline mj-style becomes one tag whatever it
 * holds. So this runs on MJML's OUTPUT, where every tag is visible, for every
 * compile (see mjmlWrapper).
 *
 * Gmail's ~16 KB embedded-CSS budget is cumulative across tags, so smaller tags
 * cost nothing there, and a tag that crosses it is dropped whole — finer tags
 * lose less. The CSS text and its order are unchanged, so the cascade is too.
 *
 * Plugin twin: splitCssAtRules in
 * Figma-plugin/src/figmaPluginApi/utils/helpers.ts. Keep the two scanners in
 * step.
 */

/**
 * Splits CSS text into one chunk per top-level `@media` block — and ONLY when
 * there are at least two of them (the one case Outlook for Mac breaks on).
 * Everything else stays where it is, in order: plain rules and other block
 * at-rules (`@font-face`, `@supports`, `@keyframes`) ride in the chunk around
 * them, so a tag is cut only at `@media` boundaries.
 *
 * Returns the input whole — i.e. the tag is left exactly as it was — when a
 * split could change meaning or can't be done safely:
 *  - a block-less at-rule (`@import`, `@charset`) after any rule: it is ignored
 *    where it stands, but would become valid at the top of a new tag;
 *  - anything it can't balance (unclosed brace, string or comment).
 *
 * A tokenizer-lite scan: it honours quoted strings (which end at a newline, as
 * in CSS), backslash escapes, comments, and ESP template spans that may hold
 * `@` or braces — AMPscript `%%[ … ]%%` / `%%= … =%%` (an `@var` there is not
 * an at-rule). Liquid/Handlebars `{% %}` / `{{ }}` are brace-balanced on their
 * own.
 */
export const splitCssAtRules = (css) => {
  const whole = [css.trim()].filter(Boolean);
  const chunks = [];
  let mediaBlocks = 0;
  let depth = 0;
  let segStart = 0; // start of the current run between @media blocks
  let mediaStart = -1; // start of the @media block being read, -1 when none
  let sawRule = false; // any rule/block seen at the top level yet
  let quote = '';
  const pushRange = (from, to) => {
    const text = css.slice(from, to).trim();
    if (text) chunks.push(text);
  };
  for (let i = 0; i < css.length; i++) {
    const ch = css[i];
    if (ch === '\\') {
      i++; // escaped character, inside or outside a string
      continue;
    }
    if (quote) {
      if (ch === quote) quote = '';
      else if (ch === '\n') return whole; // unterminated string
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === '/' && css[i + 1] === '*') {
      const end = css.indexOf('*/', i + 2);
      if (end < 0) return whole;
      i = end + 1;
      continue;
    }
    if (
      ch === '%' &&
      css[i + 1] === '%' &&
      (css[i + 2] === '[' || css[i + 2] === '=')
    ) {
      const close = css[i + 2] === '[' ? ']%%' : '=%%';
      const end = css.indexOf(close, i + 3);
      if (end < 0) return whole;
      i = end + close.length - 1;
      continue;
    }
    if (ch === '@' && depth === 0 && mediaStart < 0) {
      const brace = css.indexOf('{', i);
      const semi = css.indexOf(';', i);
      const hasBlock = brace >= 0 && (semi < 0 || brace < semi);
      if (!hasBlock) {
        if (sawRule) return whole; // @import/@charset after a rule
      } else if (/^@media[\s(]/i.test(css.slice(i, i + 7))) {
        pushRange(segStart, i);
        mediaStart = i;
      }
    } else if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth < 0) return whole;
      if (depth === 0) {
        sawRule = true;
        if (mediaStart >= 0) {
          pushRange(mediaStart, i + 1);
          mediaBlocks++;
          mediaStart = -1;
          segStart = i + 1;
        }
      }
    }
  }
  if (depth !== 0 || quote) return whole;
  if (mediaBlocks < 2) return whole;
  pushRange(segStart, css.length);
  return chunks;
};

// A <style> element: its attributes and its text. Non-greedy to the FIRST
// closing tag, which is also where an HTML parser ends a style element.
const STYLE_TAG = /<style\b([^>]*)>([\s\S]*?)<\/style\s*>/gi;

/**
 * Rewrites every <style> in the document's <head> that holds more than one
 * @media block into one tag per @media block, each keeping the original tag's
 * attributes (e.g. MJML's `media="screen and (min-width:480px)"` tag, or
 * `type="text/css"`). A tag inside a conditional comment stays inside it: the
 * replacement sits exactly where the original tag was.
 *
 * Only the <head> is touched: every stylesheet the pipeline emits lives there,
 * and body content is user markup this has no business rewriting. With no
 * `</head>` the HTML is returned unchanged.
 */
export const splitHeadStyleTags = (html) => {
  if (typeof html !== 'string') return html;
  // The REAL head end: the last </head> before <body>. A literal "</head>" in
  // an earlier <title> or head comment must not cut the search short.
  const bodyStart = html.search(/<body[\s>]/i);
  const before = bodyStart < 0 ? html : html.slice(0, bodyStart);
  const closes = [...before.matchAll(/<\/head\s*>/gi)];
  if (!closes.length) return html;
  const headEnd = closes[closes.length - 1].index;
  let changed = false;
  const head = html
    .slice(0, headEnd)
    .replace(STYLE_TAG, (tag, attrs, css) => {
      const chunks = splitCssAtRules(css);
      if (chunks.length <= 1) return tag;
      changed = true;
      return chunks.map((c) => `<style${attrs}>${c}</style>`).join('\n');
    });
  return changed ? head + html.slice(headEnd) : html;
};
