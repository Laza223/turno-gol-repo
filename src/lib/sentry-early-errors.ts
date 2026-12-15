/**
 * Errores del navegador que ocurren ANTES de que cargue el SDK de Sentry.
 *
 * El SDK se baja diferido (ver `instrumentation-client.ts`) para no engordar el
 * JS inicial, y sus manejadores globales recién existen después de `Sentry.init`.
 * Todo lo que se lanza antes —un error de hidratación, el caso que lo motivó—
 * no lo ve nadie. Acá se juntan en un buffer chico, con dos listeners livianos
 * (sin importar el SDK), y se le entregan cuando carga.
 */

export type EarlyErrorKind = 'onerror' | 'onunhandledrejection'

export type EarlyError = { error: unknown; kind: EarlyErrorKind }

/** Tope del buffer: un bucle de errores antes de la carga no puede crecer sin límite. */
export const EARLY_ERRORS_MAX = 10

type ErrorEventLike = { error?: unknown; message?: unknown }
type RejectionEventLike = { reason?: unknown }

/**
 * Empieza a juntar `error` y `unhandledrejection` de `target`. `drain()` deja de
 * escuchar (desde ahí los toma el SDK) y devuelve lo juntado, y es seguro llamarlo
 * más de una vez.
 */
export function collectEarlyErrors(target: EventTarget, max: number = EARLY_ERRORS_MAX) {
  const buffer: EarlyError[] = []

  const onError = (event: Event): void => {
    if (buffer.length >= max) return
    const { error, message } = event as unknown as ErrorEventLike
    // Sin `error` (scripts de otro origen) queda solo el texto; sin ninguno de los dos no hay nada que reportar.
    if (error != null) buffer.push({ error, kind: 'onerror' })
    else if (typeof message === 'string' && message)
      buffer.push({ error: new Error(message), kind: 'onerror' })
  }

  const onRejection = (event: Event): void => {
    if (buffer.length >= max) return
    buffer.push({
      error: (event as unknown as RejectionEventLike).reason,
      kind: 'onunhandledrejection',
    })
  }

  target.addEventListener('error', onError)
  target.addEventListener('unhandledrejection', onRejection)

  return {
    drain(): EarlyError[] {
      target.removeEventListener('error', onError)
      target.removeEventListener('unhandledrejection', onRejection)
      return buffer.splice(0)
    },
  }
}

/** Entrega lo juntado al SDK (`captureException`), marcado como no manejado igual que sus handlers globales. */
export function flushEarlyErrors(
  errors: EarlyError[],
  capture: (
    error: unknown,
    hint: { mechanism: { handled: false; type: EarlyErrorKind } },
  ) => unknown,
): void {
  for (const { error, kind } of errors) {
    capture(error, { mechanism: { handled: false, type: kind } })
  }
}
