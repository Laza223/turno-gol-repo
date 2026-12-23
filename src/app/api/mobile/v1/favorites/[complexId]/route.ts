import type { NextRequest, NextResponse } from 'next/server'
import { setFavorite } from '@/modules/favorites/favorite.service'
import { withMobileCache } from '@/server/middleware/mobile-cache'
import { withPlayerApp } from '@/server/middleware/with-player-app'
import { notFound, validationError } from '@/shared/api-error'
import { validatedJson } from '@/shared/api-output'
import { withPlayerContext } from '@/shared/db/client'
import { favoriteResponseSchema } from '@/shared/mobile-api/bookings'
import { guard } from '@/shared/rate-limit/route-guard'
import { uuid } from '@/shared/validation/primitives'

export const dynamic = 'force-dynamic'

type Context = { params: Promise<{ complexId: string }> }

/** PUT guarda y DELETE saca. Idempotentes: el celular reintenta, por eso no alternan. */
function favoriteRoute(favorite: boolean) {
  return withMobileCache(async (req: NextRequest, context: Context): Promise<NextResponse> => {
    const { complexId } = await context.params
    return withPlayerApp(async (_req, user) => {
      const throttled = await guard('mobilePlayer', user.playerId)
      if (throttled) return throttled

      const parsed = uuid.safeParse(complexId)
      if (!parsed.success) return validationError(parsed.error)

      const found = await withPlayerContext(user.playerId, (tx) =>
        setFavorite(user.playerId, parsed.data, favorite, tx),
      )
      if (!found) return notFound('No encontramos ese complejo.')

      return validatedJson(
        favoriteResponseSchema,
        { data: { complexId: parsed.data, favorite } },
        'PUT|DELETE /api/mobile/v1/favorites/[complexId]',
      )
    })(req)
  })
}

export const PUT = favoriteRoute(true)
export const DELETE = favoriteRoute(false)
