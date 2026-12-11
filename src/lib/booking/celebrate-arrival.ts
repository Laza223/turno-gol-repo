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
 * vive en la memoria de la pestaña: una navegación completa (Mercado Pago, recarga) la borra sola, y
 * una que quedó sin usar (el envío falló) vence a los 15 segundos.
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

let pending: { from: CelebrateArrival; at: number } | null = null

/** Dónde está un elemento en la ventana; `undefined` si no está o no se ve. */
export function rectOf(el: Element | null | undefined): ArrivalRect | undefined {
  if (!el) return undefined
  const r = el.getBoundingClientRect()
  if (r.width === 0 || r.height === 0) return undefined
  return { x: r.x, y: r.y, width: r.width, height: r.height }
}

export function markCelebrateArrival(from: CelebrateArrival): void {
  pending = { from, at: Date.now() }
}

export function takeCelebrateArrival(): CelebrateArrival | null {
  const current = pending
  pending = null
  if (!current || Date.now() - current.at > TTL_MS) return null
  return current.from
}
