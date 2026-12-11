'use client'

import * as React from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { XIcon } from '@phosphor-icons/react/ssr'
import { cn } from '@/lib/utils'
import { useSheetGestures } from './use-sheet-gestures'

const Dialog = DialogPrimitive.Root
const DialogTrigger = DialogPrimitive.Trigger
const DialogPortal = DialogPrimitive.Portal
const DialogClose = DialogPrimitive.Close

const DialogOverlay = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    className={cn(
      'fixed inset-0 z-40 bg-black/50 dark:bg-black/70 backdrop-blur-xs data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0',
      className,
    )}
    {...props}
  />
))
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName

/**
 * El molde de los modales del panel (`docs/decisions/2026-12-04-molde-modales.md`):
 *
 * - **Teléfono:** hoja que sale desde abajo, con manija, esquinas de 20 px arriba y el área segura
 *   abajo. Sube con el teclado y se cierra deslizándola (`useSheetGestures`). El alto tope deja ver
 *   un poco de la pantalla de atrás.
 * - **Desde `md`:** centrado, con el fundido y el zoom de antes; o panel lateral (`placement`).
 *
 * Por dentro es una columna: `DialogHeader` (fija), `DialogBody` (con scroll) y `DialogFooter`
 * (fijo, con los botones). Los tres son opcionales; un modal de trabajo (Vender) arma lo suyo.
 */
const phoneSheetClass = cn(
  // El área segura de abajo la pone la hoja, no el pie: así la respetan también las que no tienen
  // pie (listas, Cobrar turnos, Sumar cantina).
  'fixed inset-x-0 bottom-[var(--dialog-kb,0px)] z-50 flex max-h-[calc(var(--dialog-vh,100dvh)-2.5rem)] flex-col rounded-t-[20px] border-t border-border bg-popover/95 pb-[env(safe-area-inset-bottom)] text-popover-foreground shadow-2xl outline-hidden backdrop-blur-md md:pb-0',
  'duration-300 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:duration-200 data-[state=open]:slide-in-from-bottom data-[state=closed]:slide-out-to-bottom',
)

/**
 * Dónde va desde `md` (en el teléfono siempre es la hoja de abajo):
 * - `center`: el modal centrado, con el fundido y el zoom de antes.
 * - `right` / `left`: panel lateral de alto completo (Ayuda a la derecha; el menú "Más" de la
 *   tablet a la izquierda). El ancho lo pone quien lo usa.
 */
const PLACEMENT = {
  center: cn(
    'md:inset-x-auto md:bottom-auto md:left-1/2 md:top-1/2 md:max-h-[85dvh] md:max-w-[calc(100%-2rem)] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-2xl md:border md:duration-200',
    'md:data-[state=open]:slide-in-from-bottom-[0px] md:data-[state=closed]:slide-out-to-bottom-[0px] md:data-[state=open]:fade-in-0 md:data-[state=closed]:fade-out-0 md:data-[state=open]:zoom-in-95 md:data-[state=closed]:zoom-out-95',
  ),
  right: cn(
    'md:inset-x-auto md:top-0 md:right-0 md:bottom-0 md:max-h-none md:max-w-[92vw] md:rounded-none md:border-t-0 md:border-l',
    'md:data-[state=open]:slide-in-from-bottom-[0px] md:data-[state=closed]:slide-out-to-bottom-[0px] md:data-[state=open]:slide-in-from-right md:data-[state=closed]:slide-out-to-right',
  ),
  left: cn(
    'md:inset-x-auto md:top-0 md:left-0 md:bottom-0 md:max-h-none md:max-w-[85vw] md:rounded-none md:border-t-0 md:border-r',
    'md:data-[state=open]:slide-in-from-bottom-[0px] md:data-[state=closed]:slide-out-to-bottom-[0px] md:data-[state=open]:slide-in-from-left md:data-[state=closed]:slide-out-to-left',
  ),
} as const

/**
 * Anchos desde `md` (en el teléfono la hoja ocupa todo el ancho):
 * - `default` 480 px: confirmar, cargar un dato, listas.
 * - `wide` 672 px: el cobro de un turno (los dos equipos lado a lado) y registrar un movimiento.
 * - `work`: el que pone el modal (Vender, Cobrar varios, Sumar cantina, Producto).
 */
const SIZE = {
  default: 'md:w-[30rem]',
  wide: 'md:w-[42rem]',
  work: '',
} as const

/**
 * El modal de antes, para lo que queda fuera del molde: el ingreso del portal (`LoginGate`), que
 * arma su vidrio encima de estas clases. Anclado arriba en el teléfono (con el teclado de iOS, un
 * modal centrado dejaba el botón detrás) y centrado desde `md`.
 */
const classicContentClass =
  'fixed left-[50%] top-4 z-50 grid w-[calc(100%-2rem)] max-w-xl max-h-[calc(100dvh-2rem)] overflow-y-auto translate-x-[-50%] translate-y-0 gap-4 border border-border bg-popover/95 p-6 text-popover-foreground shadow-2xl backdrop-blur-md duration-200 md:top-[50%] md:translate-y-[-50%] md:max-h-[90dvh] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 rounded-2xl'

type DialogContentProps = React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
  size?: keyof typeof SIZE
  placement?: keyof typeof PLACEMENT
  /** Clases del fondo oscuro (el menú "Más" lo esconde desde `lg`, donde está el riel). */
  overlayClassName?: string
  /** `classic`: el modal de antes, sin hoja (solo el portal). */
  layout?: 'sheet' | 'classic'
  /** Sin la X: el contenido trae su propia salida. */
  hideClose?: boolean
}

function mergeRefs<T>(...refs: Array<React.Ref<T> | undefined>) {
  return (node: T | null) => {
    for (const ref of refs) {
      if (typeof ref === 'function') ref(node)
      else if (ref) (ref as React.RefObject<T | null>).current = node
    }
  }
}

const DialogContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  DialogContentProps
>(
  (
    {
      className,
      children,
      size = 'default',
      placement = 'center',
      layout = 'sheet',
      hideClose = false,
      overlayClassName,
      ...props
    },
    ref,
  ) => {
    const contentRef = React.useRef<HTMLDivElement | null>(null)
    // Estable entre renders: un ref de callback nuevo en cada render se vuelve a llamar siempre.
    const setRefs = React.useMemo(() => mergeRefs(ref, contentRef), [ref])
    const closeRef = React.useRef<HTMLButtonElement | null>(null)
    const sheet = layout === 'sheet'
    return (
      <DialogPortal>
        <DialogOverlay className={overlayClassName} />
        <DialogPrimitive.Content
          ref={setRefs}
          // Sin description por default: silencia el warning de Radix; el spread
          // de props abajo gana si el caller pasa su propio aria-describedby.
          aria-describedby={undefined}
          data-dialog-sheet={sheet ? '' : undefined}
          className={cn(
            sheet ? [phoneSheetClass, PLACEMENT[placement], SIZE[size]] : classicContentClass,
            className,
          )}
          {...props}
        >
          {sheet ? <SheetGestures contentRef={contentRef} closeRef={closeRef} /> : null}
          {sheet ? (
            <div
              aria-hidden
              data-dialog-drag-handle=""
              className="flex h-4 shrink-0 touch-none justify-center pt-2 md:hidden"
            >
              <span className="h-1.5 w-10 rounded-full bg-muted-foreground/40" />
            </div>
          ) : null}
          {children}
          {/* La X va al final del DOM, como siempre: el foco al abrir cae en el primer control del
            contenido y no en cerrar. Se dibuja arriba a la derecha, en el círculo gris de 48 px
            (40 desde `md`) del rediseño de botones; la cabecera le deja el lugar. */}
          {hideClose ? null : sheet ? (
            <DialogPrimitive.Close
              ref={closeRef}
              className="absolute top-5 right-3 grid size-12 place-items-center rounded-full bg-secondary text-secondary-foreground transition-colors hover:bg-secondary/80 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none md:top-4 md:right-4 md:size-10"
            >
              <XIcon aria-hidden className="size-5" />
              <span className="sr-only">Cerrar</span>
            </DialogPrimitive.Close>
          ) : (
            <DialogPrimitive.Close className="absolute right-4 top-4 rounded-lg p-1 opacity-70 ring-offset-background transition-opacity hover:bg-muted/40 hover:opacity-100 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none">
              <XIcon className="h-4 w-4" />
              <span className="sr-only">Cerrar</span>
            </DialogPrimitive.Close>
          )}
        </DialogPrimitive.Content>
      </DialogPortal>
    )
  },
)
DialogContent.displayName = DialogPrimitive.Content.displayName

function SheetGestures({
  contentRef,
  closeRef,
}: {
  contentRef: React.RefObject<HTMLDivElement | null>
  closeRef: React.RefObject<HTMLButtonElement | null>
}) {
  useSheetGestures(contentRef, closeRef)
  return null
}

const ICON_TONE = {
  neutral: 'bg-muted text-foreground',
  money: 'bg-primary/10 text-emerald-700 dark:bg-primary/15 dark:text-emerald-300',
  danger: 'bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300',
  warning: 'bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
} as const

/**
 * La cabecera del molde. Dos formas, elegidas por el dueño por tipo de modal (2026-12-04):
 * - Sin `icon` (confirmar, cargar un dato, cobrar): título y texto centrados, línea abajo.
 *   `start` es un botón a la izquierda, a la altura de la X (el ⋯ del cobro).
 * - Con `icon` (listas, detalles y hojas): el ícono en un cuadrado de color a la izquierda y el
 *   título alineado a la izquierda.
 * Se puede tomar para deslizar la hoja hacia abajo en el teléfono.
 */
function DialogHeader({
  className,
  children,
  icon,
  tone = 'neutral',
  start,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & {
  icon?: React.ReactNode
  tone?: keyof typeof ICON_TONE
  start?: React.ReactNode
}) {
  if (icon) {
    return (
      <div
        data-dialog-drag-handle=""
        className={cn(
          'flex shrink-0 touch-none items-start gap-3 border-b border-border pt-2 pr-17 pb-4 pl-5 md:pt-5 md:pr-16 md:pl-6',
          className,
        )}
        {...props}
      >
        <span
          aria-hidden
          className={cn(
            'grid size-11 shrink-0 place-items-center rounded-xl [&>svg]:size-5',
            ICON_TONE[tone],
          )}
        >
          {icon}
        </span>
        {/* Un título solo queda a la altura del ícono; con texto, arranca arriba. */}
        <div className="flex min-h-11 min-w-0 flex-1 flex-col justify-center gap-1">{children}</div>
      </div>
    )
  }
  return (
    <div
      data-dialog-drag-handle=""
      className={cn(
        // Alto mínimo para que un título de una línea quede a la altura de la X y la línea de abajo
        // no la corte (48 px desde 20 en el teléfono; 40 desde 16 en la compu).
        'relative flex min-h-16 shrink-0 touch-none flex-col items-center justify-center gap-1 border-b border-border px-17 pt-1 pb-3 text-center md:min-h-18 md:px-16 md:pt-4 md:pb-4',
        className,
      )}
      {...props}
    >
      {start ? <div className="absolute top-1 left-3 md:top-4 md:left-4">{start}</div> : null}
      {children}
    </div>
  )
}
DialogHeader.displayName = 'DialogHeader'

const DialogTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    className={cn('text-lg leading-tight font-semibold tracking-tight text-foreground', className)}
    {...props}
  />
))
DialogTitle.displayName = DialogPrimitive.Title.displayName

/** El texto corto debajo del título: qué es, de quién, cuándo. Una o dos líneas. */
function DialogDescription({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('text-sm leading-relaxed text-muted-foreground', className)} {...props} />
  )
}
DialogDescription.displayName = 'DialogDescription'

/**
 * El contenido: lo único que scrollea. Sus hijos no se encogen (`[&>*]:shrink-0`): en una columna
 * flex, una vista previa con alto fijo o una tira con scroll horizontal se aplastaban en vez de
 * dejar scrollear el cuerpo.
 */
const DialogBody = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        'flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-5 py-4 md:px-6 [&>*]:shrink-0',
        className,
      )}
      {...props}
    />
  ),
)
DialogBody.displayName = 'DialogBody'

/**
 * Los botones, fijos abajo: blancos y separados con una sombra suave (`.dialog-footer`), sin línea
 * ni franja. Vacío no ocupa lugar (`empty:hidden`): el cobro lo usa de destino del deslizable.
 */
const DialogFooter = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        'dialog-footer flex shrink-0 flex-col gap-2 px-5 pt-3 pb-4 empty:hidden md:px-6 md:pb-5',
        className,
      )}
      {...props}
    />
  ),
)
DialogFooter.displayName = 'DialogFooter'

/** @public Superficie vendorizada de shadcn/ui: la reintroduce cualquier `npx shadcn add`. */
export {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogBody,
  DialogFooter,
  DialogClose,
}
