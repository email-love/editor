// node:async_hooks for the browser renderer: there are no requests to time, so timing.js finds no store and times nothing.
export class AsyncLocalStorage {
  getStore() { return undefined }
  run(_store, callback, ...args) { return callback(...args) }
}
export default { AsyncLocalStorage }
