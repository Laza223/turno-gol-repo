// RIVAL Fase 1: la lógica pura del post-partido (maquetas 3A–3E). Sin DB ni React: qué puede hacer
// quien mira, cómo arranca el editor, los topes de goles y qué se manda a la action. La base
// vuelve a validar todo (`rival_md_save_result`); esto es para que la pantalla no deje armar algo
// que después rebota.
import { SLOT_DURATION_MINUTES } from '@/shared/constants'
import { MAX_SCORE } from './matchday.schema'
import type {
  MatchdayPublic,
  MatchdayResult,
  MatchdayRosterEntry,
  ResultInput,
  TeamSide,
} from './matchday.types'

/** Ventana para cargar: hasta 7 días después de la hora vigente. */
const RESULT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000

/**
 * Desde cuándo se carga el resultado: al terminar el turno (decisión del 2026-12-20). Lo dice la
 * base (`resultFrom`); sin el dato, la hora más un turno.
 */
export function resultOpensAt(match: Pick<MatchdayPublic, 'startsAt' | 'resultFrom'>): Date {
  return match.resultFrom ?? new Date(match.startsAt.getTime() + SLOT_DURATION_MINUTES * 60_000)
}

/** Lo que el editor tiene en la mano. */
export type PostMatchState = {
  whiteScore: number
  bibScore: number
  /** Equipo de cada titular que jugó. Sin equipos armados, todos arrancan sin pechera (3D). */
  side: Record<string, TeamSide>
  /** "Ajustar quiénes vinieron": quitados del acta (se borra su lugar). */
  removed: string[]
  goals: Record<string, number>
  ownGoalsWhite: number
  ownGoalsBib: number
  figuraEntryId: string | null
  /** Goles que subieron el marcador al cargarlos: si se restan, el marcador vuelve atrás. */
  raised: Record<TeamSide, number>
}

/** ¿Quien mira puede cargar el resultado ahora? (3A). Corregir lo dice `result.correctable`. */
export function canLoadResult(
  match: Pick<MatchdayPublic, 'startsAt' | 'resultFrom' | 'canManage' | 'status' | 'bookingState'>,
  result: MatchdayResult | null,
  now: Date,
): boolean {
  if (result || !match.canManage || match.status !== 'open' || match.bookingState === 'lost') {
    return false
  }
  const start = match.startsAt.getTime()
  return now.getTime() >= resultOpensAt(match).getTime() && now.getTime() < start + RESULT_WINDOW_MS
}

/**
 * El punto de partida del editor: el resultado guardado (corregir), o el marcador en 0 con los
 * equipos guardados antes del partido, o todos sin pechera si no se armaron (3D).
 */
export function initialPostMatch(
  starters: MatchdayRosterEntry[],
  teams: Record<string, TeamSide> | null,
  result: MatchdayResult | null,
): PostMatchState {
  const ids = starters.map((s) => s.entryId)
  if (result) {
    const side: Record<string, TeamSide> = {}
    for (const id of ids) side[id] = result.bib.includes(id) ? 'bib' : 'white'
    return {
      whiteScore: result.whiteScore,
      bibScore: result.bibScore,
      side,
      removed: [],
      goals: { ...result.goals },
      ownGoalsWhite: result.ownGoalsWhite,
      ownGoalsBib: result.ownGoalsBib,
      figuraEntryId: result.figuraEntryId,
      raised: { white: 0, bib: 0 },
    }
  }
  const side: Record<string, TeamSide> = {}
  for (const id of ids) side[id] = teams?.[id] ?? 'white'
  return {
    whiteScore: 0,
    bibScore: 0,
    side,
    removed: [],
    goals: {},
    ownGoalsWhite: 0,
    ownGoalsBib: 0,
    figuraEntryId: null,
    raised: { white: 0, bib: 0 },
  }
}

/** Los que jugaron (titulares que no se quitaron), en el orden del plantel. */
export function playedOf(
  starters: MatchdayRosterEntry[],
  s: PostMatchState,
): MatchdayRosterEntry[] {
  return starters.filter((e) => !s.removed.includes(e.entryId))
}

export function sideMembers(
  starters: MatchdayRosterEntry[],
  s: PostMatchState,
  side: TeamSide,
): MatchdayRosterEntry[] {
  return playedOf(starters, s).filter((e) => s.side[e.entryId] === side)
}

/** Goles cargados de un lado (a favor + en contra que suman a ese lado). */
export function goalsLoaded(starters: MatchdayRosterEntry[], s: PostMatchState, side: TeamSide) {
  const own = side === 'white' ? s.ownGoalsWhite : s.ownGoalsBib
  return sideMembers(starters, s, side).reduce((n, e) => n + (s.goals[e.entryId] ?? 0), own)
}

const scoreOf = (s: PostMatchState, side: TeamSide) =>
  side === 'white' ? s.whiteScore : s.bibScore

/** Cambiar un marcador. Si baja por debajo de los goles cargados, se descargan desde el final. */
export function setScore(
  starters: MatchdayRosterEntry[],
  s: PostMatchState,
  side: TeamSide,
  value: number,
): PostMatchState {
  const score = Math.max(0, Math.min(MAX_SCORE, value))
  const raised = { ...s.raised, [side]: 0 }
  let next: PostMatchState =
    side === 'white' ? { ...s, raised, whiteScore: score } : { ...s, raised, bibScore: score }
  let over = goalsLoaded(starters, next, side) - score
  if (over <= 0) return next
  const goals = { ...next.goals }
  for (const e of [...sideMembers(starters, next, side)].reverse()) {
    while (over > 0 && (goals[e.entryId] ?? 0) > 0) {
      goals[e.entryId] = (goals[e.entryId] ?? 0) - 1
      if (goals[e.entryId] === 0) delete goals[e.entryId]
      over--
    }
  }
  next = { ...next, goals }
  if (over > 0) {
    next =
      side === 'white'
        ? { ...next, ownGoalsWhite: next.ownGoalsWhite - over }
        : { ...next, ownGoalsBib: next.ownGoalsBib - over }
  }
  return next
}

/**
 * Si los goles cargados ya son los del marcador, uno más lo sube: cada gol se carga una sola vez.
 * Restarlo lo baja solo si lo había subido él; un marcador puesto a mano no se toca.
 */
function followScore(
  starters: MatchdayRosterEntry[],
  s: PostMatchState,
  side: TeamSide,
  delta: 1 | -1,
): PostMatchState | null {
  const score = scoreOf(s, side)
  if (goalsLoaded(starters, s, side) < score) return s
  if (delta === 1 && score >= MAX_SCORE) return null
  if (delta === -1 && s.raised[side] === 0) return s
  return {
    ...s,
    [side === 'white' ? 'whiteScore' : 'bibScore']: score + delta,
    raised: { ...s.raised, [side]: s.raised[side] + delta },
  }
}

/** Sumar o restar un gol a un jugador (o un gol en contra a un lado, con `entryId = null`). */
export function bumpGoal(
  starters: MatchdayRosterEntry[],
  prev: PostMatchState,
  side: TeamSide,
  entryId: string | null,
  delta: 1 | -1,
): PostMatchState {
  const had =
    entryId === null
      ? prev[side === 'white' ? 'ownGoalsWhite' : 'ownGoalsBib']
      : (prev.goals[entryId] ?? 0)
  if (delta === -1 && had === 0) return prev
  const s = followScore(starters, prev, side, delta)
  if (!s) return prev
  if (entryId === null) {
    const key = side === 'white' ? 'ownGoalsWhite' : 'ownGoalsBib'
    return { ...s, [key]: Math.max(0, s[key] + delta) }
  }
  const n = Math.max(0, (s.goals[entryId] ?? 0) + delta)
  const goals = { ...s.goals }
  if (n === 0) delete goals[entryId]
  else goals[entryId] = n
  return { ...s, goals }
}

/** Pasar a alguien al otro equipo: sus goles se borran (eran del otro lado). */
export function switchSide(s: PostMatchState, entryId: string): PostMatchState {
  const goals = { ...s.goals }
  delete goals[entryId]
  return {
    ...s,
    side: { ...s.side, [entryId]: s.side[entryId] === 'bib' ? 'white' : 'bib' },
    goals,
  }
}

/** Cruzar a dos de equipos distintos ("Tocá dos para cruzarlos"). */
export function swapSides(s: PostMatchState, a: string, b: string): PostMatchState {
  if (s.side[a] === s.side[b]) return s
  return switchSide(switchSide(s, a), b)
}

/** Quitar del acta o devolver ("Ajustar quiénes vinieron"). Quitado: sin goles ni Figura. */
export function toggleRemoved(s: PostMatchState, entryId: string): PostMatchState {
  if (s.removed.includes(entryId)) {
    return { ...s, removed: s.removed.filter((id) => id !== entryId) }
  }
  const goals = { ...s.goals }
  delete goals[entryId]
  return {
    ...s,
    removed: [...s.removed, entryId],
    goals,
    figuraEntryId: s.figuraEntryId === entryId ? null : s.figuraEntryId,
  }
}

export type PostMatchProblem = 'no_bib' | 'too_few'

/** Lo que frena "Guardar resultado" con equipos. "Guardar solo el marcador" no lo pide. */
export function postMatchProblem(
  starters: MatchdayRosterEntry[],
  s: PostMatchState,
): PostMatchProblem | null {
  const played = playedOf(starters, s)
  if (played.length < 2) return 'too_few'
  const bib = sideMembers(starters, s, 'bib').length
  if (bib === 0 || bib === played.length) return 'no_bib'
  return null
}

/** Lo que se manda a la action. `split = false` = "Guardar solo el marcador". */
export function resultPayload(
  starters: MatchdayRosterEntry[],
  s: PostMatchState,
  split: boolean,
): ResultInput {
  const played = playedOf(starters, s)
  const ids = (side: TeamSide) =>
    played.filter((e) => s.side[e.entryId] === side).map((e) => e.entryId)
  return {
    whiteScore: s.whiteScore,
    bibScore: s.bibScore,
    split,
    white: split ? ids('white') : played.map((e) => e.entryId),
    bib: split ? ids('bib') : [],
    removed: [...s.removed],
    goals: split
      ? played
          .filter((e) => (s.goals[e.entryId] ?? 0) > 0)
          .map((e) => ({ entryId: e.entryId, count: s.goals[e.entryId]! }))
      : [],
    ownGoalsWhite: split ? s.ownGoalsWhite : 0,
    ownGoalsBib: split ? s.ownGoalsBib : 0,
    figuraEntryId:
      s.figuraEntryId && played.some((e) => e.entryId === s.figuraEntryId) ? s.figuraEntryId : null,
  }
}

/** ¿Cambió algo desde que se abrió? (cerrar con cambios pregunta antes). */
export function postMatchChanged(a: PostMatchState, b: PostMatchState): boolean {
  return JSON.stringify(normalize(a)) !== JSON.stringify(normalize(b))
}

function normalize(s: PostMatchState) {
  const sorted = <T>(o: Record<string, T>) =>
    Object.fromEntries(Object.entries(o).sort(([x], [y]) => x.localeCompare(y)))
  const { raised: _raised, ...rest } = s
  return { ...rest, side: sorted(s.side), goals: sorted(s.goals), removed: [...s.removed].sort() }
}

/** Los goleadores de cada equipo ("Nico 2, Fede 1") para La cancha. Sin en contra con nombre. */
export function scorersBySide(
  result: MatchdayResult,
  roster: MatchdayRosterEntry[],
): Record<TeamSide, string | null> {
  const byId = new Map(roster.map((e) => [e.entryId, e.displayName]))
  const side = (ids: string[]) =>
    ids
      .filter((id) => (result.goals[id] ?? 0) > 0 && byId.has(id))
      .sort((a, b) => (result.goals[b] ?? 0) - (result.goals[a] ?? 0))
      .map((id) => `${byId.get(id)} ${result.goals[id]}`)
      .join(', ') || null
  return { white: side(result.white), bib: side(result.bib) }
}
