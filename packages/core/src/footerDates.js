/** The dates in a footer’s small print, for the email’s checks (a date that has passed). */

const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)'
const DAY = '\\d{1,2}(?:st|nd|rd|th)?'
// "September 4th–7th", "Sept. 4 - Sept. 7", "9/4", "09/04/2025". Not a lone year: "© 2025" isn't a promotion's date.
const DATE = new RegExp(`\\b${MONTH}\\.?\\s+${DAY}(?:\\s*(?:[-–—]|to|through|thru)\\s*(?:${MONTH}\\.?\\s+)?${DAY})?(?:,?\\s+\\d{4})?\\b|(?<![\\d/])\\b\\d{1,2}\\/\\d{1,2}(?:\\/\\d{2,4})?\\b(?!\\/)`, 'gi')

/** The dates some words mention: ["September 4th–7th"]. */
export const footerDates = text => [...new Set([...String(text ?? '').slice(0, 20000).matchAll(DATE)].map(match => match[0].replace(/\s+/g, ' ').trim()))]
