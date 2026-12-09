'use client'

import * as React from 'react'
import * as ToastPrimitives from '@radix-ui/react-toast'
import { CheckCircleIcon, InfoIcon, WarningCircleIcon, XIcon } from '@phosphor-icons/react/ssr'
import type { Icon } from '@phosphor-icons/react'
import { buttonVariants } from '@/components/ui/button'
import { TONE_ICON } from '@/lib/status-tone'
import { cn } from '@/lib/utils'

const ToastProvider = ToastPrimitives.Provider

const ToastViewport = React.forwardRef<
  React.ElementRef<typeof ToastPrimitives.Viewport>,
  React.ComponentPropsWithoutRef<typeof ToastPrimitives.Viewport>
>(({ className, ...props }, ref) => (
  <ToastPrimitives.Viewport
    ref={ref}
    // BUG DE PRODUCCIÓN, no de las stories: `<Toaster/>` vive en el layout raíz,
    // hermano del portal de los diálogos. Cuando hay un Dialog abierto, Radix
    // llama `hideOthers()` y `aria-hidden` marca a todo el resto del árbol con
    // `data-aria-hidden="true"` — el viewport de toasts incluido. Resultado: un
    // toast disparado con un diálogo abierto queda INVISIBLE para lectores de
    // pantalla (y `getByRole` tampoco lo ve, que es cómo se detectó).
    //
    // `aria-hidden` whitelistea cualquier nodo con atributo `aria-live`, así que
    // basta con declararlo. Va en `"off"` a propósito: alcanza para matchear el
    // selector sin crear una live region nueva que duplique los anuncios de la
    // que Radix Toast ya maneja por su cuenta.
    aria-live="off"
    // En la compu va abajo a la derecha. En el teléfono del panel sube por arriba de la barra de
    // abajo, y con un modal abierto va arriba (globals.css, "Avisos del panel"). Dentro del portal
    // de vidrio bajan desde arriba (globals.css, "Avisos de vidrio").
    data-toast-viewport=""
    className={cn(
      'fixed bottom-0 right-0 z-100 flex max-h-dvh w-full flex-col gap-2 p-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] sm:max-w-[27rem] sm:p-4 sm:pb-[calc(env(safe-area-inset-bottom)+1rem)]',
      className,
    )}
    {...props}
  />
))
ToastViewport.displayName = ToastPrimitives.Viewport.displayName

/**
 * Cartelito que se va (decisión del dueño, 2026-12-04, `docs/decisions/2026-12-04-avisos.md`):
 * tarjeta blanca para las tres variantes; el tono va solo en el círculo del ícono (`ToastIcon`).
 * Al ser opaca, el contraste no depende de qué haya atrás (un toast puede salir encima del velo de
 * un diálogo).
 */
type ToastVariant = 'default' | 'success' | 'destructive'

const Toast = React.forwardRef<
  React.ElementRef<typeof ToastPrimitives.Root>,
  React.ComponentPropsWithoutRef<typeof ToastPrimitives.Root> & { variant?: ToastVariant | null }
>(({ className, variant, ...props }, ref) => (
  <ToastPrimitives.Root
    ref={ref}
    data-toast=""
    data-variant={variant ?? 'default'}
    className={cn(
      'group pointer-events-auto relative flex w-full items-center gap-3 overflow-hidden rounded-2xl border border-border bg-card py-2.5 pr-1.5 pl-3 text-foreground shadow-lg transition-all data-[state=open]:animate-in data-[state=closed]:animate-out data-[swipe=end]:animate-out data-[state=closed]:fade-out-80 data-[state=closed]:slide-out-to-right-full data-[state=open]:slide-in-from-bottom-4 data-[swipe=end]:translate-x-(--radix-toast-swipe-end-x) data-[swipe=move]:translate-x-(--radix-toast-swipe-move-x) data-[swipe=move]:transition-none',
      // La rayita de color de la izquierda ya no va en el panel; solo la muestra el portal de vidrio
      // (globals.css, "Avisos de vidrio"), que sigue como estaba.
      "before:absolute before:inset-y-0 before:left-0 before:hidden before:w-1 before:bg-linear-to-b before:content-['']",
      variant === 'destructive'
        ? 'before:from-red-500 before:to-red-600'
        : 'before:from-emerald-500 before:to-teal-600',
      className,
    )}
    {...props}
  />
))
Toast.displayName = ToastPrimitives.Root.displayName

const TOAST_ICON: Record<ToastVariant, { icon: Icon; circle: string; ink: string }> = {
  default: { icon: InfoIcon, circle: 'bg-muted', ink: TONE_ICON.neutral },
  // Tintes opacos en claro: uno translúcido sobre el velo de un diálogo queda turbio.
  success: {
    icon: CheckCircleIcon,
    circle: 'bg-emerald-50 dark:bg-success/15',
    ink: TONE_ICON.success,
  },
  destructive: {
    icon: WarningCircleIcon,
    circle: 'bg-red-50 dark:bg-destructive/15',
    ink: TONE_ICON.destructive,
  },
}

/** El ícono del tono en un círculo de 36 px: verde éxito, rojo error, gris el neutro. */
function ToastIcon({ variant }: { variant?: ToastVariant | null }) {
  const { icon: Icon, circle, ink } = TOAST_ICON[variant ?? 'default']
  return (
    <span
      aria-hidden="true"
      data-toast-icon=""
      className={cn('grid size-9 shrink-0 place-items-center rounded-full', circle)}
    >
      <Icon className={cn('size-[18px]', ink)} />
    </span>
  )
}

const ToastAction = React.forwardRef<
  React.ElementRef<typeof ToastPrimitives.Action>,
  React.ComponentPropsWithoutRef<typeof ToastPrimitives.Action>
>(({ className, ...props }, ref) => (
  <ToastPrimitives.Action
    ref={ref}
    // "Deshacer" es el botón de contorno del rediseño (48 px en el teléfono, 40 desde `md`).
    className={buttonVariants({
      variant: 'outline',
      size: 'sm',
      className: cn('shrink-0', className),
    })}
    {...props}
  />
))
ToastAction.displayName = ToastPrimitives.Action.displayName

const ToastClose = React.forwardRef<
  React.ElementRef<typeof ToastPrimitives.Close>,
  React.ComponentPropsWithoutRef<typeof ToastPrimitives.Close>
>(({ className, ...props }, ref) => (
  <ToastPrimitives.Close
    ref={ref}
    // 44 px en el teléfono (el piso táctil), 36 desde `md`.
    className={cn(
      'grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring md:size-9',
      className,
    )}
    aria-label="Cerrar"
    toast-close=""
    {...props}
  >
    <XIcon className="h-4 w-4" aria-hidden="true" />
  </ToastPrimitives.Close>
))
ToastClose.displayName = ToastPrimitives.Close.displayName

const ToastTitle = React.forwardRef<
  React.ElementRef<typeof ToastPrimitives.Title>,
  React.ComponentPropsWithoutRef<typeof ToastPrimitives.Title>
>(({ className, ...props }, ref) => (
  <ToastPrimitives.Title
    ref={ref}
    data-toast-title=""
    className={cn('text-sm font-semibold', className)}
    {...props}
  />
))
ToastTitle.displayName = ToastPrimitives.Title.displayName

const ToastDescription = React.forwardRef<
  React.ElementRef<typeof ToastPrimitives.Description>,
  React.ComponentPropsWithoutRef<typeof ToastPrimitives.Description>
>(({ className, ...props }, ref) => (
  <ToastPrimitives.Description
    ref={ref}
    // El portal de vidrio la vuelve al color del texto (globals.css, "Avisos de vidrio").
    data-toast-description=""
    className={cn('text-[13px] leading-snug text-muted-foreground', className)}
    {...props}
  />
))
ToastDescription.displayName = ToastPrimitives.Description.displayName

type ToastProps = React.ComponentPropsWithoutRef<typeof Toast>

export {
  type ToastProps,
  ToastProvider,
  ToastViewport,
  Toast,
  ToastTitle,
  ToastDescription,
  ToastAction,
  ToastClose,
  ToastIcon,
}
