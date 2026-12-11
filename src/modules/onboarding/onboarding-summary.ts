import { mostFrequentRulePrice } from '@/modules/courts/pricing-grid'
import type { CourtRow } from '@/modules/courts/court.types'
import type { TenantSettings } from '@/modules/tenants/tenant.types'

/**
 * Lo que muestran los resúmenes de la carga del complejo: el del alta
 * (`/onboarding/resumen`) y la ficha del borrador en el modo venta.
 */

/** Hora entera como `HH:00`. */
export const hh = (hour: number) => `${String(hour).padStart(2, '0')}:00`

/** Precio de día y, si hay otro, el de noche con su hora de corte: lo que tiene guardada la primera cancha del formato. */
export function realPrice(courts: readonly CourtRow[], format: number) {
  const rules = courts.find((c) => c.format === format)?.pricing.rules ?? []
  const day = mostFrequentRulePrice(rules)
  if (day === null) return null
  const night = rules.find((r) => r.price !== day)
  return { day, night: night ? { price: night.price, from: night.from } : null }
}

export const INTAKE_LABEL: Record<NonNullable<TenantSettings['booking_intake']>, string> = {
  notebook: 'En un cuaderno o planilla',
  whatsapp: 'Por WhatsApp',
  other_app: 'Con otra app',
  new: 'Recién abro',
}
