import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { closeSql } from '@/shared/db/client'
import { TRIAL_DAYS } from '@/shared/constants'
import { CURRENT_TERMS_VERSION } from '@/shared/terms'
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

// El arranque real de la prueba, con la opción de hacerlo fallar adentro de la
// transacción del reclamo: el caso en que hay que deshacer la cuenta de Auth.
const scaffoldingFails = vi.hoisted(() => ({ on: false }))
vi.mock('@/modules/tenants/tenant.service', async (importOriginal) => {
  const real = await importOriginal<typeof TenantService>()
  return {
    ...real,
    insertTrialScaffolding: async (...args: Parameters<typeof real.insertTrialScaffolding>) => {
      if (scaffoldingFails.on) throw new Error('falla adentro de la transacción')
      return real.insertTrialScaffolding(...args)
    },
  }
})

import { createDraftTenant, discardDraftTenant } from '@/modules/sales/draft.service'
import {
  claimHandoff,
  getOpenHandoff,
  hashHandoffToken,
  issueHandoff,
  readHandoff,
  revokeHandoff,
} from '@/modules/sales/handoff.service'
import { purgeStaleHandoffs } from '@/modules/sales/handoff-purge'
import type * as TenantService from '@/modules/tenants/tenant.service'

/**
 * Entrega de un borrador (docs/planning/2026-11-30-vendedores-diseno.md §6). Lo que se
 * afirma: el link es de un solo uso y vence; abrirlo no lo consume; reclamarlo pasa el
 * borrador a prueba con el dueño como admin y el mail sin verificar; si algo falla, no
 * queda una cuenta colgada ni el borrador a medias.
 */

const DAY_MS = 24 * 60 * 60 * 1000
const OWNER = 'dueno@complejo.test'
const CLAIM = { firstName: 'Marcelo', phone: '+54 341 555-1234', password: 'una-clave-larga' }
let adminId: string
let authSeq = 0

function authUserId(): string {
  authSeq += 1
  return `7c1f3c4e-0000-4000-8000-${String(authSeq).padStart(12, '0')}`
}

beforeAll(async () => {
  await ensureRoles(adminSql())
}, 30_000)

beforeEach(async () => {
  vi.clearAllMocks()
  scaffoldingFails.on = false
  await cleanupAll(adminSql())
  adminId = (await createTestSystemAdmin(adminSql())).id
  createUser.mockImplementation(async () => ({
    data: { user: { id: authUserId() } },
    error: null,
  }))
  deleteUser.mockResolvedValue({ data: {}, error: null })
})

afterAll(async () => {
  await cleanupAll(adminSql())
  await closeSql()
})

/** Un borrador con la carga terminada y dos canchas: lo que se puede entregar. */
async function completeDraft(name = 'Complejo Entregable'): Promise<string> {
  const id = await createDraftTenant(
    { name, address: 'Calle 1 123', city: 'Rosario', province: 'Santa Fe' },
    { systemAdminId: adminId },
  )
  const sql = adminSql()
  await sql`UPDATE tenants SET settings = settings || ${sql.json({ onboarding_step: 5 })} WHERE id = ${id}`
  await sql`INSERT INTO courts (tenant_id, name, format, capacity, status) VALUES
              (${id}, 'Cancha 1', 5, 10, 'online'), (${id}, 'Cancha 2', 5, 10, 'online')`
  return id
}

async function issued(tenantId: string, email = OWNER): Promise<string> {
  const result = await issueHandoff(tenantId, email, { systemAdminId: adminId })
  if (!result.ok) throw new Error(`no se emitió: ${result.reason}`)
  return result.token
}

async function handoffRows(tenantId: string) {
  return adminSql()<
    { token_hash: string; consumed: boolean; revoked: boolean; owner_email: string }[]
  >`
    SELECT token_hash, consumed_at IS NOT NULL AS consumed, revoked_at IS NOT NULL AS revoked, owner_email
    FROM tenant_handoffs WHERE tenant_id = ${tenantId} ORDER BY created_at`
}

async function tenantRow(id: string) {
  const [t] = await adminSql()<
    {
      status: string
      slug: string
      email: string
      phone: string
      trial_ends_at: Date | null
      completed: boolean
      members: number
      billed: number | null
      audits: string[]
    }[]
  >`
    SELECT t.status::text AS status, t.slug, t.email, t.phone, t.trial_ends_at,
           (t.settings->>'onboarding_completed')::boolean AS completed,
           (SELECT count(*)::int FROM tenant_staff_members m WHERE m.tenant_id = t.id AND m.role = 'admin') AS members,
           (SELECT billed_courts FROM tenant_subscriptions s WHERE s.tenant_id = t.id) AS billed,
           ARRAY(SELECT a.action FROM audit_logs a WHERE a.resource_id = t.id ORDER BY a.created_at) AS audits
    FROM tenants t WHERE t.id = ${id}`
  return t!
}

describe('emitir el link', () => {
  it('guarda la huella del token (nunca el token), vence a las 48 h y deja rastro', async () => {
    const id = await completeDraft()
    const before = Date.now()
    const result = await issueHandoff(id, OWNER, { systemAdminId: adminId })
    expect(result.ok).toBe(true)
    if (!result.ok) return

    const [row] = await handoffRows(id)
    expect(row!.token_hash).toBe(hashHandoffToken(result.token))
    expect(row!.token_hash).not.toContain(result.token)
    expect(result.expiresAt.getTime() - before).toBeGreaterThan(47 * 60 * 60 * 1000)
    expect(result.expiresAt.getTime() - before).toBeLessThanOrEqual(48 * 60 * 60 * 1000 + 5_000)
    expect((await tenantRow(id)).audits).toContain('sales.handoff.issued')
    expect(await getOpenHandoff(id)).toMatchObject({ ownerEmail: OWNER })
  })

  it('no entrega un borrador sin terminar ni algo que ya no es borrador', async () => {
    const incomplete = await createDraftTenant(
      { name: 'A medias', address: 'x', city: 'y', province: 'z' },
      { systemAdminId: adminId },
    )
    expect(await issueHandoff(incomplete, OWNER, { systemAdminId: adminId })).toEqual({
      ok: false,
      reason: 'incomplete',
    })

    const live = await completeDraft()
    await adminSql()`UPDATE tenants SET status = 'trialing' WHERE id = ${live}`
    expect(await issueHandoff(live, OWNER, { systemAdminId: adminId })).toEqual({
      ok: false,
      reason: 'not_draft',
    })
  })

  it('rechaza un mail que ya es de un jugador o de un staff', async () => {
    const id = await completeDraft()
    const player = await createTestPlayer(adminSql())
    const staff = await createTestStaffUser(adminSql())
    expect(await issueHandoff(id, player.email, { systemAdminId: adminId })).toEqual({
      ok: false,
      reason: 'player_account',
    })
    expect(await issueHandoff(id, staff.email, { systemAdminId: adminId })).toEqual({
      ok: false,
      reason: 'staff_account',
    })
    expect(await handoffRows(id)).toHaveLength(0)
  })

  it('emitir otro cancela el anterior: el viejo deja de servir', async () => {
    const id = await completeDraft()
    const first = await issued(id)
    const second = await issued(id, 'otro@complejo.test')

    const rows = await handoffRows(id)
    expect(rows.map((r) => r.revoked)).toEqual([true, false])
    expect(await readHandoff(first)).toEqual({ state: 'gone' })
    expect(await readHandoff(second)).toMatchObject({
      state: 'open',
      ownerEmail: 'otro@complejo.test',
    })
  })

  it('cancelar y descartar el borrador dejan el link sin valor', async () => {
    const id = await completeDraft()
    const token = await issued(id)
    expect(await revokeHandoff(id, { systemAdminId: adminId })).toBe(true)
    expect(await revokeHandoff(id, { systemAdminId: adminId })).toBe(false)
    expect(await readHandoff(token)).toEqual({ state: 'gone' })

    const other = await completeDraft('Otro')
    const token2 = await issued(other)
    await discardDraftTenant(other, { systemAdminId: adminId })
    // Descartar borra el borrador y su link junto con él: no queda ni la fila.
    expect(await handoffRows(other)).toEqual([])
    expect(await claimHandoff(token2, CLAIM)).toEqual({ ok: false, reason: 'gone' })
    expect(createUser).not.toHaveBeenCalled()
  })
})

describe('abrir el link', () => {
  it('muestra el complejo sin consumir nada, aunque se abra muchas veces', async () => {
    const id = await completeDraft()
    const token = await issued(id)
    for (let i = 0; i < 3; i++) {
      expect(await readHandoff(token)).toEqual({
        state: 'open',
        tenantName: 'Complejo Entregable',
        city: 'Rosario',
        ownerEmail: OWNER,
      })
    }
    expect((await handoffRows(id))[0]!.consumed).toBe(false)
    expect(await readHandoff('token-que-no-existe')).toEqual({ state: 'gone' })
  })

  it('un link vencido no sirve ni para ver ni para reclamar', async () => {
    const id = await completeDraft()
    const token = await issued(id)
    await adminSql()`UPDATE tenant_handoffs SET expires_at = now() - interval '1 minute' WHERE tenant_id = ${id}`
    expect(await readHandoff(token)).toEqual({ state: 'gone' })
    expect(await claimHandoff(token, CLAIM)).toEqual({ ok: false, reason: 'gone' })
    expect(createUser).not.toHaveBeenCalled()
  })
})

describe('reclamar', () => {
  it('el borrador pasa a prueba de 30 días con el dueño como admin', async () => {
    const id = await completeDraft()
    const token = await issued(id)
    const before = Date.now()

    const result = await claimHandoff(token, CLAIM)
    expect(result).toMatchObject({ ok: true, tenantId: id, ownerEmail: OWNER })
    if (!result.ok) return

    const t = await tenantRow(id)
    expect(t).toMatchObject({
      status: 'trialing',
      email: OWNER,
      phone: CLAIM.phone,
      completed: true,
      members: 1,
      billed: 2,
    })
    expect(t.slug).toBe('complejo-entregable')
    const trialMs = t.trial_ends_at!.getTime() - before
    expect(trialMs).toBeGreaterThan((TRIAL_DAYS - 1) * DAY_MS)
    expect(trialMs).toBeLessThanOrEqual(TRIAL_DAYS * DAY_MS + 5_000)
    expect(t.audits).toContain('sales.handoff.claimed')

    // Mail SIN verificar (frena pagar e invitar hasta confirmarlo) y términos aceptados.
    const [staff] = await adminSql()<
      { id: string; verified: boolean; terms_at: Date | null; terms_version: string | null }[]
    >`SELECT id, email_verified_at IS NOT NULL AS verified, terms_accepted_at AS terms_at, terms_version
      FROM staff_users WHERE email = ${OWNER}`
    expect(staff).toMatchObject({ id: result.staffUserId, verified: false })
    expect(staff!.terms_at).not.toBeNull()
    expect(staff!.terms_version).toBe(CURRENT_TERMS_VERSION)

    // La cuenta de Auth nace con los claims del complejo.
    expect(createUser).toHaveBeenCalledWith(
      expect.objectContaining({
        email: OWNER,
        password: CLAIM.password,
        app_metadata: { staff_user_id: result.staffUserId, tenant_id: id, role: 'admin' },
      }),
    )

    const [welcome] = await adminSql()<{ n: number }[]>`
      SELECT count(*)::int AS n FROM notifications
      WHERE tenant_id = ${id} AND template_name = 'trial_welcome'`
    expect(welcome!.n).toBe(1)
    expect((await handoffRows(id))[0]!.consumed).toBe(true)
  })

  it('es de un solo uso: el segundo intento ve que ya tiene dueño', async () => {
    const id = await completeDraft()
    const token = await issued(id)
    expect((await claimHandoff(token, CLAIM)).ok).toBe(true)
    expect(await claimHandoff(token, CLAIM)).toEqual({ ok: false, reason: 'claimed' })
    expect(await readHandoff(token)).toEqual({ state: 'claimed' })
    expect(createUser).toHaveBeenCalledTimes(1)
  })

  it('dos envíos a la vez: gana uno y el otro no deja una cuenta colgada', async () => {
    const id = await completeDraft()
    const token = await issued(id)
    // Los dos pasan la lectura antes de que cualquiera consuma el link.
    const results = await Promise.all([claimHandoff(token, CLAIM), claimHandoff(token, CLAIM)])

    const ok = results.filter((r) => r.ok)
    expect(ok).toHaveLength(1)
    const failed = results.find((r) => !r.ok)
    if (failed)
      expect(['claimed', 'staff_account']).toContain((failed as { reason: string }).reason)
    expect((await tenantRow(id)).members).toBe(1)
    // Toda cuenta de Auth creada de más se borró.
    expect(createUser.mock.calls.length - deleteUser.mock.calls.length).toBe(1)
  })

  it('si falla adentro de la transacción, se borra la cuenta y el borrador queda intacto', async () => {
    const id = await completeDraft()
    const token = await issued(id)
    scaffoldingFails.on = true

    await expect(claimHandoff(token, CLAIM)).rejects.toThrow('falla adentro de la transacción')
    expect(deleteUser).toHaveBeenCalledTimes(1)
    const t = await tenantRow(id)
    expect(t).toMatchObject({ status: 'draft', members: 0, billed: null })
    expect(t.slug).toBe(`borrador-${id}`)
    const [staff] = await adminSql()<{ n: number }[]>`
      SELECT count(*)::int AS n FROM staff_users WHERE email = ${OWNER}`
    expect(staff!.n).toBe(0)
    // El link sigue sirviendo: el dueño puede reintentar.
    expect(await readHandoff(token)).toMatchObject({ state: 'open' })

    scaffoldingFails.on = false
    expect((await claimHandoff(token, CLAIM)).ok).toBe(true)
  })

  it('un mail que ya tiene cuenta de Auth no se pisa y no cambia nada', async () => {
    const id = await completeDraft()
    const token = await issued(id)
    createUser.mockResolvedValueOnce({ data: { user: null }, error: { code: 'email_exists' } })

    expect(await claimHandoff(token, CLAIM)).toEqual({ ok: false, reason: 'email_taken' })
    expect(deleteUser).not.toHaveBeenCalled()
    expect((await tenantRow(id)).status).toBe('draft')
    expect((await handoffRows(id))[0]!.consumed).toBe(false)
  })

  it('un mail que se volvió de jugador entre la emisión y el reclamo frena antes de crear nada', async () => {
    const id = await completeDraft()
    const token = await issued(id)
    await createTestPlayer(adminSql(), { email: OWNER })
    expect(await claimHandoff(token, CLAIM)).toEqual({ ok: false, reason: 'player_account' })
    expect(createUser).not.toHaveBeenCalled()
  })
})

describe('el borrador cambia después de armar el link', () => {
  it('si la carga queda sin terminar, el link queda en pausa y vuelve a andar al terminarla', async () => {
    const id = await completeDraft()
    const token = await issued(id)
    const sql = adminSql()
    // "Cambiar canchas" baja el paso guardado a 2.
    await sql`UPDATE tenants SET settings = settings || ${sql.json({ onboarding_step: 2 })} WHERE id = ${id}`

    expect(await readHandoff(token)).toEqual({ state: 'paused' })
    expect(await claimHandoff(token, CLAIM)).toEqual({ ok: false, reason: 'paused' })
    expect(createUser).not.toHaveBeenCalled()
    expect(await getOpenHandoff(id)).toMatchObject({ ownerEmail: OWNER })

    await sql`UPDATE tenants SET settings = settings || ${sql.json({ onboarding_step: 5 })} WHERE id = ${id}`
    expect((await claimHandoff(token, CLAIM)).ok).toBe(true)
  })

  it('un doble envío que choca en Auth ve "ya tiene dueño", no "mail ocupado"', async () => {
    const id = await completeDraft()
    const token = await issued(id)
    createUser.mockImplementationOnce(async () => {
      // Mientras tanto, el otro envío creó la cuenta y se quedó con el complejo.
      await adminSql()`UPDATE tenant_handoffs SET consumed_at = now() WHERE tenant_id = ${id}`
      return { data: { user: null }, error: { code: 'email_exists' } }
    })
    expect(await claimHandoff(token, CLAIM)).toEqual({ ok: false, reason: 'claimed' })
  })
})

describe('limpieza', () => {
  it('borra los links sin usar viejos y deja los usados y los recientes', async () => {
    const stale = await completeDraft('Viejo')
    await issued(stale)
    await adminSql()`UPDATE tenant_handoffs SET expires_at = now() - interval '8 days' WHERE tenant_id = ${stale}`

    const revokedOld = await completeDraft('Cancelado')
    await issued(revokedOld)
    await adminSql()`UPDATE tenant_handoffs SET revoked_at = now() - interval '8 days' WHERE tenant_id = ${revokedOld}`

    const recent = await completeDraft('Reciente')
    await issued(recent)

    const used = await completeDraft('Usado')
    expect((await claimHandoff(await issued(used), CLAIM)).ok).toBe(true)
    await adminSql()`UPDATE tenant_handoffs SET expires_at = now() - interval '30 days' WHERE tenant_id = ${used}`

    expect(await purgeStaleHandoffs()).toBe(2)
    expect(await handoffRows(stale)).toHaveLength(0)
    expect(await handoffRows(revokedOld)).toHaveLength(0)
    expect(await handoffRows(recent)).toHaveLength(1)
    expect(await handoffRows(used)).toHaveLength(1)
  })
})
