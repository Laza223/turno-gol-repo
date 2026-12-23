// Envoltorio de las lecturas públicas de la app (`/api/mobile/v1`), las que se ven sin cuenta.
// Hermano de `with-player-app.ts`. No identifica a nadie, a propósito: la respuesta se guarda en el
// CDN y la comparten todos, así que nada de un jugador (ni sus favoritos) puede salir por acá.
import type { NextRequest, NextResponse } from 'next/server'
import { captureException } from '@/lib/sentry'
import { internal } from '@/shared/api-error'
import { runRequestObservability } from '@/shared/middleware/observability'
import { parseClientIp } from '@/shared/rate-limit'
import { guard } from '@/shared/rate-limit/route-guard'

type PublicAppHandler<C> = (req: NextRequest, context: C) => Promise<NextResponse>

export function withPublicApp<C = unknown>(
  handler: PublicAppHandler<C>,
): (req: NextRequest, context: C) => Promise<NextResponse> {
  const run = async (req: NextRequest, context: C): Promise<NextResponse> => {
    try {
      const throttled = await guard('mobileCatalog', parseClientIp(req.headers))
      return throttled ?? (await handler(req, context))
    } catch (err) {
      captureException(err)
      return internal('No pudimos cargar los datos. Probá de nuevo en unos segundos.')
    }
  }
  return (req, context) => runRequestObservability(req, () => run(req, context))
}
