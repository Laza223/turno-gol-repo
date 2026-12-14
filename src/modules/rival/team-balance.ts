// RIVAL Fase 1 (Armar equipos, Blueprint 3): el motor que parte a los titulares en dos equipos
// parejos. TS puro, sin DB: corre SOLO en el servidor, con los pesos que devuelve
// `rival_md_team_inputs` (únicamente a quien gestiona). Hacia afuera devuelve listas de ids: ni
// pesos, ni puntajes, ni costos (decisión 2026-12-12, punto 7: "nadie ve números").
//
// Reglas (Blueprint 3A y "Reglas donde el blueprint calla → Equipos"):
// - tamaños con diferencia ≤ 1; si son impares se suma en memoria una ficha fantasma de peso 3 en
//   el equipo más corto (pensando en el que falta);
// - con dos arqueros de partido (los que se anotaron como "Arquero"), uno en cada equipo;
// - costo = 100·|Δpeso| + 15·|Δdefensores| + 15·|Δdelanteros| + 10·|Δarqueros de perfil|;
// - "Mezclar de nuevo" elige otra partición con costo ≤ mínimo + 25, distinta de la actual y de su
//   espejo (el mismo reparte con las pecheras cambiadas).
// Búsqueda exhaustiva hasta 16 fichas (fantasma incluida); de ahí a 26, búsqueda local con
// reinicios a partir de una semilla (mismo resultado para la misma semilla).

type TeamSide = 'white' | 'bib'

/** Lo que el motor sabe de cada titular. Nunca sale del servidor. */
export type BalancePlayer = {
  id: string
  /** Peso oculto 1..6 (división); 3 sin cuestionario, "Saltar" o invitado. */
  weight: number
  /** Se anotó como arquero en este partido. */
  goalkeeper: boolean
  /** Puesto declarado en el cuestionario; `null` si no tiene. */
  position: 'goalkeeper' | 'defender' | 'midfielder' | 'forward' | null
}

/** Dos equipos: ids de los lugares. `white` = sin pechera, `bib` = con pechera. */
export type Teams = { white: string[]; bib: string[] }

const GHOST_WEIGHT = 3
const EXHAUSTIVE_MAX = 16
const SHUFFLE_SLACK = 25
const LOCAL_RESTARTS = 400

type Slot = { weight: number; goalkeeper: boolean; def: number; fwd: number; gkProfile: number }

function slotOf(p: BalancePlayer | null): Slot {
  if (!p) return { weight: GHOST_WEIGHT, goalkeeper: false, def: 0, fwd: 0, gkProfile: 0 }
  return {
    weight: p.weight,
    goalkeeper: p.goalkeeper,
    def: p.position === 'defender' ? 1 : 0,
    fwd: p.position === 'forward' ? 1 : 0,
    gkProfile: p.position === 'goalkeeper' ? 1 : 0,
  }
}

/** Una partición: bit i prendido = la ficha i va al equipo A. La ficha 0 siempre en A (sin espejos). */
type Mask = number

function costOf(slots: readonly Slot[], mask: Mask): number {
  let w = 0
  let def = 0
  let fwd = 0
  let gk = 0
  for (let i = 0; i < slots.length; i++) {
    const s = slots[i]!
    const sign = mask & (1 << i) ? 1 : -1
    w += sign * s.weight
    def += sign * s.def
    fwd += sign * s.fwd
    gk += sign * s.gkProfile
  }
  return 100 * Math.abs(w) + 15 * Math.abs(def) + 15 * Math.abs(fwd) + 10 * Math.abs(gk)
}

function goalkeepersSplit(gkIdx: readonly number[], mask: Mask): boolean {
  if (gkIdx.length !== 2) return true
  return Boolean(mask & (1 << gkIdx[0]!)) !== Boolean(mask & (1 << gkIdx[1]!))
}

function popcount(n: number): number {
  let c = 0
  let x = n
  while (x) {
    x &= x - 1
    c++
  }
  return c
}

/** Generador pseudoaleatorio chico y determinístico (mulberry32). */
function rngOf(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

type Problem = {
  /** Titulares ordenados por id (el orden de entrada no cambia el resultado). */
  players: BalancePlayer[]
  /** Fichas: los titulares y, si son impares, la fantasma al final. */
  slots: Slot[]
  gkIdx: number[]
  half: number
}

function problemOf(players: readonly BalancePlayer[]): Problem {
  const sorted = [...players].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  const slots = sorted.map(slotOf)
  if (slots.length % 2 === 1) slots.push(slotOf(null))
  const gkIdx = sorted.flatMap((p, i) => (p.goalkeeper ? [i] : []))
  return { players: sorted, slots, gkIdx, half: slots.length / 2 }
}

/** Todas las particiones válidas con su costo (exhaustiva) o los óptimos locales encontrados. */
function candidates(pb: Problem, seed: number): Map<Mask, number> {
  const out = new Map<Mask, number>()
  const n = pb.slots.length
  if (n === 0) return out
  if (n <= EXHAUSTIVE_MAX) {
    const rest = n - 1
    for (let bits = 0; bits < 1 << rest; bits++) {
      if (popcount(bits) !== pb.half - 1) continue
      const mask = (bits << 1) | 1
      if (!goalkeepersSplit(pb.gkIdx, mask)) continue
      out.set(mask, costOf(pb.slots, mask))
    }
    return out
  }
  const rng = rngOf(seed)
  for (let r = 0; r < LOCAL_RESTARTS; r++) {
    let mask = randomMask(pb, rng)
    let cost = costOf(pb.slots, mask)
    for (;;) {
      let best = cost
      let bestMask = mask
      for (let i = 0; i < n; i++) {
        if (!(mask & (1 << i))) continue
        for (let j = 0; j < n; j++) {
          if (mask & (1 << j)) continue
          const next = (mask & ~(1 << i)) | (1 << j)
          if (!goalkeepersSplit(pb.gkIdx, next)) continue
          const c = costOf(pb.slots, next)
          if (c < best) {
            best = c
            bestMask = next
          }
        }
      }
      if (bestMask === mask) break
      mask = bestMask
      cost = best
    }
    out.set(canonical(mask, n), cost)
  }
  return out
}

/** Una partición al azar que ya cumple con los arqueros. */
function randomMask(pb: Problem, rng: () => number): Mask {
  const n = pb.slots.length
  const order = Array.from({ length: n }, (_, i) => i)
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[order[i], order[j]] = [order[j]!, order[i]!]
  }
  let mask = 0
  let inA = 0
  if (pb.gkIdx.length === 2) {
    mask |= 1 << pb.gkIdx[0]!
    inA = 1
  }
  const gks = new Set(pb.gkIdx)
  for (const i of order) {
    if (inA >= pb.half) break
    if (gks.has(i)) continue
    mask |= 1 << i
    inA++
  }
  return canonical(mask, n)
}

/** La ficha 0 siempre en A: una partición y su espejo dan la misma máscara. */
function canonical(mask: Mask, n: number): Mask {
  return mask & 1 ? mask : ~mask & ((1 << n) - 1)
}

function toTeams(pb: Problem, mask: Mask, aIsWhite: boolean): Teams {
  const a: string[] = []
  const b: string[] = []
  pb.players.forEach((p, i) => (mask & (1 << i) ? a : b).push(p.id))
  return aIsWhite ? { white: a, bib: b } : { white: b, bib: a }
}

function maskOf(pb: Problem, teams: Teams): Mask | null {
  const white = new Set(teams.white)
  let mask = 0
  pb.players.forEach((p, i) => {
    if (white.has(p.id)) mask |= 1 << i
  })
  // La fantasma va con el equipo más corto: el que tiene menos titulares.
  if (pb.slots.length > pb.players.length && teams.white.length < teams.bib.length) {
    mask |= 1 << pb.players.length
  }
  return mask === 0 && pb.slots.length === 0 ? null : canonical(mask, pb.slots.length)
}

function minimum(found: Map<Mask, number>): { mask: Mask; cost: number } | null {
  let best: { mask: Mask; cost: number } | null = null
  for (const [mask, cost] of found) {
    if (!best || cost < best.cost || (cost === best.cost && mask < best.mask)) best = { mask, cost }
  }
  return best
}

/**
 * "Equipos parejos": la partición de menor costo. Determinística (no depende del orden de entrada).
 * Con 4 o más titulares siempre hay una; con menos devuelve todo en `white`.
 */
export function balanceTeams(players: readonly BalancePlayer[]): Teams {
  const pb = problemOf(players)
  const best = minimum(candidates(pb, 1))
  if (!best) return { white: pb.players.map((p) => p.id), bib: [] }
  return toTeams(pb, best.mask, true)
}

/**
 * "Mezclar de nuevo": otra partición con costo ≤ mínimo + 25, distinta de `current` y de su espejo,
 * elegida con `seed`. Si no hay ninguna en ese margen, la siguiente más pareja; si no hay otra
 * posible, devuelve `current`.
 */
export function shuffleTeams(
  players: readonly BalancePlayer[],
  current: Teams,
  seed: number,
): Teams {
  const pb = problemOf(players)
  const found = candidates(pb, seed)
  const best = minimum(found)
  if (!best) return current
  const now = maskOf(pb, current)
  const others = [...found].filter(([mask]) => mask !== now)
  if (others.length === 0) return current
  const rng = rngOf(seed ^ 0x9e3779b9)
  const near = others.filter(([, cost]) => cost <= best.cost + SHUFFLE_SLACK).map(([m]) => m)
  const pool =
    near.length > 0
      ? near.sort((x, y) => x - y)
      : [others.reduce((a, b) => (b[1] < a[1] || (b[1] === a[1] && b[0] < a[0]) ? b : a))[0]]
  const pick = pool[Math.floor(rng() * pool.length)]!
  return toTeams(pb, pick, rng() < 0.5)
}

/** Lo mínimo para validar o acomodar equipos: quién es titular y quién es arquero. */
export type TeamStarter = { id: string; goalkeeper: boolean }

/** Qué impide guardar: lo mismo que valida `rival_md_save_teams` (la base es la que manda). */
export type TeamsProblem = 'stale' | 'too_few' | 'sizes' | 'goalkeepers' | null

export function teamsProblem(teams: Teams, starters: readonly TeamStarter[]): TeamsProblem {
  const all = [...teams.white, ...teams.bib]
  const ids = new Set(starters.map((s) => s.id))
  if (new Set(all).size !== all.length || all.length !== ids.size || all.some((i) => !ids.has(i))) {
    return 'stale'
  }
  if (starters.length < 4) return 'too_few'
  if (Math.abs(teams.white.length - teams.bib.length) > 1) return 'sizes'
  const gks = starters.filter((s) => s.goalkeeper).map((s) => s.id)
  if (gks.length === 2) {
    const white = new Set(teams.white)
    if (white.has(gks[0]!) === white.has(gks[1]!)) return 'goalkeepers'
  }
  return null
}

/**
 * Los equipos del editor cuando cambió la lista (maqueta 2I): se van los que ya no son titulares y
 * cada nuevo entra al equipo con menos titulares (empate: sin pechera), con la misma excepción del
 * arquero que el trigger de la base. Si al irse varios de un lado la diferencia pasa de 1, cruza el
 * último jugador de campo del equipo largo.
 */
export function reconcileTeams(prev: Teams, starters: readonly TeamStarter[]): Teams {
  const byId = new Map(starters.map((s) => [s.id, s]))
  const white = prev.white.filter((id) => byId.has(id))
  const bib = prev.bib.filter((id) => byId.has(id))
  const placed = new Set([...white, ...bib])
  const isGk = (id: string) => byId.get(id)?.goalkeeper === true
  for (const s of starters) {
    if (placed.has(s.id)) continue
    let side: TeamSide = bib.length < white.length ? 'bib' : 'white'
    if (s.goalkeeper) {
      const gkW = white.some(isGk)
      const gkB = bib.some(isGk)
      if (side === 'white' && gkW && !gkB && Math.abs(bib.length + 1 - white.length) <= 1) {
        side = 'bib'
      } else if (side === 'bib' && gkB && !gkW && Math.abs(white.length + 1 - bib.length) <= 1) {
        side = 'white'
      }
    }
    ;(side === 'white' ? white : bib).push(s.id)
    placed.add(s.id)
  }
  while (Math.abs(white.length - bib.length) > 1) {
    const [long, short] = white.length > bib.length ? [white, bib] : [bib, white]
    const idx = long.findLastIndex((id) => !isGk(id))
    const [moved] = long.splice(idx >= 0 ? idx : long.length - 1, 1)
    short.push(moved!)
  }
  return { white, bib }
}

/** Cómo quedan los equipos y la marca después de tocar una ficha (o un lugar libre) en el editor. */
export type PitchPick = { teams: Teams; selected: string | null; moved: boolean }

/**
 * Tocar en el editor: la primera ficha queda marcada; otra del mismo equipo cambia la marca; una
 * del otro equipo las cruza. Un lugar libre (`entryId` null, impares) recibe a la marcada si los
 * equipos quedan parejos.
 */
export function pickOnPitch(
  teams: Teams,
  selected: string | null,
  side: 'white' | 'bib',
  entryId: string | null,
): PitchPick {
  const same = { teams, selected, moved: false }
  const selSide = selected ? (teams.white.includes(selected) ? 'white' : 'bib') : null
  if (entryId === null) {
    if (!selected || selSide === side) return same
    const from = selSide === 'white' ? teams.white : teams.bib
    const to = side === 'white' ? teams.white : teams.bib
    if (to.length + 1 - (from.length - 1) > 1) return same
    const nextFrom = from.filter((id) => id !== selected)
    const nextTo = [...to, selected]
    return {
      teams: side === 'white' ? { white: nextTo, bib: nextFrom } : { white: nextFrom, bib: nextTo },
      selected: null,
      moved: true,
    }
  }
  if (selected === entryId) return { teams, selected: null, moved: false }
  if (!selected || selSide === side) return { teams, selected: entryId, moved: false }
  const swap = (ids: string[]) =>
    ids.map((id) => (id === selected ? entryId : id === entryId ? selected : id))
  return { teams: { white: swap(teams.white), bib: swap(teams.bib) }, selected: null, moved: true }
}

/**
 * Desparejos: un lado con dos titulares o más que el otro. Pasa con equipos guardados cuando se
 * bajan del mismo lado y no hay banco que los reemplace; ahí ya no son "Equipos parejos".
 */
export function teamsUneven(teams: Teams): boolean {
  return Math.abs(teams.white.length - teams.bib.length) > 1
}

/** Los mismos equipos con las mismas pecheras, sin importar el orden de cada lado. */
export function sameTeams(a: Teams, b: Teams): boolean {
  const same = (x: string[], y: string[]) => {
    if (x.length !== y.length) return false
    const ys = new Set(y)
    return x.every((id) => ys.has(id))
  }
  return same(a.white, b.white) && same(a.bib, b.bib)
}
