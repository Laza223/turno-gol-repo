'use client'

import { useEffect, useRef } from 'react'
import Link from 'next/link'
import { Button, buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { ACTION_BAR_CLASS } from './action-bar'
import { SIGNUP_BUTTON_CLASS, SIGNUP_TITLE_CLASS } from './signup-style'
import { WizardShell } from './WizardShell'

type Props = {
  /** Va en blanco: el degradé verde es solo del final del alta. */
  title: string
  description?: string
  children: React.ReactNode
  /** Texto del botón principal. Default "Siguiente". */
  nextLabel?: string
  /** Lo llama el botón principal y Enter. Si falta, la pantalla se resuelve sola (sin botón). */
  onNext?: () => void
  nextDisabled?: boolean
  isPending?: boolean
  /** Error para mostrar arriba del botón. */
  error?: string | null
  /** "Atrás" dentro de la misma ruta (entre pantallas). */
  onBack?: () => void
  /** "Atrás" hacia otra ruta del wizard. */
  backHref?: string
  /** Mueve el foco al título al montar: solo desde la segunda pantalla de una ruta. */
  focusHeading?: boolean
}

/** Id del error de la pantalla: los campos lo nombran en `aria-describedby`. Hay una sola pantalla a la vez. */
export const STEP_ERROR_ID = 'wizard-step-error'

/**
 * Una pregunta por pantalla. Título grande, el control, y abajo "Atrás" y
 * "Siguiente". En el celular la barra de acciones queda fija abajo, con blancos
 * táctiles de 44 px o más, para que el pulgar no tenga que buscar el botón. Desde
 * `md` vuelve a fluir debajo de la pregunta.
 *
 * El título es el `h2` al que `WizardChrome` manda el foco al cambiar de ruta.
 */
export function StepScreen({
  title,
  description,
  children,
  nextLabel = 'Siguiente',
  onNext,
  nextDisabled,
  isPending,
  error,
  onBack,
  backHref,
  focusHeading,
}: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (focusHeading) headingRef.current?.focus()
  }, [focusHeading])

  // El error va al final del contenido: en una pantalla larga del celular quedaba fuera de vista.
  const errorRef = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView({ block: 'nearest' })
  }, [error])

  const backClass = cn(buttonVariants({ variant: 'ghost' }), SIGNUP_BUTTON_CLASS, 'shrink-0')

  return (
    <WizardShell>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          if (!nextDisabled && !isPending) onNext?.()
        }}
        className="pb-24 md:pb-0"
      >
        <h2 ref={headingRef} tabIndex={-1} className={SIGNUP_TITLE_CLASS}>
          {title}
        </h2>
        {description && <p className="mt-2 text-base text-muted-foreground">{description}</p>}

        <div className="mt-7">{children}</div>

        {error && (
          <p
            ref={errorRef}
            id={STEP_ERROR_ID}
            role="alert"
            className="mt-4 scroll-mb-28 text-sm text-red-600 dark:text-red-400"
          >
            {error}
          </p>
        )}

        {(onNext || onBack || backHref) && (
          <div data-hide-while-typing="" data-action-bar="" className={ACTION_BAR_CLASS}>
            {onBack ? (
              <Button type="button" variant="ghost" className={backClass} onClick={onBack}>
                Atrás
              </Button>
            ) : backHref ? (
              <Link href={backHref} className={backClass}>
                Atrás
              </Link>
            ) : null}
            {onNext && (
              <Button
                type="submit"
                className={cn('flex-1', SIGNUP_BUTTON_CLASS)}
                isLoading={isPending}
                disabled={nextDisabled}
              >
                {nextLabel}
              </Button>
            )}
          </div>
        )}
      </form>
    </WizardShell>
  )
}
