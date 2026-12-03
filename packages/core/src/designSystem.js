/**
 * A design system ready to render with: its tokens, its components, and the older component versions an email may
 * still use. Small and free of the renderer, so an editor can import it without loading MJML. The Builder's editor
 * builds it from what it holds (frontend/src/render/previewRender.js), as the server's preview does.
 */
// The design system as the server's preview renders it (actionContext.js engine): the email's foundations (the editor's
// ds.tokens are the open's effectiveTokens), the current components, and the older versions the email still uses
// (the open's `pinned`), each laid over its current component as instances.js versionResolver does.
export function createDesignSystem(ds, pinned = {}) {
  const asRendered = component => ({ ...component, editing: component.editing || {} })
  const components = (ds?.components || []).map(asRendered)
  const current = new Map(components.map(component => [component.key, component]))
  const frozen = new Map()
  for (const [id, version] of Object.entries(pinned || {})) {
    const latest = current.get(version.key)
    if (latest) frozen.set(id, asRendered({ ...latest, ...version, id: latest.id, key: latest.key }))
  }
  return {
    tokens: ds?.tokens,
    components,
    resolve(key, version) {
      const latest = current.get(key)
      if (!latest) return null
      if (!version || Number(version) === Number(latest.version)) return latest
      return frozen.get(`${key}@${Number(version)}`) || { ...latest, missingVersion: Number(version) }
    },
  }
}
