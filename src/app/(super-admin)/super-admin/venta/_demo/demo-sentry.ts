/**
 * Mientras la demo está abierta, Sentry no manda nada. Su transporte usa un `fetch`
 * nativo propio (lo saca de un iframe), así que la guardia de red no lo ve: el
 * evento se descarta antes de salir. El SDK se carga diferido, como en
 * `instrumentation-client.ts`: el procesador se registra cuando esté.
 */
let openDemos = 0
let registered = false

export function muteSentryDuringDemo(): () => void {
  openDemos += 1
  if (!registered) {
    registered = true
    void import('@sentry/nextjs')
      .then((Sentry) => Sentry.addEventProcessor((event) => (openDemos > 0 ? null : event)))
      .catch(() => {
        // Sin SDK no hay nada que callar.
      })
  }
  return () => {
    openDemos = Math.max(0, openDemos - 1)
  }
}
