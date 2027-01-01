'use client'

import { useEffect, useState, useTransition } from 'react'
import { captureClientException } from '@/lib/sentry-client'
import { DecisionButtons } from '@/components/actions/decision-buttons'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Notice } from '@/components/ui/notice'
import { toast } from '@/hooks/use-toast'
import { formatArs } from '@/lib/format'
import type { GridBooking } from '@/lib/booking/grid-cells'
import type { ListRescheduleSlots, RescheduleBooking } from './BookingRescheduleDialog'

/**
 * Confirmación de "mover arrastrando" (el gesto vive en `useGridDrag`). Soltar
 * un turno sobre un hueco no lo mueve: abre esto, que pregunta al server si el
 * hueco sigue libre y cuánto vale esa franja, y recién ahí mueve con la MISMA
 * acción que el diálogo de Reprogramar. El precio sigue a la franja (decisión
 * de producto de `BookingRescheduleDialog`), así que un cambio de plata se avisa
 * ANTES, no en la caja.
 */

export type MoveRequest = {
  booking: GridBooking
  fromCourtName: string
  toCourtId: string
  toCourtName: string
  date: string
  timeStart: string
  timeEnd: string
}

type Lookup =
  | { status: 'ok'; price: number | null; available: boolean; listed: boolean }
  | { status: 'error'; message: string }

type Props = {
  request: MoveRequest
  listSlotsAction: ListRescheduleSlots
  rescheduleAction: RescheduleBooking
  onClose: () => void
  onSuccess: () => void
}

function bookingLabel(b: GridBooking): string {
  if (b.guestName) return b.guestName
  if (b.playerFirstName) return `${b.playerFirstName} ${b.playerLastName ?? ''}`.trim()
  return 'Turno'
}

export function BookingMoveDialog({
  request,
  listSlotsAction,
  rescheduleAction,
  onClose,
  onSuccess,
}: Props) {
  const { booking, toCourtId, date, timeStart, timeEnd } = request
  const [lookup, setLookup] = useState<Lookup | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  useEffect(() => {
    // `alive`: el diálogo puede cerrarse (o cambiar el destino) con la consulta
    // en vuelo; la respuesta tardía no debe pisar el estado nuevo.
    let alive = true
    void (async () => {
      try {
        const res = await listSlotsAction({ courtId: toCourtId, date })
        if (!alive) return
        if (!res.success) {
          setLookup({ status: 'error', message: res.error })
          return
        }
        const slot = res.slots.find((s) => s.timeStart === timeStart)
        // Sin el hueco en la lista = el día no acepta reservas (fuera de los
        // días de anticipación); con el hueco no disponible = ya lo ocuparon.
        setLookup({
          status: 'ok',
          price: slot?.price ?? null,
          available: slot?.available ?? false,
          listed: slot !== undefined,
        })
      } catch (err) {
        captureClientException(err)
        if (alive) {
          setLookup({
            status: 'error',
            message: 'No pudimos revisar el horario. Revisá tu conexión.',
          })
        }
      }
    })()
    return () => {
      alive = false
    }
  }, [listSlotsAction, toCourtId, date, timeStart])

  // Una sesión de abonado conserva el precio del contrato (el server lo impone).
  const keepsContractPrice = booking.type === 'fixed'
  const priceDelta =
    !keepsContractPrice && lookup?.status === 'ok' && lookup.price != null
      ? lookup.price - booking.priceSnapshot
      : 0
  const unavailable = lookup?.status === 'ok' && !lookup.available

  function confirm() {
    setError(null)
    startTransition(async () => {
      try {
        const res = await rescheduleAction({
          bookingId: booking.id,
          courtId: toCourtId,
          date,
          timeStart,
          timeEnd,
        })
        if (!res.success) {
          startTransition(() => setError(res.error ?? 'No se pudo mover el turno.'))
          return
        }
        toast({
          title: 'Turno movido',
          description: res.priceChanged
            ? `El precio cambió a ${formatArs(res.booking?.priceSnapshot ?? booking.priceSnapshot)}.`
            : undefined,
          variant: 'success',
        })
        onSuccess()
      } catch (err) {
        captureClientException(err)
        startTransition(() =>
          setError('No se pudo mover el turno. Revisá tu conexión e intentá de nuevo.'),
        )
      }
    })
  }

  const lookingUp = lookup === null

  return (
    <Dialog open onOpenChange={(v) => !v && !isPending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>¿Mover el turno de {bookingLabel(booking)}?</DialogTitle>
        </DialogHeader>

        <DialogBody>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
            <dt className="text-muted-foreground">Ahora</dt>
            <dd className="font-medium tabular-nums">
              {request.fromCourtName} · {booking.timeStart}–{booking.timeEnd}
            </dd>
            <dt className="text-muted-foreground">Pasa a</dt>
            <dd className="font-semibold tabular-nums">
              {request.toCourtName} · {timeStart}–{timeEnd}
            </dd>
          </dl>

          {lookingUp && <p className="text-sm text-muted-foreground">Revisando el horario…</p>}

          {unavailable && (
            <Notice tone="error">
              {lookup.listed
                ? 'Ese horario ya no está libre.'
                : 'Ese día todavía no acepta reservas. Usá Reprogramar para elegir otra fecha.'}
            </Notice>
          )}

          {lookup?.status === 'error' && <Notice tone="error">{lookup.message}</Notice>}

          {keepsContractPrice && (
            <Notice tone="info">
              Turno fijo: se mueve solo este turno y sigue costando{' '}
              {formatArs(booking.priceSnapshot)}.
            </Notice>
          )}

          {priceDelta !== 0 && lookup?.status === 'ok' && (
            <Notice tone="warning">
              El precio pasa de {formatArs(booking.priceSnapshot)} a{' '}
              {formatArs(lookup.price ?? booking.priceSnapshot)} ({priceDelta > 0 ? '+' : ''}
              {formatArs(priceDelta)}): esa franja tiene otra tarifa.
            </Notice>
          )}

          {booking.playerFirstName && (
            <p className="text-xs text-muted-foreground">
              Le mandamos un mail al jugador con el cambio.
            </p>
          )}
        </DialogBody>

        {/* Sí o no (rediseño de botones 2026-12-03), igual que Reprogramar. */}
        <DialogFooter>
          {error && <Notice tone="error">{error}</Notice>}
          <DecisionButtons
            no={{ label: 'No mover', onClick: onClose }}
            yes={{
              label: 'Mover turno',
              onClick: confirm,
              disabled: lookup?.status !== 'ok' || unavailable,
              pending: isPending,
              pendingLabel: 'Moviendo…',
            }}
          />
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
