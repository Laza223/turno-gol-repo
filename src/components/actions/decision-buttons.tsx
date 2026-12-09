'use client'

import { ArrowLeft, Check, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/** Dos renglones si la palabra no entra en media fila: nunca se corta ni se sale del diálogo. */
const HALF =
  'h-auto min-h-12 px-3 py-1.5 text-center leading-tight whitespace-normal md:h-auto md:min-h-10'

/** "Volver" lleva la flecha para atrás; cualquier otro "no" ("Cancelar", "Esta vez no"), la cruz. */
function defaultNoIcon(label: string): React.ReactNode {
  return label.startsWith('Volver') ? <ArrowLeft aria-hidden /> : <X aria-hidden />
}

/**
 * Decisión de sí o no (rediseño de botones 2026-12-02): dos píldoras del mismo ancho, una al lado
 * de la otra. El "no" va en gris y el "sí" relleno (verde, o rojo si es delicado), cada uno con su
 * ícono y su palabra: el color nunca es la única pista.
 *
 * Lo que mueve plata o no tiene vuelta atrás no va acá: se confirma con `SlideToConfirm`.
 */
export function DecisionButtons({
  no,
  yes,
  className,
}: {
  no: { label: string; onClick: () => void; disabled?: boolean; icon?: React.ReactNode }
  yes: {
    label: string
    onClick: () => void
    /** `danger`: el "sí" hace algo delicado pero con vuelta atrás (pausar una cancha, sacar un acceso). */
    tone?: 'primary' | 'danger'
    disabled?: boolean
    /** Mientras corre la acción: el "sí" muestra `pendingLabel` y los dos quedan apagados. */
    pending?: boolean
    pendingLabel?: string
    /** Por defecto un tilde; `null` = sin ícono (Lazar, 2026-12-03: "Aceptar" de RIVAL va sin ícono). */
    icon?: React.ReactNode | null
    className?: string
  }
  className?: string
}) {
  const yesIcon =
    yes.icon === undefined ? (
      <Check aria-hidden className="size-4.5 shrink-0" strokeWidth={2.5} />
    ) : (
      yes.icon
    )
  return (
    <div className={cn('grid grid-cols-2 gap-2.5', className)}>
      <Button
        type="button"
        variant="secondary"
        onClick={no.onClick}
        disabled={no.disabled || yes.pending}
        className={HALF}
      >
        {no.icon ?? defaultNoIcon(no.label)}
        {no.label}
      </Button>
      <Button
        type="button"
        variant={yes.tone === 'danger' ? 'destructive-solid' : 'default'}
        onClick={yes.onClick}
        disabled={yes.disabled || yes.pending}
        aria-busy={yes.pending || undefined}
        className={cn(HALF, yes.className)}
      >
        {/* Envuelto: el ícono va suelto, sin el círculo que `default` le pone al de un botón que abre algo. */}
        {yesIcon ? <span className="contents">{yesIcon}</span> : null}
        {yes.pending ? (yes.pendingLabel ?? 'Procesando…') : yes.label}
      </Button>
    </div>
  )
}
