import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

// La base queda real; se mockea el borde externo (Supabase Auth), Sentry y la caché de Next.
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn(), captureMessage: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    auth: {
      admin: {
        createUser: async () => ({
          data: { user: { id: '7c1f3c4e-0000-4000-8000-000000000001' } },
          error: null,
        }),
        deleteUser: async () => ({ data: {}, error: null }),
      },
    },
  }),
}))
const saveFails = vi.hoisted(() => ({ on: false }))
const owner = vi.hoisted(() => ({ tenant: null as unknown }))
vi.mock('@/modules/staff/guards', () => ({
  requireAdminStaffAction: async () => ({ ok: true, tenant: owner.tenant }),
}))
vi.mock('@/shared/rate-limit/server-action', () => ({ adminRateLimited: async () => null }))
vi.mock('@/shared/cache/public-listings', () => ({ revalidatePublicListings: vi.fn() }))
vi.mock('@/modules/onboarding/onboarding.service', async (original) => {
  const real = await original<typeof OnboardingService>()
  return {
    ...real,
    saveOnboardingProfile: async (...args: Parameters<typeof real.saveOnboardingProfile>) => {
      if (saveFails.on) throw new Error('se cortó la base')
      return real.saveOnboardingProfile(...args)
    },
  }
})

import { revalidatePath } from 'next/cache'
import type * as OnboardingService from '@/modules/onboarding/onboarding.service'
import { closeSql } from '@/shared/db/client'
import { discardDraftTenant } from '@/modules/sales/draft.service'
import { SUPER_ADMIN_SALES_PATHS } from '@/modules/sales/draft-steps'
import { claimHandoff, readHandoff } from '@/modules/sales/handoff.service'
import { createSetterDraft, readSetterComplex } from '@/server/integrations/setter'
import {
  saveDraftPrices,
  saveDraftProfile,
  saveDraftSchedule,
  type SalesGate,
} from '@/server/sales/draft-actions'
import { updateHorariosAction } from '@/app/(admin)/settings/horarios/actions'
import { DAY_KEYS } from '@/shared/time/week-days'
import { getTenantById } from '@/modules/tenants/tenant.service'
import { getPublicTenant } from '@/modules/tenants/public.service'
import { listPublicCities, searchPublicTenants } from '@/modules/tenants/search.service'
import { listSitemapTenants } from '@/modules/tenants/sitemap.service'
import { revalidatePublicListings } from '@/shared/cache/public-listings'
import { adminSql } from '../helpers/admin-db'
import { cleanupAll, createTestSystemAdmin, ensureRoles } from '../helpers/tenant'

/**
 * La puerta del setter arma un borrador real con los servicios del modo venta. Lo que se afirma:
 * queda completo y entregable, repetir el pedido no crea otro ni toca uno ya aceptado, y un error
 * nuestro no se le cuenta al dueño como un dato mal.
 */

const draft = (reference: string, over: Record<string, unknown> = {}) => ({
  reference,
  name: 'Complejo de Prueba',
  address: 'Calle 1 123',
  city: 'rosario',
  province: 'santa fe',
  setup: {
    schedule: { openHour: 17, closeHour: 1 },
    formats: [{ format: 5, count: 2, dayPrice: 4_000_000, nightPrice: 4_800_000 }],
    cutHour: 20,
  },
  profile: { bookingIntake: 'whatsapp' as const, hasFixedTeams: true, canteenEnabled: false },
  ownerEmail: 'dueno-setter@example.com',
  ...over,
})

let admin: { id: string; email: string }

beforeAll(async () => {
  await ensureRoles(adminSql())
  await cleanupAll(adminSql())
  admin = await createTestSystemAdmin(adminSql())
}, 30_000)

beforeEach(() => {
  saveFails.on = false
  vi.stubEnv('SYSTEM_ADMIN_EMAILS', admin.email)
})

afterAll(async () => {
  await cleanupAll(adminSql())
  await closeSql()
})

const tokenOf = (link: string) => link.split('/').at(-1)!

async function issued(reference: string, over: Record<string, unknown> = {}) {
  const result = await createSetterDraft(draft(reference, over))
  if (!result.ok) throw new Error(result.message)
  return result
}

describe('createSetterDraft', () => {
  it('arma el borrador completo, con la localidad oficial, y el link abre', async () => {
    const { id, link } = await issued('charla-completa')
    const [t] = await adminSql()<
      {
        status: string
        city: string
        province: string
        approx: boolean
        closes: boolean
        courts: number
        vias: string[]
      }[]
    >`
      SELECT t.status::text AS status, t.city, t.province, t.location_is_approximate AS approx,
             t.closes_next_day AS closes,
             (SELECT count(*)::int FROM courts c WHERE c.tenant_id = t.id) AS courts,
             ARRAY(SELECT a.metadata->>'via' FROM audit_logs a
                   WHERE a.resource_id = t.id AND a.action LIKE 'sales.%') AS vias
      FROM tenants t WHERE t.id = ${id}
    `
    expect(t).toEqual({
      status: 'draft',
      city: 'Rosario',
      province: 'Santa Fe',
      approx: true,
      closes: true,
      courts: 2,
      vias: ['setter', 'setter'],
    })
    expect(await readHandoff(tokenOf(link))).toMatchObject({
      state: 'open',
      ownerEmail: 'dueno-setter@example.com',
    })
    expect(await readSetterComplex('charla-completa')).toEqual({
      status: 'draft',
      emailVerified: false,
      fixedTeams: 0,
      onlineBookings: 0,
      missing: [],
    })
  }, 30_000)

  it('sin precio ni horario no inventa ninguno: nace cerrado y dice qué falta', async () => {
    const { id, link } = await issued('charla-sin-precio', {
      ownerEmail: 'sin-precio@example.com',
      setup: { formats: [{ format: 5, count: 2 }] },
    })
    const state = async () => {
      const [t] = await adminSql()<
        { abiertos: number; canchas: number; reglas: number; draft_hours: unknown }[]
      >`
        SELECT (SELECT count(*)::int FROM jsonb_each(t.opening_hours) d
                WHERE COALESCE((d.value->>'closed')::boolean, false) = false) AS abiertos,
               (SELECT count(*)::int FROM courts c WHERE c.tenant_id = t.id) AS canchas,
               (SELECT COALESCE(sum(jsonb_array_length(c.pricing->'rules')), 0)::int
                FROM courts c WHERE c.tenant_id = t.id) AS reglas,
               t.settings->'onboarding_draft_hours' AS draft_hours
        FROM tenants t WHERE t.id = ${id}`
      return t
    }
    expect(await state()).toEqual({ abiertos: 0, canchas: 2, reglas: 0, draft_hours: null })
    expect((await readSetterComplex('charla-sin-precio'))?.missing).toEqual(['hours', 'prices'])

    // El dueño lo puede aceptar igual, y lo que falta le sigue apareciendo.
    const claim = await claimHandoff(tokenOf(link), {
      firstName: 'Marcelo',
      phone: '+54 341 555-1234',
      password: 'una-clave-larga',
    })
    expect(claim.ok).toBe(true)
    expect(await readSetterComplex('charla-sin-precio')).toMatchObject({
      status: 'claimed',
      missing: ['hours', 'prices'],
    })
    // Ni en el buscador, ni en la lista de ciudades, ni en el sitemap. Su link abre y dice que
    // todavía no toma reservas (`pendingSetup`).
    const publico = async () => ({
      buscador: (await searchPublicTenants({ city: 'Rosario' })).results.some((x) => x.id === id),
      ciudades: (await listPublicCities()).length,
      sitemap: (await listSitemapTenants()).some((x) => x.id === id),
      pendiente: (await getPublicTenant((await getTenantById(id))!.slug))?.pendingSetup ?? false,
    })
    const antes = await publico()
    expect(antes).toMatchObject({ buscador: false, sitemap: false, pendiente: true })

    // Carga las dos cosas en Horarios: abre, aparece, y no se pierde el resto de la configuración.
    owner.tenant = await getTenantById(id)
    const form = new FormData()
    for (const day of DAY_KEYS) {
      form.set(`${day}_open`, '15:00')
      form.set(`${day}_close`, '02:00')
    }
    const courtRows = await adminSql()<{ id: string }[]>`
      SELECT id FROM courts WHERE tenant_id = ${id}`
    for (const c of courtRows) form.set(`price_${c.id}`, '4000000')
    expect(await updateHorariosAction({ success: true }, form)).toEqual({ success: true })
    expect(await state()).toMatchObject({ abiertos: 7, canchas: 2 })
    // El único precio que existe es el que puso él.
    const precios = await adminSql()<{ precio: number }[]>`
      SELECT DISTINCT (r->>'price')::int AS precio
      FROM courts c, jsonb_array_elements(c.pricing->'rules') r WHERE c.tenant_id = ${id}`
    expect(precios.map((r) => r.precio)).toEqual([4_000_000])
    const [saved] = await adminSql()<{ settings: Record<string, unknown> }[]>`
      SELECT settings FROM tenants WHERE id = ${id}`
    expect(saved!.settings).not.toHaveProperty('pending_setup')
    expect(saved!.settings).toMatchObject({
      onboarding_completed: true,
      booking_intake: 'whatsapp',
    })
    expect((await readSetterComplex('charla-sin-precio'))?.missing).toEqual([])
    expect(await publico()).toEqual({
      buscador: true,
      ciudades: antes.ciudades + 1,
      sitemap: true,
      pendiente: false,
    })
    expect(revalidatePublicListings).toHaveBeenCalled()
    expect(revalidatePath).toHaveBeenCalledWith(`/${(await getTenantById(id))!.slug}`)
  }, 30_000)

  it('con el horario y sin el precio guarda el horario para mostrárselo, pero no abre', async () => {
    const { id } = await issued('charla-con-horario', {
      setup: {
        schedule: { openHour: 15, closeHour: 2 },
        formats: [
          { format: 7, count: 1 },
          { format: 5, count: 3, dayPrice: 4_000_000 },
        ],
      },
    })
    const [t] = await adminSql()<{ settings: Record<string, unknown>; formatos: number[] }[]>`
      SELECT t.settings,
             ARRAY(SELECT c.format FROM courts c WHERE c.tenant_id = t.id ORDER BY c.name) AS formatos
      FROM tenants t WHERE t.id = ${id}`
    expect(t!.formatos).toEqual([5, 5, 5, 7])
    expect(t!.settings).toMatchObject({
      pending_setup: ['prices'],
      onboarding_draft_hours: { openHour: 15, closeHour: 2 },
      onboarding_draft_prices: { '5': { dayPrice: 4_000_000 } },
    })

    // Si antes de aceptarlo dice lo que faltaba, queda completo.
    await issued('charla-con-horario')
    expect((await readSetterComplex('charla-con-horario'))?.missing).toEqual([])
    const [after] = await adminSql()<{ settings: Record<string, unknown> }[]>`
      SELECT settings FROM tenants WHERE id = ${id}`
    expect(after!.settings).not.toHaveProperty('pending_setup')
    expect(after!.settings).not.toHaveProperty('onboarding_draft_hours')
  }, 30_000)

  it('si el vendedor le pone horario, no se puede entregar hasta que cargue los precios', async () => {
    const { id } = await issued('charla-con-vendedor', {
      setup: { formats: [{ format: 5, count: 2 }] },
    })
    const gate: SalesGate = {
      authorize: async () => ({
        ok: true,
        actor: { kind: 'system_admin', systemAdminId: admin.id },
      }),
      paths: SUPER_ADMIN_SALES_PATHS,
    }
    const profile = { bookingIntake: 'whatsapp', hasFixedTeams: true, canteenEnabled: false }

    expect((await saveDraftSchedule(gate, id, { openHour: 15, closeHour: 2 })).success).toBe(true)
    expect((await readSetterComplex('charla-con-vendedor'))?.missing).toEqual(['prices'])
    expect(await saveDraftProfile(gate, id, profile)).toEqual({
      success: false,
      error: 'Primero cargá los precios.',
    })

    const prices = { formats: [{ format: 5, count: 2, dayPrice: 4_000_000 }] }
    expect((await saveDraftPrices(gate, id, prices)).success).toBe(true)
    expect((await saveDraftProfile(gate, id, profile)).success).toBe(true)
    expect((await readSetterComplex('charla-con-vendedor'))?.missing).toEqual([])
  }, 30_000)

  it('repetir el pedido corrige el mismo borrador y el link anterior deja de valer', async () => {
    const first = await issued('charla-repetida')
    const second = await issued('charla-repetida', {
      name: 'Nombre Corregido',
      setup: {
        schedule: { openHour: 17, closeHour: 1 },
        formats: [{ format: 7, count: 1, dayPrice: 6_000_000 }],
      },
    })
    expect(second.id).toBe(first.id)
    const [t] = await adminSql()<{ name: string; courts: number }[]>`
      SELECT t.name, (SELECT count(*)::int FROM courts c WHERE c.tenant_id = t.id) AS courts
      FROM tenants t WHERE t.id = ${first.id}`
    expect(t).toEqual({ name: 'Nombre Corregido', courts: 1 })
    expect((await readHandoff(tokenOf(first.link))).state).toBe('gone')
    expect((await readHandoff(tokenOf(second.link))).state).toBe('open')
  }, 30_000)

  it('dos pedidos iguales a la vez: un solo complejo, y nadie recibe un link muerto', async () => {
    const results = await Promise.all([
      createSetterDraft(draft('charla-doble')),
      createSetterDraft(draft('charla-doble')),
    ])
    // El que llegó con el otro en marcha no hace nada y avisa que repita.
    const lost = results.filter((r) => !r.ok)
    expect(lost.every((r) => !r.ok && r.reason === 'unavailable')).toBe(true)
    const won = results.flatMap((r) => (r.ok ? [r] : []))
    const ids = new Set(won.map((r) => r.id))
    expect(ids.size).toBe(1)
    const states = await Promise.all(won.map((r) => readHandoff(tokenOf(r.link))))
    expect(states.filter((s) => s.state === 'open')).toHaveLength(1)
    const [{ n }] = await adminSql()<{ n: number }[]>`
      SELECT count(*)::int AS n FROM courts WHERE tenant_id = ${[...ids][0]!}`
    expect(n).toBe(2)
  }, 30_000)

  it('una localidad que no existe en esa provincia se rechaza sin crear nada', async () => {
    const result = await createSetterDraft(draft('charla-sin-lugar', { city: 'Rosarioo' }))
    expect(result).toMatchObject({ ok: false, reason: 'rejected' })
    expect(await readSetterComplex('charla-sin-lugar')).toBeNull()
  })

  it('un mail que no sirve se corrige repitiendo el pedido', async () => {
    const bad = await createSetterDraft(draft('charla-mail', { ownerEmail: 'sin arroba' }))
    expect(bad).toMatchObject({ ok: false, reason: 'rejected' })
    expect((await issued('charla-mail')).ok).toBe(true)
  }, 30_000)

  it('mientras se corrige, el link viejo ya no se puede aceptar', async () => {
    const { link } = await issued('charla-a-medias')
    saveFails.on = true
    expect((await createSetterDraft(draft('charla-a-medias'))).ok).toBe(false)
    expect((await readHandoff(tokenOf(link))).state).toBe('gone')
  }, 30_000)

  it('si falla algo nuestro no le echa la culpa al dato, y repetir lo termina', async () => {
    saveFails.on = true
    expect(await createSetterDraft(draft('charla-corte'))).toMatchObject({
      ok: false,
      reason: 'unavailable',
    })
    saveFails.on = false
    const { link } = await issued('charla-corte')
    expect((await readHandoff(tokenOf(link))).state).toBe('open')
  }, 30_000)

  it('cuando el dueño lo acepta, el estado lo dice y ya no se puede corregir', async () => {
    const { id, link } = await issued('charla-aceptada', { ownerEmail: 'acepta@example.com' })
    const claim = await claimHandoff(tokenOf(link), {
      firstName: 'Marcelo',
      phone: '+54 341 555-1234',
      password: 'una-clave-larga',
    })
    expect(claim.ok).toBe(true)
    expect(await createSetterDraft(draft('charla-aceptada', { name: 'Otro' }))).toMatchObject({
      ok: false,
      reason: 'closed',
    })
    const [t] = await adminSql()<{ name: string; done: boolean }[]>`
      SELECT name, (settings->>'onboarding_completed')::boolean AS done
      FROM tenants WHERE id = ${id}`
    expect(t).toEqual({ name: 'Complejo de Prueba', done: true })
    expect(await readSetterComplex('charla-aceptada')).toMatchObject({
      status: 'claimed',
      emailVerified: false,
    })
    await adminSql()`UPDATE staff_users SET email_verified_at = now() WHERE email = 'acepta@example.com'`
    expect((await readSetterComplex('charla-aceptada'))?.emailVerified).toBe(true)
  }, 30_000)

  it('un complejo que dejó de ser borrador no se toca más', async () => {
    const { id } = await issued('charla-cerrada')
    await discardDraftTenant(id, { kind: 'system_admin', systemAdminId: admin.id })
    expect(await createSetterDraft(draft('charla-cerrada', { name: 'Otro' }))).toMatchObject({
      ok: false,
      reason: 'closed',
    })
    expect((await readSetterComplex('charla-cerrada'))?.status).toBe('discarded')
    const [t] = await adminSql()<{ name: string }[]>`SELECT name FROM tenants WHERE id = ${id}`
    expect(t?.name).toBe('Complejo de Prueba')
  }, 30_000)

  it('sin un super admin habilitado no crea nada', async () => {
    vi.stubEnv('SYSTEM_ADMIN_EMAILS', 'otro@example.com')
    expect(await createSetterDraft(draft('charla-sin-admin'))).toMatchObject({
      ok: false,
      reason: 'unavailable',
    })
  })
})
