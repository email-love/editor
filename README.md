# Email Love Editor

A drag-and-drop email editor you can put in your own app. People build emails from a design system's components, edit the words, pictures and styles in place, and you get email-ready HTML. It renders with MJML in the browser, the same way it renders on export.

It's the editor inside the [Email Love](https://www.emaillove.com) Builder, open source under the BSD 3-Clause licence. It comes with the Ultimate Email Design System ([free on Figma](https://www.figma.com/community/file/1247396968159079452)), 217 components, built in. The engine underneath is [@email-love/core](https://github.com/email-love/core).

```sh
npm install @email-love/editor react react-dom
```

```jsx
import EmailLoveEditor from '@email-love/editor'
import '@email-love/editor/style.css'

<div style={{ height: 720 }}>
  <EmailLoveEditor
    email={{ open: async () => savedDocument, save: async document => saveSomewhere(document) }}
    images={{ upload: async file => ({ url: await uploadSomewhere(file) }) }}
    onOpen={async session => console.log(await session.getHTML())}
  />
</div>
```

Without React of your own:

```js
import { mountEmailLoveEditor } from '@email-love/editor'

const editor = mountEmailLoveEditor(document.getElementById('editor'), { email, images })
const session = await editor.ready
const html = await session.getHTML()
```

React 18 is your app's own. The element needs a height. The renderer runs in a worker file that ships beside `index.js`; bundlers copy it for you. With Vite, also leave the package out of its development pre-bundling, or the worker isn't found while developing:

```js
// vite.config.js
export default { plugins: [react()], optimizeDeps: { exclude: ['@email-love/editor'] } }
```

To try it without an app: `npm run build`, serve this folder (`npx serve .`) and open `/demo/`.

## Your app keeps the data

The editor has no server and sends nothing anywhere. Your app decides where emails and pictures go:

| Option | |
| --- | --- |
| `email.open()` | Returns the saved document, or nothing |
| `email.save(document)` | Keeps it. Throw to have it tried again (1, 3 and 8 seconds later); throw an error with `retry: false` not to |
| `email.startFrom` | The document for an email with nothing saved yet. It isn't saved until it's changed |
| `images.upload(file)` | Returns `{ url, alt }` or the address. It must be https. `images.types` and `images.maxBytes` limit the file |
| `autosaveAfter` | Milliseconds after a change (2000); `null` to save only when asked |

Sending test emails, live co-editing, AI and accounts are not part of the editor. Add them in your own app if you want them: the session gives you the HTML, MJML and plain text to send, and every change through `onChange`.

## Design systems

| Option | |
| --- | --- |
| `designSystem` | `{ tokens, components }` ([Core's FORMAT.md](https://github.com/email-love/core/blob/main/FORMAT.md)). Leave it out for the Ultimate Email Design System, loaded only then |
| `components` | Your own components, in the same format, added to the design system's. One that can't be used is left out, and `onError` gets an error with `code: 'COMPONENT_PROBLEMS'` and `problems` |
| `modules` | The component keys people can add |
| `assetBase` | Where you serve the starter's pictures and the carousel, accordion and social icons. Default https://app.emaillove.com |

## The session

`onOpen(session)` gives you `save()`, `close()`, `getJSON()`, `upload(file)`, and `getHTML()`, `getMJML()` and `getText()`, which return promises. `session.subscribe(({ status, error }) => …)` reports `loading`, `load-failed`, `saved`, `unsaved`, `saving` and `save-failed`.

Other options: `readOnly`, `onChange(document)`, `onError(error)`.

`style.css` applies only inside the editor, and its dialogs open inside it too. The Inter font is used if your page has it.

## Building from source

```sh
npm install
npm run build   # dist/
npm test
```

The source keeps the folders it has in the Email Love Builder (`frontend/`, `shared/`, `packages/`), so changes can go back and forth. The editor's own code is in `frontend/src/components/eds2` and `frontend/src/sdk`; the renderer is `packages/core`, the same code as @email-love/core.

## Licence

BSD 3-Clause, Copyright Email Love LLC. `dist/THIRD_PARTY_NOTICES.md` lists the packages the build includes and their licences. The Email Love name and logo aren't covered by the licence.
