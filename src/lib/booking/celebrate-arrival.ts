/**
 * De dónde viene lo que llega volando a la reserva confirmada (diseño del 2026-12-11, dirección
 * §4.5): la pantalla anterior anota dónde estaban, en la ventana, el círculo que confirmaba y el
 * resumen del turno, y `CelebrateOnce` los hace volar desde ahí hasta la gota y el pase.
 *
 * - "Confirmá tu reserva" anota el círculo del deslizable y el resumen mientras se envía (cuadro a
 *   cuadro: el último es lo que el jugador vio antes del cambio de pantalla).
 * - "Confirmando tu pago…" anota el círculo que gira justo antes de refrescarse.
 * - Sin marca (vuelta de Mercado Pago ya confirmada, recarga, link) no vuela nada: la gota aparece
 *   en su lugar con el rebote del toque.
 *
 * No es `<ViewTransition>`: el `redirect()` de una Server Action no arranca una transición de vista
 * en Next 16.4 (medido el 2026-12-11 en la app: un `<Link>` sí la arranca, el redirect no). La marca
 * vive en la memoria de la pestaña: una navegación completa (Mercado Pago, recarga) la borra sola.
 *
 * Cada marca dice para qué turno es (`for`): el complejo y la hora al confirmar
 * (`slotArrivalKey`), la reserva en la espera del pago. La reserva confirmada solo vuela con una
 * marca suya: un envío que no llegó (el turno lo tomó otra persona, que vuelve a "Confirmá tu
 * reserva") deja una marca que ninguna otra reserva usa. Además, si el envío termina sin salir de la
 * pantalla, quien la anotó la borra (`clearCelebrateArrival`), y la que igual quedó vence a los 15 s.
 */

/** Un rectángulo en coordenadas de la ventana (`getBoundingClientRect`). */
export type ArrivalRect = { x: number; y: number; width: number; height: number }

export type CelebrateArrival = {
  /** El círculo que se vuelve la gota. */
  badge?: ArrivalRect
  /** El resumen del turno que se vuelve el pase. */
  turn?: ArrivalRect
}

const TTL_MS = 15_000

let pending: { from: CelebrateArrival; for: string; at: number } | null = null

/**
 * El turno que se está confirmando, como lo ven las dos pantallas: el complejo y la hora de inicio
 * ("HH:MM"). Sin el día a propósito: "Confirmá tu reserva" tiene el día operativo y la reserva
 * confirmada el calendario, y pasada la medianoche no coinciden.
 */
export function slotArrivalKey(tenantSlug: string, timeStart: string): string {
  return `${tenantSlug}|${timeStart.slice(0, 5)}`
}

/** Dónde está un elemento en la ventana; `undefined` si no está o no se ve. */
export function rectOf(el: Element | null | undefined): ArrivalRect | undefined {
  if (!el) return undefined
  const r = el.getBoundingClientRect()
  if (r.width === 0 || r.height === 0) return undefined
  return { x: r.x, y: r.y, width: r.width, height: r.height }
}

/** `forKey`: `slotArrivalKey(...)` al confirmar, o el id de la reserva en la espera del pago. */
export function markCelebrateArrival(forKey: string, from: CelebrateArrival): void {
  pending = { from, for: forKey, at: Date.now() }
}

/** El envío terminó sin salir de la pantalla: no hay de dónde volar. */
export function clearCelebrateArrival(): void {
  pending = null
}

/**
 * La marca, si es de esta reserva (`accept`: su id y su `slotArrivalKey`). Se levanta siempre: una
 * que no es suya no tiene que quedar para otra.
 */
export function takeCelebrateArrival(accept: readonly string[]): CelebrateArrival | null {
  const current = pending
  pending = null
  if (!current || Date.now() - current.at > TTL_MS) return null
  if (!accept.includes(current.for)) return null
  return current.from
}
