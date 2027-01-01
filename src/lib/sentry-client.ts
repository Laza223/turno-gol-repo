'use client'

import type * as SentryTypes from '@sentry/nextjs'

let sentryPromise: Promise<typeof SentryTypes> | null = null

function loadSentry(): Promise<typeof SentryTypes> {
  if (!sentryPromise) {
    sentryPromise = import('@sentry/nextjs').catch((err) => {
      // No envenenar la promesa cacheada ante un ChunkLoadError o corte transitorio de red.
      sentryPromise = null
      throw err
    })
  }
  return sentryPromise
}

/**
 * Lazy wrappers de Sentry para componentes `'use client'`.
 *
 * Mantiene `@sentry/nextjs` fuera del First Load JS (alineado con el lazy-load
 * de `instrumentation-client.ts`). El SDK se importa bajo demanda solo cuando
 * realmente se captura un error, mensaje o breadcrumb.
 */
export function captureClientException(
  ...args: Parameters<typeof SentryTypes.captureException>
): void {
  void loadSentry()
    .then((Sentry) => {
      Sentry.captureException(...args)
    })
    .catch(() => {
      /* noop: reporting nunca debe romper la UI */
    })
}

export function captureClientMessage(...args: Parameters<typeof SentryTypes.captureMessage>): void {
  void loadSentry()
    .then((Sentry) => {
      Sentry.captureMessage(...args)
    })
    .catch(() => {
      /* noop: reporting nunca debe romper la UI */
    })
}

export function addClientBreadcrumb(...args: Parameters<typeof SentryTypes.addBreadcrumb>): void {
  void loadSentry()
    .then((Sentry) => {
      Sentry.addBreadcrumb(...args)
    })
    .catch(() => {
      /* noop: reporting nunca debe romper la UI */
    })
}
