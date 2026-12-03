import { nightCutoffMins, operatingDateOf } from '@/shared/time/operating-day'
import type { OpeningHours } from '@/modules/tenants/tenant.types'

/**
 * El "hoy" de la Grilla en el navegador: el día operativo que corresponde a la
 * hora ART de `useArtNow`. En un complejo que cierra pasada la medianoche, a la
 * 01:00 sigue siendo el día de ayer. `''` antes de hidratar.
 */
export function operatingTodayOf(
  artNow: { date: string; time: string },
  openingHours: OpeningHours,
  closesNextDay: boolean,
): string {
  if (!artNow.date) return ''
  return operatingDateOf(
    new Date(`${artNow.date}T${artNow.time}:00-03:00`),
    nightCutoffMins(openingHours, closesNextDay),
  )
}
