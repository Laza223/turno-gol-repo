import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { tenantContactSchema, tenantLocationSchema } from '@/modules/tenants/tenant.schema'

// "Ocultar del buscador": la action del super admin (guard + caché pública), el noindex de la
// ficha y de sus torneos, y que los formularios del complejo no puedan tocar la marca. Los
// listados se miden contra la base en tests/integration/super-admin-hide-tenant.test.ts.

const TENANT_ID = '11111111-1111-4111-8111-111111111111'
const SYSTEM_ADMIN_ID = '22222222-2222-4222-8222-222222222222'

const h = vi.hoisted(() => {
  class TenantNotFoundError extends Error {}
  return {
    TenantNotFoundError,
    requireSystemAdminAction: vi.fn(),
    updateTenantMarketplaceVisibility: vi.fn(),
    revalidatePath: vi.fn(),
    updateTag: vi.fn(),
    getPublicTenant: vi.fn(),
    getPublicTournamentView: vi.fn(),
  }
})

vi.mock('next/cache', () => ({
  revalidatePath: h.revalidatePath,
  updateTag: h.updateTag,
  unstable_cache: (fn: unknown) => fn,
}))
vi.mock('next/headers', () => ({
  cookies: () => ({ set: vi.fn(), delete: vi.fn(), get: vi.fn() }),
}))
vi.mock('@/modules/auth/system-admin.guards', () => ({
  requireSystemAdminAction: () => h.requireSystemAdminAction(),
}))
vi.mock('@/modules/super-admin/support.service', () => ({
  updateTenantMarketplaceVisibility: h.updateTenantMarketplaceVisibility,
  TenantNotFoundError: h.TenantNotFoundError,
  PlanAlreadyAssignedError: class extends Error {},
  TrialNotActiveError: class extends Error {},
}))
vi.mock('@/modules/tenants/public.service', () => ({
  getPublicTenant: h.getPublicTenant,
  getPublicCourtCards: vi.fn(),
  listTopPublicTenantSlugs: vi.fn(),
}))
vi.mock('@/modules/tournaments/tournament-public.service', () => ({
  getPublicTournamentView: h.getPublicTournamentView,
  listPublicTournaments: vi.fn(),
}))

// Lo que las actions y las páginas importan pero estos casos no ejecutan: sin apagarlo, la
// primera carga transforma medio árbol.
vi.mock('@/app/(public)/[slug]/(perfil)/actions', () => ({}))
vi.mock('@/app/(public)/[slug]/components/ComplexHero', () => ({ default: () => null }))
vi.mock('@/app/(public)/[slug]/components/ExpiredReserveNotice', () => ({ default: () => null }))
vi.mock('@/app/(public)/[slug]/components/ProfileLayout', () => ({ default: () => null }))
vi.mock('@/app/(public)/[slug]/components/ProfileRest', () => ({ default: () => null }))
vi.mock('@/app/(public)/[slug]/components/ReserveSection', () => ({
  default: () => null,
  ReserveSkeleton: () => null,
}))
vi.mock('@/app/(public)/[slug]/torneos/components/TorneoPublicView', () => ({}))
vi.mock('@/components/world/PortalResult', () => ({}))
vi.mock('@/modules/reviews/review.service', () => ({}))
vi.mock('@/modules/rival/rival.service', () => ({}))
vi.mock('@/modules/rival/rival.flags', () => ({}))
vi.mock('@/modules/billing/billing.gateway', () => ({}))
vi.mock('@/modules/billing/plus.service', () => ({}))
vi.mock('@/modules/super-admin/tenants.service', () => ({}))
vi.mock('@/modules/referrals/referral.service', () => ({}))
vi.mock('@/modules/staff/staff.service', () => ({}))
vi.mock('@/modules/auth/impersonation.server', () => ({}))
vi.mock('@/lib/supabase/admin', () => ({}))
vi.mock('@/shared/db/client', () => ({ withTenantContext: vi.fn() }))

const loadActions = () => import('@/app/(super-admin)/super-admin/tenants/[id]/actions')
const loadProfile = () => import('@/app/(public)/[slug]/(perfil)/page')
const loadTournaments = () => import('@/app/(public)/[slug]/torneos/page')
const loadTournament = () => import('@/app/(public)/[slug]/torneos/[torneoSlug]/page')

// La primera carga de estos módulos tarda segundos: en un hook corre contra el `hookTimeout`.
beforeAll(async () => {
  await Promise.all([loadActions(), loadProfile(), loadTournaments(), loadTournament()])
}, 120_000)

beforeEach(() => {
  vi.clearAllMocks()
  h.requireSystemAdminAction.mockResolvedValue({
    ok: true,
    admin: { id: SYSTEM_ADMIN_ID, email: 'owner@turnogol.app' },
  })
  h.updateTenantMarketplaceVisibility.mockResolvedValue({ slug: 'complejo-muestra' })
})

describe('updateTenantMarketplaceVisibilityAction', () => {
  it('sin super admin no cambia nada ni invalida caché', async () => {
    h.requireSystemAdminAction.mockResolvedValue({ ok: false, error: 'No autorizado.' })
    const { updateTenantMarketplaceVisibilityAction } = await loadActions()

    const res = await updateTenantMarketplaceVisibilityAction(TENANT_ID, false)

    expect(res).toEqual({ success: false, error: 'No autorizado.' })
    expect(h.updateTenantMarketplaceVisibility).not.toHaveBeenCalled()
    expect(h.revalidatePath).not.toHaveBeenCalled()
    expect(h.updateTag).not.toHaveBeenCalled()
  })

  it('al ocultar invalida listados, home, sitemap, ficha y torneos', async () => {
    const { updateTenantMarketplaceVisibilityAction } = await loadActions()

    const res = await updateTenantMarketplaceVisibilityAction(TENANT_ID, false)

    expect(res).toEqual({ success: true, message: 'El complejo quedó oculto del buscador.' })
    expect(h.updateTenantMarketplaceVisibility).toHaveBeenCalledWith(
      TENANT_ID,
      false,
      SYSTEM_ADMIN_ID,
    )
    expect(h.updateTag.mock.calls.flat()).toEqual(['public-tenants', 'public-cities'])
    const paths = h.revalidatePath.mock.calls.map((call) => call[0] as string)
    expect(paths).toEqual(
      expect.arrayContaining([
        '/',
        '/sitemap.xml',
        '/complejo-muestra',
        '/complejo-muestra/torneos',
      ]),
    )
  })

  it('complejo inexistente: error y sin invalidar', async () => {
    h.updateTenantMarketplaceVisibility.mockRejectedValue(new h.TenantNotFoundError())
    const { updateTenantMarketplaceVisibilityAction } = await loadActions()

    const res = await updateTenantMarketplaceVisibilityAction(TENANT_ID, false)

    expect(res).toEqual({ success: false, error: 'Complejo no encontrado.' })
    expect(h.revalidatePath).not.toHaveBeenCalled()
  })
})

const NOINDEX = expect.objectContaining({ index: false, follow: false })

function publicTenant(marketplaceVisible: boolean) {
  return {
    id: TENANT_ID,
    slug: 'complejo-muestra',
    name: 'Complejo Muestra',
    city: 'Rosario',
    description: null,
    coverUrl: 'https://example.com/portada.webp',
    status: 'active',
    marketplaceVisible,
  }
}

async function metadataOfPublicPages() {
  const params = Promise.resolve({ slug: 'complejo-muestra', torneoSlug: 'apertura' })
  const profile = await (await loadProfile()).generateMetadata({ params })
  const tournaments = await (await loadTournaments()).generateMetadata({ params })
  const tournament = await (await loadTournament()).generateMetadata({ params })
  return { profile, tournaments, tournament }
}

describe('noindex de la ficha por link directo', () => {
  beforeEach(() => {
    h.getPublicTournamentView.mockResolvedValue({ card: { name: 'Apertura', slug: 'apertura' } })
  })

  it('oculto: ficha y torneos salen con noindex, y la ficha conserva su foto para compartir', async () => {
    h.getPublicTenant.mockResolvedValue(publicTenant(false))

    const { profile, tournaments, tournament } = await metadataOfPublicPages()

    expect(profile.robots).toEqual(NOINDEX)
    expect(tournaments.robots).toEqual(NOINDEX)
    expect(tournament.robots).toEqual(NOINDEX)
    expect(JSON.stringify(profile.openGraph)).toContain('portada.webp')
  })

  it('visible: se indexan (control)', async () => {
    h.getPublicTenant.mockResolvedValue(publicTenant(true))

    const { profile, tournaments, tournament } = await metadataOfPublicPages()

    expect(profile.robots).toBeUndefined()
    expect(tournaments.robots).toBeUndefined()
    expect(tournament.robots).toBeUndefined()
  })
})

describe('el complejo no puede cambiar la marca desde sus formularios', () => {
  it.each([
    [
      'contacto',
      tenantContactSchema,
      { phone: '3415551234', email: 'hola@complejo.test', whatsapp: '' },
    ],
    [
      'ubicación',
      tenantLocationSchema,
      { address: 'Calle 123', city: 'Rosario', province: 'Santa Fe' },
    ],
  ])('el schema de %s descarta marketplaceVisible', (_name, schema, valid) => {
    const parsed = schema.safeParse({ ...valid, marketplaceVisible: true })

    expect(parsed.success).toBe(true)
    expect(parsed.data).not.toHaveProperty('marketplaceVisible')
  })
})
