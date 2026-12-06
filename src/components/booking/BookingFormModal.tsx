'use client'

import { useEffect, useId, useMemo, useRef, useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { formatDateLong } from '@/lib/format'
import { track } from '@/shared/observability/breadcrumbs'
import { TypePicker } from './create-modal/TypePicker'
import { TurnoForm } from './create-modal/TurnoForm'
import { TurnoFijoForm } from './create-modal/TurnoFijoForm'
import { EventoForm } from './create-modal/EventoForm'
import { BloqueoForm } from './create-modal/BloqueoForm'
import { freeStartTimes } from './create-modal/time-options'
import type { GridBooking } from '@/lib/booking/grid-cells'
import type { CourtPricingData } from '@/modules/courts/court.types'
import type { BookingRow } from '@/modules/bookings/booking.types'
import type {
  BookingKind,
  CheckSlotAvailabilityAction,
  CreateAbonadoAction,
  CreateBookingAction,
  CreateDayBlockAction,
  CreateMultiDateEventAction,
  ModalSlot,
  SearchBookingPlayersAction,
} from './create-modal/types'

export type {
  CheckSlotAvailabilityAction,
  CreateAbonadoAction,
  CreateBookingAction,
  CreateMultiDateEventAction,
  SearchBookingPlayersAction,
  SearchBookingPlayersResult,
} from './create-modal/types'

type Props = {
  slot: ModalSlot
  pricing: CourtPricingData
  /** Reservas de TODA la grilla del día (se filtran acá por `slot.courtId`) — sin query nueva. */
  dayBookings: GridBooking[]
  daySlots: string[]
  isSlotPast: (slotTime: string) => boolean
  open: boolean
  onClose: () => void
  onSuccess: (booking?: BookingRow) => void
  createBookingAction: CreateBookingAction
  createAbonadoAction: CreateAbonadoAction
  createMultiDateEventAction?: CreateMultiDateEventAction
  createDayBlockAction?: CreateDayBlockAction
  checkAvailabilityAction?: CheckSlotAvailabilityAction
  searchPlayersAction?: SearchBookingPlayersAction
}

const MODAL_TITLES: Record<BookingKind, string> = {
  turno: 'Nueva reserva',
  fijo: 'Nuevo turno fijo',
  evento: 'Nuevo evento',
  bloqueo: 'Bloquear cancha',
}

/**
 * Modal único de alta desde la grilla (Día y Semana). Desde el 2026-12-06 es una sola columna de
 * 480 px, en el molde de Caja Rápida: el título con la cancha, el día y la hora, una barra
 * `Turno | Turno fijo | Evento | Bloquear` y debajo solo los campos de ese tipo, con un único botón
 * al pie. Sin menú lateral ni "Resumen" (docs/planning/2026-12-06-grilla-compu, Vista 4).
 *
 * Shell fino: decide el tipo y la hora de inicio, y monta el form correspondiente
 * (`create-modal/`). La validación, el payload y el submit de cada tipo viven en su archivo.
 */
export function BookingFormModal({
  slot,
  pricing,
  dayBookings,
  daySlots,
  isSlotPast,
  open,
  onClose,
  onSuccess,
  createBookingAction,
  createAbonadoAction,
  createMultiDateEventAction,
  createDayBlockAction,
  checkAvailabilityAction,
  searchPlayersAction,
}: Props) {
  const [kind, setKind] = useState<BookingKind>('turno')
  const [timeStart, setTimeStart] = useState(slot.timeStart)
  const [wholeDay, setWholeDay] = useState(false)
  const resolvedRef = useRef(false)
  const openedAtRef = useRef(0)
  // `create_modal.abandoned` se emite en el cleanup del efecto de montaje
  // (deps `[]`, corre una sola vez), así que closurea el `kind` de la
  // primera render — un ref actualizado en un efecto aparte lo mantiene al
  // día con el tipo que el usuario tenía elegido cuando cerró sin confirmar.
  // (mutar el ref DURANTE el render viola `react-hooks/refs`.)
  const kindRef = useRef(kind)
  useEffect(() => {
    kindRef.current = kind
  }, [kind])

  useEffect(() => {
    openedAtRef.current = Date.now()
    resolvedRef.current = false
    track.grid('create_modal.opened', { kind: 'turno' })
    return () => {
      if (!resolvedRef.current) {
        track.grid('create_modal.abandoned', {
          kind: kindRef.current,
          durationMs: Date.now() - openedAtRef.current,
        })
      }
    }
    // Se monta y desmonta una vez por apertura (GridOverlays sólo renderiza el
    // modal mientras hay un slot seleccionado).
  }, [])

  function trackConfirmed(extra?: { withPlayer?: boolean; withDeposit?: boolean }) {
    track.grid('create_modal.confirmed', {
      kind,
      durationMs: Date.now() - openedAtRef.current,
      ...extra,
    })
  }

  const courtBookings = useMemo(
    () => dayBookings.filter((b) => b.courtId === slot.courtId),
    [dayBookings, slot.courtId],
  )

  // Las horas libres de esa cancha ese día, más la del cuadrado tocado (que el chequeo del modal
  // puede encontrar ocupada después: ahí avisa, pero la opción no desaparece del select).
  const startOptions = useMemo(() => {
    const free = freeStartTimes({ slots: daySlots, courtBookings, isPast: isSlotPast })
    const freeSet = new Set(free)
    if (freeSet.has(slot.timeStart)) return free
    return daySlots.filter((s) => s === slot.timeStart || freeSet.has(s))
  }, [daySlots, courtBookings, isSlotPast, slot.timeStart])

  function handleSuccess(booking?: BookingRow) {
    resolvedRef.current = true
    onSuccess(booking)
  }

  function handleKindChange(next: BookingKind) {
    setKind(next)
    setWholeDay(false)
  }

  const descriptionId = useId()

  function handleOpenChange(next: boolean) {
    if (!next) onClose()
  }

  const formProps = {
    slot,
    timeStart,
    onTimeStartChange: setTimeStart,
    startOptions,
    onWholeDayChange: setWholeDay,
    courtBookings,
    daySlots,
    pricing,
    isSlotPast,
    checkAvailabilityAction,
    searchPlayersAction,
    createBookingAction,
    createAbonadoAction,
    createMultiDateEventAction,
    createDayBlockAction,
    onClose,
    onSuccess: handleSuccess,
    trackConfirmed,
  }

  const showTime = !(kind === 'bloqueo' && wholeDay)

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      {/* Es la herramienta principal de la grilla: en una notebook de 1366×768 el 85% de alto del
          diálogo común no alcanza para el turno fijo con pack; acá puede usar casi toda la altura. Va
          anclado arriba y no centrado: cambia de alto por modo y así la barra de tipo no salta. */}
      <DialogContent
        size="default"
        aria-describedby={descriptionId}
        className="md:top-[max(1rem,calc(50dvh-20rem))] md:max-h-[calc(100dvh-max(2rem,calc(50dvh-19rem)))] md:translate-y-0"
      >
        <DialogHeader>
          <DialogTitle>{MODAL_TITLES[kind]}</DialogTitle>
          <DialogDescription id={descriptionId}>
            {slot.courtName} · {formatDateLong(slot.date)}
            {showTime && ` · ${timeStart}`}
          </DialogDescription>
        </DialogHeader>

        <TypePicker value={kind} onChange={handleKindChange} />
        {kind === 'turno' && <TurnoForm key="turno" {...formProps} />}
        {kind === 'fijo' && <TurnoFijoForm key="fijo" {...formProps} />}
        {kind === 'evento' && <EventoForm key="evento" {...formProps} />}
        {kind === 'bloqueo' && <BloqueoForm key="bloqueo" {...formProps} />}
      </DialogContent>
    </Dialog>
  )
}
