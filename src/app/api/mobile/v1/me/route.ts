import { getAppPlayer } from '@/modules/players/app-player.service'
import { withPlayerApp } from '@/server/middleware/with-player-app'
import { notFound } from '@/shared/api-error'
import { validatedJson } from '@/shared/api-output'
import { sessionResponseSchema } from '@/shared/mobile-api/session'

export const dynamic = 'force-dynamic'

// GET /api/mobile/v1/me: el jugador de la sesión.
export const GET = withPlayerApp(async (_req, user) => {
  const player = await getAppPlayer(user.playerId)
  if (!player) return notFound('No encontramos tu cuenta.')

  return validatedJson(sessionResponseSchema, { data: { player } }, 'GET /api/mobile/v1/me', {
    headers: { 'Cache-Control': 'private, no-store' },
  })
})
