/** Where a component sits in an email: 'header', 'footer' or 'body', from its category or zone. (assistant.js re-exports it.) */
export function placeOf(component) {
  for (const value of [component?.category, component?.zone]) if (value === 'header' || value === 'footer') return value
  return 'body'
}
