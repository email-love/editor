// Phone rules on a section's or wrapper's padding: housemjml.js (eds-gutter), componentMobile.js and figmaResponsive.js.

/** A section's or wrapper's padded cell, for a phone rule on its class. With a background picture MJML puts a div between the
 * row's box and its table (mj-section renderSection, for Outlook's picture), so there the cell is a step further in: without
 * it, a picture row's phone padding never applied. A full-width row's class is on a table round the whole row (unchanged). */
export const rowCell = (cls, picture = false) => `.${cls}${picture ? '>div' : ''}>table>tbody>tr>td`
/** Whether a row's MJML attributes give it MJML's picture markup: a background-url (MJML's own test: any value), not full width. */
export const pictureRow = (tag, attrs = {}) => (tag === 'mj-section' || tag === 'mj-wrapper') && attrs['background-url'] != null && attrs['full-width'] !== 'full-width'
