import { dayKeyOf } from '@/lib/booking/pricing'
import { addDays, artPartsAt } from '@/shared/dates/art'
import {
  effectiveCloseMins,
  hhmmToMins,
  nightCutoffMins,
  operatingDateOf,
} from '@/shared/time/operating-day'
import { isPhysicallyNextDay, physicalRange } from '@/shared/time/physical-range'
import type { OpeningHours } from '@/modules/tenants/tenant.types'

/**
 * Reloj de la demo: la hora REAL de Argentina. Los componentes del panel leen el
 * reloj de la máquina (`useNowMs`, `useArtNow`), así que el estado de la demo tiene
 * que estar armado alrededor del mismo "ahora" o "terminó / se juega / próximo" no
 * calza. Todo entra como `nowMs` explícito: las funciones son puras.
 */

type Hours = { openingHours: OpeningHours; closesNextDay: boolean }

/** Día operativo de caja (`nightCutoffMins`): el mismo corte que `getDaySummary`. */
export function cashDayOf(h: Hours, instantMs: number): string {
  return operatingDateOf(new Date(instantMs), nightCutoffMins(h.openingHours, h.closesNextDay))
}

/** Día operativo que el panel considera "hoy". */
export function operatingToday(h: Hours, nowMs: number): string {
  return cashDayOf(h, nowMs)
}

/** Ventana del día en minutos continuos desde la medianoche del día operativo, o `null` si cierra. */
export function dayWindow(h: Hours, date: string): { openMins: number; closeMins: number } | null {
  const day = h.openingHours[dayKeyOf(date) as keyof OpeningHours]
  if (!day || day.closed) return null
  const openMins = hhmmToMins(day.open)
  const closeMins = effectiveCloseMins(day.open, day.close, h.closesNextDay)
  return closeMins > openMins ? { openMins, closeMins } : null
}

/** Instantes físicos de un rango del día operativo (madrugada incluida). */
export function physicalMs(
  h: Hours,
  date: string,
  timeStart: string,
  timeEnd: string,
): { startsAtMs: number; endsAtMs: number } {
  const day = h.openingHours[dayKeyOf(date) as keyof OpeningHours]
  const nextDay = h.closesNextDay && isPhysicallyNextDay(timeStart, day?.open ?? '08:00')
  const { startsAt, endsAt } = physicalRange({
    date,
    timeStart,
    timeEnd,
    physicallyNextDay: nextDay,
  })
  return { startsAtMs: startsAt.getTime(), endsAtMs: endsAt.getTime() }
}

/** Minutos de "ahora" sobre el eje continuo del día operativo de hoy (la madrugada pasa de 1440). */
export function nowOperatingMins(h: Hours, nowMs: number): { date: string; mins: number } {
  const date = operatingToday(h, nowMs)
  const { date: calendar, time } = artPartsAt(nowMs)
  const mins =
    hhmmToMins(time) + (calendar === date ? 0 : calendarDaysBetween(date, calendar) * 1440)
  return { date, mins }
}

function calendarDaysBetween(from: string, to: string): number {
  let n = 0
  let d = from
  while (d < to && n < 3) {
    d = addDays(d, 1)
    n++
  }
  return n
}
