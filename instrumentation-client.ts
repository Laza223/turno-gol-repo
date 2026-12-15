import { collectEarlyErrors, flushEarlyErrors } from '@/lib/sentry-early-errors'
import { isValidDsn, isDroppableDomainError } from '@/lib/sentry-event-filter'
import { SENTRY_SHARED_OPTIONS, scrubEvent, scrubStreamedSpan } from '@/lib/sentry-pii-scrub'

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN

/**
 * F12 audit 2026-05-29: remove Replay to reduce shared bundle (~40KB).
 * Errors still capture with stack+breadcrumbs+tracesSampleRate; we lose
 * session video replay. Reactivate if support needs visual debugging.
 *
 * Exported as a pure function so unit tests can assert filtering logic
 * without triggering Sentry.init side-effects.
 */
export function filterReplay<T extends { name: string }>(integrations: T[]): T[] {
  return integrations.filter((i) => i.name !== 'Replay' && i.name !== 'ReplayIntegration')
}

/**
 * F12 perf 2026-05-31: lazy-load the Sentry browser SDK.
 *
 * `@sentry/nextjs` (~50KB+ gzipped) was previously imported at the top of this
 * module, so webpack bundled it into the shared First Load JS that blocks every
 * page's initial paint. Switching to a dynamic `import()` splits the SDK into
 * its own async chunk that downloads after hydration, off the LCP critical path
 * (LCP < 2.5s budget — grilla was at 3.8s).
 *
 * Trade-off: until the chunk resolves there are no SDK handlers, so an error
 * thrown in that window (a hydration mismatch, e.g. React #418) used to vanish.
 * `collectEarlyErrors` buffers `error` / `unhandledrejection` meanwhile and
 * `initSentry` replays them through `captureException` right after `init`, so
 * they go through the same `beforeSend` (PII scrub included).
 *
 * `requestIdleCallback` (when available) defers the fetch until the browser is
 * idle so it never competes with hydration; otherwise we kick it off async.
 */
function initSentry(early: ReturnType<typeof collectEarlyErrors> | null): void {
  void import('@sentry/nextjs').then((Sentry) => {
    Sentry.init({
      ...SENTRY_SHARED_OPTIONS,
      dsn,
      tracesSampleRate: 0.1,
      integrations: filterReplay,
      ignoreErrors: [
        'AbortError',
        'Network request failed',
        'Failed to fetch',
        'Load failed',
        'NavigationDuplicated',
        /^chrome-extension:\/\//,
        /^moz-extension:\/\//,
      ],
      beforeSend(event, hint) {
        if (isDroppableDomainError(hint)) return null
        if (process.env.NODE_ENV !== 'production') return null

        // PII scrub (#11 / Ley 25.326 / B9) — la MISMA función que los dos
        // runtimes del servidor, no una tercera copia: el navegador también
        // arrastra email, teléfono, tokens de MP o cabeceras de auth, y las
        // migas de consola son suyas. Ver H-8 de la auditoría del 2026-09-05.
        scrubEvent(event)
        return event
      },
      beforeSendSpan(span) {
        // Las trazas llevan la URL completa (nombre y atributos): mismo tapado que los errores.
        // Fuera de producción no hay spans: este init solo corre en producción (abajo).
        scrubStreamedSpan(span)
        return span
      },
      beforeBreadcrumb(breadcrumb) {
        if (breadcrumb.category === 'ui.click') return null
        return breadcrumb
      },
    })
    // Los errores de antes de la carga (hidratación incluida) pasan por el mismo
    // `beforeSend`. Va después de `init`: desde ahí escuchan los handlers del SDK.
    if (early)
      flushEarlyErrors(early.drain(), (error, hint) => Sentry.captureException(error, hint))
  })
}

// Solo se inicializa en produccion. `beforeSend` ya descartaba TODO evento fuera
// de produccion, asi que en dev el SDK no reportaba nada — pero igual abria el
// transporte y mandaba envelopes de sesion/tracing al DSN, que en local es un
// placeholder (dummy.ingest.sentry.io). Eso es un error de CORS en cada carga de
// pagina: ruido en la consola del dev y fallo de los smoke tests que exigen 0
// errores de consola. Preview de Vercel corre con NODE_ENV=production, asi que
// sigue reportando.
if (isValidDsn(dsn) && process.env.NODE_ENV === 'production') {
  // Buffer de errores tempranos: dos listeners, sin tocar el SDK ni el LCP.
  const early = typeof window !== 'undefined' ? collectEarlyErrors(window) : null
  const ric = (globalThis as { requestIdleCallback?: (cb: () => void) => void }).requestIdleCallback
  if (typeof ric === 'function') {
    ric(() => initSentry(early))
  } else {
    initSentry(early)
  }
}
