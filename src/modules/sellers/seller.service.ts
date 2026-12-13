import { randomUUID } from 'node:crypto'
import { and, asc, count, eq, isNotNull, isNull } from 'drizzle-orm'
import { createAdminClient } from '@/lib/supabase/admin'
import { captureException } from '@/lib/sentry'
import { getWorkerDb, withDisposableWorkerDb } from '@/shared/db/client'
import {
  auditLogs,
  players,
  sellers,
  staffUsers,
  systemAdmins,
  tenantSellers,
  tenants,
} from '@/shared/db/schema'
import { generateTempPassword } from '@/modules/auth/password'
import { isSellersEnabled } from './seller.flags'
import type { CreateSellerInput } from './seller.schema'

/**
 * Vendedores de TurnoGol (docs/decisions/2026-11-30-vendedores.md, decisión 1).
 *
 * `sellers` y `tenant_sellers` son del sistema: el rol web no tiene ningún permiso
 * sobre ellas (migr. 132). Todo va por el pool worker, y lo que es de UN vendedor
 * lleva su `seller_id` explícito en el WHERE: es la única barrera.
 */

const WORKER_TIMEOUT_MS = 10_000

export type SellerStatus = 'active' | 'inactive'

export type SellerRow = {
  id: string
  email: string
  firstName: string
  lastName: string
  status: SellerStatus
  authUserId: string
  staffUserId: string
}

/** La fila del vendedor, releída en cada request por el guard. */
export async function getSellerById(id: string): Promise<SellerRow | null> {
  const [row] = await getWorkerDb()
    .select({
      id: sellers.id,
      email: sellers.email,
      firstName: sellers.firstName,
      lastName: sellers.lastName,
      status: sellers.status,
      authUserId: sellers.authUserId,
      staffUserId: sellers.staffUserId,
    })
    .from(sellers)
    .where(eq(sellers.id, id))
    .limit(1)
  return row ?? null
}

/**
 * ¿El mail es de un vendedor? `sellers.email` se guarda en minúsculas.
 *
 * Con el flag apagado no hay vendedores (el alta lo exige) y no se consulta la
 * tabla: así la invitación de Equipo y la entrega no dependen de que la migración
 * 132 haya corrido antes que la web nueva. La cuenta de Auth de un vendedor
 * igual queda protegida por sus claims (`isSellerAccount`).
 */
export async function isSellerEmail(email: string): Promise<boolean> {
  if (!(await isSellersEnabled())) return false
  const [row] = await getWorkerDb()
    .select({ id: sellers.id })
    .from(sellers)
    .where(eq(sellers.email, email.trim().toLowerCase()))
    .limit(1)
  return Boolean(row)
}

export type SellerListItem = {
  id: string
  email: string
  firstName: string
  lastName: string
  status: SellerStatus
  createdAt: Date
  openDrafts: number
  handedOff: number
}

/** Para el super admin: todos los vendedores con sus borradores abiertos y sus entregas. */
export async function listSellers(): Promise<SellerListItem[]> {
  return withDisposableWorkerDb(WORKER_TIMEOUT_MS, async (db) => {
    const rows = await db
      .select({
        id: sellers.id,
        email: sellers.email,
        firstName: sellers.firstName,
        lastName: sellers.lastName,
        status: sellers.status,
        createdAt: sellers.createdAt,
      })
      .from(sellers)
      .orderBy(asc(sellers.firstName), asc(sellers.lastName))
    if (rows.length === 0) return []

    const [open, delivered] = await Promise.all([
      db
        .select({ sellerId: tenantSellers.sellerId, n: count() })
        .from(tenantSellers)
        .innerJoin(tenants, eq(tenants.id, tenantSellers.tenantId))
        .where(and(eq(tenants.status, 'draft'), isNull(tenantSellers.handedOffAt)))
        .groupBy(tenantSellers.sellerId),
      db
        .select({ sellerId: tenantSellers.sellerId, n: count() })
        .from(tenantSellers)
        .where(isNotNull(tenantSellers.handedOffAt))
        .groupBy(tenantSellers.sellerId),
    ])
    const openBy = new Map(open.map((r) => [r.sellerId, r.n]))
    const deliveredBy = new Map(delivered.map((r) => [r.sellerId, r.n]))
    return rows.map((r) => ({
      ...r,
      openDrafts: openBy.get(r.id) ?? 0,
      handedOff: deliveredBy.get(r.id) ?? 0,
    }))
  })
}

export type CreateSellerRejection =
  'player_account' | 'staff_account' | 'seller_account' | 'admin_account' | 'email_taken'

export type CreateSellerResult =
  | { ok: true; sellerId: string; tempPassword: string }
  | { ok: false; reason: CreateSellerRejection }

/**
 * Mail sintético de la fila de `staff_users` del vendedor. Ningún camino que busca
 * staff por mail (invitaciones, `getOrCreateStaffUser`) puede encontrarla con el
 * mail real; `.invalid` es un dominio reservado que nunca recibe correo.
 */
function syntheticStaffEmail(sellerId: string): string {
  return `seller-${sellerId}@sellers.turnogol.invalid`
}

async function emailCollision(email: string): Promise<CreateSellerRejection | null> {
  const db = getWorkerDb()
  const [player] = await db
    .select({ id: players.id })
    .from(players)
    .where(eq(players.email, email))
    .limit(1)
  if (player) return 'player_account'
  const [staff] = await db
    .select({ id: staffUsers.id })
    .from(staffUsers)
    .where(eq(staffUsers.email, email))
    .limit(1)
  if (staff) return 'staff_account'
  const [seller] = await db
    .select({ id: sellers.id })
    .from(sellers)
    .where(eq(sellers.email, email))
    .limit(1)
  if (seller) return 'seller_account'
  const [admin] = await db
    .select({ id: systemAdmins.id })
    .from(systemAdmins)
    .where(eq(systemAdmins.email, email))
    .limit(1)
  if (admin) return 'admin_account'
  return null
}

/**
 * Alta de un vendedor desde el super admin. Misma saga que `createAssistedTenant`:
 * todo lo que puede rechazar se chequea antes; la cuenta de Auth va primero (es el
 * único efecto externo y `deleteUser` lo deshace); si la base falla, se compensa.
 *
 * Entra con una contraseña temporal y `force_password_change`: la cambia en su
 * primer ingreso. La contraseña vuelve UNA vez al llamador; no se loguea ni se audita.
 */
export async function createSeller(
  input: CreateSellerInput,
  actor: { systemAdminId: string },
): Promise<CreateSellerResult> {
  const collision = await emailCollision(input.email)
  if (collision) return { ok: false, reason: collision }

  const sellerId = randomUUID()
  const staffUserId = randomUUID()
  const tempPassword = generateTempPassword()
  const adminClient = createAdminClient()

  const { data, error } = await adminClient.auth.admin.createUser({
    email: input.email,
    password: tempPassword,
    email_confirm: true,
    user_metadata: { first_name: input.firstName, last_name: input.lastName },
    app_metadata: {
      is_seller: true,
      seller_id: sellerId,
      force_password_change: true,
      // Solo cambia el copy de /reset-password a "Creá tu contraseña".
      staff_invited: true,
    },
  })
  if (error?.code === 'email_exists' || error?.code === 'user_already_exists') {
    return { ok: false, reason: 'email_taken' }
  }
  if (error || !data.user) {
    throw new Error(`createSeller: createUser falló (${error?.code ?? 'sin usuario'})`)
  }
  const authUserId = data.user.id

  try {
    await withDisposableWorkerDb(WORKER_TIMEOUT_MS, (db) =>
      db.transaction(async (tx) => {
        await tx.insert(staffUsers).values({
          id: staffUserId,
          email: syntheticStaffEmail(sellerId),
          firstName: input.firstName,
          lastName: input.lastName,
          // No es un mail real: no hay nada que verificar.
          emailVerifiedAt: new Date(),
        })
        await tx.insert(sellers).values({
          id: sellerId,
          email: input.email,
          firstName: input.firstName,
          lastName: input.lastName,
          authUserId,
          staffUserId,
          createdBySystemAdminId: actor.systemAdminId,
        })
        // Sin complejo: el rastro va sin tenant_id. Sin el mail en metadata.
        await tx.insert(auditLogs).values({
          tenantId: null,
          actorId: actor.systemAdminId,
          actorType: 'system',
          action: 'seller.created',
          resourceType: 'seller',
          resourceId: sellerId,
        })
      }),
    )
  } catch (err) {
    try {
      const { error: delError } = await adminClient.auth.admin.deleteUser(authUserId)
      if (delError) throw new Error(`createSeller: deleteUser falló (${delError.code ?? '?'})`)
    } catch (undoErr) {
      captureException(undoErr, { tags: { flow: 'seller_create_undo' }, extra: { authUserId } })
    }
    throw err
  }

  return { ok: true, sellerId, tempPassword }
}

/**
 * Activa o desactiva al vendedor. El guard relee la fila en cada request, así que
 * desactivar corta el panel en la request siguiente sin esperar al JWT.
 * `false` si el vendedor no existe o ya estaba en ese estado.
 */
export async function setSellerStatus(
  sellerId: string,
  status: SellerStatus,
  actor: { systemAdminId: string },
): Promise<boolean> {
  return withDisposableWorkerDb(WORKER_TIMEOUT_MS, (db) =>
    db.transaction(async (tx) => {
      const updated = await tx
        .update(sellers)
        .set({ status, updatedAt: new Date() })
        .where(
          and(
            eq(sellers.id, sellerId),
            eq(sellers.status, status === 'active' ? 'inactive' : 'active'),
          ),
        )
        .returning({ id: sellers.id })
      if (updated.length === 0) return false
      await tx.insert(auditLogs).values({
        tenantId: null,
        actorId: actor.systemAdminId,
        actorType: 'system',
        action: status === 'active' ? 'seller.activated' : 'seller.deactivated',
        resourceType: 'seller',
        resourceId: sellerId,
      })
      return true
    }),
  )
}
