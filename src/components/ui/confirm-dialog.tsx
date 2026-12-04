'use client'

import type { ActionResult } from '@/shared/types/action-result'
import { DecisionButtons } from '@/components/actions/decision-buttons'
import { SlideToConfirm } from '@/components/actions/slide-to-confirm'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useConfirmAction } from './use-confirm-action'

export type ConfirmDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: React.ReactNode
  /** Lista de consecuencias concretas (con montos/plazos reales, no genéricas —
   *  visión v2 §6.2: "una confirmación que no informa entrena el click ciego").
   *  Reemplaza el `<ul><li>` que cada caller armaba a mano dentro de `description`. */
  consequences?: string[]
  /** Campos extra (motivo, radios de reembolso, etc.) entre la descripción y el footer. El padre controla su estado. */
  children?: React.ReactNode
  confirmLabel?: string
  cancelLabel?: string
  /** 'destructive' → la confirmación va en rojo y, salvo `confirmStyle="buttons"`, se desliza. */
  variant?: 'default' | 'destructive'
  /**
   * Cómo se confirma (rediseño de botones 2026-12-02). Por defecto lo decide `variant`:
   * - `destructive` → `slide`: lo que no tiene vuelta atrás se confirma deslizando el círculo
   *   rojo (`SlideToConfirm`); el cancelar queda aparte, debajo.
   * - `default` → `buttons`: dos píldoras de sí o no (`DecisionButtons`).
   * Un destructivo liviano y reversible (pausar, sacar de una lista) pide `buttons` a mano.
   */
  confirmStyle?: 'slide' | 'buttons'
  /**
   * El ícono del "sí": en el botón con mouse del deslizable, o al lado de la palabra en las dos
   * píldoras (ahí `null` lo saca). Por defecto, una flecha o un tilde.
   */
  confirmIcon?: React.ReactNode | null
  /** Segunda línea del deslizable ("y dar por jugado"). */
  confirmDetail?: string
  /** Type-to-confirm: si está seteado, confirmar queda deshabilitado hasta que se escriba exactamente esta frase. */
  confirmationPhrase?: string
  /** Cómo se compara lo escrito: 'exact' (default, tal cual) o 'email' (sin mayúsculas ni espacios de más; el campo se arma para tipear un email). */
  phraseMatch?: 'exact' | 'email'
  /** Apaga el botón de confirmar mientras el que llama no puede decir qué va a pasar. */
  disableConfirm?: boolean
  /** Handler async. Devolvé `{ success:false, error }` para mantener el diálogo
   *  abierto y mostrar el error; `void` o `{ success:true }` cierra. El tipo es
   *  la unión discriminada compartida a propósito: con la versión laxa
   *  (`{ success: boolean; error?: string }`) que este archivo declaraba inline,
   *  un `{ success:false }` sin motivo compilaba y el usuario terminaba viendo
   *  el fallback genérico en vez del error real. */
  onConfirm: () => Promise<ActionResult | void>
}

/** Hasta acá un texto entra en dos renglones centrados debajo del título en el teléfono. */
const SHORT_DESCRIPTION_CHARS = 90

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  consequences,
  children,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  variant = 'default',
  confirmStyle,
  confirmIcon,
  confirmDetail,
  confirmationPhrase,
  phraseMatch = 'exact',
  disableConfirm = false,
  onConfirm,
}: ConfirmDialogProps) {
  const {
    isPending,
    error,
    typed,
    setTyped,
    isEmailMatch,
    phraseOk,
    confirmDisabled,
    handleOpenChange,
    handleConfirm,
  } = useConfirmAction({ onOpenChange, onConfirm, confirmationPhrase, phraseMatch })

  const destructive = variant === 'destructive'
  // El modo email (la baja de cuenta del portal) conserva sus dos botones apilados.
  const slide = !isEmailMatch && (confirmStyle ?? (destructive ? 'slide' : 'buttons')) === 'slide'
  // La cabecera lleva un texto corto, centrado (molde 2026-12-04). Una explicación más larga, o
  // armada con marcas, va al cuerpo alineada a la izquierda, donde se lee mejor.
  const shortDescription =
    typeof description === 'string' && description.length <= SHORT_DESCRIPTION_CHARS
  const bodyDescription = description && !shortDescription ? description : null
  const hasBody = Boolean(
    bodyDescription || (consequences && consequences.length > 0) || children || confirmationPhrase,
  )

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {shortDescription ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>
        {hasBody ? (
          <DialogBody>
            {bodyDescription ? (
              <div className="text-sm leading-relaxed text-muted-foreground">{bodyDescription}</div>
            ) : null}
            {consequences && consequences.length > 0 ? (
              <ul className="list-disc space-y-1 pl-4 text-sm leading-relaxed text-muted-foreground">
                {consequences.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            ) : null}
            {children}
            {confirmationPhrase ? (
              <div className="space-y-1">
                <label
                  htmlFor="confirm-phrase"
                  className={`${isEmailMatch ? 'text-sm' : 'text-xs'} font-medium text-foreground`}
                >
                  Escribí{' '}
                  <span className={`font-mono font-semibold${isEmailMatch ? ' break-all' : ''}`}>
                    {confirmationPhrase}
                  </span>{' '}
                  para confirmar
                </label>
                <input
                  id="confirm-phrase"
                  type="text"
                  autoComplete="off"
                  {...(isEmailMatch
                    ? {
                        inputMode: 'email' as const,
                        autoCapitalize: 'none',
                        autoCorrect: 'off',
                        spellCheck: false,
                      }
                    : {})}
                  {...(isEmailMatch && !phraseOk
                    ? { 'aria-describedby': 'confirm-phrase-help' }
                    : {})}
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  // F-008 (QA prod 2026-08-17): text-base md:text-sm, no text-sm plano — el piso de
                  // 16px de globals.css ya lo cubre en producción, pero el primitivo no debe mentir
                  // sobre su tamaño (mismo criterio que ui/input.tsx).
                  className="h-11 md:h-10 w-full rounded-md border border-input bg-card text-foreground px-3 text-base md:text-sm focus:border-primary focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                />
              </div>
            ) : null}
            {isEmailMatch && confirmationPhrase && !phraseOk ? (
              <p id="confirm-phrase-help" className="text-sm text-muted-foreground">
                El botón se activa cuando escribís el email completo.
              </p>
            ) : null}
          </DialogBody>
        ) : null}
        <DialogFooter>
          {/* El error va pegado a los botones, siempre a la vista aunque el cuerpo scrollee.
              red-700/red-300 (idiom de `status-tone.ts`), no `text-destructive`: el token es
              red-600 en los DOS temas y sobre la superficie oscura da 3.87:1. */}
          {error ? (
            <p role="alert" className="text-[13px] text-red-700 dark:text-red-300">
              {error}
            </p>
          ) : null}
          {slide ? (
            <>
              <SlideToConfirm
                tone={destructive ? 'danger' : 'primary'}
                label={confirmLabel}
                detail={confirmDetail}
                icon={confirmIcon ?? undefined}
                disabled={(confirmDisabled && !isPending) || disableConfirm}
                onConfirm={handleConfirm}
              />
              <Button
                type="button"
                variant="outline"
                className="w-full"
                disabled={isPending}
                onClick={() => handleOpenChange(false)}
              >
                {cancelLabel}
              </Button>
            </>
          ) : isEmailMatch ? (
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="outline"
                className="w-full sm:w-auto"
                disabled={isPending}
                onClick={() => handleOpenChange(false)}
              >
                {cancelLabel}
              </Button>
              {/* Deshabilitado no se desvanece (el 50 % medía < 4,5:1): lo dicen el cursor y el texto de ayuda. */}
              <Button
                type="button"
                variant={destructive ? 'destructive-solid' : 'default'}
                className={`w-full disabled:pointer-events-auto disabled:cursor-not-allowed disabled:opacity-100 sm:w-auto ${destructive ? 'disabled:hover:bg-destructive' : 'disabled:hover:bg-primary'}`}
                disabled={confirmDisabled || disableConfirm}
                onClick={() => void handleConfirm()}
              >
                {isPending ? 'Procesando…' : confirmLabel}
              </Button>
            </div>
          ) : (
            <DecisionButtons
              no={{ label: cancelLabel, onClick: () => handleOpenChange(false) }}
              yes={{
                label: confirmLabel,
                tone: destructive ? 'danger' : 'primary',
                onClick: () => void handleConfirm(),
                disabled: confirmDisabled || disableConfirm,
                pending: isPending,
                icon: confirmIcon,
              }}
            />
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
