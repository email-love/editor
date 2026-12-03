// A list's rows can carry an id, so the email's canvas can tell one from another after a move (inlineProjection.js). Nobody types it.
export const shownItemFields = field => (field.item_fields || []).filter(item => item.key !== 'id')
export const withNewRowId = (field, item, newId = () => crypto.randomUUID()) => (field.item_fields || []).some(f => f.key === 'id') ? { ...item, id: newId() } : item
