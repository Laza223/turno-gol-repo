// Textos de "Se busca" desde el panel. Puro (sin DB): el día sale del reloj ART.
import { addDays } from '@/shared/dates/art'
import { artDateOf } from '@/shared/time/art-date'
import { artTimeOf, dayLabel } from '@/modules/rival/rival-display'
import type { MatchCallNeed } from './match-call.types'

const players = (n: number) => (n === 1 ? '1 jugador' : `${n} jugadores`)

/** Lo que se busca, en minúscula para meterlo en una frase: "rival", "arquero", "3 jugadores". */
export function needLabel({ kind, playersWanted }: MatchCallNeed): string {
  if (kind === 'rival') return 'rival'
  return kind === 'goalkeeper' ? 'arquero' : players(playersWanted ?? 1)
}

/** "hoy", "mañana" o "el sábado 26". */
export function dayPhrase(startsAt: Date, now: Date): string {
  const day = artDateOf(startsAt)
  const today = artDateOf(now)
  if (day === today) return 'hoy'
  if (day === addDays(today, 1)) return 'mañana'
  return `el ${dayLabel(day).toLowerCase()}`
}

/** "Sábado 26, 21:00". */
export function callDayTime(startsAt: Date): string {
  return `${dayLabel(artDateOf(startsAt))}, ${artTimeOf(startsAt)}`
}

/** "Rival para hoy", "Arquero para el sábado 26", "3 jugadores para mañana". */
export function callHeadline(call: MatchCallNeed & { startsAt: Date }, now: Date): string {
  const need = needLabel(call)
  return `${need.charAt(0).toUpperCase()}${need.slice(1)} para ${dayPhrase(call.startsAt, now)}`
}

/** El mensaje con el que quien se anotó le escribe a quien busca (o al complejo). */
export function joinerMessage(
  call: MatchCallNeed & { startsAt: Date; tenantName: string },
  now: Date,
): string {
  const where = `para ${dayPhrase(call.startsAt, now)} a las ${artTimeOf(call.startsAt)} en ${call.tenantName}`
  if (call.kind === 'rival') {
    return `Hola, vi en TurnoGol que buscan rival ${where}. Tengo equipo. ¿Jugamos?`
  }
  if (call.kind === 'goalkeeper') {
    return `Hola, vi en TurnoGol que les falta arquero ${where}. Yo atajo. ¿Me sumo?`
  }
  return `Hola, vi en TurnoGol que les faltan jugadores ${where}. ¿Me sumo?`
}

/** Lo que el complejo le manda a quien lo pidió, con su link privado. */
export function requesterMessage(
  call: MatchCallNeed & { startsAt: Date },
  name: string | null,
  url: string,
  now: Date,
): string {
  const when = `${dayPhrase(call.startsAt, now)} a las ${artTimeOf(call.startsAt)}`
  return `Hola${name ? ` ${name}` : ''}, ya publicamos que buscás ${needLabel(call)} para ${when}. Los que se anoten te escriben a este número. Cuando consigas, avisá acá y no te escriben más: ${url}`
}

/** "Me sumo con mi equipo" o "Me sumo": el mismo texto con y sin cuenta. */
export const joinLabel = (call: Pick<MatchCallNeed, 'kind'>): string =>
  call.kind === 'rival' ? 'Me sumo con mi equipo' : 'Me sumo'

/** "Se anotó 1 equipo", "Se anotaron 3 personas". */
export function signupsLabel(kind: MatchCallNeed['kind'], count: number): string {
  if (count === 0) return 'Todavía no se anotó nadie'
  if (kind === 'rival') return count === 1 ? 'Se anotó 1 equipo' : `Se anotaron ${count} equipos`
  return count === 1 ? 'Se anotó 1 persona' : `Se anotaron ${count} personas`
}
