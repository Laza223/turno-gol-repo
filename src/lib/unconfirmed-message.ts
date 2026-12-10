import { formatArs } from '@/lib/format'

/** La frase de un envío sin respuesta; `what` es qué se mandó ("la venta de $ 3.000"). */
export function unconfirmedMessage(what: string): string {
  return `Se cortó la conexión y no sabemos si ${what} entró. Reintentá antes de cargar otra cosa: si ya había entrado, no se registra dos veces.`
}

/**
 * El aviso de un alta fija que no volvió (turno fijo o evento semanal): con plata en Caja
 * habla del cobro, que es lo que importa no repetir; sin plata, del alta.
 */
export function lostAltaMessage(
  alta: 'turno fijo' | 'evento semanal',
  contactName: string,
  cajaCents: number,
): string {
  return unconfirmedMessage(
    cajaCents > 0
      ? `el cobro de ${formatArs(cajaCents)} a ${contactName}`
      : `el alta del ${alta} de ${contactName}`,
  )
}
