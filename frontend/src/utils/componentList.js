// Sections imported from a Figma frame can stay inside their own template or email.
// They still render there; they just aren't offered in component lists elsewhere.
export const inComponentList = component => component?.source?.listed !== false
