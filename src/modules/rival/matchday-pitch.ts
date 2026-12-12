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

/** Los `maxStarters` lugares del dibujo: los 2 arcos primero y después el campo, fila por fila. */
export function pitchSlots(maxStarters: number): PitchSlot[] {
  const gkCount = Math.min(2, Math.max(0, maxStarters))
  const slots: PitchSlot[] = []
  if (gkCount >= 1) slots.push({ kind: 'goalkeeper', x: 50, y: 4 })
  if (gkCount >= 2) slots.push({ kind: 'goalkeeper', x: 50, y: 80 })
  const field = maxStarters - gkCount
  if (field <= 0) return slots
  const rows = Math.ceil(field / perRow(field))
  const sizes = rowSizes(field, rows)
  // Entre los dos arcos: de 20 % a 64 % del alto (el borde de arriba de la ficha).
  const top = 20
  const bottom = 64
  sizes.forEach((count, r) => {
    const y = rows === 1 ? (top + bottom) / 2 : top + ((bottom - top) * r) / (rows - 1)
    for (let i = 0; i < count; i++) {
      slots.push({ kind: 'field', x: round(((i + 1) * 100) / (count + 1)), y: round(y) })
    }
  })
  return slots
}

/**
 * Cada lugar con su ficha (o `null` = "Libre"). Los arqueros van a los arcos; los jugadores, al
 * campo en orden de llegada; si sobran jugadores (menos de 2 arqueros), ocupan los arcos libres.
 */
export function assignPitch<T extends { role: 'field' | 'goalkeeper' }>(
  starters: readonly T[],
  maxStarters: number,
): { slot: PitchSlot; entry: T | null }[] {
  const slots = pitchSlots(maxStarters)
  const gks = starters.filter((s) => s.role === 'goalkeeper')
  const fields = starters.filter((s) => s.role !== 'goalkeeper')
  const out: { slot: PitchSlot; entry: T | null }[] = slots.map((slot) => ({ slot, entry: null }))
  const gkSlots = out.filter((o) => o.slot.kind === 'goalkeeper')
  const fieldSlots = out.filter((o) => o.slot.kind === 'field')
  gks.slice(0, gkSlots.length).forEach((g, i) => (gkSlots[i]!.entry = g))
  // Los lugares libres en orden (campo primero, después los arcos que quedaron): se llenan con un
  // índice, sin volver a buscar el próximo libre en cada vuelta.
  const free = [...fieldSlots, ...gkSlots].filter((o) => o.entry === null)
  const overflow = [...gks.slice(gkSlots.length), ...fields]
  overflow.slice(0, free.length).forEach((e, i) => (free[i]!.entry = e))
  return out
}
