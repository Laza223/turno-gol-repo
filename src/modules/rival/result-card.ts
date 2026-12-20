// RIVAL Fase 1: el modelo de la tarjeta 9:16 del resultado (Blueprint 4B, maquetas T1–T2). Puro.
// Acá viven las reglas de la revisión legal (2026-12-12) sobre la tarjeta, ANTES del dibujo:
//   1. "Solo marcador" no lleva ni un nombre.
//   2. Nunca quién hizo un gol en contra: los en contra son un número por lado, sin persona, y
//      la tarjeta ni siquiera los muestra.
//   3. Un invitado sin cuenta sale como "Invitado", aunque tenga nombre en el plantel.
//   4. Sin fotos: el modelo no tiene ningún campo de imagen (tampoco `avatarUrl`).
//   5. Sin precios.
// Todo texto se sanea al subconjunto latino de las fuentes embebidas (`sanitizeName`): cualquier
// otro glifo haría que satori salga a la red en pleno dibujo.
import {
  MAX_SCORERS_PER_SIDE,
  type ResultCardHighlights,
  type ResultCardModel,
} from '@/lib/rival-result-image/model'
import type { ClubCardModel, ClubCardSide } from '@/lib/rival-result-image/club-plate'
import { sanitizeName } from '@/modules/tenants/story-summary'
import { crestDataUri } from './club-crest-svg'
import type { ClubBadge, ClubMatchPlayer, ClubMatchView, ClubSide } from './club-match.types'
import { matchdayDayTime } from './matchday-display'
import type { MatchdayPublic, MatchdayResult, MatchdayRosterEntry } from './matchday.types'

export type ResultCardMode = 'solo' | 'destacados'

const GUEST_CARD_NAME = 'Invitado'

/** Tope de un apodo en la tarjeta: más largo no entra en la línea de goles. */
const MAX_CARD_NAME = 14

/** El nombre de una ficha en la tarjeta. Invitado sin reclamar → "Invitado", siempre. */
export function cardNameOf(entry: Pick<MatchdayRosterEntry, 'origin' | 'claimed' | 'displayName'>) {
  if (entry.origin === 'guest' && !entry.claimed) return GUEST_CARD_NAME
  const clean = sanitizeName(entry.displayName, GUEST_CARD_NAME)
  return clean.length > MAX_CARD_NAME ? `${clean.slice(0, MAX_CARD_NAME - 1).trimEnd()}…` : clean
}

function scorers(
  ids: string[],
  goals: Record<string, number>,
  byId: Map<string, MatchdayRosterEntry>,
): { names: string[]; more: number } {
  const list = ids
    .map((id) => ({ entry: byId.get(id), goals: goals[id] ?? 0 }))
    .filter(
      (s): s is { entry: MatchdayRosterEntry; goals: number } => s.entry != null && s.goals > 0,
    )
    .sort((a, b) => b.goals - a.goals)
    .map((s) => `${cardNameOf(s.entry)} ${s.goals}`)
  return {
    names: list.slice(0, MAX_SCORERS_PER_SIDE),
    more: Math.max(0, list.length - MAX_SCORERS_PER_SIDE),
  }
}

function highlightsOf(
  result: MatchdayResult,
  roster: MatchdayRosterEntry[],
): ResultCardHighlights | null {
  const byId = new Map(roster.map((e) => [e.entryId, e]))
  const white = result.split ? scorers(result.white, result.goals, byId) : { names: [], more: 0 }
  const bib = result.split ? scorers(result.bib, result.goals, byId) : { names: [], more: 0 }
  const figuraEntry = result.figuraEntryId ? byId.get(result.figuraEntryId) : undefined
  const figura = figuraEntry ? cardNameOf(figuraEntry) : null
  if (white.names.length === 0 && bib.names.length === 0 && figura === null) return null
  return {
    whiteScorers: white.names,
    bibScorers: bib.names,
    whiteMore: white.more,
    bibMore: bib.more,
    figura,
  }
}

/**
 * El modelo de la tarjeta. Con turno reservado: "COMPLEJO · CANCHA · F5" y punto verde; sin turno:
 * "COMPLEJO · FÚTBOL 5" y punto gris (el verde es solo para canchas TurnoGol).
 */
export function buildResultCardModel(input: {
  matchday: Pick<MatchdayPublic, 'tenantName' | 'courtName' | 'format' | 'startsAt'>
  result: MatchdayResult
  roster: MatchdayRosterEntry[]
  mode: ResultCardMode
}): ResultCardModel {
  const { matchday: m, result, roster, mode } = input
  const tenant = sanitizeName(m.tenantName, 'Tu complejo')
  const venue =
    result.verified && m.courtName
      ? `${tenant} · ${sanitizeName(m.courtName, 'Cancha')} · F${m.format}`
      : `${tenant} · Fútbol ${m.format}`
  return {
    venue,
    when: matchdayDayTime(m.startsAt),
    verified: result.verified,
    split: result.split,
    whiteScore: result.whiteScore,
    bibScore: result.bibScore,
    highlights: mode === 'destacados' ? highlightsOf(result, roster) : null,
  }
}

/** El nombre de un club en la tarjeta (moderado, pero igual saneado al subconjunto latino). */
const MAX_CLUB_NAME = 22
function clubName(name: string): string {
  const clean = sanitizeName(name, 'Club')
  return clean.length > MAX_CLUB_NAME ? `${clean.slice(0, MAX_CLUB_NAME - 1).trimEnd()}…` : clean
}

function clubSide(
  badge: ClubBadge,
  score: number,
  side: ClubSide,
  roster: ClubMatchPlayer[],
  highlights: boolean,
): ClubCardSide {
  const list = highlights
    ? roster
        .filter((p) => p.side === side && p.goals > 0)
        .sort((a, b) => b.goals - a.goals)
        .map(
          (p) =>
            `${cardNameOf({ origin: 'self', claimed: false, displayName: p.nickname })} ${p.goals}`,
        )
    : []
  return {
    name: clubName(badge.name),
    initials: /^[A-ZÑ0-9]{2,3}$/.test(badge.look.initials) ? badge.look.initials : '',
    crest: crestDataUri(badge.look),
    score,
    scorers: list.slice(0, MAX_SCORERS_PER_SIDE),
    more: Math.max(0, list.length - MAX_SCORERS_PER_SIDE),
  }
}

/**
 * La tarjeta de un resultado OFICIAL de club (decisión del dueño 2026-12-19). `null` si no es
 * oficial: sin confirmar, sin acuerdo o con el turno caído no hay tarjeta. "Solo marcador" no lleva
 * ninguna persona; "Con destacados" suma goleadores (nunca en contra: el partido de club no los
 * carga) y la Figura por apodo, sin número.
 */
export function buildClubCardModel(input: {
  matchday: Pick<MatchdayPublic, 'tenantName' | 'courtName' | 'format' | 'startsAt'>
  view: ClubMatchView
  roster: ClubMatchPlayer[]
  mode: ResultCardMode
}): ClubCardModel | null {
  const { matchday: m, view, roster, mode } = input
  if (!view.official || !view.result || !view.away) return null
  if (view.result.home === null || view.result.away === null) return null
  const highlights = mode === 'destacados'
  const figuraEntry =
    highlights && view.result.figuraEntryId
      ? roster.find((p) => p.entryId === view.result?.figuraEntryId)
      : undefined
  const tenant = sanitizeName(m.tenantName, 'Tu complejo')
  return {
    venue: m.courtName
      ? `${tenant} · ${sanitizeName(m.courtName, 'Cancha')} · F${m.format}`
      : `${tenant} · Fútbol ${m.format}`,
    when: matchdayDayTime(m.startsAt),
    home: clubSide(view.home, view.result.home, 'home', roster, highlights),
    away: clubSide(view.away, view.result.away, 'away', roster, highlights),
    highlights,
    figura: figuraEntry
      ? cardNameOf({ origin: 'self', claimed: false, displayName: figuraEntry.nickname })
      : null,
  }
}
