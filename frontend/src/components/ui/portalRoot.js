import { createContext } from 'react'

/** Where dialogs are drawn: a ref to an element, or nothing for the page's body. The Editor SDK keeps them inside its editor. */
export const PortalRoot = createContext(null)
