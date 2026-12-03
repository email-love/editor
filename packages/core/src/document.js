/** A document as Core takes it: cleaned and checked, or refused with a DocumentError. Light: no renderer. */
import { documentCleaner } from './cleanDocument.js'

/** A document Core can't take: `status` 422 as the Builder's API answers, `message` saying what's wrong. */
export class DocumentError extends Error {
  constructor(status, message) { super(message); this.name = 'DocumentError'; this.status = status }
}

/** The document with only the fields Core knows, in order, checked: what is saved and rendered. Throws DocumentError. */
export const cleanDocument = documentCleaner(DocumentError)
