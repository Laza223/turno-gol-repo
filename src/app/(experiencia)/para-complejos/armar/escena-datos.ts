import { useSyncExternalStore } from 'react'
import type { LeadDraft } from '@/modules/leads/lead.schema'

/**
 * Fechas, horas y cuentas de las escenas. Viven aparte de los componentes para que esos archivos
 * exporten solo componentes (Fast Refresh).
 */

const MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
]

export const monthShort = (d: Date) => MONTHS[d.getMonth()]?.slice(0, 3) ?? ''
export const monthName = (d: Date) => MONTHS[d.getMonth()] ?? ''

const noop = () => () => {}

/**
 * Hoy, al mediodía y en la hora del celular. `null` en el servidor y durante la hidratación: las
 * fechas se dibujan recién en el navegador, así el HTML del servidor no dice otro día.
 */
export function useToday(): Date | null {
  const key = useSyncExternalStore(
    noop,
    () => new Date().toDateString(),
    () => null,
  )
  if (!key) return null
  const today = new Date(key)
  today.setHours(12, 0, 0, 0)
  return today
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date)
  next.setDate(next.getDate() + days)
  return next
}

/** El próximo día de la semana `day` (0 domingo), sin contar hoy. */
export function nextWeekday(today: Date, day: number): Date {
  return addDays(today, (day - today.getDay() + 7) % 7 || 7)
}

/** "21:00" a partir de una hora que puede pasar de 23 (la madrugada sigue en 24, 25…). */
export const clock = (h: number) => `${String(h % 24).padStart(2, '0')}:00`

/** "a las 9", "a la 1 de la mañana": la hora como la escribe un jugador en un WhatsApp. */
export function saidHour(h: number): string {
  if (h >= 24 || h <= 4) {
    const late = h % 24
    if (late === 0) return 'a las 12 de la noche'
    return late === 1 ? 'a la 1 de la mañana' : `a las ${late} de la mañana`
  }
  if (h === 13) return 'a la 1'
  return h > 13 ? `a las ${h - 12}` : `a las ${h}`
}

export function courtColumns(draft: LeadDraft): number {
  if (!draft.courts) return 2
  return Math.min(draft.courts === '8+' ? 8 : Number(draft.courts), 4)
}

export type Slot = { kind: 'libre' | 'fijo' | 'turno'; name?: string }
