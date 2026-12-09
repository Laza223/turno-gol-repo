import type { GridBooking } from '@/lib/booking/grid-cells'

/**
 * Cuánto después de creado un turno todavía cuenta como "recién entrado" cuando
 * llega como cambio y no como alta: una reserva con seña nace `pending_payment`
 * y pasa a `confirmed` cuando MP avisa (la retención dura 6 min; el webhook
 * puede tardar un poco más). Sin este límite, editar cualquier reserva online
 * vieja la anunciaría como nueva.
 */
const UPDATE_WINDOW_MS = 15 * 60_000

/**
 * ¿Este evento del canal es una reserva que entró de afuera (online o el bot) y
 * hay que avisarla? Solo turnos sueltos (`spontaneous`): los fijos del worker
 * también nacen sin staff y no son reservas nuevas. Solo `confirmed`: una que
 * todavía espera la seña puede vencer, se avisa cuando se confirma.
 *
 * `createdByStaff === null` es "no lo cargó el staff"; `undefined` (dato que no
 * vino) no avisa.
 */
export function isNewOutsideBooking(
  booking: GridBooking,
  event: 'INSERT' | 'UPDATE',
  nowMs: number,
): boolean {
  if (booking.type !== 'spontaneous') return false
  if (booking.createdByStaff !== null) return false
  if (booking.status !== 'confirmed') return false
  if (event === 'INSERT') return true
  const created = booking.createdAt ? new Date(booking.createdAt).getTime() : NaN
  return Number.isFinite(created) && nowMs - created <= UPDATE_WINDOW_MS
}

/** El nombre que va en el cartel; el canal no trae el del jugador, el reconcile sí. */
export function alertDisplayName(booking: GridBooking): string {
  if (booking.guestName) return booking.guestName
  if (booking.playerFirstName) {
    return `${booking.playerFirstName} ${booking.playerLastName ?? ''}`.trim()
  }
  return 'Reserva online'
}
