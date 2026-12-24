import type { CourtPricingData } from '@/modules/courts/court.types'

/**
 * Lookup de la tarifa de una franja. Fuente ÚNICA.
 *
 * Había tres copias del mismo `for` sobre `pricing.rules`: `calculatePrice`
 * (court.service, sobre un `Date`), `priceForSlot` (booking.service, privada,
 * sobre dayKey+hora) y una inline en `validatePricingRulesCoverage`. Las tres
 * coincidían por casualidad, no por construcción — y el popover de alta rápida
 * (Fase 3, criterio de salida #3) necesita una CUARTA, esta vez en el cliente,
 * para mostrar el precio sin esperar al server.
 *
 * Módulo puro y sin imports de servidor a propósito: lo importan tanto los
 * services como componentes `'use client'`. Si el precio que el admin ve al
 * reservar no fuera exactamente el que graba el server, el popover estaría
 * mintiendo sobre plata.
 */

/** Índice de `Date#getUTCDay()` → clave de `pricing.rules[].days`. */
const DAY_KEYS_BY_INDEX = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const

export function timeToMins(hhmm: string): number {
  const [h, m] = hhmm.slice(0, 5).split(':').map(Number)
  return (h ?? 0) * 60 + (m ?? 0)
}

/** Clave de día (`'mon'`…) de un `YYYY-MM-DD`, leído como día calendario. */
export function dayKeyOf(dateStr: string): string {
  const [y, mo, d] = dateStr.split('-').map(Number)
  return DAY_KEYS_BY_INDEX[new Date(Date.UTC(y!, (mo ?? 1) - 1, d ?? 1)).getUTCDay()]!
}

/**
 * Precio de la franja que contiene `hhmm` ese día. `null` = no hay regla que la
 * cubra (el caller decide: el server tira `PriceUnavailableError`, la UI muestra
 * "sin precio").
 *
 * `rule.to === '00:00'` significa medianoche = fin del día (1440), no las 00:00
 * del arranque — misma convención que `effectiveCloseMins`.
 */
export function priceForSlot(
  pricing: CourtPricingData,
  dayKey: string,
  hhmm: string,
): number | null {
  const slotMins = timeToMins(hhmm)
  for (const rule of pricing.rules) {
    if (!rule.days.includes(dayKey)) continue
    const fromMins = timeToMins(rule.from)
    const toMins = timeToMins(rule.to) === 0 ? 24 * 60 : timeToMins(rule.to)
    if (slotMins >= fromMins && slotMins < toMins) return rule.price ?? null
  }
  return null
}

/**
 * Precio a partir del día OPERATIVO y la hora de pared — la forma en que
 * hablan la grilla y `bookings` (`date` + `time_start`).
 *
 * Nota deliberada: para un complejo `closes_next_day`, un slot de madrugada
 * pertenece al día operativo anterior y se tarifa con las reglas de ESE día,
 * aunque físicamente ocurra al siguiente. Es lo que ya hacía `calculatePrice`
 * vía `artDateAt` (que construye el instante desde el día operativo), y lo que
 * hace `generateSlots`. No es un efecto colateral de esta extracción.
 */
export function priceForDateSlot(
  pricing: CourtPricingData,
  dateStr: string,
  hhmm: string,
): number | null {
  return priceForSlot(pricing, dayKeyOf(dateStr), hhmm)
}

/**
 * Precio TOTAL de un rango de N horas enteras (rediseño 2026-09-14, alta
 * desde la grilla): suma la tarifa de cada hora en `[timeStart, timeEnd)` con
 * el mismo lookup día-consciente que una sola franja. `null` si CUALQUIER hora
 * del rango no tiene precio — fail-closed, igual que `priceForSlot`: un evento
 * de 3 horas con un hueco de tarifa en el medio no se cobra a medias.
 *
 * `timeEnd === '24:00'` (fin exacto de medianoche) y el legado `'00:00'` con
 * el mismo significado se resuelven igual que en `slotDurationMins`
 * (booking.service.ts): 1440 minutos, no 0.
 *
 * Client-safe por la misma razón que el resto del archivo: el modal de alta
 * desde la grilla lo importa para mostrar el total sin esperar al server.
 */
export function priceForRange(
  pricing: CourtPricingData,
  date: string,
  timeStart: string,
  timeEnd: string,
): number | null {
  return priceForDayRange(pricing, dayKeyOf(date), timeStart, timeEnd)
}

/** Lo mismo para un turno fijo, que se define por día de la semana (0 = domingo) y no por fecha. */
export function priceForWeekdayRange(
  pricing: CourtPricingData,
  dayOfWeek: number,
  timeStart: string,
  timeEnd: string,
): number | null {
  return priceForDayRange(pricing, DAY_KEYS_BY_INDEX[dayOfWeek] ?? '', timeStart, timeEnd)
}

function priceForDayRange(
  pricing: CourtPricingData,
  dayKey: string,
  timeStart: string,
  timeEnd: string,
): number | null {
  const startMins = timeToMins(timeStart)
  const endMinsRaw = timeToMins(timeEnd)
  const endMins = endMinsRaw === 0 ? 24 * 60 : endMinsRaw
  let total = 0
  for (let mins = startMins; mins < endMins; mins += 60) {
    const hh = String(Math.floor(mins / 60) % 24).padStart(2, '0')
    const mm = String(mins % 60).padStart(2, '0')
    const price = priceForSlot(pricing, dayKey, `${hh}:${mm}`)
    if (price === null) return null
    total += price
  }
  return total
}

/**
 * Seña en centavos enteros para un precio (centavos) y un porcentaje.
 * Redondeo half-up (`Math.round`): los empates van hacia +∞, no banker's.
 *
 * Vive acá y no en `modules/bookings/deposit` porque el popover de alta rápida
 * la necesita en el cliente para sugerir el monto, y un componente de
 * `@/components` no puede importar el dominio como valor (regla de lint).
 * `modules/bookings/deposit` la re-exporta para sus callers de servidor: la
 * cuenta es UNA sola, el admin no puede ver un monto sugerido distinto del que
 * el server calcularía.
 */
export function calcDepositCents(priceSnapshotCents: number, depositPercentage: number): number {
  return Math.round((priceSnapshotCents * depositPercentage) / 100)
}

/**
 * Un precio escrito a mano que supera 3 veces el de la cancha suele ser un cero de más
 * (decisión del dueño, 2026-12-23): antes de guardar se pregunta. Sin referencia, o con
 * referencia 0, no hay contra qué comparar.
 */
export function isPriceFarAbove(cents: number | null, referenceCents: number | null): boolean {
  return cents != null && referenceCents != null && referenceCents > 0 && cents > referenceCents * 3
}
