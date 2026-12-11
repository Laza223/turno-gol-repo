import { SLOT_DURATION_MINUTES } from '@/shared/constants'
import { BookingValidationError } from './booking.errors'

// Puro (sin DB): lo usan `booking.service.ts`, `booking.edit.ts`,
// `booking.reschedule.ts` y la demo de venta en memoria.

function timeToMins(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number)
  return (h ?? 0) * 60 + (m ?? 0)
}

/**
 * Tarea #6: duración de un turno en minutos a partir de time_start/time_end.
 * El cierre a medianoche ('00:00') cuenta como fin del día (1440) para que
 * 23:00→00:00 dé 60 min. Tolera strings con segundos (HH:MM:SS).
 */
export function slotDurationMins(timeStart: string, timeEnd: string): number {
  const start = timeToMins(timeStart.slice(0, 5))
  let end = timeToMins(timeEnd.slice(0, 5))
  if (end === 0) end = 24 * 60
  return end - start
}

/**
 * Tarea #6: el sistema solo ofrece turnos de 60 minutos. Para arreglos
 * especiales (2 horas seguidas, escuelitas) se reservan turnos separados o el
 * admin usa un `block`. Los `block` (mantenimiento) sí pueden abarcar varias
 * horas, así que se excluyen de esta validación.
 */
export function assertSlotDuration(timeStart: string, timeEnd: string): void {
  if (slotDurationMins(timeStart, timeEnd) !== SLOT_DURATION_MINUTES) {
    throw new BookingValidationError(`Los turnos son de ${SLOT_DURATION_MINUTES} minutos.`)
  }
}

/**
 * Rediseño 2026-09-14 (alta desde la grilla): la carga manual NO-`block` ya no
 * exige exactamente 60 min — admite un evento de N horas ENTERAS (mínimo 60,
 * múltiplo de 60). Reemplaza a `assertSlotDuration` SOLO en `createManualBooking`;
 * ese helper sigue siendo el gate estricto de 60 min de la reserva online
 * (`createOnlineBookingImpl`) y de la reprogramación (`booking.reschedule.ts`),
 * que el contrato de este rediseño deja intactas a propósito.
 *
 * `export` (D2, 2026-09-15): `booking.edit.ts` la reusa para validar la
 * duración editada de un evento `spontaneous` cargado por el staff — el mismo
 * gate de "horas enteras, mínimo 60" que ya vale al crearlo.
 */
export function assertWholeHours(timeStart: string, timeEnd: string): void {
  const duration = slotDurationMins(timeStart, timeEnd)
  if (duration < SLOT_DURATION_MINUTES || duration % SLOT_DURATION_MINUTES !== 0) {
    throw new BookingValidationError(
      `La duración tiene que ser un múltiplo de ${SLOT_DURATION_MINUTES} minutos.`,
    )
  }
}
