/**
 * Real headings (document.headings): which of these sections' headlines are headings, in the email's order. The first is
 * the H1 and later ones H2. from: 2 when these sections are part of an email whose H1 is in an earlier section (one
 * section rendered on its own for its picture), so its headline is the H2 it is in the whole email.
 */
export function headingLevels(blocks, email, from = 1) {
  const found = new Map()
  if (email.headings && typeof email.headings === 'object' && !Array.isArray(email.headings)) {
    for (const b of blocks) {
      const key = email.headings[b.id]
      // Plain or rich text (run 3's pair headlines were rich text, so 164 had no H1). A slot is never a heading.
      const field = typeof key === 'string' && (b.component.fields || []).find(f => f.key === key && (f.type === 'text' || f.type === 'rich_text'))
      if (field && typeof b.values?.[key] === 'string' && b.values[key].trim() && !/^\s*\[[A-Z][^\]]{0,160}\]\s*$/.test(b.values[key].replace(/<[^>]+>/g, ''))) found.set(b.id, { key, level: found.size || from === 2 ? 2 : 1 })
    }
  }
  return found
}
