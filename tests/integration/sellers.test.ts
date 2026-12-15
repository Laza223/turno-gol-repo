import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { closeSql } from '@/shared/db/client'
import { clearFeatureFlagCache } from '@/shared/feature-flags'
import { adminSql } from '../helpers/admin-db'
import {
  cleanupAll,
  createTestPlayer,
  createTestStaffUser,
  createTestSystemAdmin,
  ensureRoles,
} from '../helpers/tenant'

// La base queda real; se mockea solo el borde externo (Supabase Auth) y Sentry.
const createUser = vi.fn()
const deleteUser = vi.fn()
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({ auth: { admin: { createUser, deleteUser } } }),
}))
vi.mock('@/lib/sentry', () => ({ captureException: vi.fn(), captureMessage: vi.fn() }))

import {
  createDraftTenant,
  discardDraftTenant,
  getDraftTenant,
  listDraftTenants,
} from '@/modules/sales/draft.service'
import { claimHandoff, issueHandoff, revokeHandoff } from '@/modules/sales/handoff.service'
import type { SalesActor } from '@/modules/sales/sales-actor'
import {
  createSeller,
  getSellerById,
  isSellerEmail,
  listSellers,
  setSellerStatus,
} from '@/modules/sellers/seller.service'

/**
 * Vendedores (docs/producto/vendedores-y-referidos.md). Lo que se afirma:
 * - un vendedor ve y toca SOLO sus borradores: el de otro es "no existe" para leer,
 *   descartar, entregar y cancelar el link;
 * - el super admin los ve todos, con quién los armó;
 * - el borrador del vendedor nace atribuido a él (`tenant_sellers`) y la entrega
 *   lo marca como entregado;
 * - el alta del vendedor crea su cuenta, su fila sintética de staff y rechaza mails
 *   que ya son de otra cuenta.
 *
 * Los servicios usan el pool worker (BYPASSRLS): la única barrera entre vendedores es
 * el `seller_id` en el WHERE, y eso es lo que miden estos casos. El control positivo
 * de cada uno es el mismo pedido hecho por el dueño del borrador.
 */

const IDENTITY = {
  name: 'Complejo del Vendedor',
  address: 'Calle 1 123',
  city: 'Rosario',
  province: 'Santa Fe',
}

let adminId: string
let sellerA: SalesActor & { kind: 'seller' }
let sellerB: SalesActor & { kind: 'seller' }
const asAdmin = (): SalesActor => ({ kind: 'system_admin', systemAdminId: adminId })

/** Un vendedor sembrado a mano: su fila sintética de staff y su fila de `sellers`. */
async function seedSeller(name: string): Promise<SalesActor & { kind: 'seller' }> {
  const sql = adminSql()
  const sellerId = randomUUID()
  const [staff] = await sql<{ id: string }[]>`
    INSERT INTO staff_users (email, first_name, last_name, email_verified_at)
    VALUES (${`seller-${sellerId}@sellers.turnogol.invalid`}, ${name}, 'Test', now())
    RETURNING id`
  await sql`
    INSERT INTO sellers (id, email, first_name, last_name, auth_user_id, staff_user_id)
    VALUES (${sellerId}, ${`${name.toLowerCase()}-${sellerId.slice(0, 8)}@vende.test`}, ${name}, 'Test',
            ${randomUUID()}, ${staff!.id})`
  return { kind: 'seller', sellerId, staffUserId: staff!.id }
}

/** Borrador con la carga terminada (dos canchas): se puede entregar. */
async function completeDraft(actor: SalesActor): Promise<string> {
  const id = await createDraftTenant(IDENTITY, actor)
  const sql = adminSql()
  await sql`UPDATE tenants SET settings = settings || ${sql.json({ onboarding_step: 5 })} WHERE id = ${id}`
  await sql`INSERT INTO courts (tenant_id, name, format, capacity, status) VALUES
              (${id}, 'Cancha 1', 5, 10, 'online'), (${id}, 'Cancha 2', 5, 10, 'online')`
  return id
}

async function setSellersFlag(value: boolean): Promise<void> {
  const sql = adminSql()
  await sql`DELETE FROM feature_flags WHERE key = 'sellers' AND tenant_id IS NULL`
  await sql`INSERT INTO feature_flags (key, value, tenant_id) VALUES ('sellers', ${value}, NULL)`
  clearFeatureFlagCache()
}

async function attribution(tenantId: string) {
  const [row] = await adminSql()<{ seller_id: string; handed_off: boolean }[]>`
    SELECT seller_id, handed_off_at IS NOT NULL AS handed_off
    FROM tenant_sellers WHERE tenant_id = ${tenantId}`
  return row ?? null
}

beforeAll(async () => {
  await ensureRoles(adminSql())
}, 30_000)

beforeEach(async () => {
  vi.clearAllMocks()
  await cleanupAll(adminSql())
  // El chequeo de mail de vendedor solo corre con el flag prendido. `cleanupAll`
  // vacía `feature_flags` (cascada desde `tenants`): se siembra cada vez.
  await setSellersFlag(true)
  adminId = (await createTestSystemAdmin(adminSql())).id
  sellerA = await seedSeller('Ana')
  sellerB = await seedSeller('Beto')
  let seq = 0
  createUser.mockImplementation(async () => {
    seq += 1
    return {
      data: { user: { id: `7c1f3c4e-0000-4000-8000-${String(seq).padStart(12, '0')}` } },
      error: null,
    }
  })
  deleteUser.mockResolvedValue({ data: {}, error: null })
})

afterAll(async () => {
  await cleanupAll(adminSql())
  clearFeatureFlagCache()
  await closeSql()
})

describe('borrador de un vendedor', () => {
  it('nace atribuido a él, sin entregar, con su identidad en la auditoría', async () => {
    const id = await createDraftTenant(IDENTITY, sellerA)
    expect(await attribution(id)).toEqual({ seller_id: sellerA.sellerId, handed_off: false })
    const [audit] = await adminSql()<{ actor_id: string; actor_type: string; metadata: unknown }[]>`
      SELECT actor_id, actor_type::text, metadata FROM audit_logs
      WHERE resource_id = ${id} AND action = 'sales.draft.created'`
    expect(audit).toEqual({
      actor_id: sellerA.staffUserId,
      actor_type: 'staff',
      metadata: { seller_id: sellerA.sellerId },
    })
  })

  it('el del super admin no queda atribuido a nadie', async () => {
    const id = await createDraftTenant(IDENTITY, asAdmin())
    expect(await attribution(id)).toBeNull()
  })
})

describe('aislamiento entre vendedores', () => {
  it('la lista de cada uno trae solo los suyos; el super admin ve todos con quién los armó', async () => {
    const a = await createDraftTenant({ ...IDENTITY, name: 'De Ana' }, sellerA)
    const b = await createDraftTenant({ ...IDENTITY, name: 'De Beto' }, sellerB)
    const own = await createDraftTenant({ ...IDENTITY, name: 'De TurnoGol' }, asAdmin())

    expect((await listDraftTenants(sellerA)).map((d) => d.id)).toEqual([a])
    expect((await listDraftTenants(sellerB)).map((d) => d.id)).toEqual([b])

    const all = await listDraftTenants(asAdmin())
    expect(new Set(all.map((d) => d.id))).toEqual(new Set([a, b, own]))
    expect(all.find((d) => d.id === a)?.sellerName).toBe('Ana Test')
    expect(all.find((d) => d.id === own)?.sellerName).toBeNull()
  })

  it('el borrador de otro no existe para leerlo', async () => {
    const b = await createDraftTenant(IDENTITY, sellerB)
    expect(await getDraftTenant(b, sellerA)).toBeNull()
    // Control positivo: su dueño y el super admin sí lo ven.
    expect((await getDraftTenant(b, sellerB))?.id).toBe(b)
    expect((await getDraftTenant(b, asAdmin()))?.id).toBe(b)
  })

  it('no puede descartar el borrador de otro', async () => {
    const b = await createDraftTenant(IDENTITY, sellerB)
    expect(await discardDraftTenant(b, sellerA)).toBe(false)
    const [t] = await adminSql()<
      { status: string }[]
    >`SELECT status::text FROM tenants WHERE id = ${b}`
    expect(t?.status).toBe('draft')
    expect(await discardDraftTenant(b, sellerB)).toBe(true)
  })

  it('no puede armar ni cancelar el link de entrega del borrador de otro', async () => {
    const b = await completeDraft(sellerB)
    expect(await issueHandoff(b, 'dueno@complejo.test', sellerA)).toEqual({
      ok: false,
      reason: 'not_draft',
    })
    const [{ n } = { n: -1 }] = await adminSql()<{ n: number }[]>`
      SELECT count(*)::int AS n FROM tenant_handoffs WHERE tenant_id = ${b}`
    expect(n).toBe(0)

    const issued = await issueHandoff(b, 'dueno@complejo.test', sellerB)
    expect(issued.ok).toBe(true)
    expect(await revokeHandoff(b, sellerA)).toBe(false)
    expect(await revokeHandoff(b, sellerB)).toBe(true)
  })
})

describe('entrega de un borrador de vendedor', () => {
  it('el link queda a su nombre y el reclamo lo marca como entregado', async () => {
    const id = await completeDraft(sellerA)
    const issued = await issueHandoff(id, 'dueno@complejo.test', sellerA)
    if (!issued.ok) throw new Error(issued.reason)
    const [link] = await adminSql()<{ seller_id: string | null; admin: string | null }[]>`
      SELECT seller_id, created_by_system_admin_id AS admin FROM tenant_handoffs WHERE tenant_id = ${id}`
    expect(link).toEqual({ seller_id: sellerA.sellerId, admin: null })

    const claimed = await claimHandoff(issued.token, {
      firstName: 'Marcelo',
      phone: '+54 341 555-1234',
      password: 'una-clave-larga',
    })
    expect(claimed.ok).toBe(true)
    expect(await attribution(id)).toEqual({ seller_id: sellerA.sellerId, handed_off: true })
    // Entregado, ya no es un borrador: sale de su lista.
    expect(await listDraftTenants(sellerA)).toEqual([])
  })

  it('el mail de un vendedor no puede quedar como dueño de un complejo', async () => {
    const id = await completeDraft(sellerA)
    const seller = await getSellerById(sellerB.sellerId)
    expect(await issueHandoff(id, seller!.email, sellerA)).toEqual({
      ok: false,
      reason: 'seller_account',
    })
  })
})

describe('alta y baja de vendedores', () => {
  it('crea la cuenta con los claims de vendedor, su fila sintética de staff y la de sellers', async () => {
    const result = await createSeller(
      { firstName: 'Carla', lastName: 'Gómez', email: 'carla@vende.test' },
      { systemAdminId: adminId },
    )
    if (!result.ok) throw new Error(result.reason)
    expect(result.tempPassword).toMatch(/^TG-/)

    const call = createUser.mock.calls[0]![0] as { app_metadata: Record<string, unknown> }
    expect(call.app_metadata).toMatchObject({
      is_seller: true,
      seller_id: result.sellerId,
      force_password_change: true,
    })
    // Nunca claims de complejo.
    expect(call.app_metadata).not.toHaveProperty('staff_user_id')
    expect(call.app_metadata).not.toHaveProperty('tenant_id')

    const seller = await getSellerById(result.sellerId)
    expect(seller).toMatchObject({ email: 'carla@vende.test', status: 'active' })
    const [staff] = await adminSql()<{ email: string; members: number }[]>`
      SELECT s.email, (SELECT count(*)::int FROM tenant_staff_members m WHERE m.staff_user_id = s.id) AS members
      FROM staff_users s WHERE s.id = ${seller!.staffUserId}`
    expect(staff).toEqual({
      email: `seller-${result.sellerId}@sellers.turnogol.invalid`,
      members: 0,
    })
    expect(await isSellerEmail('CARLA@vende.test')).toBe(true)
  })

  it('rechaza un mail que ya es de un jugador, de un complejo o de otro vendedor, sin crear nada', async () => {
    const player = await createTestPlayer(adminSql())
    const staff = await createTestStaffUser(adminSql())
    const seller = await getSellerById(sellerA.sellerId)
    const actor = { systemAdminId: adminId }
    const input = (email: string) => ({ firstName: 'X', lastName: 'Y', email })

    expect(await createSeller(input(player.email), actor)).toEqual({
      ok: false,
      reason: 'player_account',
    })
    expect(await createSeller(input(staff.email), actor)).toEqual({
      ok: false,
      reason: 'staff_account',
    })
    expect(await createSeller(input(seller!.email), actor)).toEqual({
      ok: false,
      reason: 'seller_account',
    })
    expect(createUser).not.toHaveBeenCalled()
  })

  it('si la base falla después de crear la cuenta de Auth, la borra', async () => {
    // Choca contra el UNIQUE de auth_user_id: la cuenta de Ana ya usa ese id.
    const taken = await adminSql()<{ auth_user_id: string }[]>`
      SELECT auth_user_id FROM sellers WHERE id = ${sellerA.sellerId}`
    createUser.mockResolvedValueOnce({
      data: { user: { id: taken[0]!.auth_user_id } },
      error: null,
    })
    await expect(
      createSeller(
        { firstName: 'Dani', lastName: 'Z', email: 'dani@vende.test' },
        { systemAdminId: adminId },
      ),
    ).rejects.toThrow()
    expect(deleteUser).toHaveBeenCalledWith(taken[0]!.auth_user_id)
    expect(await isSellerEmail('dani@vende.test')).toBe(false)
  })

  it('con el flag apagado no consulta vendedores: no hay ninguno que proteger', async () => {
    const seller = await getSellerById(sellerA.sellerId)
    await setSellersFlag(false)
    expect(await isSellerEmail(seller!.email)).toBe(false)
    await setSellersFlag(true)
    expect(await isSellerEmail(seller!.email)).toBe(true)
  })

  it('desactivar y volver a activar; repetir el mismo estado no hace nada', async () => {
    const actor = { systemAdminId: adminId }
    expect(await setSellerStatus(sellerA.sellerId, 'inactive', actor)).toBe(true)
    expect((await getSellerById(sellerA.sellerId))?.status).toBe('inactive')
    expect(await setSellerStatus(sellerA.sellerId, 'inactive', actor)).toBe(false)
    expect(await setSellerStatus(sellerA.sellerId, 'active', actor)).toBe(true)
  })

  it('la lista cuenta los borradores abiertos y los entregados de cada uno', async () => {
    await createDraftTenant(IDENTITY, sellerA)
    await createDraftTenant(IDENTITY, sellerA)
    const delivered = await completeDraft(sellerA)
    await adminSql()`UPDATE tenant_sellers SET handed_off_at = now() WHERE tenant_id = ${delivered}`
    await adminSql()`UPDATE tenants SET status = 'trialing' WHERE id = ${delivered}`

    const list = await listSellers()
    expect(list.find((s) => s.id === sellerA.sellerId)).toMatchObject({
      openDrafts: 2,
      handedOff: 1,
    })
    expect(list.find((s) => s.id === sellerB.sellerId)).toMatchObject({
      openDrafts: 0,
      handedOff: 0,
    })
  })
})
