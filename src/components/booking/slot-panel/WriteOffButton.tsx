'use client'

import { useState } from 'react'
import * as Sentry from '@sentry/nextjs'
import { MinusCircleIcon } from '@phosphor-icons/react/ssr'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { toast } from '@/hooks/use-toast'
import { formatArs } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { ActionResult } from '@/shared/types/action-result'
import type { WriteOffActions } from './actions'

/**
 * "Dar por perdido": el staff resigna lo que falta de un turno ya jugado.
 * Secundario y sin relleno a propósito: el botón de arriba es cobrar, y esto
 * solo se toca a conciencia (pide confirmación). El "Deshacer" vive SOLO en el
 * aviso de éxito (docs/decisions/2026-11-07-cobrar-varios-y-dar-por-perdido.md).
 *
 * Las acciones llegan por prop, nunca por import: rompe Storybook.
 */
type WriteOffProps = {
  bookingId: string
  /** Lo que falta: es lo que se manda como `expectedPendingCents`. */
  pendingCents: number
  /** Lo que ya entró: con eso se cierra el turno. */
  paidCents: number
  actions: WriteOffActions
  /** Se dio por perdido (`cents` > 0) o se deshizo (0): el caller refresca. */
  onDone: (writtenOffCents: number) => void
}

/**
 * La confirmación de "No pagó", controlada desde afuera: la abre el botón de abajo
 * o, en la Caja Rápida, el menú ⋯ del cobro.
 */
export function WriteOffConfirm({
  open,
  onOpenChange,
  bookingId,
  pendingCents,
  paidCents,
  actions,
  onDone,
}: WriteOffProps & { open: boolean; onOpenChange: (open: boolean) => void }) {
  async function undo() {
    try {
      const res = await actions.undoWriteOffAction({ bookingId })
      if (!res.success) {
        toast({ title: res.error ?? 'No se pudo deshacer.', variant: 'destructive' })
        return
      }
      toast({ title: 'Se deshizo', variant: 'success' })
      onDone(0)
    } catch (err) {
      Sentry.captureException(err)
      toast({ title: 'No se pudo deshacer.', variant: 'destructive' })
    }
  }

  async function confirm(): Promise<ActionResult> {
    const res = await actions.writeOffBookingAction({
      bookingId,
      expectedPendingCents: pendingCents,
    })
    if (!res.success) return res
    toast({
      title: `Anotado: no pagó ${formatArs(res.amount)}`,
      variant: 'success',
      action: { label: 'Deshacer', onClick: () => void undo() },
    })
    onDone(res.amount)
    return { success: true }
  }

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`¿No pagó ${formatArs(pendingCents)}?`}
      description={`El turno se cierra con lo que entró (${formatArs(paidCents)}). Esos ${formatArs(pendingCents)} quedan como pérdida: no se suman a la caja.`}
      confirmLabel="Sí, no pagó"
      cancelLabel="Volver"
      onConfirm={confirm}
    />
  )
}

export function WriteOffButton({
  disabled = false,
  className,
  variant = 'outline',
  ...props
}: WriteOffProps & {
  disabled?: boolean
  className?: string
  /** `link`: chico, al lado de "Otro monto" (Cobrar varios, G8). */
  variant?: 'outline' | 'link'
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      {/* Contorno fino (3B) o link: secundario, abre la confirmación. */}
      <Button
        type="button"
        variant={variant}
        onClick={() => setOpen(true)}
        disabled={disabled}
        className={cn(variant === 'outline' && 'w-full', className)}
      >
        {variant === 'outline' && <MinusCircleIcon aria-hidden />}
        No pagó
      </Button>
      <WriteOffConfirm open={open} onOpenChange={setOpen} {...props} />
    </>
  )
}
