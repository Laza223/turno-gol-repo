import type { ClubMatchView } from './club-match.types'
import { matchdayDayTime } from './matchday-display'

/** Partido de club: textos y reglas de pantalla, puros (los prueba `rival-club-match-display`). */

/** El parámetro del link para el otro capitán: `/rival/p/<código>?desafio=<token>`. */
export const CLUB_CHALLENGE_PARAM = 'desafio'

export function clubChallengeUrl(matchUrl: string, token: string): string {
  return `${matchUrl}?${CLUB_CHALLENGE_PARAM}=${token}`
}

type When = { startsAt: Date; tenantName: string }

/** "Pasar link" a los de mi club: que se anoten. */
export function clubMatchInviteMessage(
  m: When & { home: string; away: string | null },
  url: string,
): string {
  return [
    `⚽ *Partido de club · ${matchdayDayTime(m.startsAt)}*`,
    `📍 ${m.tenantName}`,
    m.away ? `${m.home} vs ${m.away}` : `${m.home} busca rival`,
    'Anotate con "Voy" acá:',
    url,
  ].join('\n')
}

/** "Pasar link al otro capitán": el desafío. */
export function clubChallengeMessage(m: When & { home: string }, url: string): string {
  return [
    `⚽ *${m.home} los desafía*`,
    `Partido de club · ${matchdayDayTime(m.startsAt)} en ${m.tenantName}.`,
    'Si sos capitán o subcapitán de tu club, aceptalo acá:',
    url,
  ].join('\n')
}

/** "Guardar y avisarle": que el otro club confirme el marcador. */
export function clubResultMessage(
  m: { home: string; away: string; homeScore: number; awayScore: number },
  url: string,
): string {
  return [
    `Cargamos el resultado: ${m.home} ${m.homeScore}-${m.awayScore} ${m.away}.`,
    'Confirmalo para que quede oficial:',
    url,
  ].join('\n')
}

/** El estado de arriba a la derecha. */
export function clubMatchState(
  view: Pick<ClubMatchView, 'official' | 'result' | 'resultUntil'>,
  match: { status: 'open' | 'canceled'; bookingState: 'verified' | 'lost' | 'unlinked' },
  now: Date,
): { label: string; tone: 'ok' | 'amber' | 'red' | 'gold' } {
  if (match.status === 'canceled') return { label: 'Partido cancelado', tone: 'red' }
  if (match.bookingState === 'lost') return { label: 'Turno cancelado', tone: 'red' }
  if (view.official) return { label: 'Oficial verificado', tone: 'gold' }
  if (view.result?.status === 'no_agreement') return { label: 'Sin acuerdo', tone: 'amber' }
  // Pasó el plazo sin confirmar: ya no falta nada, no cuenta.
  if (now.getTime() >= view.resultUntil.getTime()) {
    return { label: 'Venció el plazo: no cuenta', tone: 'amber' }
  }
  if (view.result?.status === 'pending') return { label: 'Falta confirmar', tone: 'amber' }
  if (match.bookingState === 'unlinked') return { label: 'Sin turno reservado', tone: 'amber' }
  return { label: 'Turno reservado', tone: 'ok' }
}

/** "24 de diciembre": hasta cuándo se puede volver a cargar. */
const DEADLINE_FMT = new Intl.DateTimeFormat('es-AR', {
  day: 'numeric',
  month: 'long',
  timeZone: 'America/Argentina/Buenos_Aires',
})

export function clubDeadlineLabel(until: Date): string {
  return DEADLINE_FMT.format(until)
}
