import { InvalidTransitionError } from './booking.errors'
import type { BookingStatus, CancellationActor } from './booking.types'

export type TransitionContext = {
  actor: CancellationActor
  reason?: string
}

// docs/tecnico/base-de-datos.md — Booking state machine. Source of truth for valid transitions.
// Self-loops are NOT allowed (any from === to is invalid).
export const TRANSITIONS: Record<BookingStatus, ReadonlySet<BookingStatus>> = {
  pending_payment: new Set<BookingStatus>(['confirmed', 'expired']),
  confirmed: new Set<BookingStatus>([
    'canceled_refunded',
    'canceled_no_refund',
    'completed',
    'no_show',
  ]),
  // docs/tecnico/base-de-datos.md (P5): corrección de 24h. Un admin puede revertir un turno mal
  // marcado como completado. La VENTANA de 24h no vive acá (la state machine es
  // pura): la imponen markNoShow (capa app) y el trigger enforce_booking_-
  // invariants_fn (DB). Acá sólo se gobierna el par estado+actor.
  completed: new Set<BookingStatus>(['no_show']),
  // docs/tecnico/base-de-datos.md (RI #1): corrección INVERSA de 24h. Un admin puede revertir un
  // turno mal marcado como ausente. Misma división de responsabilidades que
  // completed→no_show: acá sólo el par estado+actor; la ventana la imponen
  // revertNoShow (capa app) y el trigger enforce_booking_invariants_fn (DB).
  no_show: new Set<BookingStatus>(['completed']),
  // Estados terminales reales (DB trigger rechaza cualquier UPDATE).
  expired: new Set<BookingStatus>(),
  canceled_refunded: new Set<BookingStatus>(),
  canceled_no_refund: new Set<BookingStatus>(),
}

// Actor authorization per transition. Missing key = any actor allowed.
const ACTOR_RULES: Record<string, ReadonlySet<CancellationActor>> = {
  'pending_payment->confirmed': new Set<CancellationActor>(['system', 'admin']),
  'pending_payment->expired': new Set<CancellationActor>(['system']),
  'confirmed->canceled_refunded': new Set<CancellationActor>(['player', 'admin', 'system']),
  'confirmed->canceled_no_refund': new Set<CancellationActor>(['player', 'admin']),
  'confirmed->completed': new Set<CancellationActor>(['system', 'admin']),
  'confirmed->no_show': new Set<CancellationActor>(['admin']),
  // Corrección de 24h: sólo el admin del complejo, nunca system ni player.
  'completed->no_show': new Set<CancellationActor>(['admin']),
  // Corrección inversa (RI #1): ídem, sólo el admin. El jugador no puede
  // auto-limpiarse un no-show y ningún job la ejecuta.
  'no_show->completed': new Set<CancellationActor>(['admin']),
}

export function canTransition(
  from: BookingStatus,
  to: BookingStatus,
  ctx?: TransitionContext,
): boolean {
  const allowed = TRANSITIONS[from]
  if (!allowed.has(to)) return false
  if (!ctx) return true
  const actors = ACTOR_RULES[`${from}->${to}`]
  if (!actors) return true
  return actors.has(ctx.actor)
}

export function assertTransition(
  from: BookingStatus,
  to: BookingStatus,
  ctx?: TransitionContext,
): void {
  if (!canTransition(from, to, ctx)) {
    throw new InvalidTransitionError(from, to, ctx ? `actor=${ctx.actor}` : undefined)
  }
}
