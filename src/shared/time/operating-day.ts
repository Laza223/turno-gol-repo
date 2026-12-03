/**
 * Operating-day ("día operativo") time helpers.
 *
 * A complex can close after midnight (00:00–04:00). When `closes_next_day` is
 * on, those late hours belong to the SAME operating day as the evening they
 * follow: a turn at 01:00 of Tuesday (calendar) belongs to Monday (operating).
 * `bookings.date` stores the operating day, so the grid, cash close and reports
 * group the whole night together.
 *
 * Slots are laid out on a continuous "minutes from the open day's midnight"
 * axis: 08:00 → 480, 23:00 → 1380, the 23:00→24:00 slot ends at 1440, and the
 * post-midnight slots continue at 1440 (00:00), 1500 (01:00)… This keeps the
 * slot loop monotonic, the grid ordered (late hours render after 23:00) and
 * past-detection correct without per-slot day math.
 */

import { addDays } from '../dates/art'
import { artDateOf, artDayRangeUtc } from './art-date'

export const END_OF_DAY_MINS = 24 * 60

/** Shape-only mirror of `OpeningHours` (src/modules/tenants/tenant.types.ts) — kept
 * local so shared/time never imports from modules/. */
type OpeningHoursLike = Record<string, { open: string; close: string; closed?: boolean }>

export function hhmmToMins(hhmm: string): number {
  const [h, m] = hhmm.slice(0, 5).split(':').map(Number)
  return (h ?? 0) * 60 + (m ?? 0)
}

function minsToHhmm(mins: number): string {
  const h = Math.floor(mins / 60) % 24
  const m = mins % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

/**
 * Effective close in minutes from the open day's midnight.
 *
 *  - close `00:00` ALWAYS means midnight = end of day (1440). Long-standing
 *    convention so "cierra a medianoche" is a valid same-day schedule.
 *  - when `closesNextDay` is on AND close ≤ open (e.g. open 08:00, close 02:00),
 *    the close falls on the FOLLOWING calendar day, so it lands at close + 1440.
 *    A day whose close is still > open (e.g. 23:00) stays same-day even with the
 *    flag on, which is exactly what lets one global flag serve mixed per-day
 *    schedules (sun 23:00 same-day, fri 02:00 next-day).
 */
export function effectiveCloseMins(
  openHhmm: string,
  closeHhmm: string,
  closesNextDay: boolean,
): number {
  const open = hhmmToMins(openHhmm)
  const close = hhmmToMins(closeHhmm)
  if (close === 0) return END_OF_DAY_MINS
  if (closesNextDay && close <= open) return close + END_OF_DAY_MINS
  return close
}

/**
 * Time label for a slot END expressed in continuous minutes.
 *
 * The slot ending exactly at calendar midnight is `'24:00'` — a valid Postgres
 * TIME that is `> '23:00'`, so the `chk_time_valid` (time_end > time_start)
 * constraint accepts the 23:00→24:00 slot. Post-midnight ends wrap to normal
 * wall-clock (`'01:00'`, `'02:00'`…): those rows store the next calendar day's
 * clock time, with the operating day living in `bookings.date`.
 */
export function endLabelFromMins(mins: number): string {
  if (mins === END_OF_DAY_MINS) return '24:00'
  return minsToHhmm(mins)
}

/**
 * Time label for a slot START expressed in continuous minutes — the mirror of
 * `endLabelFromMins`. Post-midnight starts wrap to wall clock (1440 → `'00:00'`,
 * 1500 → `'01:00'`), which is what `bookings.time_start` stores for those rows.
 *
 * Deliberately NOT the same function as `endLabelFromMins`: 1440 as a START is
 * midnight (`'00:00'`), as an END it is `'24:00'`.
 */
export function startLabelFromMins(mins: number): string {
  return minsToHhmm(mins)
}

/**
 * Normalises a stored booking range onto the open-day continuous axis so a
 * post-midnight booking (stored with small wall-clock times like 00:00–01:00)
 * overlap-matches the post-midnight slots (start ≥ 1440). Pre-midnight ranges
 * and the 23:00→24:00 range are returned unchanged.
 *
 * Callers must already have collapsed a legacy `time_end = '00:00'` into 1440
 * before calling (the `endMins === 0 ? 1440` guard) so the midnight end is not
 * mistaken for a post-midnight start.
 */
export function normalizeRangeToOpenDay(
  startMins: number,
  endMins: number,
  openMins: number,
  closesNextDay: boolean,
): { startMins: number; endMins: number } {
  if (closesNextDay && startMins < openMins) {
    return {
      startMins: startMins + END_OF_DAY_MINS,
      endMins: endMins + END_OF_DAY_MINS,
    }
  }
  return { startMins, endMins }
}

/**
 * ¿Hay al menos un día de la semana que produzca turnos?
 *
 * Un día cerrado, o abierto con un rango que no avanza (open 08:00, close 01:00
 * SIN `closesNextDay`), genera cero slots: nadie puede reservar ahí. Un complejo
 * cuyos siete días son así está online y es inalcanzable — se ve "listo" y no
 * puede recibir una sola reserva.
 *
 * Lo usa la checklist del dashboard, que hasta ahora daba "Horarios definidos"
 * por sentado.
 */
export function hasOperableDay(openingHours: OpeningHoursLike, closesNextDay: boolean): boolean {
  return Object.values(openingHours).some((day) => {
    if (day.closed) return false
    const openMins = hhmmToMins(day.open)
    return effectiveCloseMins(day.open, day.close, closesNextDay) > openMins
  })
}

/**
 * ¿Este slot ya transcurrió? Predicado del día operativo, en ART.
 *
 * Vivía inline en `useGridLayout` y lo necesita también el picker de
 * reprogramación (que corre en el server): un mismo turno no puede estar
 * "pasado" para la grilla y "futuro" para el selector que ofrece moverlo ahí.
 *
 * La única sutileza es la madrugada: con `closesNextDay`, un slot cuya hora de
 * pared es menor que la apertura (01:00 con apertura 08:00) pertenece al día
 * operativo `date` pero sucede FÍSICAMENTE al día siguiente — a las 20:00 de
 * `date` todavía es futuro, aunque `'01:00' < '20:00'`. A las 00:30 del día
 * siguiente también, aunque `date` ya sea "ayer" en el calendario. Por eso se
 * compara el día calendario en que el slot sucede, nunca `date`.
 *
 * `nowDate` vacío (hidratación SSR, ver useArtNow) ⇒ nada es pasado.
 */
export function slotHasPassed(params: {
  /** Día operativo del slot, YYYY-MM-DD. */
  date: string
  /** Hora de pared de inicio, HH:MM. */
  timeStart: string
  /** Apertura del día del slot, HH:MM. */
  openHhmm: string
  closesNextDay: boolean
  /** Hoy en ART, YYYY-MM-DD. */
  nowDate: string
  /** Ahora en ART, HH:MM. */
  nowTime: string
}): boolean {
  if (!params.nowDate) return false
  const isLateNight = params.closesNextDay && params.timeStart < params.openHhmm
  const startsOn = isLateNight ? addDays(params.date, 1) : params.date
  if (startsOn !== params.nowDate) return startsOn < params.nowDate
  return params.timeStart < params.nowTime
}

/**
 * Cash/canteen operating-day cutoff, in minutes past ART midnight.
 *
 * Unlike bookings (which peg each slot to its own weekday hours), a cash_flow
 * has no weekday of its own — a late-night expense or tab settlement isn't
 * "attached" to a specific day's schedule. So this collapses the whole week to
 * ONE cutoff per tenant: the latest post-midnight extension among the days that
 * actually operate. Days marked `closed` are excluded — their `open`/`close`
 * are stale leftovers (opening-hours.schema.ts), not real hours, and must not
 * inflate the cutoff. Trade-off accepted: a tenant with very uneven hours
 * across weekdays (e.g. open till 4am Sat, till 11pm the rest) may bucket an
 * early-morning movement on a day that actually closed earlier with the
 * previous day — the amount is never lost, only its grouping.
 */
export function nightCutoffMins(openingHours: OpeningHoursLike, closesNextDay: boolean): number {
  if (!closesNextDay) return 0
  let maxExtension = 0
  for (const day of Object.values(openingHours)) {
    if (day.closed) continue
    const extension = effectiveCloseMins(day.open, day.close, true) - END_OF_DAY_MINS
    if (extension > maxExtension) maxExtension = extension
  }
  return maxExtension
}

/**
 * Operating date ('YYYY-MM-DD') a given instant belongs to, for cash/canteen
 * bucketing. `cutoffMins` (see `nightCutoffMins`) is 0 for the vast majority of
 * tenants (`closesNextDay=false`), where this is byte-identical to `artDateOf`.
 */
export function operatingDateOf(instant: Date, cutoffMins: number): string {
  if (cutoffMins === 0) return artDateOf(instant)
  return artDateOf(new Date(instant.getTime() - cutoffMins * 60_000))
}

/**
 * `artDayRangeUtc` shifted forward by `cutoffMins` — same sargable-range shape
 * (plain comparison on the raw column, no `timezone()` expression, see
 * art-date.ts), just with the operating-day boundary instead of ART midnight.
 * `cutoffMins=0` returns the exact same range as `artDayRangeUtc`.
 */
export function operatingDayRangeUtc(
  date: string,
  cutoffMins: number,
): { fromUtc: Date; toUtc: Date } {
  const base = artDayRangeUtc(date)
  if (cutoffMins === 0) return base
  const shiftMs = cutoffMins * 60_000
  return {
    fromUtc: new Date(base.fromUtc.getTime() + shiftMs),
    toUtc: new Date(base.toUtc.getTime() + shiftMs),
  }
}
