// RIVAL Fase 1: los textos que se pasan al grupo de WhatsApp (blueprint 1B, plantillas 1 y 3, y
// la hoja "Subió X del banco"). Puros y SIN precios: el día y la hora salen del reloj ART.
import { capitalizeFirst } from '@/lib/format'
import { artDateOf } from '@/shared/time/art-date'
import { ownFijoName } from './matchday-display'
import { artTimeOf, weekdayOf } from './rival-display'
import type { MatchdayBookingState } from './matchday.types'

export type ShareMatchday = {
  startsAt: Date
  tenantName: string
  courtName: string | null
  format: number
  fijoName: string | null
  bookingState: MatchdayBookingState
  startersCount: number
  maxStarters: number
}

/** "Martes 21:00". */
function whenOf(startsAt: Date): string {
  return `${capitalizeFirst(weekdayOf(artDateOf(startsAt)))} ${artTimeOf(startsAt)}`
}

/** "15/12". */
function dayMonthOf(startsAt: Date): string {
  const [, month, day] = artDateOf(startsAt).split('-')
  return `${day}/${month}`
}

/**
 * Mensaje para convocar al grupo. Con turno reservado (plantilla 1): complejo, cancha y cuántos
 * van. Sin turno (plantilla 3): sirve para juntar los "Voy", sin prometer cancha. Con gente
 * anotada sin cuenta (`listed`), les pide que elijan su nombre: así no ocupan dos lugares.
 */
export function buildMatchdayInviteMessage(
  m: ShareMatchday,
  url: string,
  { listed = false }: { listed?: boolean } = {},
): string {
  const ask = 'Si ya estás en la lista, entrá y elegí tu nombre. Si no, confirmá con "Voy":'
  const when = whenOf(m.startsAt)
  if (m.bookingState === 'verified') {
    const day = `${capitalizeFirst(weekdayOf(artDateOf(m.startsAt)))} ${dayMonthOf(m.startsAt)} · ${artTimeOf(m.startsAt)}`
    const name = ownFijoName(m.fijoName)
    const where = m.courtName ? `${m.tenantName} · ${m.courtName}` : m.tenantName
    return [
      // El día, la hora y el complejo, una sola vez cada uno.
      `⚽ *${name ?? day}*`,
      ...(name ? [`🗓️ ${day}`] : []),
      `📍 ${where} (F${m.format})`,
      `Ya estamos ${m.startersCount}/${m.maxStarters}. ${listed ? ask : 'Confirmá con "Voy" acá:'}`,
      url,
    ].join('\n')
  }
  return [
    `⚽ *Armando partido · ${when} (F${m.format})*`,
    `📍 ${m.tenantName}`,
    listed ? ask : 'Confirmá con "Voy" así cerramos cuántos somos:',
    url,
  ].join('\n')
}

/** "Me bajé y subió X del banco": para avisar al grupo en un toque. */
export function buildPromotedMessage(
  m: Pick<ShareMatchday, 'startsAt' | 'tenantName' | 'startersCount' | 'maxStarters'>,
  promoted: string[],
  url: string,
): string {
  const who =
    promoted.length === 1
      ? `Subió ${promoted[0]} del banco.`
      : `Subieron ${promoted.slice(0, -1).join(', ')} y ${promoted.at(-1)} del banco.`
  return [
    `Me bajé del partido del ${whenOf(m.startsAt)} en ${m.tenantName}. ${who}`,
    `Estamos ${m.startersCount}/${m.maxStarters}.`,
    url,
  ].join('\n')
}

/** Un jugador en el mensaje de equipos: su apodo (o el nombre del invitado) y si ataja. */
export type TeamsMessagePlayer = { name: string; goalkeeper: boolean }

/**
 * "Pasar equipos por WhatsApp" (maqueta 2G): los dos equipos con 🧤 en los arqueros, el banco si
 * hay y el link. Sin precios. En el mensaje van los emojis ⚪ 🎽; en la pantalla, anillos.
 */
export function buildTeamsMessage(
  m: Pick<ShareMatchday, 'startsAt' | 'tenantName'>,
  teams: { white: TeamsMessagePlayer[]; bib: TeamsMessagePlayer[]; bench: string[] },
  url: string,
): string {
  const list = (ps: TeamsMessagePlayer[]) =>
    ps.map((p) => (p.goalkeeper ? `${p.name} 🧤` : p.name)).join(', ')
  return [
    `⚽ *${whenOf(m.startsAt)} · ${m.tenantName}*`,
    `⚪ *Sin pechera:* ${list(teams.white)}`,
    `🎽 *Con pechera:* ${list(teams.bib)}`,
    ...(teams.bench.length > 0 ? [`⏳ El banco: ${teams.bench.join(', ')}`] : []),
    url,
  ].join('\n')
}
