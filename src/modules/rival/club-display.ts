// Textos y cuentas de Mi Club que se muestran: puros, con el día de Argentina.
import { buildGroupShareHref } from '@/lib/booking/group-share'
import { artDateOf } from '@/shared/time/art-date'

/** Lo que dura un club en formación para llegar a 5 (migr. 139). */
export const CLUB_FORMING_DAYS = 14
/** Las cuentas que lo hacen oficial. */
export const CLUB_OFFICIAL_AT = 5
/** El tope del plantel. */
export const CLUB_MAX_MEMBERS = 25
/** Con cuántos puede haber subcapitán. */
export const CLUB_VICE_FROM = 6

const DAY_MS = 86_400_000

const DAY_MONTH = new Intl.DateTimeFormat('es-AR', {
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
})

/** "17 de enero", con el día de Argentina. */
export function clubDayMonth(d: Date): string {
  return DAY_MONTH.format(new Date(`${artDateOf(d)}T12:00:00Z`))
}

/** Días que faltan hasta `until`, redondeando para arriba (lo que falta de hoy cuenta como uno). */
export function daysUntil(until: Date, now: Date): number {
  return Math.max(0, Math.ceil((until.getTime() - now.getTime()) / DAY_MS))
}

/** Hasta cuándo tiene un club en formación para llegar a 5. */
export function formingDeadline(createdAt: Date): Date {
  return new Date(createdAt.getTime() + CLUB_FORMING_DAYS * DAY_MS)
}

/** "Quedan 11 días", "Queda 1 día" o "Último día". */
export function daysLeftLabel(until: Date, now: Date): string {
  const days = daysUntil(until, now)
  if (days <= 1 && until.getTime() - now.getTime() < DAY_MS) return 'Último día'
  return days === 1 ? 'Queda 1 día' : `Quedan ${days} días`
}

/** Lo que dice el medidor de un club en formación del lado derecho. */
export function formingMeterNote(members: number, createdAt: Date, now: Date): string {
  const missing = CLUB_OFFICIAL_AT - members
  const left = daysLeftLabel(formingDeadline(createdAt), now)
  return missing === 1 ? `Falta 1 · ${left.charAt(0).toLowerCase()}${left.slice(1)}` : left
}

/** El link para fichar (sin dominio: lo completa quien lo usa). */
export const clubInvitePath = (token: string) => `/rival/fichar/${token}`

/** El mensaje para el grupo de WhatsApp. Lo manda el capitán: el nombre va. */
export function clubShareMessage(clubName: string, url: string): string {
  return `¡Fichá en ${clubName}! Elegí tu número acá: ${url}`
}

export function clubShareHref(clubName: string, url: string): string {
  return buildGroupShareHref(clubShareMessage(clubName, url))
}

export const CLUB_ROLE_LABEL = {
  captain: 'Capitán',
  vice: 'Subcapitán',
  player: '',
} as const

/** Los números del 1 al 11 en la grilla; el resto, con "Otro". */
export const CLUB_GRID_NUMBERS = Array.from({ length: 11 }, (_, i) => i + 1)

/** El primer número libre, empezando por los de la grilla. */
export function firstFreeNumber(taken: readonly number[]): number {
  const set = new Set(taken)
  for (let n = 1; n <= 99; n++) if (!set.has(n)) return n
  return 1
}

export const isClubNumber = (n: unknown): n is number =>
  typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 99
