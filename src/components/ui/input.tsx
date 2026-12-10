import * as React from 'react'
import { cn } from '@/lib/utils'

/** @public Superficie vendorizada de shadcn/ui: la reintroduce cualquier `npx shadcn add`. */
export type InputProps = React.InputHTMLAttributes<HTMLInputElement>

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        // Sin esto iOS/Chrome muestran la barra de llave/tarjeta/dirección en todo input.
        // Login, registro y teléfono pasan su propio autoComplete y lo pisan.
        autoComplete="off"
        className={cn(
          // text-base (16px) en mobile: abajo de eso iOS zoomea al enfocar. md:text-sm
          // recupera la densidad de desktop. Ver globals.css y MASTER.md §3.
          'flex h-11 w-full md:h-10 rounded-lg border border-input bg-card px-3.5 py-2 text-base md:text-sm text-foreground ring-offset-background transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground/60 hover:border-muted-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:border-primary focus-visible:ring-offset-2 aria-invalid:border-destructive aria-invalid:focus-visible:border-destructive aria-invalid:focus-visible:ring-destructive disabled:cursor-not-allowed disabled:opacity-50',
          className,
        )}
        ref={ref}
        {...props}
      />
    )
  },
)
Input.displayName = 'Input'

export { Input }
