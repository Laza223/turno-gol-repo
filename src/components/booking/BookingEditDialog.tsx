'use client'

import { useEffect, useMemo, useState, useTransition } from 'react'
import { captureClientException } from '@/lib/sentry-client'
import Link from 'next/link'
import { ArrowLeftIcon, ArrowRightIcon, CheckIcon } from '@phosphor-icons/react/ssr'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { FIELD_BOX } from '@/components/ui/form-field'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { PhoneInput } from '@/components/ui/phone-input'
import { SelectMenu } from '@/components/ui/select-menu'
import { MoneyInput } from '@/components/ui/money-input'
import { Notice } from '@/components/ui/notice'
import { choiceChipClass, SegmentedControl } from '@/components/ui/segmented-control'
import { toast } from '@/hooks/use-toast'
import { priceForRange } from '@/lib/booking/pricing'
import { formatDayHeader } from '@/lib/format'
import type { GridBooking } from '@/lib/booking/grid-cells'
import type { CourtPricingData } from '@/modules/courts/court.types'
import type { ActionResult } from '@/shared/types/action-result'
import { durationHours, endTimeOptions } from './create-modal/time-options'
import { slotsSubject, useHighPriceConfirm } from './use-high-price-confirm'

/**
 * Editar una reserva desde la grilla (D2, 2026-09-15): nombre/teléfono de
 * invitado, duración de un evento cargado por el staff y precio — sin mover
 * el turno (eso sigue siendo `BookingRescheduleDialog`).
 *
 * `guestPhone`/`createdByStaff` no viajan en `GridBooking` (no los necesita
 * el resto de la grilla, y sumarlos ensancharía Realtime): se piden recién acá,
 * al abrir, con `getDetailAction`. Mientras esa lectura no resuelve, el
 * formulario muestra un estado de carga en vez de arrancar con un teléfono
 * vacío que no es "sin teléfono" sino "todavía no lo sabemos".
 */

export type EditBookingDetail =
  | { success: true; guestPhone: string | null; createdByStaff: string | null }
  | { success: false; error: string }

export type GetBookingEditDetail = (bookingId: string) => Promise<EditBookingDetail>

export type EditBookingInput = {
  bookingId: string
  guestName?: string
  guestPhone?: string
  timeEnd?: string
  priceOverride?: number
}

export type EditBooking = (input: EditBookingInput) => Promise<ActionResult>

type PriceMode = 'priced' | 'free'

type Props = {
  /** El caller monta este diálogo SOLO cuando está abierto (mismo patrón que BookingRescheduleDialog). */
  open: boolean
  onOpenChange: (open: boolean) => void
  booking: GridBooking
  /** Todas las reservas del día (todas las canchas) — se filtran acá por cancha y turno propio. */
  dayBookings: GridBooking[]
  daySlots: string[]
  /** Sin esto no hay sugerido al cambiar la duración: el admin escribe el precio a mano. */
  pricing?: CourtPricingData
  getDetailAction: GetBookingEditDetail
  editAction: EditBooking
  onSuccess: () => void
}

export function BookingEditDialog({
  open,
  onOpenChange,
  booking,
  dayBookings,
  daySlots,
  pricing,
  getDetailAction,
  editAction,
  onSuccess,
}: Props) {
  const [detail, setDetail] = useState<{
    guestPhone: string | null
    createdByStaff: string | null
  } | null>(null)
  const [detailError, setDetailError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const res = await getDetailAction(booking.id)
        if (!alive) return
        if (!res.success) {
          setDetailError(res.error)
          return
        }
        setDetail({ guestPhone: res.guestPhone, createdByStaff: res.createdByStaff })
      } catch (err) {
        captureClientException(err)
        if (!alive) return
        setDetailError('No pudimos cargar los datos del turno. Cerrá y probá de nuevo.')
      }
    })()
    return () => {
      alive = false
    }
  }, [booking.id, getDetailAction])

  // Invitado = sin jugador registrado. `GridBooking` no trae `playerId`, pero
  // `playerFirstName` es null exactamente cuando lo es (mismo proxy que usa
  // `displayName` en BookingSlotPanel).
  const isGuest = !booking.playerFirstName

  const [name, setName] = useState(booking.guestName ?? '')
  // Patrón "derived state on prop change" (sin useEffect), igual que
  // BookingSlotPanel: `detail` llega async UNA vez y recién ahí se conoce el
  // teléfono — sembrar el campo desde un efecto dispararía un render en
  // cascada evitable (react-hooks/set-state-in-effect).
  const [phone, setPhone] = useState('')
  const [phoneSeededFrom, setPhoneSeededFrom] = useState<typeof detail>(null)
  if (detail && detail !== phoneSeededFrom) {
    setPhoneSeededFrom(detail)
    setPhone(detail.guestPhone ?? '')
  }

  // Duración: sólo un evento `spontaneous` cargado por el staff (nunca una
  // reserva online, D2) — mismo predicado que el server (`created_by_staff
  // IS NOT NULL`).
  const canEditDuration = booking.type === 'spontaneous' && detail?.createdByStaff != null

  // Sesión de abonado: a diferencia de reprogramar (que SIEMPRE conserva el
  // precio del contrato, BookingRescheduleDialog), acá SÍ se puede tocar —
  // decisión del dueño 2026-09-15 — pero sólo para esta fecha puntual. El
  // aviso evita que el encargado piense que está renegociando el contrato.
  const isAbonadoSession = booking.type === 'fixed'

  const courtBookings = useMemo(
    () => dayBookings.filter((b) => b.courtId === booking.courtId && b.id !== booking.id),
    [dayBookings, booking.courtId, booking.id],
  )
  const endOptions = useMemo(
    () =>
      canEditDuration
        ? endTimeOptions({ slots: daySlots, startTime: booking.timeStart, courtBookings })
        : [],
    [canEditDuration, daySlots, booking.timeStart, courtBookings],
  )
  const [timeEnd, setTimeEnd] = useState(booking.timeEnd)

  const [priceMode, setPriceMode] = useState<PriceMode>(
    booking.priceSnapshot === 0 ? 'free' : 'priced',
  )
  const [priceCents, setPriceCents] = useState<number | null>(booking.priceSnapshot)

  function handleEndChange(next: string) {
    setTimeEnd(next)
    if (!pricing) return
    const suggested = priceForRange(pricing, booking.date, booking.timeStart, next)
    if (suggested != null) {
      setPriceCents(suggested)
      setPriceMode('priced')
    }
  }

  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()
  const { confirmIfHigh, highPriceDialog } = useHighPriceConfirm()

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (isPending) return
    setError(null)

    const input: EditBookingInput = { bookingId: booking.id }

    if (isGuest) {
      const trimmedName = name.trim()
      if (!trimmedName) {
        setError('Ingresá un nombre.')
        return
      }
      input.guestName = trimmedName
      // Siempre se manda, igual que el nombre arriba: '' es "borrar el
      // teléfono a propósito", no "no tocarlo" — omitirlo cuando queda vacío
      // hacía que vaciar el campo se ignorara en silencio y el valor viejo
      // quedara guardado (🟡 hallazgo 7, auditoría 2026-09-16).
      input.guestPhone = phone.trim()
    }

    const durationChanged = canEditDuration && timeEnd !== booking.timeEnd
    if (durationChanged) input.timeEnd = timeEnd

    const effectivePrice = priceMode === 'free' ? 0 : priceCents
    if (effectivePrice == null) {
      setError('Ingresá el precio del turno.')
      return
    }
    // El server EXIGE priceOverride cuando la duración cambia (ver
    // booking.edit.ts) — mandarlo siempre que cambia el precio o la duración
    // evita un rechazo evitable.
    if (durationChanged || effectivePrice !== booking.priceSnapshot) {
      input.priceOverride = effectivePrice
    }

    const save = () =>
      startTransition(async () => {
        try {
          const res = await editAction(input)
          if (!res.success) {
            // Después del await, un set* suelto ya no es parte de la transición: se pintaba un
            // render antes de que `pending` bajara, con los controles todavía deshabilitados.
            startTransition(() => setError(res.error))
            return
          }
          toast({ title: 'Reserva actualizada', variant: 'success' })
          onSuccess()
        } catch (err) {
          captureClientException(err)
          startTransition(() =>
            setError('No pudimos guardar los cambios. Revisá tu internet y probá de nuevo.'),
          )
        }
      })
    confirmIfHigh(
      [
        {
          cents: input.priceOverride ?? null,
          referenceCents: pricing
            ? priceForRange(pricing, booking.date, booking.timeStart, timeEnd)
            : null,
          subject: slotsSubject(durationHours(booking.timeStart, timeEnd)),
        },
      ],
      save,
    )
  }

  const loading = !detail && !detailError

  return (
    <Dialog open={open} onOpenChange={(v) => !isPending && onOpenChange(v)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Editar reserva</DialogTitle>
        </DialogHeader>

        {loading && (
          <DialogBody>
            <p className="text-sm text-muted-foreground">Cargando…</p>
          </DialogBody>
        )}

        {!loading && (
          // El form abarca el cuerpo y el pie del molde: "Guardar cambios" es su submit.
          <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
            <DialogBody>
              {isGuest && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-booking-name">Nombre</Label>
                    <Input
                      id="edit-booking-name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      disabled={isPending}
                      maxLength={120}
                      autoCapitalize="words"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-booking-phone">Teléfono</Label>
                    <PhoneInput
                      id="edit-booking-phone"
                      name=""
                      value={phone}
                      onChange={setPhone}
                      disabled={isPending}
                    />
                  </div>
                </div>
              )}

              {isGuest && isAbonadoSession && (
                <p className="rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-foreground">
                  Turno fijo. Este nombre vale solo para el {formatDayHeader(booking.date)}. No
                  cambia el contacto del turno fijo.
                </p>
              )}

              {canEditDuration && (
                <div className="space-y-1.5">
                  <Label htmlFor="edit-booking-end">Hasta</Label>
                  <SelectMenu
                    id="edit-booking-end"
                    value={timeEnd}
                    onChange={handleEndChange}
                    disabled={isPending}
                    className={FIELD_BOX}
                    options={[
                      // La duración actual siempre es una opción, aunque `endTimeOptions`
                      // no la incluya (el turno ya la ocupa, así que no aparece como
                      // "libre" en su propia lista).
                      ...(endOptions.includes(booking.timeEnd)
                        ? []
                        : [
                            {
                              value: booking.timeEnd,
                              label: `${booking.timeEnd} · ${durationHours(booking.timeStart, booking.timeEnd)} h (actual)`,
                            },
                          ]),
                      ...endOptions.map((t) => ({
                        value: t,
                        label: `${t} · ${durationHours(booking.timeStart, t)} h`,
                      })),
                    ]}
                  />
                </div>
              )}

              <div className="space-y-2">
                <Label>Precio</Label>
                <SegmentedControl
                  className="grid grid-cols-2 gap-1.5"
                  aria-label="Precio del turno"
                  value={priceMode}
                  onValueChange={setPriceMode}
                  // Lo elegido con borde y tinte: el verde sólido es de "Guardar cambios".
                  itemClassName={choiceChipClass}
                  options={[
                    { value: 'priced', label: 'Tiene precio' },
                    { value: 'free', label: 'Sin costo' },
                  ]}
                />
                {priceMode === 'priced' && (
                  <MoneyInput
                    id="edit-booking-price"
                    aria-label="Precio del turno"
                    valueCents={priceCents}
                    onValueChange={setPriceCents}
                    minCents={0}
                    disabled={isPending}
                  />
                )}
                {isAbonadoSession && (
                  <p className="rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-foreground">
                    Turno fijo. Este precio vale solo para el {formatDayHeader(booking.date)}. Las
                    otras semanas siguen con el precio de siempre.
                  </p>
                )}
                {isAbonadoSession && (
                  <Link
                    href="/abonados"
                    className={buttonVariants({
                      variant: 'link',
                      size: 'sm',
                      className: 'flex w-fit',
                    })}
                  >
                    Cambiar todas las fechas
                    <ArrowRightIcon aria-hidden />
                  </Link>
                )}
              </div>
            </DialogBody>

            <DialogFooter>
              {!detail && detailError && <Notice tone="error">{detailError}</Notice>}
              {error && <Notice tone="error">{error}</Notice>}

              {/* Sí o no mitad y mitad (rediseño de botones 2026-12-03), con el submit del form: por eso
                no usa `DecisionButtons`, que es de botones sueltos. */}
              <div className="grid grid-cols-2 gap-2.5">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => onOpenChange(false)}
                  disabled={isPending}
                >
                  <ArrowLeftIcon aria-hidden />
                  Volver
                </Button>
                <Button type="submit" disabled={isPending} aria-busy={isPending || undefined}>
                  <span className="contents">
                    <CheckIcon aria-hidden className="size-4.5 shrink-0" />
                  </span>
                  {isPending ? 'Guardando…' : 'Guardar cambios'}
                </Button>
              </div>
            </DialogFooter>
          </form>
        )}
        {highPriceDialog}
      </DialogContent>
    </Dialog>
  )
}
