/** An email operation refused with an HTTP status (revisions.js re-exports it). */
export class RevisionError extends Error {
  constructor(status, message, extra = {}) { super(message); this.status = status; this.extra = extra }
}
