import { listPublicCities } from '@/modules/tenants/search.service'
import { withMobileCache } from '@/server/middleware/mobile-cache'
import { withPublicApp } from '@/server/middleware/with-public-app'
import { validatedJson } from '@/shared/api-output'
import { citiesResponseSchema } from '@/shared/mobile-api/catalog'

export const dynamic = 'force-dynamic'

// GET /api/mobile/v1/cities: las localidades con complejos publicados.
export const GET = withMobileCache(
  withPublicApp(async () =>
    validatedJson(
      citiesResponseSchema,
      { data: { cities: await listPublicCities() } },
      'GET /api/mobile/v1/cities',
    ),
  ),
  'public, s-maxage=300, stale-while-revalidate=600',
)
