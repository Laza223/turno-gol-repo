import type { NextRequest } from 'next/server'
import { captureException } from '@/lib/sentry'
import { renderMatchCallPng } from '@/lib/story-image/render'
import { matchCallPlateModel } from '@/modules/match-calls/match-call-plate-model'
import { isMatchCallsEnabled } from '@/modules/match-calls/match-call.flags'
import { getPublicMatchCall } from '@/modules/match-calls/match-call.service'
import { badRequest, internal, notFound } from '@/shared/api-error'
import { uuid } from '@/shared/validation/primitives'

// Node y no edge: lee las fuentes con `fs` y la base con el driver de Postgres.
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * La imagen 9:16 de un aviso "Se busca" (migr. 150), para el estado de WhatsApp o la historia.
 * Pública como la placa de turnos libres: dibuja lo mismo que ya muestra la página del link, sin
 * personas ni números. El tope por IP vive en el middleware (política `publicStory`).
 */
export async function GET(req: NextRequest) {
  const id = uuid.safeParse(req.nextUrl.searchParams.get('id'))
  if (!id.success) return badRequest('El aviso no es válido.', { code: 'INVALID_PARAMS' })
  try {
    const call = (await isMatchCallsEnabled()) ? await getPublicMatchCall(id.data) : null
    if (!call?.isOpen) return notFound('Este aviso ya se cerró.')
    const png = await renderMatchCallPng(matchCallPlateModel(call), 'story')
    return new Response(png, {
      headers: { 'Content-Type': 'image/png', 'Cache-Control': 'private, max-age=60' },
    })
  } catch (err) {
    captureException(err)
    return internal('No se pudo generar la imagen.')
  }
}
