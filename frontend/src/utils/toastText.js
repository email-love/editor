// What a toast says (components/ui/Feedback.jsx notify). Words written for people show as they are: the
// API's `error` field, and our own `new Error('…')` messages. A browser or JavaScript exception (a
// DOMException such as a refused clipboard, a TypeError, a dropped connection) shows as plain words instead,
// and its detail goes to the console. Most callers pass a string they made with an errorText helper
// (err.response.data.error || err.message), so strings are checked for those exceptions' own wording too.
export const SOMETHING_WENT_WRONG = 'Something went wrong. Try again.'
export const NO_CONNECTION = 'We couldn’t reach Email Love. Check your connection and try again.'

// Errors the language or the browser throws, never ours (we throw plain Error).
const BUILT_IN = new Set(['TypeError', 'RangeError', 'SyntaxError', 'ReferenceError', 'EvalError', 'URIError', 'AggregateError', 'InternalError', 'DOMException',
  'NotAllowedError', 'SecurityError', 'AbortError', 'TimeoutError', 'QuotaExceededError', 'InvalidStateError', 'NotFoundError', 'NotSupportedError', 'NotReadableError',
  'DataCloneError', 'InvalidCharacterError', 'InvalidAccessError', 'NetworkError', 'OperationError', 'DataError', 'EncodingError', 'ConstraintError', 'HierarchyRequestError', 'ChunkLoadError'])

// The wording of those exceptions, from Chrome, Safari, Firefox and axios.
const TECHNICAL = [
  /^Failed to (execute|construct) '/, /^Failed to (read|set) the '/,
  /^Failed to fetch$/, /^fetch failed$/, /^Failed to fetch dynamically imported module/, /^Load failed$/, /^NetworkError when attempting to fetch resource/,
  /^Importing a module script failed/, /^error loading dynamically imported module/i, /^Loading chunk \S+ failed/,
  /^Network Error$/, /^Request failed with status code \d+$/, /^timeout of \d+ms exceeded$/, /^Request aborted$/, /^canceled$/,
  /^The (operation was|user) aborted/, /^signal is aborted/, /^The request is not allowed by the user agent/, /^Document is not focused/,
  /^Write permission denied/, /^Clipboard write was blocked/, /^Read permission denied/,
  /^Cannot (read|set) propert(y|ies) /, /^Cannot destructure property/, /^(undefined|null) is not an object/, /^[\w$.[\]'"()]+ is not (a function|defined|iterable|a constructor)$/,
  /^Unexpected token/, /^Unexpected end of JSON input$/, /is not valid JSON$/, /^JSON\.parse:/, /^Maximum call stack size exceeded/, /^Assignment to constant variable/,
  /^ResizeObserver loop/, /^Script error\.?$/,
  /^(TypeError|RangeError|SyntaxError|ReferenceError|DOMException|NotAllowedError|SecurityError|AbortError|QuotaExceededError|InvalidStateError|NotFoundError|NetworkError|AxiosError): /,
  /^(undefined|null|NaN|\[object \w+\])$/,
]

export const isTechnicalMessage = text => TECHNICAL.some(pattern => pattern.test(String(text ?? '').trim()))

function technical(original, words = SOMETHING_WENT_WRONG) {
  console.error('[toast]', original)
  return words
}

/** The words for a toast from a string, or from an error (axios, fetch, DOM or our own). */
export function toastText(detail) {
  if (detail && typeof detail === 'object') {
    const data = detail.response?.data
    // The API's message for people (a few older routes call it `message`): shown as it is.
    if (typeof data?.error === 'string' && data.error.trim()) return isTechnicalMessage(data.error) ? technical(detail) : data.error
    if (typeof data?.message === 'string' && data.message.trim() && !isTechnicalMessage(data.message)) return data.message
    if (detail.isAxiosError && !detail.response) return technical(detail, NO_CONNECTION)
    if (detail.response) return technical(detail)
    const name = typeof detail.name === 'string' ? detail.name : ''
    if (BUILT_IN.has(name) || (typeof DOMException !== 'undefined' && detail instanceof DOMException)) return technical(detail, name === 'TypeError' && /fetch|network|load failed/i.test(detail.message || '') ? NO_CONNECTION : SOMETHING_WENT_WRONG)
    if (typeof detail.message === 'string' && detail.message.trim()) return isTechnicalMessage(detail.message) ? technical(detail) : detail.message
    return technical(detail)
  }
  const text = String(detail ?? '').trim()
  if (!text) return technical(detail)
  if (/^(Network Error|Failed to fetch|Load failed|NetworkError when attempting to fetch resource\.?)$/.test(text)) return technical(detail, NO_CONNECTION)
  return isTechnicalMessage(text) ? technical(detail) : text
}
