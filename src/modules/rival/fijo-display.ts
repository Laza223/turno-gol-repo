// Mis Fijos: los textos de la lista, la cabecera, la tabla y el historial. Puros y sin DB; el día
// y la hora SIEMPRE salen del reloj ART.
import { capitalizeFirst } from '@/lib/format'
import { addDays } from '@/shared/dates/art'
import { artDateOf } from '@/shared/time/art-date'
import { isoWeekdayOf, matchdayDayTime } from './matchday-display'
import { artTimeOf, weekdayOf } from './rival-display'
import type { FijoHistoryRow, FijoListItem, FijoSummary, FijoTableRow } from './fijo.types'

export const WEEKDAYS = [
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
  'Domingo',
] as const

/** "Martes 21:00". */
export function fijoSlotLabel(f: Pick<FijoSummary, 'weekday' | 'localTime'>): string {
  return `${WEEKDAYS[f.weekday - 1] ?? ''} ${f.localTime}`
}

/** El título (nombre propio, o día y hora) y la línea de abajo. */
export function fijoHeading(
  f: Pick<FijoSummary, 'name' | 'nameIsCustom' | 'weekday' | 'localTime' | 'tenantName'>,
): { title: string; subtitle: string } {
  return f.nameIsCustom
    ? { title: f.name, subtitle: `${fijoSlotLabel(f)} · ${f.tenantName}` }
    : { title: fijoSlotLabel(f), subtitle: f.tenantName }
}

/** "martes 22". */
function weekdayDay(startsAt: Date): string {
  const date = artDateOf(startsAt)
  return `${weekdayOf(date)} ${Number(date.slice(8))}`
}

/** El día calendario de la próxima vez que toca jugar, hoy incluido si todavía no pasó la hora. */
function nextSlotDate(f: Pick<FijoListItem, 'weekday' | 'localTime'>, now: Date): string {
  const today = artDateOf(now)
  for (let i = 0; i <= 7; i++) {
    const date = addDays(today, i)
    if (isoWeekdayOf(date) === f.weekday && (i > 0 || f.localTime > artTimeOf(now))) return date
  }
  return today
}

/** La tercera línea de cada Fijo en la lista. `pending` = hay algo para hacer (ámbar). */
export function fijoStatusLine(f: FijoListItem, now: Date): { text: string; pending: boolean } {
  if (!f.nextStartsAt) {
    const date = nextSlotDate(f, now)
    return { text: `Falta armar el ${weekdayOf(date)} ${Number(date.slice(8))}`, pending: true }
  }
  // Con la fecha en otro horario (o movida por el complejo) va la hora: si no, se lee la de siempre.
  const time = artTimeOf(f.nextStartsAt)
  const day = weekdayDay(f.nextStartsAt) + (time === f.localTime ? '' : ` a las ${time}`)
  if (f.myStatus === 'starter') return { text: `Vas el ${day}`, pending: false }
  if (f.myStatus === 'bench') return { text: `Estás en el banco el ${day}`, pending: true }
  return { text: `Te falta el «Voy» del ${day}`, pending: true }
}

/** Lo que se tarda, como mucho, en vincular el turno de una fecha jugada (migr. 134). */
const LINK_WINDOW_MS = 7 * 24 * 60 * 60 * 1000

/** El texto de la tabla en cero, y el aviso de arriba de la tabla: con una fecha jugada sin turno, dice cómo hacer que sume. */
export function fijoEmptyTableText(pending: FijoSummary['pending']): string {
  if (!pending) {
    return 'La tabla suma los partidos con turno en el complejo, apenas cargan el resultado o a los 2 días de jugados.'
  }
  const deadline = new Date(pending.startsAt.getTime() + LINK_WINDOW_MS)
  return `Para que sume el ${weekdayDay(pending.startsAt)} hay que encontrar el turno que tienen en el complejo. Hay tiempo hasta el ${weekdayDay(deadline)}.`
}

/** "Martes 15 dic". */
export function historyDate(startsAt: Date): string {
  return capitalizeFirst(matchdayDayTime(startsAt).split(' · ')[0] ?? '')
}

const PLAYED_UNMARKED_MS = 48 * 60 * 60 * 1000

/** La línea de abajo de cada fecha. */
export function historyNote(
  row: FijoHistoryRow,
  now: Date,
): { text: string; tone: 'gold' | 'muted' } | null {
  const muted = (text: string) => ({ text, tone: 'muted' as const })
  if (row.bookingState === 'unlinked') {
    // Todavía está a tiempo: cargar el resultado solo no alcanza para que sume.
    if (now.getTime() - row.startsAt.getTime() < LINK_WINDOW_MS) {
      return muted('Todavía no suma: falta encontrar el turno.')
    }
    return muted('Sin turno en el complejo. No suma en la tabla.')
  }
  if (row.bookingState === 'lost') return muted('Turno cancelado. No suma en la tabla.')
  if (!row.score) {
    const old = now.getTime() - row.startsAt.getTime() >= PLAYED_UNMARKED_MS
    if (row.canLoad || !old) return muted('Falta el resultado')
    return muted('Se jugó, sin marcador')
  }
  if (row.figura) return { text: `★ Figura ${row.figura}`, tone: 'gold' }
  return null
}

/** La vista "Goles": solo quien hizo alguno; a igualdad, menos partidos. */
export function goalsTable(rows: readonly FijoTableRow[]): FijoTableRow[] {
  return rows
    .filter((r) => r.goals > 0)
    .sort(
      (a, b) =>
        b.goals - a.goals || a.played - b.played || a.nickname.localeCompare(b.nickname, 'es-AR'),
    )
}

/** Lo que dice la confirmación de "Salir del grupo". */
export function leaveText(s: Pick<FijoSummary, 'isAdmin' | 'otherAdmin' | 'heir'>): string {
  if (!s.heir) return 'Sos la única persona del grupo: si salís, el grupo se cierra.'
  const admin = s.otherAdmin
    ? ` ${s.otherAdmin} sigue como admin.`
    : s.isAdmin
      ? ` ${s.heir} queda como admin.`
      : ''
  return `No vas a ver más la tabla ni el historial.${admin} Si volvés a tocar «Voy» en una fecha, entrás de nuevo con lo que jugaste. Si ya estás anotado en una, seguís anotado.`
}
