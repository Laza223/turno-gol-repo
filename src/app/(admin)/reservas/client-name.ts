import type { ReservaListRow } from './queries'

/** El nombre que se lee de un turno: el del jugador, el del invitado o "Bloqueo". */
export function clientName(
  booking: Pick<ReservaListRow, 'playerName' | 'guestName' | 'type'>,
): string {
  if (booking.type === 'block') return 'Bloqueo'
  return booking.playerName ?? booking.guestName ?? 'Sin nombre'
}
