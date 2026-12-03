// Klaviyo exposes feeds through template definitions. Resolve a bounded set into
// feed choices, skipping empty pages without asking the customer to load each one.
export async function productFeedChoices(discovery, accountId, cursor = '', current = () => true, onProgress = () => {}) {
  const seen = new Set()
  for (let pageNumber = 0; pageNumber < 3; pageNumber++) {
    if (seen.has(cursor)) throw Error('Feeds could not be loaded. Try again.')
    seen.add(cursor)
    if (discovery.choices) {
      const page = await discovery.choices(accountId, cursor)
      if (!current()) return null
      if (page.accountId !== accountId || !Array.isArray(page.feeds) || page.feeds.length > 1000
        || !Number.isInteger(page.failed) || page.failed < 0 || page.failed > 10
        || page.feeds.some(feed => feed.accountId !== accountId)) throw Error('Feeds could not be loaded. Try again.')
      onProgress(page.feeds)
      if (page.feeds.length || page.failed || !page.next || pageNumber === 2) return { feeds: page.feeds, next: page.next || null, failed: page.failed }
      cursor = page.next
      continue
    }
    const page = await discovery.list(accountId, '', cursor)
    if (!current()) return null
    if (page.accountId !== accountId || !Array.isArray(page.templates) || page.templates.length > 10) throw Error('The account changed. Try again.')
    const results = Array(page.templates.length)
    let next = 0, failed = 0
    await Promise.all(Array.from({ length: Math.min(2, page.templates.length) }, async () => {
      while (next < page.templates.length && current()) {
        const index = next++, template = page.templates[index]
        try {
          const result = await discovery.load(accountId, template.id)
          if (!current()) return
          if (result.accountId !== accountId || result.sourceTemplateId !== template.id || !Array.isArray(result.feeds)) throw Error('The account changed.')
          results[index] = result.feeds.map(feed => ({ ...feed, accountId, sourceTemplateId: template.id, templateName: template.name }))
          onProgress(results.flat().filter(Boolean))
        } catch { failed++ }
      }
    }))
    if (!current()) return null
    const feeds = results.flat().filter(Boolean)
    if (feeds.length || failed || !page.next || pageNumber === 2) return { feeds, next: page.next || null, failed }
    cursor = page.next
  }
}

// An editor-local session shares the initial prefetch with an early click. Nothing
// is persisted in browser storage; account/permission/scope changes clear it.
export function createProductFeedSession() {
  const pages = new Map()
  return {
    clear: () => pages.clear(),
    async load(discovery, accountId, cursor = '', { current = () => true, onProgress = () => {}, refresh = false } = {}) {
      if (refresh) pages.clear()
      const key = JSON.stringify([accountId, cursor])
      let entry = pages.get(key)
      if (entry?.page && entry.expires > Date.now()) return current() ? entry.page : null
      if (!entry || entry.page) {
        if (pages.size >= 6) pages.delete(pages.keys().next().value)
        entry = { listeners: new Set(), feeds: [] }
        pages.set(key, entry)
        entry.promise = productFeedChoices(discovery, accountId, cursor, () => pages.get(key) === entry, feeds => {
          entry.feeds = feeds
          for (const listener of entry.listeners) if (listener.current()) listener.onProgress(feeds)
        }).then(page => {
          if (pages.get(key) === entry) {
            if (page && !page.failed) { entry.page = page; entry.expires = Date.now() + 60000 }
            else pages.delete(key)
          }
          return page
        }, error => { if (pages.get(key) === entry) pages.delete(key); throw error })
      }
      const listener = { current, onProgress }
      entry.listeners.add(listener)
      if (entry.feeds.length && current()) onProgress(entry.feeds)
      try { const page = await entry.promise; return current() ? page : null }
      finally { entry.listeners.delete(listener) }
    },
  }
}
