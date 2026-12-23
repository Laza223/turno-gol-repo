import { listVisibleFavorites } from '@/modules/favorites/favorite.service'
import { withMobileCache } from '@/server/middleware/mobile-cache'
import { withPlayerApp } from '@/server/middleware/with-player-app'
import { validatedJson } from '@/shared/api-output'
import { favoritesResponseSchema } from '@/shared/mobile-api/bookings'
import { guard } from '@/shared/rate-limit/route-guard'

export const dynamic = 'force-dynamic'

// GET /api/mobile/v1/favorites: los complejos guardados que siguen publicados.
export const GET = withMobileCache(
  withPlayerApp(async (_req, user) => {
    const throttled = await guard('mobilePlayer', user.playerId)
    if (throttled) return throttled

    const favorites = await listVisibleFavorites(user.playerId)
    return validatedJson(
      favoritesResponseSchema,
      {
        data: {
          favorites: favorites.map((t) => ({
            complexId: t.id,
            slug: t.slug,
            name: t.name,
            city: t.city,
            province: t.province,
            logoUrl: t.logoUrl,
            coverUrl: t.coverUrl,
            fromPriceCents: t.fromPriceCents,
          })),
        },
      },
      'GET /api/mobile/v1/favorites',
    )
  }),
)
