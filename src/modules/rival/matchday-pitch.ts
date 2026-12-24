// RIVAL Fase 1 (La cancha): dónde va cada ficha en el dibujo de la cancha. Puro y sin DB.
// La cancha es una sola (todavía no hay equipos): dos arcos, uno arriba y otro abajo, y el resto
// de los lugares en filas simétricas entre los dos.

export type PitchView = 'pitch' | 'list'

/** F4 a F7 abren en la cancha; F8 a F11 en la lista (en 390 px las fichas no entran cómodas). */
export function defaultPitchView(format: number): PitchView {
  return format >= 8 ? 'list' : 'pitch'
}

/** Un lugar del dibujo, en porcentaje del ancho (`x`, centro) y del alto (`y`, borde de arriba). */
export type PitchSlot = { kind: 'goalkeeper' | 'field'; x: number; y: number }

/** Cuántas fichas por fila según los lugares de campo (más lugares, filas más llenas). */
function perRow(field: number): number {
  if (field <= 6) return 3
  if (field <= 12) return 4
  if (field <= 20) return 5
  return 6
}

/** Reparte `total` en `rows` filas lo más parejas posible (las del medio, más cargadas). */
function rowSizes(total: number, rows: number): number[] {
  const base = Math.floor(total / rows)
  const extra = total % rows
  const sizes = Array.from({ length: rows }, () => base)
  // El sobrante va primero a las filas del centro: el dibujo queda simétrico.
  const order = Array.from({ length: rows }, (_, i) => i).sort(
    (a, b) => Math.abs(a - (rows - 1) / 2) - Math.abs(b - (rows - 1) / 2),
  )
  for (let i = 0; i < extra; i++) sizes[order[i]!]! += 1
  return sizes
}

const round = (n: number) => Math.round(n * 10) / 10

/**
 * Los `maxStarters` lugares del dibujo: los 2 arcos primero y después el campo, fila por fila. Si
 * rotan el arco (`rotating`) son todos de campo.
 */
export function pitchSlots(maxStarters: number, rotating = false): PitchSlot[] {
  const gkCount = rotating ? 0 : Math.min(2, Math.max(0, maxStarters))
  const slots: PitchSlot[] = []
  if (gkCount >= 1) slots.push({ kind: 'goalkeeper', x: 50, y: 4 })
  if (gkCount >= 2) slots.push({ kind: 'goalkeeper', x: 50, y: 80 })
  const field = maxStarters - gkCount
  if (field <= 0) return slots
  const rows = Math.ceil(field / perRow(field))
  const sizes = rowSizes(field, rows)
  // Entre los dos arcos: de 20 % a 64 % del alto (el borde de arriba de la ficha). Sin arcos, más.
  const top = rotating ? 9 : 20
  const bottom = rotating ? 75 : 64
  sizes.forEach((count, r) => {
    const y = rows === 1 ? (top + bottom) / 2 : top + ((bottom - top) * r) / (rows - 1)
    for (let i = 0; i < count; i++) {
      slots.push({ kind: 'field', x: round(((i + 1) * 100) / (count + 1)), y: round(y) })
    }
  })
  return slots
}

/** Con más lugares de campo que estos van de a 4 por columna: ficha chica y cancha más alta. */
const THREE_PER_COLUMN = 15

/** ¿La cancha acostada lleva las fichas chicas? Con las grandes, de a 4 se taparían los nombres. */
export function isDensePitch(maxStarters: number, rotating: boolean): boolean {
  return (rotating ? maxStarters : maxStarters - 2) > THREE_PER_COLUMN
}

/**
 * La cancha acostada de Armar: arcos a la izquierda y a la derecha y el campo en columnas. Los
 * mismos lugares que `pitchSlots` (los 2 arcos primero), con `x` e `y` en el centro de la ficha.
 * Si rotan el arco, sin los dos arcos.
 */
export function landscapeSlots(maxStarters: number, rotating = false): PitchSlot[] {
  const field = Math.max(0, rotating ? maxStarters : maxStarters - 2)
  const slots: PitchSlot[] = rotating
    ? []
    : [
        { kind: 'goalkeeper', x: 9, y: 50 },
        { kind: 'goalkeeper', x: 91, y: 50 },
      ]
  if (field === 0) return slots
  const perColumn = field <= 8 ? 2 : field <= THREE_PER_COLUMN ? 3 : 4
  const columns = Math.ceil(field / perColumn)
  const left = rotating ? 13 : 24
  const right = 100 - left
  rowSizes(field, columns).forEach((count, c) => {
    const x = columns === 1 ? 50 : left + ((right - left) * c) / (columns - 1)
    for (let i = 0; i < count; i++) {
      slots.push({ kind: 'field', x: round(x), y: round(8 + ((i + 0.5) * 84) / count) })
    }
  })
  return slots
}

/** El primer lugar de campo: los dos primeros son los arcos. */
export const FIRST_FIELD_SEAT = 2

/**
 * Mi lugar, si sigue existiendo con este cupo. `null` = lo armo pero no juego. Se guarda contando los
 * dos arcos aunque roten: al volver a "Con arqueros" sigo en el mismo lugar. Rotando, el dibujo no
 * tiene arcos y se cuenta desde el primero de campo.
 */
export function seatWithin(
  seat: number | null,
  maxStarters: number,
  rotating: boolean,
): number | null {
  if (seat === null) return null
  const drawn = rotating ? Math.max(0, seat - FIRST_FIELD_SEAT) : seat
  return drawn >= maxStarters ? (rotating ? 0 : FIRST_FIELD_SEAT) : drawn
}

/**
 * Cada lugar con su ficha (o `null` = "Libre"). Los arqueros van a los arcos; los jugadores, al
 * campo en orden de llegada; si sobran jugadores (menos de 2 arqueros), ocupan los arcos libres.
 */
export function assignPitch<T extends { role: 'field' | 'goalkeeper' }>(
  starters: readonly T[],
  maxStarters: number,
  rotating = false,
): { slot: PitchSlot; entry: T | null }[] {
  return assignPitchTo(pitchSlots(maxStarters, rotating), starters)
}

// ─── Con equipos (Sprint 2, maquetas 2E y 2H) ────────────────────────────────
// Sin pechera arriba (su arco arriba de todo) y con pechera abajo (su arco abajo de todo). Cada
// mitad tiene su arco y sus filas; los porcentajes son del alto de la cancha con equipos.

type TeamSideKey = 'white' | 'bib'

/** Un lugar de la cancha con equipos: el de `assignPitch` más el equipo. */
type TeamPitchSlot = PitchSlot & { side: TeamSideKey }

/** Las filas de campo de una mitad, entre `top` y `bottom` (% del alto). */
function halfRows(count: number, top: number, bottom: number): { x: number; y: number }[] {
  if (count <= 0) return []
  const rows = Math.ceil(count / perRow(Math.max(count, 1)))
  const sizes = rowSizes(count, rows)
  const out: { x: number; y: number }[] = []
  sizes.forEach((n, r) => {
    const y = rows === 1 ? (top + bottom) / 2 : top + ((bottom - top) * r) / (rows - 1)
    for (let i = 0; i < n; i++) out.push({ x: round(((i + 1) * 100) / (n + 1)), y: round(y) })
  })
  return out
}

/** Los `capacity` lugares de una mitad: el arco primero (salvo que roten) y después el campo. */
function teamPitchSlots(side: TeamSideKey, capacity: number, rotating: boolean): TeamPitchSlot[] {
  if (capacity <= 0) return []
  const white = side === 'white'
  if (rotating) {
    const rows = white ? halfRows(capacity, 9, 33) : halfRows(capacity, 54, 76)
    return rows.map((f) => ({ kind: 'field' as const, side, ...f }))
  }
  const goal: TeamPitchSlot = { kind: 'goalkeeper', side, x: 50, y: white ? 5 : 83 }
  const field = white ? halfRows(capacity - 1, 19, 35) : halfRows(capacity - 1, 53, 69)
  return [goal, ...field.map((f) => ({ kind: 'field' as const, side, ...f }))]
}

/**
 * Una mitad con sus fichas: el arquero al arco; el resto al campo en orden; si no hay arquero, el
 * último jugador va al arco. Los lugares que sobran quedan libres (`null`).
 */
export function assignTeamHalf<T extends { role: 'field' | 'goalkeeper' }>(
  side: TeamSideKey,
  members: readonly T[],
  capacity: number,
  rotating = false,
): { slot: TeamPitchSlot; entry: T | null }[] {
  return assignPitchTo(teamPitchSlots(side, Math.max(capacity, members.length), rotating), members)
}

/** El reparto de `assignPitch`, sobre una lista de lugares dada (el arco primero). */
function assignPitchTo<S extends PitchSlot, T extends { role: 'field' | 'goalkeeper' }>(
  slots: S[],
  members: readonly T[],
): { slot: S; entry: T | null }[] {
  const out: { slot: S; entry: T | null }[] = slots.map((slot) => ({ slot, entry: null }))
  const gkSlots = out.filter((o) => o.slot.kind === 'goalkeeper')
  const fieldSlots = out.filter((o) => o.slot.kind === 'field')
  const gks = members.filter((m) => m.role === 'goalkeeper')
  const fields = members.filter((m) => m.role !== 'goalkeeper')
  gks.slice(0, gkSlots.length).forEach((g, i) => (gkSlots[i]!.entry = g))
  const free = [...fieldSlots, ...gkSlots].filter((o) => o.entry === null)
  const overflow = [...gks.slice(gkSlots.length), ...fields]
  overflow.slice(0, free.length).forEach((e, i) => (free[i]!.entry = e))
  return out
}

/** Cuántos lugares dibuja cada equipo: la mitad del cupo (sin pechera se lleva el impar). */
export function teamCapacity(maxStarters: number, side: TeamSideKey): number {
  return side === 'white' ? Math.ceil(maxStarters / 2) : Math.floor(maxStarters / 2)
}
