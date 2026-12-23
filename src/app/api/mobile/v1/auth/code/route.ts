import type { NextRequest, NextResponse } from 'next/server'
import { captureException } from '@/lib/sentry'
import { sendPlayerAppCode } from '@/modules/auth/auth.service'
import { apiError, badRequest, validationError } from '@/shared/api-error'
import { validatedJson } from '@/shared/api-output'
import { runRequestObservability } from '@/shared/middleware/observability'
import { requestCodeResponseSchema, requestCodeSchema } from '@/shared/mobile-api/session'
import { parseClientIp } from '@/shared/rate-limit'
import { guard } from '@/shared/rate-limit/route-guard'

export const dynamic = 'force-dynamic'

const notSent = () =>
  apiError(503, 'CODE_NOT_SENT', 'No pudimos enviarte el código. Probá de nuevo.')

async function requestCode(req: NextRequest): Promise<NextResponse> {
  // Antes de leer el cuerpo: un pedido frenado no llega a parsearse.
  const throttledIp = await guard('mobileAuthCode', parseClientIp(req.headers))
  if (throttledIp) return throttledIp

  // Sin esto, otro sitio podría disparar códigos desde el navegador de sus visitantes (un POST de
  // `text/plain` no pide permiso de CORS) y cada visita aportaría una IP nueva al límite.
  if (!req.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
    return badRequest('JSON inválido.')
  }
  let body: unknown
  try {
    body = await req.json()
  } catch {
    return badRequest('JSON inválido.')
  }
  const parsed = requestCodeSchema.safeParse(body)
  if (!parsed.success) return validationError(parsed.error)

  const throttledEmail = await guard('authMagicLink', parsed.data.email)
  if (throttledEmail) return throttledEmail

  const result = await sendPlayerAppCode(parsed.data.email)
  if (!result.ok) return notSent()

  // La misma respuesta exista o no la cuenta, sea de un jugador o de un complejo.
  return validatedJson(
    requestCodeResponseSchema,
    { data: { sent: true } },
    'POST /api/mobile/v1/auth/code',
    { headers: { 'Cache-Control': 'private, no-store' } },
  )
}

// POST /api/mobile/v1/auth/code: manda el código de ingreso al mail. Público.
export function POST(req: NextRequest): Promise<NextResponse> {
  return runRequestObservability(req, async () => {
    try {
      return await requestCode(req)
    } catch (err) {
      captureException(err)
      return notSent()
    }
  })
}
