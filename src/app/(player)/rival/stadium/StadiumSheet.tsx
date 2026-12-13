'use client'

import * as DialogPrimitive from '@radix-ui/react-dialog'
import { XIcon } from '@phosphor-icons/react/ssr'
import { type ReactNode, useLayoutEffect, useRef } from 'react'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { cn } from '@/lib/utils'
import { useStadiumClass } from './StadiumRoot'

/**
 * Hoja que se abre desde abajo sobre La cancha o Armar, con los tokens de Dark Stadium. Base: el
 * `Sheet` de Radix del repo (foco atrapado, Esc y scroll bloqueado). Al cerrar, el foco vuelve al
 * botón que la abrió: sin `Dialog.Trigger`, Radix lo manda a `<body>`.
 */
export function StadiumSheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  onOpenAutoFocus,
}: {
  /** Para mandar el foco inicial a otro lado (p. ej. "Volver" en una confirmación destructiva). */
  onOpenAutoFocus?: (event: Event) => void
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: ReactNode
  children: ReactNode
}) {
  const stadium = useStadiumClass()
  const returnTo = useRef<HTMLElement | null>(null)
  // Los efectos de layout corren antes que el de Radix que mete el foco en la hoja.
  useLayoutEffect(() => {
    if (open && document.activeElement instanceof HTMLElement) {
      returnTo.current = document.activeElement
    }
  }, [open])
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className={cn(stadium, 'rs-sheet mx-auto max-w-[480px]')}
        overlayClassName="bg-black/60"
        // Cierre propio de 44 px (el del Sheet base mide 24).
        hideClose
        {...(onOpenAutoFocus ? { onOpenAutoFocus } : {})}
        onCloseAutoFocus={(e) => {
          const el = returnTo.current
          returnTo.current = null
          // Si el botón ya no está (p. ej. "Turno reservado" tras desvincular), decide Radix.
          if (el?.isConnected) {
            e.preventDefault()
            el.focus()
          }
        }}
      >
        <DialogPrimitive.Close className="rs-sheet-close">
          <XIcon className="size-5" aria-hidden="true" />
          <span className="sr-only">Cerrar</span>
        </DialogPrimitive.Close>
        <SheetTitle asChild>
          <h2>{title}</h2>
        </SheetTitle>
        {description ? <p>{description}</p> : null}
        {children}
      </SheetContent>
    </Sheet>
  )
}
