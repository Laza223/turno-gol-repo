import { type NextRequest, NextResponse } from 'next/server'
import { captureException } from '@/lib/sentry'
import { createSetterDraft, isSetterRequest } from '@/server/integrations/setter'
import { setterDraftSchema } from '@/server/integrations/setter.schema'
import {
  businessRule,
  conflict,
  internal,
  serviceUnavailable,
  unauthorized,
  validationError,
} from '@/shared/api-error'
import { guard } from '@/shared/rate-limit/route-guard'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * El setter arma el borrador de un complejo y recibe el link de entrega. Repetir el pedido con la
 * misma `reference` corrige el mismo borrador y emite un link nuevo.
 */
export async function POST(req: NextRequest): Promise<NextResponse> {
  if (!isSetterRequest(req.headers.get('authorization'))) return unauthorized()

  const throttled = await guard('setterDraft', 'setter')
  if (throttled) return throttled

  const parsed = setterDraftSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return validationError(parsed.error)

  try {
    const result = await createSetterDraft(parsed.data)
    if (result.ok) {
      const { id, link, expiresAt } = result
      return NextResponse.json(
        { id, link, expires_at: expiresAt },
        { headers: { 'Cache-Control': 'no-store' } },
      )
    }
    if (result.reason === 'closed') return conflict(result.message)
    if (result.reason === 'unavailable') return serviceUnavailable(result.message)
    return businessRule(result.message)
  } catch (err) {
    captureException(err, { tags: { flow: 'setter.draft' } })
    return internal('No se pudo crear el complejo.')
  }
}
