// RIVAL Fase 1 (La cancha): los textos del cabezal, del cupo y de las fichas. Puros y sin DB; el
// día y la hora SIEMPRE salen del reloj ART.
import { capitalizeFirst } from '@/lib/format'
import { artDateOf } from '@/shared/time/art-date'
import { artTimeOf, weekdayOf } from './rival-display'
import type { MatchdayPublic, MatchdayRosterEntry, MyFijo, TeamSide } from './matchday.types'

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

/** "Martes 15 dic · 21:00". */
export function matchdayDayTime(startsAt: Date): string {
  const date = artDateOf(startsAt)
  const [, month, day] = date.split('-')
  const weekday = capitalizeFirst(weekdayOf(date))
  return `${weekday} ${Number(day)} ${MONTHS[Number(month) - 1]} · ${artTimeOf(startsAt)}`
}

const LONG_DATE = new Intl.DateTimeFormat('es-AR', {
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
})

/** El título corto de La cancha: "Martes 21:00", u "Hoy 21:00" si es hoy (en ART). */
export function matchdayHeadline(startsAt: Date, now: Date): string {
  const date = artDateOf(startsAt)
  const day = date === artDateOf(now) ? 'Hoy' : capitalizeFirst(weekdayOf(date))
  return `${day} ${artTimeOf(startsAt)}`
}

/** "15 de diciembre · Complejo Norte · Cancha 2 · Fútbol 5", debajo del título. */
export function matchdayWhere(
  m: Pick<MatchdayPublic, 'startsAt' | 'tenantName' | 'courtName' | 'format' | 'rotatingGoal'>,
): string {
  const date = LONG_DATE.format(new Date(`${artDateOf(m.startsAt)}T12:00:00Z`))
  return `${date} · ${matchdayTitle(m)} · Fútbol ${m.format}${m.rotatingGoal ? ' · Rotan el arco' : ''}`
}

/** Día ISO (1 = lunes … 7 = domingo) de un día calendario. */
export function isoWeekdayOf(date: string): number {
  const day = new Date(`${date}T12:00:00Z`).getUTCDay()
  return day === 0 ? 7 : day
}

/** ¿El instante cae en el día y la hora del Fijo (ART)? Lo usan el servidor y la pantalla Armar. */
export function isFijoSlot(fijo: Pick<MyFijo, 'weekday' | 'localTime'>, startsAt: Date): boolean {
  return (
    isoWeekdayOf(artDateOf(startsAt)) === fijo.weekday && artTimeOf(startsAt) === fijo.localTime
  )
}

/** El título: "Complejo Norte · Cancha 2" (la cancha, solo con turno verificado). */
export function matchdayTitle(m: Pick<MatchdayPublic, 'tenantName' | 'courtName'>): string {
  return m.courtName ? `${m.tenantName} · ${m.courtName}` : m.tenantName
}

const AUTO_SLOT = /^(Lunes|Martes|Miércoles|Jueves|Viernes|Sábado|Domingo) \d{2}:\d{2}(?= · )/

/** El "Martes 21:00" con el que empieza el nombre automático de un Fijo; `null` si es propio. */
function autoSlot(fijoName: string | null | undefined): string | null {
  return AUTO_SLOT.exec(fijoName ?? '')?.[0] ?? null
}

/** El nombre que le puso el grupo; `null` si es el automático ("Martes 21:00 · Complejo"). */
export function ownFijoName(fijoName: string | null | undefined): string | null {
  return fijoName && autoSlot(fijoName) === null ? fijoName : null
}

/** El "Martes 21:00" de una fecha. */
function slotOf(startsAt: Date): string {
  return `${capitalizeFirst(weekdayOf(artDateOf(startsAt)))} ${artTimeOf(startsAt)}`
}

/**
 * El nombre del grupo para un texto que al lado ya pone el día y la hora de la fecha: el automático
 * se contradice si la fecha cae en otro horario, y ahí no va.
 */
export function fijoNameFor(m: Pick<MatchdayPublic, 'fijoName' | 'startsAt'>): string | null {
  const slot = autoSlot(m.fijoName)
  return slot && slot !== slotOf(m.startsAt) ? null : m.fijoName
}

/**
 * La etiqueta de arriba: "Fijo · Martes 21:00" o "Partido suelto". Es el horario del grupo y no el
 * de esta fecha, que va en el título: una armada en otro horario, o movida por el complejo, sigue
 * siendo del mismo grupo. Sale del nombre automático; sin él, de la fecha.
 */
export function matchdayBadge(
  m: Pick<MatchdayPublic, 'kind' | 'startsAt'> & { fijoName?: string | null },
): string {
  if (m.kind === 'club') return 'Partido de club'
  if (m.kind !== 'fijo') return 'Partido suelto'
  return `Fijo · ${autoSlot(m.fijoName) ?? slotOf(m.startsAt)}`
}

export type MatchdayTone = 'ok' | 'amber' | 'red'

/** El estado del turno (o del partido, si se canceló), con el color del punto. */
export function matchdayState(m: Pick<MatchdayPublic, 'status' | 'bookingState'>): {
  label: string
  tone: MatchdayTone
} {
  if (m.status === 'canceled') return { label: 'Partido cancelado', tone: 'red' }
  if (m.bookingState === 'lost') return { label: 'Turno cancelado', tone: 'red' }
  if (m.bookingState === 'unlinked') return { label: 'Sin turno reservado', tone: 'amber' }
  return { label: 'Turno reservado', tone: 'ok' }
}

/** "8/10 en cancha · faltan 2", "9/10 en cancha · falta 1" o "Completa · 10/10". */
export function quotaLabel(m: Pick<MatchdayPublic, 'startersCount' | 'maxStarters'>): string {
  const missing = m.maxStarters - m.startersCount
  if (missing <= 0) return `Completa · ${m.startersCount}/${m.maxStarters}`
  const tail = missing === 1 ? 'falta 1' : `faltan ${missing}`
  return `${m.startersCount}/${m.maxStarters} en cancha · ${tail}`
}

/** Lo mismo cuando ya no se suma nadie: "Jugaron 8", o "8 anotados" si no se jugó. */
export function closedQuotaLabel(startersCount: number, played: boolean): string {
  if (played) return startersCount === 1 ? 'Jugó 1' : `Jugaron ${startersCount}`
  return startersCount === 1 ? '1 anotado' : `${startersCount} anotados`
}

export const GUEST_RELATION_LABEL: Record<
  NonNullable<MatchdayRosterEntry['guestRelation']>,
  string
> = {
  friend: 'Amigo',
  family: 'Familiar',
  teammate: 'Compañero',
  guest: 'Invitado',
}

/** Lo que va debajo del nombre: "Vos", "Familiar de Nico" o nada. */
export function entrySubLabel(
  e: Pick<MatchdayRosterEntry, 'isMe' | 'origin' | 'guestRelation' | 'hostName'>,
): string | null {
  if (e.isMe) return 'Vos'
  if (e.origin === 'guest') {
    const rel = GUEST_RELATION_LABEL[e.guestRelation ?? 'guest']
    return e.hostName ? `${rel} de ${e.hostName}` : rel
  }
  return null
}

/**
 * Lo mismo en el dibujo, donde "Familiar de Nico" se corta: "De Nico". Con la lista pegada
 * (relación "Invitado") lo dirían todos y no va: la ficha punteada ya dice que no tiene cuenta.
 */
export function pitchSubLabel(e: Parameters<typeof entrySubLabel>[0]): string | null {
  if (e.isMe || e.origin !== 'guest') return entrySubLabel(e)
  if ((e.guestRelation ?? 'guest') === 'guest') return null
  return e.hostName ? `De ${e.hostName}` : null
}

/** La inicial de la ficha (sin foto). */
export function initialOf(name: string): string {
  // Por punto de código: un apodo que arranca con un emoji no se parte a la mitad.
  const [first] = Array.from(name.trim())
  return first ? first.toLocaleUpperCase('es-AR') : '?'
}

/** El nombre de cada equipo: nunca "blanco" ni colores, se distinguen por la pechera. */
export const TEAM_LABEL: Record<TeamSide, string> = {
  white: 'Sin pechera',
  bib: 'Con pechera',
}
