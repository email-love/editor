import { Image as ImageIcon, ImageOff, Loader2 } from 'lucide-react'

/**
 * Turn into an image: the selected section becomes a picture of itself in the email (hooks/useSectionPicture.js).
 * On a picture made that way, Back to editable puts the section back. picture: { convert, restore, converting,
 * isPicture(id), problemFor(id), restoreProblemFor(id) }. Its reason shows when it can't be used.
 */
export default function SectionImageButton({ sectionId, picture, className }) {
  if (!picture || !sectionId) return null
  const busy = !!picture.converting
  if (picture.isPicture(sectionId)) {
    const blocked = picture.restoreProblemFor?.(sectionId)
    return <button type="button" className={className} title={blocked ? `Back to editable. ${blocked}` : 'Back to editable'} aria-label="Back to editable" disabled={busy || !!blocked} onClick={() => picture.restore(sectionId)}>
      <ImageOff size={14} />
    </button>
  }
  const active = picture.converting?.sectionId === sectionId
  const reason = picture.problemFor(sectionId)
  return <button type="button" className={className} title={reason ? `Turn into an image. ${reason}` : 'Turn into an image'} aria-label="Turn into an image" disabled={busy || !!reason} aria-busy={active} onClick={() => picture.convert(sectionId)}>
    {active ? <Loader2 size={14} className="animate-spin" /> : <ImageIcon size={14} />}
  </button>
}
