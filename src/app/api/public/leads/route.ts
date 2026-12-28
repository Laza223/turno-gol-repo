import { type NextRequest, NextResponse } from 'next/server'
import { captureException } from '@/lib/sentry'
import { upsertLeadInquiry } from '@/modules/leads/lead-inquiry.service'
import { leadCapturePayloadSchema } from '@/modules/leads/lead.schema'
import { internal, validationError } from '@/shared/api-error'
import { isForbiddenCrossSiteMutation } from '@/shared/security/fetch-metadata'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Registra o actualiza un interesado que empezó el modal de pre-alta por WhatsApp.
 *
 * Público y anónimo (rate-limit `publicLeadCapture` en `middleware.ts`), con defensa anti-CSRF
 * por Fetch Metadata. Acepta tanto `fetch` JSON como `navigator.sendBeacon` (`text/plain`).
 */
export async function POST(req: NextRequest): Promise<NextResponse> {
  if (isForbiddenCrossSiteMutation(req.method, req.headers.get('sec-fetch-site'))) {
    return NextResponse.json(
      { error: { code: 'CROSS_SITE_FORBIDDEN', message: 'Origen de la solicitud no permitido.' } },
      { status: 403 },
    )
  }

  const rawText = await req.text().catch(() => '')
  if (!rawText || rawText.length > 4_096) {
    return NextResponse.json(
      { error: { code: 'VALIDATION_ERROR', message: 'Datos inválidos.' } },
      { status: 400 },
    )
  }

  let body: unknown
  try {
    body = JSON.parse(rawText)
  } catch {
    return NextResponse.json(
      { error: { code: 'VALIDATION_ERROR', message: 'JSON inválido.' } },
      { status: 400 },
    )
  }

  const parsed = leadCapturePayloadSchema.safeParse(body)
  if (!parsed.success) return validationError(parsed.error)

  try {
    await upsertLeadInquiry(parsed.data)
    return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    captureException(err, { tags: { flow: 'leads.capture' } })
    return internal('No se pudo guardar el borrador.')
  }
}
