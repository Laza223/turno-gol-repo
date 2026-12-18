// Hoy y el cambio de turno: qué va en la tarjeta principal y los textos. Puro y sin DB; el día y la
// hora SIEMPRE salen del reloj ART.
import { capitalizeFirst } from '@/lib/format'
import { artDateOf } from '@/shared/time/art-date'
import type {
  Home,
  HomeBoardMatch,
  HomeBooking,
  HomeFijo,
  HomeMatch,
  TurnChange,
} from './hoy.types'
import { matchdayBadge } from './matchday-display'
import { artTimeOf, weekdayOf } from './rival-display'

/** "Hoy 21:00", o "Martes 22 21:00". */
export function hoyHeadline(startsAt: Date, now: Date): string {
  const date = artDateOf(startsAt)
  // Espacio duro: en 390 px el número del día se iba al renglón de la hora.
  const day =
    date === artDateOf(now)
      ? 'Hoy'
      : `${capitalizeFirst(weekdayOf(date))}\u00a0${Number(date.slice(8))}`
  return `${day} ${artTimeOf(startsAt)}`
}

/** "martes 22". */
export function weekdayDay(startsAt: Date): string {
  const date = artDateOf(startsAt)
  return `${weekdayOf(date)} ${Number(date.slice(8))}`
}

type MainCard =
  | { kind: 'match'; match: HomeMatch }
  | { kind: 'booking'; booking: HomeBooking }
  | { kind: 'fijo'; fijo: HomeFijo & { unarmedAt: Date } }
  | { kind: 'empty' }

/** La primera que exista: partido próximo, reserva sin partido, Fijo sin fecha, nada. */
export function mainCard(home: Home): MainCard {
  const [match] = home.matches
  if (match) return { kind: 'match', match }
  if (home.booking) return { kind: 'booking', booking: home.booking }
  const [fijo] = home.fijos
    .filter((f): f is HomeFijo & { unarmedAt: Date } => f.unarmedAt !== null)
    .sort((a, b) => a.unarmedAt.getTime() - b.unarmedAt.getTime())
  return fijo ? { kind: 'fijo', fijo } : { kind: 'empty' }
}

export type AfterRow = { href: string; startsAt: Date; detail: string }

function matchNote(m: HomeMatch): string {
  if (m.bookingState === 'lost') return 'Turno cancelado'
  if (m.moved) return 'Turno cambiado'
  if (m.myStatus === 'starter') return 'Vas'
  if (m.myStatus === 'bench') return 'Estás en el banco'
  return 'Te falta confirmar'
}

/** "Después": los otros partidos, más los del tablón, del más cercano al más lejano. */
export function afterRows(home: Home, board: readonly HomeBoardMatch[]): AfterRow[] {
  const rows: AfterRow[] = [
    ...home.matches.slice(1).map((m) => ({
      href: `/rival/p/${m.code}`,
      startsAt: m.startsAt,
      detail: `${m.tenantName} · ${m.startersCount}/${m.maxStarters} · ${matchNote(m)}`,
    })),
    ...board.map((b) => ({
      href: `/rival/partido/${b.id}`,
      startsAt: b.startsAt,
      detail: `${b.tenantName} · ${b.confirmed}/${b.capacity}${
        b.pending ? ' · Pedido enviado' : ''
      }`,
    })),
  ]
  return rows.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime()).slice(0, 6)
}

/** La etiqueta de la tarjeta: el nombre del grupo, "Fijo · Martes 21:00" o "Partido suelto". */
export function homeMatchBadge(m: HomeMatch): string {
  if (m.nameIsCustom && m.fijoName) return m.fijoName
  const kind = m.fijoName === null ? 'casual' : 'fijo'
  return matchdayBadge({ kind, startsAt: m.startsAt, fijoName: m.fijoName })
}

/** Lo que va a la derecha del cupo. */
export function quotaSide(m: HomeMatch): { text: string; tone: 'amber' | 'green' } | null {
  const missing = m.maxStarters - m.startersCount
  if (m.myStatus === 'bench') return { text: 'Estás en el banco', tone: 'amber' }
  if (missing > 0) return { text: missing === 1 ? 'Falta 1' : `Faltan ${missing}`, tone: 'amber' }
  if (m.myStatus === 'starter') {
    if (m.myTeam === null) return { text: 'Vas', tone: 'green' }
    return { text: m.myTeam === 'bib' ? 'Vas con pechera' : 'Vas sin pechera', tone: 'green' }
  }
  return { text: 'Cancha completa', tone: 'green' }
}

/** "23 puntos en 12 fechas". */
export function fijoPointsLine(f: Pick<HomeFijo, 'points' | 'dates'>): string {
  const points = f.points === 1 ? '1 punto' : `${f.points} puntos`
  const dates = f.dates === 1 ? '1 fecha' : `${f.dates} fechas`
  return `${points} en ${dates}`
}

/** "en la Cancha 2"; un nombre propio de cancha va sin artículo. */
function inCourt(name: string | null): string {
  if (!name) return ''
  return /^cancha/i.test(name) ? ` en la ${name}` : ` en ${name}`
}

/** El título y el cuerpo del aviso de cambio de turno. */
export function turnChangeText(
  change: TurnChange,
  isFijo: boolean,
): { title: string; body: string } {
  if (change.kind === 'canceled') {
    return {
      title: change.byPlayer ? 'Se canceló el turno' : 'El complejo canceló el turno',
      body: `Ya no tienen esa cancha, así que no se puede anotar nadie más.${
        isFijo ? ' La tabla y el historial del grupo siguen igual.' : ''
      }`,
    }
  }
  const sameDay = artDateOf(change.seenStartsAt) === artDateOf(change.startsAt)
  const when = (d: Date) =>
    sameDay ? `a las ${artTimeOf(d)}` : `el ${weekdayDay(d)} a las ${artTimeOf(d)}`
  const format = change.formatChanged ? ` La cancha nueva es de Fútbol ${change.format}.` : ''
  return {
    title: 'El complejo cambió el turno',
    body: `Era ${when(change.seenStartsAt)}${inCourt(change.seenCourtName)}. Ahora es ${when(
      change.startsAt,
    )}${inCourt(change.courtName)}.${format} Los que se anotaron siguen anotados.`,
  }
}

/** El mensaje de "Avisar al grupo". Sin precios ni personas. */
export function turnChangeMessage(change: TurnChange, tenantName: string, url: string): string {
  const at = `el ${weekdayDay(change.startsAt)} a las ${artTimeOf(change.startsAt)} en ${tenantName}`
  if (change.kind === 'canceled') {
    return `Ojo: se canceló el turno d${at}. Ya no tenemos esa cancha.\n${url}`
  }
  return `Ojo: cambió el turno. Ahora es ${at}, ${change.courtName}. Los anotados siguen anotados.\n${url}`
}
