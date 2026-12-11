import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeSql } from '@/shared/db/client'
import {
  buildUniformWeek,
  createOnboardingCourts,
  saveOnboardingCourtCounts,
  saveOnboardingSchedule,
} from '@/modules/onboarding/onboarding.service'
import {
  createDraftTenant,
  discardDraftTenant,
  getDraftTenant,
  listDraftTenants,
} from '@/modules/sales/draft.service'
import { adminSql } from '../helpers/admin-db'
import { asApp, cleanupAll, createTestSystemAdmin, ensureRoles } from '../helpers/tenant'

/**
 * Modo venta (docs/decisions/2026-11-30-vendedores.md): el super admin carga un
 * complejo como borrador con los mismos servicios del alta por toques. Lo que se
 * afirma: nace en borrador y sin suscripción, la carga no lo saca de ese estado, y
 * descartarlo lo borra de verdad (la excepción a "la baja es un estado": un borrador
 * no tiene nada que retener).
 */

const IDENTITY = {
  name: 'Borrador de Prueba',
  address: 'Calle 1 123',
  city: 'Rosario',
  province: 'Santa Fe',
  latitude: null,
  longitude: null,
}

let adminId: string

beforeAll(async () => {
  await ensureRoles(adminSql())
  await cleanupAll(adminSql())
  adminId = (await createTestSystemAdmin(adminSql())).id
}, 30_000)

afterAll(async () => {
  await cleanupAll(adminSql())
  await closeSql()
})

async function row(id: string) {
  const [t] = await adminSql()<
    { status: string; slug: string; phone: string; subs: number; audits: string[] }[]
  >`
    SELECT t.status::text AS status, t.slug, t.phone,
           (SELECT count(*)::int FROM tenant_subscriptions s WHERE s.tenant_id = t.id) AS subs,
           ARRAY(SELECT a.action FROM audit_logs a WHERE a.resource_id = t.id ORDER BY a.created_at) AS audits
    FROM tenants t WHERE t.id = ${id}
  `
  return t!
}

describe('crear un borrador', () => {
  it('nace en borrador, sin suscripción, con slug provisorio y su rastro de auditoría', async () => {
    const id = await createDraftTenant(IDENTITY, { systemAdminId: adminId })
    const t = await row(id)
    expect(t).toMatchObject({ status: 'draft', slug: `borrador-${id}`, phone: '', subs: 0 })
    expect(t.audits).toEqual(['sales.draft.created'])

    const draft = await getDraftTenant(id)
    expect(draft?.name).toBe(IDENTITY.name)
    expect((await listDraftTenants()).map((d) => d.id)).toContain(id)
  })

  it('getDraftTenant no devuelve un id inválido ni un complejo que no es borrador', async () => {
    expect(await getDraftTenant('no-es-un-uuid')).toBeNull()
    const id = await createDraftTenant(IDENTITY, { systemAdminId: adminId })
    await adminSql()`UPDATE tenants SET status = 'trialing' WHERE id = ${id}`
    expect(await getDraftTenant(id)).toBeNull()
    expect((await listDraftTenants()).map((d) => d.id)).not.toContain(id)
  })
})

describe('cargar el borrador con los servicios del alta', () => {
  it('canchas, horario y precios se guardan y el complejo sigue en borrador', async () => {
    const id = await createDraftTenant(IDENTITY, { systemAdminId: adminId })

    await saveOnboardingCourtCounts(id, { '5': 2 }, 2)
    const week = buildUniformWeek(9, 0)
    await saveOnboardingSchedule(id, week.openingHours, week.closesNextDay, 3)
    const tenant = await getDraftTenant(id)
    const result = await createOnboardingCourts(
      tenant!,
      { formats: [{ format: 5, count: 2, dayPrice: 3_000_000 }] },
      4,
    )
    expect(result.success).toBe(true)

    expect((await row(id)).status).toBe('draft')
    const listed = (await listDraftTenants()).find((d) => d.id === id)
    expect(listed?.courtCount).toBe(2)
  }, 30_000)
})

describe('con el rol de la app (el de producción para los pasos 2 a 5)', () => {
  // Los servicios del alta escriben con `turnogol_app`, que es justo el rol que el
  // trigger `tenants_draft_guard` (migr. 128) vigila. Acá se corre lo mismo que
  // escriben esos servicios, con ese rol: la carga tiene que pasar y el estado no
  // se tiene que poder tocar.
  it('puede editar el borrador y sumarle canchas, pero no sacarlo de borrador', async () => {
    const id = await createDraftTenant(IDENTITY, { systemAdminId: adminId })

    await asApp(id, async (tx) => {
      await tx`UPDATE tenants SET name = 'Otro nombre', closes_next_day = true,
                 settings = settings || ${tx.json({ onboarding_step: 4 })}
               WHERE id = ${id}`
      await tx`INSERT INTO courts (tenant_id, name, format, capacity, status)
               VALUES (${id}, 'Cancha 1', 5, 10, 'online')`
      const [t] = await tx<{ status: string; name: string }[]>`
        SELECT status::text AS status, name FROM tenants WHERE id = ${id}`
      expect(t).toEqual({ status: 'draft', name: 'Otro nombre' })
    })

    const err = await asApp(
      id,
      (tx) => tx`UPDATE tenants SET status = 'trialing' WHERE id = ${id}`,
    ).catch((e: unknown) => e)
    expect(String((err as Error).message)).toContain('tenant_draft_forbidden')
  })
})

describe('descartar', () => {
  it('borra el borrador con sus canchas y su link, deja su rastro, y una segunda vez no hace nada', async () => {
    const id = await createDraftTenant(IDENTITY, { systemAdminId: adminId })
    const sql = adminSql()
    await sql`INSERT INTO courts (tenant_id, name, format, capacity, status)
              VALUES (${id}, 'Cancha 1', 5, 10, 'online'), (${id}, 'Cancha 2', 5, 10, 'online')`
    await sql`INSERT INTO tenant_handoffs (tenant_id, owner_email, token_hash, expires_at)
              VALUES (${id}, 'dueno@example.com', ${`hash-${id}`}, now() + interval '1 day')`

    expect(await discardDraftTenant(id, { systemAdminId: adminId })).toBe(true)

    const [left] = await sql<{ tenants: number; courts: number; handoffs: number }[]>`
      SELECT (SELECT count(*)::int FROM tenants WHERE id = ${id}) AS tenants,
             (SELECT count(*)::int FROM courts WHERE tenant_id = ${id}) AS courts,
             (SELECT count(*)::int FROM tenant_handoffs WHERE tenant_id = ${id}) AS handoffs`
    expect(left).toEqual({ tenants: 0, courts: 0, handoffs: 0 })
    expect(await getDraftTenant(id)).toBeNull()
    expect((await listDraftTenants()).map((d) => d.id)).not.toContain(id)

    // El complejo ya no existe: el rastro queda sin tenant_id y con el id en resource_id.
    const audits = await sql<
      { action: string; tenant_id: string | null; actor_id: string; metadata: unknown }[]
    >`SELECT action, tenant_id, actor_id, metadata FROM audit_logs WHERE resource_id = ${id}`
    expect(audits).toEqual([
      {
        action: 'sales.draft.discarded',
        tenant_id: null,
        actor_id: adminId,
        metadata: { name: IDENTITY.name, court_count: 2 },
      },
    ])

    expect(await discardDraftTenant(id, { systemAdminId: adminId })).toBe(false)
    const again = await sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM audit_logs WHERE resource_id = ${id}`
    expect(again[0]!.n).toBe(1)
  })

  it('no toca un complejo que no es borrador', async () => {
    const id = await createDraftTenant(IDENTITY, { systemAdminId: adminId })
    await adminSql()`UPDATE tenants SET status = 'active' WHERE id = ${id}`
    expect(await discardDraftTenant(id, { systemAdminId: adminId })).toBe(false)
    expect((await row(id)).status).toBe('active')
  })
})
