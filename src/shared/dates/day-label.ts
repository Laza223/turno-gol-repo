import { dayKeyOf } from '@/lib/schedule/open-status'
import { DAY_LABELS } from '@/shared/time/week-days'
import { addDays } from './art'

/** "Hoy", "Mañana" o "Vie 25/12". `today` es el día ART de hoy (`artTodayStr()`). */
export function shortDayLabel(date: string, today: string): string {
  if (date === today) return 'Hoy'
  if (date === addDays(today, 1)) return 'Mañana'
  return `${DAY_LABELS[dayKeyOf(date)]} ${date.slice(8, 10)}/${date.slice(5, 7)}`
}
