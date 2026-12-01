import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Sql } from 'postgres'
import { closeSql, getSql, withTenantContext } from '@/shared/db/client'
import { createOnlineBooking } from '@/modules/bookings/booking.service'
import { OnlineBookingNotAvailableError } from '@/modules/bookings/booking.errors'
import { findAvailableTenantIds } from '@/modules/tenants/availability-search.service'
import { getPublicTenant } from '@/modules/tenants/public.service'
import { listPublicCities, searchPublicTenants } from '@/modules/tenants/search.service'
import { listSitemapTenants } from '@/modules/tenants/sitemap.service'
import {
  canTakeOnlineBookings,
  isPublicPortalIndexable,
  isPublicProfileVisible,
} from '@/modules/tenants/tenant.lifecycle'
import { runOnboardingAbandonmentSweep } from '@/shared/jobs/workers/onboarding-abandonment.worker'
import { runExpireTrials } from '@/shared/jobs/workers/expire-trials.worker'
import { __resetSlotsCacheForTests, __setSlotsCacheStoreForTests } from '@/shared/cache/slots-cache'
import { addDays, artTodayStr } from '@/shared/dates/art'
import { cleanupAll, createTestPlayer, ensureRoles } from '../helpers/tenant'

/**
 * Un complejo en borrador (`status = 'draft'`, migr. 124) lo arma TurnoGol antes de la
 * visita y no lo ve nadie de afuera hasta que el dueño lo reclama
 * (docs/decisions/2026-11-30-vendedores.md, decisión 2). Cada caso tiene su control
 * positivo: el mismo armado en `trialing` SÍ aparece, así el "no aparece" no pasa por
 * otra razón (onboarding sin cerrar, ciudad, horario).
 */

const TAG = `drf${Date.now()}`
const CITY = `${TAG}ciudad`
const DATE = addDays(artTodayStr(), 1)
const TIME = '20:00'
const OPEN_ALL_DAYS = JSON.stringify(
  Object.fromEntries(
    ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [
      d,
      { open: '08:00', close: '23:00' },
    ]),
  ),
)
const PRICING = {
  rules: [
    {
      days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'],
      from: '08:00',
      to: '23:00',
      price: 800000,
    },
  ],
}

async function seedTenant(
  sql: Sql,
  suffix: string,
  status: 'draft' | 'trialing',
  opts: { onboardingCompleted?: boolean; createdHoursAgo?: number } = {},
): Promise<{ id: string; slug: string; courtId: string }> {
  const slug = `${TAG}-${suffix}`
  const settings = { onboarding_completed: opts.onboardingCompleted ?? true }
  const [row] = await sql<{ id: string }[]>`
    INSERT INTO tenants (slug, name, address, city, province, phone, email, status, opening_hours, settings, created_at)
    VALUES (
      ${slug}, ${`${TAG} ${suffix}`}, 'x', ${CITY}, 'Santa Fe', '1',
      ${`${slug}@t.local`}, ${status}::tenant_status, ${OPEN_ALL_DAYS}::jsonb,
      ${sql.json(settings)},
      NOW() - (${opts.createdHoursAgo ?? 0} || ' hours')::interval
    )
    RETURNING id
  `
  const [court] = await sql<{ id: string }[]>`
    INSERT INTO courts (tenant_id, name, format, capacity, pricing, status)
    VALUES (${row!.id}, 'Cancha 1', 5, 10, ${sql.json(PRICING)}, 'online')
    RETURNING id
  `
  return { id: row!.id, slug, courtId: court!.id }
}

let draft: { id: string; slug: string; courtId: string }
let control: { id: string; slug: string; courtId: string }

beforeAll(async () => {
  __setSlotsCacheStoreForTests(null)
  await ensureRoles(getSql())
  await cleanupAll(getSql())
  const sql = getSql()
  draft = await seedTenant(sql, 'borrador', 'draft')
  control = await seedTenant(sql, 'control', 'trialing')
}, 30_000)

afterAll(async () => {
  __resetSlotsCacheForTests()
  await cleanupAll(getSql())
  await closeSql()
})

describe('un borrador no aparece en ninguna superficie pública', () => {
  it('buscador', async () => {
    const { results } = await searchPublicTenants({ q: TAG })
    const slugs = results.map((r) => r.slug)
    expect(slugs).toContain(control.slug)
    expect(slugs).not.toContain(draft.slug)
  })

  it('selector de ciudades: la ciudad cuenta solo el complejo visible', async () => {
    const cities = await listPublicCities()
    const city = cities.find((c) => c.city === CITY)
    expect(city?.count).toBe(1)
  })

  it('búsqueda por disponibilidad', async () => {
    const ids = await findAvailableTenantIds({ date: DATE, time: TIME })
    expect(ids).toContain(control.id)
    expect(ids).not.toContain(draft.id)
  })

  it('sitemap', async () => {
    const slugs = (await listSitemapTenants()).map((t) => t.slug)
    expect(slugs).toContain(control.slug)
    expect(slugs).not.toContain(draft.slug)
  })

  it('ficha pública: la dirección del borrador no existe (404, ni nombre ni metadata)', async () => {
    expect(await getPublicTenant(draft.slug)).toBeNull()

    const c = await getPublicTenant(control.slug)
    expect(c?.slug).toBe(control.slug)
    expect(isPublicProfileVisible(c!.status, c!.canceledPeriodEnd)).toBe(true)
  })

  it('y si algún camino leyera el estado directo, los helpers igual lo cierran', () => {
    expect(isPublicProfileVisible('draft', null)).toBe(false)
    expect(canTakeOnlineBookings('draft', null)).toBe(false)
    expect(isPublicPortalIndexable('draft')).toBe(false)
  })

  it('RIVAL: la lista de complejos del tablero no lo trae', async () => {
    const sql = getSql()
    // La función filtra por una lista cerrada de estados. Se lee su definición viva
    // (no la migración) para que un CREATE OR REPLACE futuro que la abra lo rompa acá.
    const [fn] = await sql<{ def: string }[]>`
      SELECT pg_get_functiondef('rival_board_tenants()'::regprocedure) AS def
    `
    expect(fn!.def).toMatch(/t\.status::text IN \(/)
    expect(fn!.def).not.toContain(`'draft'`)
  })
})

describe('un borrador no toma reservas online', () => {
  it('el alta online lo rechaza con el error tipado', async () => {
    const player = await createTestPlayer(getSql())
    const err = await withTenantContext(draft.id, (tx) =>
      createOnlineBooking(
        draft.id,
        {
          playerId: player.id,
          courtId: draft.courtId,
          date: DATE,
          timeStart: '20:00',
          timeEnd: '21:00',
          requiresDeposit: false,
          depositPercentage: 0,
        },
        tx,
      ),
    ).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(OnlineBookingNotAvailableError)
  }, 30_000)
})

describe('los barridos no tocan un borrador', () => {
  it('el aviso de alta abandonada saltea el borrador y marca el control', async () => {
    const sql = getSql()
    const d = await seedTenant(sql, 'borrador-viejo', 'draft', {
      onboardingCompleted: false,
      createdHoursAgo: 72,
    })
    const c = await seedTenant(sql, 'control-viejo', 'trialing', {
      onboardingCompleted: false,
      createdHoursAgo: 72,
    })

    await runOnboardingAbandonmentSweep()

    const rows = await sql<{ id: string; notified: boolean }[]>`
      SELECT id, settings ? 'onboarding_abandoned_notified_at' AS notified
      FROM tenants WHERE id IN (${d.id}, ${c.id})
    `
    const notified = Object.fromEntries(rows.map((r) => [r.id, r.notified]))
    expect(notified[c.id]).toBe(true)
    expect(notified[d.id]).toBe(false)
  }, 30_000)

  it('el vencimiento de pruebas no lo alcanza, aunque tenga una fecha de fin vencida', async () => {
    const sql = getSql()
    const d = await seedTenant(sql, 'borrador-vencido', 'draft')
    await sql`UPDATE tenants SET trial_ends_at = NOW() - INTERVAL '3 days' WHERE id = ${d.id}`

    await runExpireTrials()

    const [row] = await sql<{ status: string; subs: number; audits: number }[]>`
      SELECT t.status::text AS status,
             (SELECT count(*)::int FROM tenant_subscriptions s WHERE s.tenant_id = t.id) AS subs,
             (SELECT count(*)::int FROM audit_logs a WHERE a.resource_id = t.id) AS audits
      FROM tenants t WHERE t.id = ${d.id}
    `
    expect(row).toEqual({ status: 'draft', subs: 0, audits: 0 })
  }, 30_000)
})
