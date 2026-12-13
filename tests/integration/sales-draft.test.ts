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
 * descartarlo es una baja (estado `deleted`), no un DELETE.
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
const asAdmin = () => ({ kind: 'system_admin' as const, systemAdminId: adminId })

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
    const id = await createDraftTenant(IDENTITY, asAdmin())
    const t = await row(id)
    expect(t).toMatchObject({ status: 'draft', slug: `borrador-${id}`, phone: '', subs: 0 })
    expect(t.audits).toEqual(['sales.draft.created'])

    const draft = await getDraftTenant(id, asAdmin())
    expect(draft?.name).toBe(IDENTITY.name)
    expect((await listDraftTenants(asAdmin())).map((d) => d.id)).toContain(id)
  })

  it('getDraftTenant no devuelve un id inválido ni un complejo que no es borrador', async () => {
    expect(await getDraftTenant('no-es-un-uuid', asAdmin())).toBeNull()
    const id = await createDraftTenant(IDENTITY, asAdmin())
    await adminSql()`UPDATE tenants SET status = 'trialing' WHERE id = ${id}`
    expect(await getDraftTenant(id, asAdmin())).toBeNull()
    expect((await listDraftTenants(asAdmin())).map((d) => d.id)).not.toContain(id)
  })
})

describe('cargar el borrador con los servicios del alta', () => {
  it('canchas, horario y precios se guardan y el complejo sigue en borrador', async () => {
    const id = await createDraftTenant(IDENTITY, asAdmin())

    await saveOnboardingCourtCounts(id, { '5': 2 }, 2)
    const week = buildUniformWeek(9, 0)
    await saveOnboardingSchedule(id, week.openingHours, week.closesNextDay, 3)
    const tenant = await getDraftTenant(id, asAdmin())
    const result = await createOnboardingCourts(
      tenant!,
      { formats: [{ format: 5, count: 2, dayPrice: 3_000_000 }] },
      4,
    )
    expect(result.success).toBe(true)

    expect((await row(id)).status).toBe('draft')
    const listed = (await listDraftTenants(asAdmin())).find((d) => d.id === id)
    expect(listed?.courtCount).toBe(2)
  }, 30_000)
})

describe('con el rol de la app (el de producción para los pasos 2 a 5)', () => {
  // Los servicios del alta escriben con `turnogol_app`, que es justo el rol que el
  // trigger `tenants_draft_guard` (migr. 128) vigila. Acá se corre lo mismo que
  // escriben esos servicios, con ese rol: la carga tiene que pasar y el estado no
  // se tiene que poder tocar.
  it('puede editar el borrador y sumarle canchas, pero no sacarlo de borrador', async () => {
    const id = await createDraftTenant(IDENTITY, asAdmin())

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
  it('pasa a deleted con su auditoría, y una segunda vez no hace nada', async () => {
    const id = await createDraftTenant(IDENTITY, asAdmin())

    expect(await discardDraftTenant(id, asAdmin())).toBe(true)
    const t = await row(id)
    expect(t.status).toBe('deleted')
    expect(t.audits).toEqual(['sales.draft.created', 'sales.draft.discarded'])
    expect(await getDraftTenant(id, asAdmin())).toBeNull()

    expect(await discardDraftTenant(id, asAdmin())).toBe(false)
    expect((await row(id)).audits).toHaveLength(2)
  })

  it('no toca un complejo que no es borrador', async () => {
    const id = await createDraftTenant(IDENTITY, asAdmin())
    await adminSql()`UPDATE tenants SET status = 'active' WHERE id = ${id}`
    expect(await discardDraftTenant(id, asAdmin())).toBe(false)
    expect((await row(id)).status).toBe('active')
  })
})
