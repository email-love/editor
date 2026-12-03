import { forwardRef } from 'react'

export const Button = forwardRef(function Button({ variant = 'secondary', className = '', type = 'button', ...props }, ref) {
  return <button ref={ref} type={type} className={`ui-button ui-button-${variant} ${className}`} {...props} />
})
