/**
 * One spacing rule for rebuilt modules, on desktop and on phones, from real emails rather than guesses.
 *
 * Measured on 10 Nov 2026 on brands known for well-built HTML email (live text, real buttons): TurboTax, Canyon,
 * Care.com, Customer.io, LEGO, Polestar, Going, Sprout Social, ClickUp, Zapier, Weave, Logitech G, SEGA, Dartmouth,
 * Ferrari, Slate, Lucid, Top Gear, KTM, Huel and Visit Utah: 81 emails (2–4 recent ones each, from Email Love's archive),
 * 75 of them drawn by Chrome at 600px and at 375px (the PR's measure2.mjs; Slate's table layout has no email column
 * Chrome can find). Per-email medians, then the median and p25–p75 across emails:
 *
 *   px                                                   desktop 600        phone 375
 *   copy's inset from the email's edge (outer inset)       30 (20–40)         20 (16–26)
 *   padding inside a coloured band: top / bottom           25 (20–32) / 32    24 (20–27) / 26
 *   padding inside a coloured band: sides                  40 (26–52)         28 (21–37)
 *   blocks inside a module, apart                          26 (22–30)         25 (21–27)
 *   copy to copy across a band boundary (two edges)        53 (44–72)         53 (44–66)
 *   copy to its button                                     39 (31–49)         39 (31–44)
 *   padding inside a card (a coloured cell)                17 (13–32)         16 (13–30)
 *   largest heading / headings / body / smallest text      32 / 24 / 16 / 12  30 / 24 / 15 / 12
 *   line height ÷ size: headings / body                    1.2 / 1.5          1.2 / 1.5
 *   buttons: height / side padding / size / radius / width 47 / 20 / 16 / 20 / 195, the same on phones; not full width
 *   columns side by side that stack on the phone           9 of 41 pairs; 14 (0–16) apart once stacked
 *
 * So: a module's open edge holds about 26px (two of them: 53 between modules), blocks inside a module are about 25px
 * apart, copy sits 30px in on desktop and 20px on a phone, a card keeps 16px inside its edge, and the vertical rhythm is
 * the same on a phone as on a desktop (every ratio 0.95–1.00). The rule, rounded to the 4px grid:
 */

/** Half the gap between two stacked modules: what one open edge holds (stackSpacing.js's cap, #907 set 20). 2 × 24 = 48px. */
export const MODULE_EDGE = 24
/** A phone shows the same gap between modules as a desktop (measured ratio 1.00). */
export const PHONE_SHARE = 1
/** Blocks inside a module, apart. */
export const BLOCK_GAP = 24
/** The least a coloured band holds above or below its words: measured 25/32 desktop and 24 on a phone, on the 4px grid.
 * An open edge of a band never collapses to 0 (Sleeplay's "CLEARANCE ALERT!" on the top of its purple band, 10 Nov). */
export const BAND_PAD = 24
/** Copy's inset from a phone's edge, and from the edge of a card it sits in. */
export const PHONE_INSET = 20
export const PHONE_CARD_INSET = 16
/** The side space a phone gives a module's copy and content pictures, one range for every Figma build (a
 * card in a purple band kept 55px of the band at each side of it on a phone and was squeezed narrow; a badge ran edge to
 * edge). Copy sits least–most from the phone's edge (PHONE_INSET where it is outside that); a card set in a band keeps
 * PHONE_CARD_INSET of the band at its sides and its copy PHONE_CARD_INSET inside it, never more than `stacked` from the
 * phone's edge in all, so the card keeps most of the phone's width. A block set in from its rows by `indent` or less (links
 * inside the rules either side of them) keeps that indent. */
export const PHONE_SIDE = Object.freeze({ least: 16, most: 24, stacked: 32, indent: 12 })
/** Columns that stack on a phone, apart: a column is a block of its own (the few pairs that stack in the set are 14–16
 * apart, nine of them; blocks, measured on all 75 emails, are 25). */
export const STACK_GAP = 24
/** Type on a phone (figmaReconstructionLayout.js's ramp): the largest headline no more than 30px, body 14–16px; the brands'
 * smallest text is 12px, their legal lines, which the ramp never makes: copy keeps 14. Headings sit on 1.2 lines, body on 1.5. */
export const PHONE_HEADLINE = 30, PHONE_BODY = 16, PHONE_TYPE_FLOOR = 14
/** Words in a column that stays beside another on a phone, where that column is under NARROW_COLUMN across there, are set
 * smaller than at the email's width (narrowType): never under the floor, up to 20px at the floor, larger type three
 * quarters its size. figmaReconstructionLayout.js writes it; figmaPhoneFit.js tests a row's words at it. */
export const NARROW_COLUMN = 190
export const narrowType = size => size <= PHONE_TYPE_FLOOR ? size : size <= 20 ? PHONE_TYPE_FLOOR : Math.round(size * 0.75)
/** Display type: words set over 72px, the largest size the editor's own text settings take. In a row that stays side by side on a
 * phone they are part of the row's drawing (a sale banner's "30" beside its "%" and "OFF"), so there they come down with their
 * column, not by the headline ramp: ramped, the banner's biggest numerals came out its smallest words (12 Nov 2026). */
export const DISPLAY_TYPE = 72
/** A button as the brands set one: 16px words with 14px above and below (a 47px button) and 20px at the sides, kept its own
 * width on a phone (buttons over WIDE_BUTTON in figmaResponsive.js go full width there). Figma modules keep their own. */
export const BUTTON = { fontSize: 16, padding: '14px 20px', radius: 20 }
/** Line height ÷ size on the measured brands (the table above): headings 1.2, body 1.5. A rebuilt Figma module keeps the
 * line height it was drawn with, except one email can't hold (figmaDrawnType.js): a line shorter than its own type clips
 * in Outlook, so no line is under its size (headingFloor); and body copy long enough to wrap that is set solid (its line
 * no taller than `solid` times its size, as a font with tight metrics draws on Figma's "Auto") has its lines touching, so
 * it takes the body rule's 1.5. */
export const LINE_HEIGHT = Object.freeze({ heading: 1.2, body: 1.5, headingFloor: 1, solid: 1.1 })
/** The scale a file that isn't the spec is set on (a setup's tier "partial" or "reference"): paddings and gaps in 8s. */
export const SPACING_STEP = 8
