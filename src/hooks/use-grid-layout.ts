'use client'

import { useCallback, useMemo, useState } from 'react'
import {
  buildBookingsIndex,
  computeCells,
  countCollapsibleLeading,
  DAY_KEYS,
  generateTimeSlots,
} from '@/lib/booking/grid-cells'
import { slotHasPassed } from '@/shared/time/operating-day'
import type { GridBooking } from '@/lib/booking/grid-cells'
import type { CourtRow } from '@/modules/courts/court.types'
import type { OpeningHours } from '@/modules/tenants/tenant.types'
import type { ArtNow } from '@/hooks/use-art-now'

export type GridCells = ReturnType<typeof computeCells>

type Params = {
  openingHours: OpeningHours
  date: string
  courts: CourtRow[]
  bookings: GridBooking[]
  closedDates: string[]
  closesNextDay: boolean
  artNow: ArtNow
}

export type GridLayout = {
  dayKey: string
  closedToday: boolean
  slots: string[]
  /** Apertura del día mirado, HH:MM: la que separa la madrugada del resto. */
  openHhmm: string
  cells: GridCells
  isSlotPast: (slotTime: string) => boolean
  collapsedCount: number
  visibleSlots: string[]
  hasBand: boolean
  rowOffset: number
  rowHeightRem: number
  showMorning: boolean
  setShowMorning: (v: boolean) => void
}

/**
 * Modelo derivado de la grilla del día: horarios operativos → slots → celdas,
 * más el colapso de la madrugada muerta (pages/grilla.md §5) y el predicado
 * `isSlotPast` (día operativo: la madrugada con closesNextDay ocurre mañana).
 * Concentra toda la matemática de layout que antes vivía inline en BookingGrid.
 */
export function useGridLayout({
  openingHours,
  date,
  courts,
  bookings,
  closedDates,
  closesNextDay,
  artNow,
}: Params): GridLayout {
  // Banda de madrugada colapsada expandida manualmente (por visita al día; el
  // componente se remonta con key={date}, así que resetea al cambiar de día).
  const [showMorning, setShowMorning] = useState(false)

  const dayIdx = new Date(`${date}T12:00:00Z`).getUTCDay()
  const dayKey = DAY_KEYS[dayIdx]!
  const dayHours = openingHours[dayKey as keyof OpeningHours]
  const closedToday = dayHours?.closed === true || closedDates.includes(date)

  const openHhmm = dayHours?.open ?? '08:00'
  const closeHhmm = dayHours?.close ?? '23:00'

  const slots = useMemo(
    () => (closedToday ? [] : generateTimeSlots(openHhmm, closeHhmm, closesNextDay)),
    [openHhmm, closeHhmm, closedToday, closesNextDay],
  )

  const bookingsByKey = useMemo(() => buildBookingsIndex(bookings), [bookings])

  const cells = useMemo(
    () => computeCells(slots, courts, bookingsByKey),
    [slots, courts, bookingsByKey],
  )

  // El predicado vive en shared/time: el picker de reprogramación (server) tiene
  // que responder exactamente lo mismo que la grilla, o termina ofreciendo mover
  // un turno a un hueco que la grilla ya pinta como pasado.
  const isSlotPast = useCallback(
    (slotTime: string): boolean =>
      slotHasPassed({
        date,
        timeStart: slotTime,
        openHhmm,
        closesNextDay,
        nowDate: artNow.date,
        nowTime: artNow.time,
      }),
    [artNow, date, closesNextDay, openHhmm],
  )

  // Madrugada muerta colapsada (pages/grilla.md §5): las horas ya pasadas sin
  // ninguna reserva se pliegan a una banda (2.75rem, touch §10) en vez de forzar scroll.
  const collapsedCount = useMemo(
    () => (showMorning ? 0 : countCollapsibleLeading(slots, courts, cells, isSlotPast)),
    [showMorning, slots, courts, cells, isSlotPast],
  )
  const visibleSlots = useMemo(
    () => (collapsedCount > 0 ? slots.slice(collapsedCount) : slots),
    [slots, collapsedCount],
  )
  const hasBand = collapsedCount > 0
  const rowOffset = hasBand ? 3 : 2
  // Alto MÍNIMO de fila (variante "Entra entera", 2026-09-25): la fila deja de
  // ser fija y pasa a `minmax(rowHeightRem, 1fr)` (GridScroller) para que la
  // noche entera entre sin scroll vertical en una notebook — el selector
  // Cómodo/Compacto ya se había sacado porque nadie lo tocaba más de una vez.
  // 3.5rem (56px) es lo mínimo para las dos líneas de la celda sin recortarse.
  const rowHeightRem = 3.5

  return {
    dayKey,
    closedToday,
    slots,
    openHhmm,
    cells,
    isSlotPast,
    collapsedCount,
    visibleSlots,
    hasBand,
    rowOffset,
    rowHeightRem,
    showMorning,
    setShowMorning,
  }
}
