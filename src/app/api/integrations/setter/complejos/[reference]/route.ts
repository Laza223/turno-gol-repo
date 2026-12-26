import { type NextRequest, NextResponse } from 'next/server'
import { captureException } from '@/lib/sentry'
import { isSetterRequest, readSetterComplex } from '@/server/integrations/setter'
import { referenceSchema } from '@/server/integrations/setter.schema'
import { internal, notFound, unauthorized } from '@/shared/api-error'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** En qué anda un complejo que armó el setter: si lo aceptaron y si lo están usando. */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ reference: string }> },
): Promise<NextResponse> {
  if (!isSetterRequest(req.headers.get('authorization'))) return unauthorized()
  const reference = referenceSchema.safeParse((await params).reference)
  if (!reference.success) return notFound()
  try {
    const complex = await readSetterComplex(reference.data)
    if (!complex) return notFound()
    return NextResponse.json(
      {
        status: complex.status,
        email_verified: complex.emailVerified,
        fixed_teams: complex.fixedTeams,
        online_bookings: complex.onlineBookings,
        missing: complex.missing,
      },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (err) {
    captureException(err, { tags: { flow: 'setter.status' } })
    return internal()
  }
}
