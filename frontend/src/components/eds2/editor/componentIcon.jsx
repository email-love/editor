// Figma's component mark: four small diamonds arranged as one diamond.
const PATH = 'M8 1.2 10.6 3.8 8 6.4 5.4 3.8Z M3.8 5.4 6.4 8 3.8 10.6 1.2 8Z M12.2 5.4 14.8 8 12.2 10.6 9.6 8Z M8 9.6 10.6 12.2 8 14.8 5.4 12.2Z'

export function ComponentIcon({ size = 12, className = '' }) {
  return <svg className={className} width={size} height={size} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d={PATH} /></svg>
}

export const COMPONENT_ICON_URI = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='white'><path d='${PATH}'/></svg>`)}`
