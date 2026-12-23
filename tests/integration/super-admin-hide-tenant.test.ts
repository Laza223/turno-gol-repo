import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import sitemap from '@/app/sitemap'
import { listVisibleFavorites } from '@/modules/favorites/favorite.service'
import {
  TenantNotFoundError,
  updateTenantMarketplaceVisibility,
} from '@/modules/super-admin/support.service'
import { findAvailableTenantIds } from '@/modules/tenants/availability-search.service'
import { getPublicTenant, listTopPublicTenantSlugs } from '@/modules/tenants/public.service'
import {
  listPublicCities,
  listPublicFormatSets,
  searchPublicTenants,
} from '@/modules/tenants/search.service'
import { isPublicProfileVisible } from '@/modules/tenants/tenant.lifecycle'
import {
  completeOnboarding,
  updateTenant,
  updateTenantSettings,
} from '@/modules/tenants/tenant.service'
import { addDays, artTodayStr } from '@/shared/dates/art'
import { __resetSlotsCacheForTests, __setSlotsCacheStoreForTests } from '@/shared/cache/slots-cache'
import { closeSql } from '@/shared/db/client'
import { adminSql } from '../helpers/admin-db'
import { cleanupAll, createTestPlayer, createTestSystemAdmin, ensureRoles } from '../helpers/tenant'

/**
 * "Ocultar del buscador" del super admin, medido en cada listado público contra un complejo de
 * control que sigue visible. El tablón de RIVAL tiene sus casos en `rival-*-app-role.test.ts`.
 */

const TAG = `hide${Date.now()}`
const CITY = `Ciudad ${TAG}`
const PROVINCE = 'Santa Fe'
const TOMORROW = addDays(artTodayStr(), 1)

const OPEN_ALL_DAYS = Object.fromEntries(
  ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [
    d,
    { open: '08:00', close: '23:00' },
  ]),
)

type Seeded = { id: string; slug: string }

let hidden: Seeded
let control: Seeded
let playerId: string
let systemAdminId: string

async function seedComplex(suffix: string): Promise<Seeded> {
  const sql = adminSql()
  const slug = `${TAG}-${suffix}`
  const rows = await sql<{ id: string }[]>`
    INSERT INTO tenants (slug, name, address, city, province, phone, email, status, opening_hours, settings)
    VALUES (
      ${slug}, ${`${TAG} ${suffix}`}, 'x', ${CITY}, ${PROVINCE}, '1', ${`${slug}@t.local`}, 'active',
      ${sql.json(OPEN_ALL_DAYS)}, ${sql.json({ onboarding_completed: true })}
    )
    RETURNING id
  `
  const id = rows[0]!.id
  await sql`
    INSERT INTO courts (tenant_id, name, format, capacity, status)
    VALUES (${id}, 'Cancha 1', 5, 10, 'online')
  `
  return { id, slug }
}

async function isListedIn(flag: Seeded) {
  __resetSlotsCacheForTests()
  const byName = await searchPublicTenants({ q: TAG })
  const byCity = await searchPublicTenants({ city: CITY, province: PROVINCE, onlineOnly: true })
  const cities = await listPublicCities()
  const formatSets = await listPublicFormatSets({ city: CITY, province: PROVINCE })
  const available = await findAvailableTenantIds({ date: TOMORROW, time: '20:00' })
  const urls = (await sitemap()).map((entry) => entry.url)
  const topSlugs = await listTopPublicTenantSlugs(10_000)
  const favorites = await listVisibleFavorites(playerId)
  return {
    searchByName: byName.results.some((r) => r.id === flag.id),
    searchByNameTotal: byName.total,
    searchByCity: byCity.results.some((r) => r.id === flag.id),
    complexesInCity: cities.find((c) => c.city === CITY)?.count ?? 0,
    formatSetsInCity: formatSets.length,
    availabilityFilter: available.includes(flag.id),
    sitemap: urls.some((url) => url.endsWith(`/${flag.slug}`)),
    prerenderedSlugs: topSlugs.includes(flag.slug),
    favorites: favorites.some((f) => f.id === flag.id),
  }
}

const LISTED_EVERYWHERE = {
  searchByName: true,
  searchByNameTotal: 2,
  searchByCity: true,
  complexesInCity: 2,
  formatSetsInCity: 2,
  availabilityFilter: true,
  sitemap: true,
  prerenderedSlugs: true,
  favorites: true,
}

const LISTED_NOWHERE = {
  searchByName: false,
  searchByNameTotal: 1,
  searchByCity: false,
  complexesInCity: 1,
  formatSetsInCity: 1,
  availabilityFilter: false,
  sitemap: false,
  prerenderedSlugs: false,
  favorites: false,
}

async function visibilityOf(tenantId: string): Promise<boolean> {
  const rows = await adminSql()<{ marketplace_visible: boolean }[]>`
    SELECT marketplace_visible FROM tenants WHERE id = ${tenantId}
  `
  return rows[0]!.marketplace_visible
}

beforeAll(async () => {
  __setSlotsCacheStoreForTests(null)
  await ensureRoles()
  hidden = await seedComplex('muestra')
  control = await seedComplex('control')
  playerId = (await createTestPlayer()).id
  systemAdminId = (await createTestSystemAdmin()).id
  for (const complex of [hidden, control]) {
    await adminSql()`
      INSERT INTO player_favorites (player_id, tenant_id) VALUES (${playerId}, ${complex.id})
    `
  }
})

afterAll(async () => {
  __resetSlotsCacheForTests()
  await cleanupAll()
  await closeSql()
})

describe('super admin: ocultar un complejo del buscador', () => {
  it('antes de ocultarlo está en todos los listados (control del test)', async () => {
    expect(await isListedIn(hidden)).toEqual(LISTED_EVERYWHERE)
  })

  it('oculto, no aparece en ningún listado y el otro complejo sigue en todos', async () => {
    await updateTenantMarketplaceVisibility(hidden.id, false, systemAdminId)

    expect(await isListedIn(hidden)).toEqual(LISTED_NOWHERE)
    expect(await isListedIn(control)).toEqual({
      ...LISTED_NOWHERE,
      searchByName: true,
      searchByCity: true,
      availabilityFilter: true,
      sitemap: true,
      prerenderedSlugs: true,
      favorites: true,
    })
  })

  it('oculto, la ficha por link directo sigue funcionando', async () => {
    const tenant = await getPublicTenant(hidden.slug)

    expect(tenant).toMatchObject({ slug: hidden.slug, marketplaceVisible: false })
    expect(isPublicProfileVisible(tenant!.status, tenant!.canceledPeriodEnd)).toBe(true)
    expect(tenant!.allowOnlineBooking).toBe(true)
  })

  it('guardar Configuración desde el panel no la vuelve a publicar', async () => {
    await updateTenant(hidden.id, { name: `${TAG} muestra`, description: 'Nueva descripción' })
    await updateTenantSettings(hidden.id, { allow_online_booking: true, deposit_percentage: 50 })
    await completeOnboarding(hidden.id)

    expect(await visibilityOf(hidden.id)).toBe(false)
    expect(await isListedIn(hidden)).toEqual(LISTED_NOWHERE)
  })

  it('volver a mostrar lo devuelve a todos los listados', async () => {
    await updateTenantMarketplaceVisibility(hidden.id, true, systemAdminId)

    expect(await isListedIn(hidden)).toEqual(LISTED_EVERYWHERE)
    expect((await getPublicTenant(hidden.slug))!.marketplaceVisible).toBe(true)
  })

  it('cada cambio queda en el log de auditoría a nombre del super admin', async () => {
    const rows = await adminSql()<
      { actor_id: string; actor_type: string; metadata: { visible: boolean } }[]
    >`
      SELECT actor_id, actor_type, metadata FROM audit_logs
      WHERE tenant_id = ${hidden.id}
        AND action = 'support.tenant.marketplace_visibility_updated'
      ORDER BY created_at
    `

    expect(rows.map((r) => r.metadata.visible)).toEqual([false, true])
    for (const row of rows) {
      expect(row).toMatchObject({ actor_id: systemAdminId, actor_type: 'system' })
    }
  })

  it('un complejo que no existe tira TenantNotFoundError y no audita', async () => {
    const missing = randomUUID()

    await expect(
      updateTenantMarketplaceVisibility(missing, false, systemAdminId),
    ).rejects.toBeInstanceOf(TenantNotFoundError)

    const rows = await adminSql()`SELECT 1 FROM audit_logs WHERE resource_id = ${missing}`
    expect(rows).toHaveLength(0)
  })
})
