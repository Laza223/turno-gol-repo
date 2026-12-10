import * as React from 'react'
import { cn } from '@/lib/utils'

type TextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement>

/**
 * Campo de texto de varias líneas del panel: la misma caja que `Input` (borde, esquina de 8 px,
 * foco, error con `aria-invalid`, deshabilitado al 50 %) y la fuente de 16 px en el teléfono para
 * que iOS no haga zoom al enfocar (`text-base md:text-sm`). No se agranda a mano: el alto lo da
 * `rows` o un `min-h-*` del que lo usa.
 */
const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, ...props }, ref) => {
    return (
      <textarea
        // Sin esto iOS/Chrome muestran la barra de llave/tarjeta/dirección en todo campo.
        autoComplete="off"
        className={cn(
          'flex w-full resize-none rounded-lg border border-input bg-card px-3.5 py-2.5 text-base md:text-sm text-foreground ring-offset-background transition-colors placeholder:text-muted-foreground/60 hover:border-muted-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:border-primary focus-visible:ring-offset-2 aria-invalid:border-destructive aria-invalid:focus-visible:border-destructive aria-invalid:focus-visible:ring-destructive disabled:cursor-not-allowed disabled:opacity-50',
          className,
        )}
        ref={ref}
        {...props}
      />
    )
  },
)
Textarea.displayName = 'Textarea'

export { Textarea }
