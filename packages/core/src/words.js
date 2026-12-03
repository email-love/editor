/** Words as the email’s checks read them: plain, and whether they name an offer’s code. */

// Tags as spaces, entities as their characters: the words a person reads.
export const plainWords = value => {
  const text = String(value ?? '').slice(0, 40000)
  const end = text.lastIndexOf('>') + 1
  return (text.slice(0, end).replace(/<[^>]+>/g, ' ') + text.slice(end)).replace(/&nbsp;|&#160;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&quot;|&#34;/gi, '"').replace(/&#39;|&rsquo;/gi, '’').replace(/\s+/g, ' ').trim()
}
export const OFFER_BOX = /\b(?:code|coupon|promo(?:tion)?|voucher|discount)\b/i
