// Published with each component version. Only Component Studio changes this policy.
export const componentLocked = component => component?.editing?.locked === true
export const componentMobileLocked = component => componentLocked(component) || component?.editing?.mobileLocked === true
// Turn into an image: a section of this component stays editable text in Builder and leaves as one picture of itself
// (backend services/eds2/componentPictures.js). What can't be a picture: shared/edsComponentPicture.mjs.
export const componentAsImage = component => component?.editing?.asImage === true
export function normalizeComponentEditing(raw = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.entries(raw).some(([key, value]) => !['locked', 'mobileLocked', 'asImage'].includes(key) || typeof value !== 'boolean')) {
    return { value: {}, error: 'Component settings support only locked, mobileLocked and asImage boolean settings.' }
  }
  return { value: Object.fromEntries(Object.entries(raw).filter(([, value]) => value)), error: '' }
}
