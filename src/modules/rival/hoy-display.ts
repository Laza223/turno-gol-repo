// Hoy y el cambio de turno: qué va en la tarjeta principal y los textos. Puro y sin DB; el día y la
// hora SIEMPRE salen del reloj ART.
import { capitalizeFirst } from '@/lib/format'
import { addDays } from '@/shared/dates/art'
import { artDateOf } from '@/shared/time/art-date'
import type { ClubHomeRow } from './club-match.types'
import type {
  Home,
  HomeBoardMatch,
  HomeBooking,
  HomeFijo,
  HomeMatch,
  TurnChange,
} from './hoy.types'
import { matchdayBadge, matchdayState } from './matchday-display'
import { artTimeOf, weekdayOf } from './rival-display'
import type { PlayedMatch } from './safety.types'

/** "Hoy 21:00", "Mañana 21:00" o "Martes 22 21:00". */
export function hoyHeadline(startsAt: Date, now: Date): string {
  const date = artDateOf(startsAt)
  // Espacio duro: en 390 px el número del día se iba al renglón de la hora.
  const day =
    date === artDateOf(now)
      ? 'Hoy'
      : date === addDays(artDateOf(now), 1)
        ? 'Mañana'
        : `${capitalizeFirst(weekdayOf(date))}\u00a0${Number(date.slice(8))}`
  return `${day} ${artTimeOf(startsAt)}`
}

/** "martes 22". */
export function weekdayDay(startsAt: Date): string {
  const date = artDateOf(startsAt)
  return `${weekdayOf(date)} ${Number(date.slice(8))}`
}

type UnarmedFijo = HomeFijo & { unarmedAt: Date }

type MainCard =
  | { kind: 'match'; startsAt: Date; match: HomeMatch }
  | { kind: 'booking'; startsAt: Date; booking: HomeBooking }
  | { kind: 'club'; startsAt: Date; club: ClubHomeRow }
  | { kind: 'board'; startsAt: Date; board: HomeBoardMatch }
  | { kind: 'fijo'; startsAt: Date; fijo: UnarmedFijo }
  | { kind: 'empty' }

const byDate = (a: { startsAt: Date }, b: { startsAt: Date }) =>
  a.startsAt.getTime() - b.startsAt.getTime()

const unarmed = (home: Home): UnarmedFijo[] =>
  home.fijos.filter((f): f is UnarmedFijo => f.unarmedAt !== null)

/** Los partidos de mi club que vienen o se están jugando (sin los resultados pendientes). */
export const clubMatches = (club: readonly ClubHomeRow[]): ClubHomeRow[] =>
  club.filter((r) => r.kind === 'match' || r.kind === 'playing')

/**
 * Lo más cercano entre mis partidos (los de siempre, los de club y los abiertos) y mi turno sin
 * partido armado. Un Fijo sin fecha todavía no es nada concreto: va solo si no hay otra cosa.
 */
export function mainCard(
  home: Home,
  board: readonly HomeBoardMatch[] = [],
  club: readonly ClubHomeRow[] = [],
): MainCard {
  const { booking } = home
  const [next] = [
    ...home.matches.map((match) => ({ kind: 'match' as const, startsAt: match.startsAt, match })),
    ...(booking ? [{ kind: 'booking' as const, startsAt: booking.startsAt, booking }] : []),
    ...clubMatches(club).map((c) => ({ kind: 'club' as const, startsAt: c.startsAt, club: c })),
    ...board.map((b) => ({ kind: 'board' as const, startsAt: b.startsAt, board: b })),
  ].sort(byDate)
  if (next) return next
  const [fijo] = unarmed(home).sort((a, b) => a.unarmedAt.getTime() - b.unarmedAt.getTime())
  return fijo ? { kind: 'fijo', startsAt: fijo.unarmedAt, fijo } : { kind: 'empty' }
}

export type AfterRow = {
  href: string
  startsAt: Date
  /** Grupo y lugar. */
  detail: string
  /** Cómo está lo mío; `pending` = hay algo para hacer (va en ámbar). */
  note: string
  pending: boolean
}

function matchNote(m: HomeMatch): { note: string; pending: boolean } {
  if (m.playing) return { note: 'Se está jugando', pending: false }
  if (m.bookingState === 'lost') return { note: 'Turno cancelado', pending: true }
  if (m.moved) return { note: 'Turno cambiado', pending: true }
  if (m.myStatus === null) return { note: 'Te falta confirmar', pending: true }
  const mine = m.myStatus === 'starter' ? 'Vas' : 'Estás en el banco'
  return m.bookingState === 'unlinked'
    ? { note: `${mine} · Sin turno reservado`, pending: true }
    : { note: mine, pending: false }
}

/** "Después": todo lo mío que no es la tarjeta principal, del más cercano al más lejano. */
export function afterRows(
  home: Home,
  board: readonly HomeBoardMatch[],
  main: MainCard = mainCard(home, board),
): AfterRow[] {
  const { booking } = home
  const rows: AfterRow[] = [
    ...home.matches
      .filter((m) => main.kind !== 'match' || m !== main.match)
      .map((m) => ({
        href: `/rival/p/${m.code}`,
        startsAt: m.startsAt,
        detail: [
          m.nameIsCustom ? m.fijoName : null,
          m.tenantName,
          `${m.startersCount} de ${m.maxStarters}`,
        ]
          .filter(Boolean)
          .join(' · '),
        ...matchNote(m),
      })),
    ...(booking && main.kind !== 'booking'
      ? [
          {
            href: `/rival/armar?reserva=${booking.bookingId}`,
            startsAt: booking.startsAt,
            detail: `${booking.tenantName} · ${booking.courtName}`,
            note: 'Turno reservado · Falta armar el partido',
            pending: true,
          },
        ]
      : []),
    ...unarmed(home)
      .filter((f) => main.kind !== 'fijo' || f !== main.fijo)
      .map((f) => ({
        href: `/rival/armar?fijo=${f.id}`,
        startsAt: f.unarmedAt,
        detail: f.nameIsCustom ? `${f.name} · ${f.tenantName}` : f.tenantName,
        note: 'Falta armar la fecha',
        pending: true,
      })),
    ...board
      .filter((b) => main.kind !== 'board' || b !== main.board)
      .map((b) => ({
        href: `/rival/partido/${b.id}`,
        startsAt: b.startsAt,
        detail: `${b.tenantName} · ${b.confirmed} de ${b.capacity}`,
        note: b.pending ? 'Pedido enviado' : 'Vas',
        pending: false,
      })),
  ]
  return rows.sort(byDate)
}

/**
 * "Mis partidos" de RIVAL v1: los partidos nuevos en los que estoy, para quien no tiene Hoy (se
 * sumó por el link y no está en la lista). Sin el turno sin partido: armar uno es de la lista.
 */
export function myMatchdayRows(home: Home, club: readonly ClubHomeRow[]): AfterRow[] {
  const rows = afterRows({ ...home, booking: null, fijos: [] }, [], { kind: 'empty' })
  return [
    ...rows,
    ...home.canceled.map((c) => ({
      href: `/rival/p/${c.code}`,
      startsAt: c.startsAt,
      detail: c.nameIsCustom ? `${c.fijoName} · ${c.tenantName}` : c.tenantName,
      note: 'Se canceló',
      pending: false,
    })),
    ...clubMatches(club).map((c) => ({
      href: `/rival/p/${c.code}`,
      startsAt: c.startsAt,
      detail: `${c.away ? `${c.home.name} vs ${c.away.name}` : c.home.name} · ${c.tenantName}`,
      note:
        c.kind === 'playing'
          ? 'Se está jugando'
          : c.bookingState === 'lost'
            ? 'Turno cancelado'
            : 'Partido de club',
      pending: c.bookingState === 'lost',
    })),
  ].sort(byDate)
}

/** Los partidos nuevos que ya jugué, sin el que se está jugando (ese va arriba). */
export function playedRows(
  played: readonly PlayedMatch[],
  current: readonly AfterRow[],
): AfterRow[] {
  const shown = new Set(current.map((r) => r.href))
  return played
    .map((m) => ({
      href: `/rival/p/${m.code}`,
      startsAt: m.startsAt,
      detail: m.tenantName,
      note: 'Jugado',
      pending: false,
    }))
    .filter((r) => !shown.has(r.href))
}

/** Qué pasa con el partido o el turno, arriba de la tarjeta; `null` = todo normal. */
export function homeMatchState(
  m: HomeMatch,
): { label: string; tone: 'red' | 'amber' | 'ok' } | null {
  if (m.playing) return { label: 'Se está jugando', tone: 'ok' }
  if (m.bookingState === 'verified') {
    return m.moved ? { label: 'Turno cambiado', tone: 'amber' } : null
  }
  return matchdayState({ status: 'open', bookingState: m.bookingState })
}

/** "Vas de titular, con pechera" o "Estás en el banco"; `null` si todavía no dije nada. */
export function myPlaceLine(m: Pick<HomeMatch, 'myStatus' | 'myTeam'>): string | null {
  if (m.myStatus === null) return null
  if (m.myStatus === 'bench') return 'Estás en el banco'
  if (m.myTeam === null) return 'Vas de titular'
  return m.myTeam === 'bib' ? 'Vas de titular, con pechera' : 'Vas de titular, sin pechera'
}

/** La etiqueta de la tarjeta: el nombre del grupo, "Fijo · Martes 21:00" o "Partido suelto". */
export function homeMatchBadge(m: HomeMatch): string {
  if (m.nameIsCustom && m.fijoName) return m.fijoName
  const kind = m.fijoName === null ? 'casual' : 'fijo'
  return matchdayBadge({ kind, startsAt: m.startsAt, fijoName: m.fijoName })
}

/** Lo que va a la derecha del cupo. Lo mío va aparte (`myPlaceLine`). */
export function quotaSide(m: HomeMatch): { text: string; tone: 'amber' | 'green' } {
  const missing = m.maxStarters - m.startersCount
  if (missing > 0) return { text: missing === 1 ? 'Falta 1' : `Faltan ${missing}`, tone: 'amber' }
  return { text: 'Completa', tone: 'green' }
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
