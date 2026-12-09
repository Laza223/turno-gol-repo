import { formatArs } from '@/lib/format'
import type { GridBooking } from '@/lib/booking/grid-cells'
import type { MethodKey } from '@/lib/payment-method'
import type { ChargeInput } from './actions'
import { counterPaidCents, halfOfPending, playerShare, teamDues } from './charge-copy'

/**
 * La Caja Rápida (docs/decisions/2026-12-04-caja-rapida.md): un solo bloque de cobro
 * que descuenta del saldo hasta llegar a $ 0, sin pestañas. Acá vive la regla, pura:
 * qué atajos se ofrecen, qué monto precarga cada uno y qué hace el botón con el monto
 * que quedó en el campo.
 *
 * Dos saldos: `cancha` (`booking.pending`, el de siempre) y `cantina` (lo anotado al
 * turno, que se salda entero con `settleTab`). "Falta cobrar" es la suma. Las mitades
 * de los equipos y lo de un jugador son SOLO de la cancha (decisión del dueño): la
 * cantina se cobra con el cobro que cierra la cuenta.
 */

type QuickTeam = { team: 1 | 2; dueCents: number; paid: boolean }

export type QuickChargeOptions = {
  /** "Equipo 1" / "Equipo 2", o `null` si dividir por equipo no tiene sentido. */
  teams: QuickTeam[] | null
  /** Lo de un jugador y hasta cuántos se pueden cobrar juntos, o `null` sin capacidad. */
  share: { cents: number; maxCount: number } | null
}

function canchaOf(booking: GridBooking): number {
  return typeof booking.pending === 'number' && booking.pending > 0 ? booking.pending : 0
}

/**
 * Los atajos que se ofrecen. Por equipo con el mismo criterio que antes tenía la
 * pestaña: con pagos atribuidos siempre; sin atribución, mientras lo cobrado no pase
 * de la mitad (si no, "Equipo 2" sería un número inventado).
 */
export function quickChargeOptions(
  booking: GridBooking,
  capacity: number | undefined,
): QuickChargeOptions {
  const cancha = canchaOf(booking)
  if (cancha <= 0) return { teams: null, share: null }
  const counterPaid = counterPaidCents(booking)
  const half = halfOfPending(cancha + counterPaid)
  const attributed = (booking.team1Paid ?? 0) + (booking.team2Paid ?? 0) > 0
  const dues = teamDues(booking)
  const teams =
    attributed || counterPaid <= half
      ? [
          { team: 1 as const, dueCents: dues.team1Cents, paid: dues.team1Paid },
          { team: 2 as const, dueCents: dues.team2Cents, paid: dues.team2Paid },
        ]
      : null
  const shareCents = playerShare(booking.priceSnapshot, capacity)
  const share =
    shareCents !== null
      ? { cents: shareCents, maxCount: Math.max(1, Math.ceil(cancha / shareCents)) }
      : null
  return { teams, share }
}

/**
 * Qué está elegido en los atajos. `chip` es "Todo" o un equipo; `players` es el
 * contador ("2 jug."). Equipo y contador se combinan ("2 jugadores del Equipo 1");
 * "Todo" y el contador no.
 */
export type QuickSelection = { chip: 'all' | 1 | 2 | null; players: number | null }

/** El monto que precarga una selección. `null` si no hay nada elegido (monto a mano). */
export function selectionAmount(
  selection: QuickSelection,
  options: QuickChargeOptions,
  canchaCents: number,
  canteenCents: number,
): number | null {
  const team =
    selection.chip === 1 || selection.chip === 2
      ? options.teams?.find((t) => t.team === selection.chip)
      : undefined
  if (selection.players !== null && options.share) {
    const cap = team ? team.dueCents : canchaCents
    return Math.min(selection.players * options.share.cents, cap)
  }
  if (team) return team.dueCents
  if (selection.chip === 'all') return canchaCents + canteenCents
  return null
}

/**
 * Con qué arranca el bloque al abrir el turno (o después de un cobro):
 * - un equipo ya pagó → el otro;
 * - ya pagó gente suelta (no justo un equipo) → un jugador;
 * - si no → "Todo".
 * Después de un cobro hecho acá (`after`), manda lo que se cobró (decisión del dueño):
 * por jugador → otro jugador; cualquier otro parcial → lo que resta (salvo que un
 * equipo haya quedado pago: ahí, el otro).
 */
export function initialQuickSelection(
  booking: GridBooking,
  options: QuickChargeOptions,
  after: 'players' | 'other' | null = null,
): QuickSelection {
  if (after === 'players' && options.share) return { chip: null, players: 1 }
  const paidTeam = options.teams?.find((t) => t.paid)
  const openTeam = options.teams?.find((t) => !t.paid)
  if (paidTeam && openTeam) return { chip: openTeam.team, players: null }
  if (after === 'other') return { chip: 'all', players: null }
  const attributed = (booking.team1Paid ?? 0) + (booking.team2Paid ?? 0) > 0
  if (!attributed && counterPaidCents(booking) > 0 && options.share) {
    return { chip: null, players: 1 }
  }
  return { chip: 'all', players: null }
}

export type QuickChargePlan =
  | {
      kind: 'full'
      /** Lo de cancha, por la acción de siempre. Vacío si solo quedaba cantina. */
      charges: ChargeInput[]
      /** Se saldan los anotados (todos, enteros) antes de la cancha. */
      withConsumos: boolean
      total: number
      label: string
    }
  | { kind: 'partial'; charges: ChargeInput[]; total: number; label: string }
  | { kind: 'blocked'; field: 'amount' | 'method'; reason: string; label: string }

/**
 * Qué hace el botón con lo que quedó en el campo (la tabla de la decisión):
 * - todo lo que falta → "Cobrar $ X": salda la cantina y cobra la cancha;
 * - hasta lo de la cancha → "Sumar pago de $ X": solo cancha, la cantina espera;
 * - más que la cancha pero menos que todo (con cantina) → no se puede: la cantina se
 *   salda entera;
 * - más de lo que falta → no se puede;
 * - cantina con "Otro" → no se puede (`settleTab` no lo admite).
 */
export function planQuickCharge(input: {
  canchaCents: number
  canteenCents: number
  amountCents: number | null
  method: MethodKey
  team?: 1 | 2
  players?: number
}): QuickChargePlan {
  const { canchaCents, canteenCents, amountCents, method } = input
  const falta = canchaCents + canteenCents
  const blocked = (field: 'amount' | 'method', reason: string): QuickChargePlan => ({
    kind: 'blocked',
    field,
    reason,
    label: amountCents && amountCents > 0 ? cobrarLabel(amountCents, falta) : 'Cobrar',
  })
  if (amountCents === null || amountCents <= 0) return blocked('amount', 'Poné cuánto te pagan.')
  if (amountCents > falta) return blocked('amount', `Es más de lo que falta (${formatArs(falta)}).`)

  const line = (amount: number): ChargeInput[] =>
    amount > 0
      ? [
          {
            amount,
            method,
            ...(input.team ? { team: input.team } : {}),
            ...(input.players ? { players: input.players } : {}),
          },
        ]
      : []

  if (amountCents === falta) {
    if (canteenCents > 0 && method === 'other') {
      return blocked(
        'method',
        'La cantina no se cobra con Otro. Elegí efectivo, transferencia o Mercado Pago.',
      )
    }
    return {
      kind: 'full',
      charges: line(canchaCents),
      withConsumos: canteenCents > 0,
      total: falta,
      label: `Cobrar ${formatArs(falta)}`,
    }
  }
  if (amountCents <= canchaCents) {
    return {
      kind: 'partial',
      charges: line(amountCents),
      total: amountCents,
      label: `Sumar pago de ${formatArs(amountCents)}`,
    }
  }
  return blocked(
    'amount',
    `Con la cantina, cobrá todo (${formatArs(falta)}) o hasta ${formatArs(canchaCents)} de la cancha.`,
  )
}

/** El plan del botón con "No los van a pagar": cobra lo puesto y cierra el turno. */
export function withRestLost(plan: QuickChargePlan, restCents: number): QuickChargePlan {
  if (plan.kind !== 'partial') return plan
  return { ...plan, label: `Cobrar ${formatArs(plan.total)} · no pagó ${formatArs(restCents)}` }
}

function cobrarLabel(amountCents: number, faltaCents: number): string {
  return amountCents >= faltaCents
    ? `Cobrar ${formatArs(amountCents)}`
    : `Sumar pago de ${formatArs(amountCents)}`
}

/** La etiqueta de un pago registrado: "Equipo 1", "2 jugadores", "2 jugadores · Equipo 1". */
export function chargeRowLabel(entry: {
  team: 1 | 2 | null
  players: number | null
}): string | null {
  const players =
    entry.players !== null
      ? `${entry.players} ${entry.players === 1 ? 'jugador' : 'jugadores'}`
      : null
  const team = entry.team !== null ? `Equipo ${entry.team}` : null
  if (players && team) return `${players} · ${team}`
  return players ?? team
}
