import { getAppPlayer } from '@/modules/players/app-player.service'
import { acceptPlayerTerms } from '@/modules/players/player.service'
import { withPlayerApp } from '@/server/middleware/with-player-app'
import { badRequest, notFound, validationError } from '@/shared/api-error'
import { validatedJson } from '@/shared/api-output'
import { acceptTermsSchema, sessionResponseSchema } from '@/shared/mobile-api/session'
import { CURRENT_TERMS_VERSION } from '@/shared/terms'

export const dynamic = 'force-dynamic'

// POST /api/mobile/v1/terms: acepta términos y +18. El jugador sale de la sesión, nunca del cuerpo.
export const POST = withPlayerApp(
  async (req, user) => {
    let body: unknown
    try {
      body = await req.json()
    } catch {
      return badRequest('JSON inválido.')
    }
    const parsed = acceptTermsSchema.safeParse(body)
    if (!parsed.success) return validationError(parsed.error)

    await acceptPlayerTerms(user.playerId, CURRENT_TERMS_VERSION)
    const player = await getAppPlayer(user.playerId)
    if (!player) return notFound('No encontramos tu cuenta.')

    return validatedJson(sessionResponseSchema, { data: { player } }, 'POST /api/mobile/v1/terms', {
      headers: { 'Cache-Control': 'private, no-store' },
    })
  },
  { requireTerms: false },
)
