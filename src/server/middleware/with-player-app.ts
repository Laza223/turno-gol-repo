// Guard de la API de la app (`/api/mobile/v1`). Hermano de `with-player.ts`, con una diferencia de
// fondo: la identidad sale del header `Authorization: Bearer`, nunca de cookies. Por eso no usa
// `extractAuthUser` (que lee cookies y aplica impersonación) y no necesita defensa CSRF: un sitio
// ajeno no puede hacer que el navegador mande ese header.
import type { NextRequest, NextResponse } from 'next/server'
import type { User } from '@supabase/supabase-js'
import type { PlayerUser } from '@/modules/auth/types'
import { needsTermsAcceptance } from '@/modules/players/terms-gate'
import { captureException } from '@/lib/sentry'
import { createStatelessClient } from '@/lib/supabase/stateless'
import { apiError, forbidden, internal, unauthorized } from '@/shared/api-error'
import { runRequestObservability, tagSession } from '@/shared/middleware/observability'

type AppAuthHandler = (
  req: NextRequest,
  authUser: User,
  accessToken: string,
) => Promise<NextResponse> | NextResponse

type PlayerAppHandler = (req: NextRequest, user: PlayerUser) => Promise<NextResponse> | NextResponse

type PlayerAppOptions = {
  /**
   * Por defecto lo que escribe pide términos aceptados y lo que lee no, igual que en la web.
   * `false` solo donde la decisión del dueño (2026-12-13) los deja afuera: aceptar los términos,
   * cancelar una reserva y dar de baja la cuenta.
   */
  requireTerms?: boolean
}

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])
const BEARER = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/i
const UNEXPECTED = 'Ocurrió un error inesperado. Probá de nuevo en unos segundos.'

type TokenCheck = { ok: true; user: User; token: string } | { ok: false; response: NextResponse }

async function checkToken(req: NextRequest): Promise<TokenCheck> {
  const token = BEARER.exec(req.headers.get('authorization') ?? '')?.[1]
  const authRequired = () =>
    unauthorized('Ingresá a tu cuenta para seguir.', { code: 'AUTH_REQUIRED' })
  if (!token) return { ok: false, response: authRequired() }

  // `getUser` y no la firma del JWT: así una cuenta borrada o una sesión cerrada dejan de valer en
  // el momento, y `app_metadata` llega fresco aunque el token se haya emitido antes del alta.
  const { data, error } = await createStatelessClient().auth.getUser(token)
  if (data?.user) return { ok: true, user: data.user, token }

  // Un 401 hace que la app cierre la sesión. Si el que falla es el servicio de ingreso (caído, sin
  // red, con límite de pedidos), contestar 401 deslogueaba a todos: eso es un 503.
  const status = error?.status ?? 0
  const rejected = status >= 400 && status < 500 && status !== 429
  if (rejected) return { ok: false, response: authRequired() }
  captureException(error ?? new Error('auth.getUser sin usuario ni error'))
  return {
    ok: false,
    response: apiError(503, 'AUTH_UNAVAILABLE', 'No pudimos comprobar tu cuenta. Probá de nuevo.'),
  }
}

/** Solo exige un token válido. Para `POST /session`, que corre antes de que exista el jugador. */
export function withAppAuth(handler: AppAuthHandler): (req: NextRequest) => Promise<NextResponse> {
  const run = async (req: NextRequest): Promise<NextResponse> => {
    try {
      const check = await checkToken(req)
      return check.ok ? await handler(req, check.user, check.token) : check.response
    } catch (err) {
      captureException(err)
      return internal(UNEXPECTED)
    }
  }
  return (req) => runRequestObservability(req, () => run(req))
}

/**
 * Token válido de un jugador ya dado de alta. No abre transacción, a diferencia de `withPlayer`: los
 * servicios que usa la app abren la suya con `withPlayerContext`, y una acá quedaría abierta mientras
 * se llama a MercadoPago. El handler que consulta la base directo la abre él.
 */
export function withPlayerApp(
  handler: PlayerAppHandler,
  options: PlayerAppOptions = {},
): (req: NextRequest) => Promise<NextResponse> {
  return withAppAuth(async (req, authUser) => {
    // Solo `app_metadata`, que escribe el servidor. `user_metadata` lo edita el propio usuario, y
    // sin `player_id` no hay a quién atar el contexto: falta `POST /session`.
    const meta: Record<string, unknown> = authUser.app_metadata ?? {}
    if (meta.is_player !== true || typeof meta.player_id !== 'string') {
      return forbidden('Se requiere una cuenta de jugador.', { code: 'PLAYER_REQUIRED' })
    }
    const user: PlayerUser = {
      type: 'player',
      id: authUser.id,
      playerId: meta.player_id,
      email: authUser.email ?? '',
    }
    tagSession(null, user.playerId, 'player')

    const requireTerms = options.requireTerms ?? !READ_METHODS.has(req.method)
    if (requireTerms && (await needsTermsAcceptance(user.playerId))) {
      return forbidden('Para seguir tenés que aceptar los términos.', { code: 'TERMS_REQUIRED' })
    }
    return handler(req, user)
  })
}
