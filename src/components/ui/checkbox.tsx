import * as React from 'react'
import { CheckIcon } from '@phosphor-icons/react/ssr'
import { cn } from '@/lib/utils'

type CheckboxProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'size'>

/**
 * Casilla del panel. Es un `<input type="checkbox">` de verdad (entra en el `FormData`, se tilda
 * con la barra espaciadora y con el rótulo), pero dibujada por el sistema y no por el navegador:
 * 20 px, esquina de 4 px, borde de 3:1 contra la tarjeta (WCAG 1.4.11) y el tilde del verde de
 * marca. Va dentro de un `<label>` de 44 px de alto, que es lo que se toca en el teléfono.
 */
const Checkbox = React.forwardRef<HTMLInputElement, CheckboxProps>(
  ({ className, ...props }, ref) => {
    return (
      <span className="relative inline-flex size-5 shrink-0">
        <input
          type="checkbox"
          ref={ref}
          className={cn(
            'peer size-5 shrink-0 cursor-pointer appearance-none rounded border border-muted-foreground bg-card transition-colors checked:border-primary checked:bg-primary focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ring-offset-background aria-invalid:border-destructive disabled:cursor-not-allowed disabled:opacity-50',
            className,
          )}
          {...props}
        />
        <CheckIcon
          aria-hidden
          weight="bold"
          className="pointer-events-none absolute inset-0 m-auto size-3.5 text-primary-foreground opacity-0 peer-checked:opacity-100"
        />
      </span>
    )
  },
)
Checkbox.displayName = 'Checkbox'

export { Checkbox }
