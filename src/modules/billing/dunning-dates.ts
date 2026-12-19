import { formatArtDate } from '@/shared/time/art-date'
import { PAST_DUE_TO_SUSPENDED_DAYS } from './lifecycle.service'

/**
 * Hora UTC del barrido diario de `dunning-retry` (16:00 UTC = 13:00 ART). El
 * cron del worker se arma con esta constante: si cambia el horario, la fecha
 * que promete el mail de cobro rechazado cambia con él.
 */
export const DUNNING_SWEEP_UTC_HOUR = 16

/**
 * Día (DD/MM/YYYY, en hora argentina) en que el barrido pasa una mora a
 * `suspended`: el primer barrido de las 16:00 UTC que encuentra la mora con
 * `PAST_DUE_TO_SUSPENDED_DAYS` cumplidos. Es la fecha que puede prometer un mail; "el
 * primer rechazo + 7 días" sería un día antes cuando el rechazo entró después
 * de la hora del barrido.
 */
export function suspensionDateOf(dunningStartedAt: Date): string {
  const due = new Date(dunningStartedAt.getTime() + PAST_DUE_TO_SUSPENDED_DAYS * 86_400_000)
  const sweep = new Date(
    Date.UTC(due.getUTCFullYear(), due.getUTCMonth(), due.getUTCDate(), DUNNING_SWEEP_UTC_HOUR),
  )
  if (sweep.getTime() < due.getTime()) sweep.setUTCDate(sweep.getUTCDate() + 1)
  return formatArtDate(sweep)
}
