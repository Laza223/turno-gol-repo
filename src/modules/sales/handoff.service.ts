import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { and, count, eq, gt, isNull } from 'drizzle-orm'
import { createAdminClient } from '@/lib/supabase/admin'
import { captureException } from '@/lib/sentry'
import { getWorkerDb, withDisposableWorkerDb } from '@/shared/db/client'
import {
  courts,
  players,
  sellers,
  staffUsers,
  tenantHandoffs,
  tenantSellers,
  tenants,
} from '@/shared/db/schema'
import { insertAuditLog } from '@/shared/db/audit'
import { TRIAL_DAYS } from '@/shared/constants'
import { CURRENT_TERMS_VERSION } from '@/shared/terms'
import { isWizardComplete } from '@/modules/onboarding/onboarding.service'
import {
  generateUniqueSlug,
  insertTrialScaffolding,
  resolveActivePlanId,
} from '@/modules/tenants/tenant.service'
import type { TenantSettings } from '@/modules/tenants/tenant.types'
import { actorOwnsTenant, auditActor, type SalesActor } from './sales-actor'

/**
 * Entrega de un borrador al dueño (docs/planning/2026-11-30-vendedores-diseno.md §6).
 *
 * El super admin o el vendedor que armó el borrador emite un link de un solo uso con el mail del dueño. El dueño lo
 * abre en su celular, carga nombre, celular y contraseña, acepta los términos, y
 * en ese momento el borrador pasa a ser su complejo con los 30 días de prueba.
 *
 * En la base va el sha256 del token, nunca el token: el crudo existe solo en el
 * link. `tenant_handoffs` es del sistema (sin permisos para el rol web), así que
 * todo va por el rol worker. Sacar un complejo de `draft` también: el trigger
 * `tenants_draft_guard` se lo prohíbe al rol web.
 */

/** El link vale 48 horas. */
const HANDOFF_TTL_MS = 48 * 60 * 60 * 1000
const WORKER_TIMEOUT_MS = 10_000
const DAY_MS = 24 * 60 * 60 * 1000

export function hashHandoffToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

type EmailCollision = 'player_account' | 'staff_account' | 'seller_account'

export type IssueHandoffRejection = 'not_draft' | 'incomplete' | EmailCollision

export type IssueHandoffResult =
  { ok: true; token: string; expiresAt: Date } | { ok: false; reason: IssueHandoffRejection }

/** `players.email` y `staff_users.email` se guardan en minúsculas: el mail ya llega bajado. */
async function emailCollision(email: string): Promise<EmailCollision | null> {
  const db = getWorkerDb()
  const [player] = await db
    .select({ id: players.id })
    .from(players)
    .where(eq(players.email, email))
    .limit(1)
  // Una cuenta de complejo no puede ser también jugador con el mismo mail (F5).
  if (player) return 'player_account'
  const [staff] = await db
    .select({ id: staffUsers.id })
    .from(staffUsers)
    .where(eq(staffUsers.email, email))
    .limit(1)
  // Un dueño con cuenta que suma un segundo complejo queda fuera de esta versión.
  if (staff) return 'staff_account'
  // La cuenta de un vendedor no puede quedar como dueña de un complejo.
  const [seller] = await db
    .select({ id: sellers.id })
    .from(sellers)
    .where(eq(sellers.email, email))
    .limit(1)
  if (seller) return 'seller_account'
  return null
}

/**
 * Emite el link. Uno solo abierto por complejo: emitir otro cancela el anterior
 * (el índice único parcial lo garantiza también en la base). No crea ninguna
 * cuenta ni manda nada: el link se muestra una vez y se manda por WhatsApp.
 */
export async function issueHandoff(
  tenantId: string,
  ownerEmail: string,
  actor: SalesActor,
): Promise<IssueHandoffResult> {
  const collision = await emailCollision(ownerEmail)
  if (collision) return { ok: false, reason: collision }

  const token = randomBytes(32).toString('base64url')
  const expiresAt = new Date(Date.now() + HANDOFF_TTL_MS)

  return withDisposableWorkerDb(WORKER_TIMEOUT_MS, (db) =>
    db.transaction(async (tx): Promise<IssueHandoffResult> => {
      // FOR UPDATE: dos emisiones simultáneas se ordenan acá en vez de chocar
      // contra el índice único.
      const [draft] = await tx
        .select({ status: tenants.status, settings: tenants.settings })
        .from(tenants)
        .where(eq(tenants.id, tenantId))
        .for('update')
      // El borrador de otro vendedor es "no existe", igual que uno ya entregado.
      if (draft?.status !== 'draft' || !(await actorOwnsTenant(tx, tenantId, actor))) {
        return { ok: false, reason: 'not_draft' }
      }
      if (!isWizardComplete(draft.settings as unknown as TenantSettings)) {
        return { ok: false, reason: 'incomplete' }
      }

      await tx
        .update(tenantHandoffs)
        .set({ revokedAt: new Date() })
        .where(
          and(
            eq(tenantHandoffs.tenantId, tenantId),
            isNull(tenantHandoffs.consumedAt),
            isNull(tenantHandoffs.revokedAt),
          ),
        )
      await tx.insert(tenantHandoffs).values({
        tenantId,
        createdBySystemAdminId: actor.kind === 'system_admin' ? actor.systemAdminId : null,
        sellerId: actor.kind === 'seller' ? actor.sellerId : null,
        tokenHash: hashHandoffToken(token),
        ownerEmail,
        expiresAt,
      })
      // Sin el mail en el rastro: queda en `tenant_handoffs`, que se limpia.
      await insertAuditLog(tx, {
        tenantId,
        ...auditActor(actor),
        action: 'sales.handoff.issued',
        resourceType: 'tenant',
        resourceId: tenantId,
      })
      return { ok: true, token, expiresAt }
    }),
  )
}

export type OpenHandoff = { ownerEmail: string; expiresAt: Date }

/** El link abierto y vigente del borrador, para la ficha. El token no se puede volver a mostrar. */
export async function getOpenHandoff(tenantId: string): Promise<OpenHandoff | null> {
  return withDisposableWorkerDb(WORKER_TIMEOUT_MS, async (db) => {
    const [row] = await db
      .select({ ownerEmail: tenantHandoffs.ownerEmail, expiresAt: tenantHandoffs.expiresAt })
      .from(tenantHandoffs)
      .where(
        and(
          eq(tenantHandoffs.tenantId, tenantId),
          isNull(tenantHandoffs.consumedAt),
          isNull(tenantHandoffs.revokedAt),
          gt(tenantHandoffs.expiresAt, new Date()),
        ),
      )
      .limit(1)
    return row ?? null
  })
}

/** Cancela el link abierto. `false` si no había ninguno. */
export async function revokeHandoff(tenantId: string, actor: SalesActor): Promise<boolean> {
  return withDisposableWorkerDb(WORKER_TIMEOUT_MS, (db) =>
    db.transaction(async (tx) => {
      if (!(await actorOwnsTenant(tx, tenantId, actor))) return false
      const revoked = await tx
        .update(tenantHandoffs)
        .set({ revokedAt: new Date() })
        .where(
          and(
            eq(tenantHandoffs.tenantId, tenantId),
            isNull(tenantHandoffs.consumedAt),
            isNull(tenantHandoffs.revokedAt),
          ),
        )
        .returning({ id: tenantHandoffs.id })
      if (revoked.length === 0) return false
      await insertAuditLog(tx, {
        tenantId,
        ...auditActor(actor),
        action: 'sales.handoff.revoked',
        resourceType: 'tenant',
        resourceId: tenantId,
      })
      return true
    }),
  )
}

export type HandoffView =
  | { state: 'open'; tenantName: string; city: string; ownerEmail: string }
  | { state: 'claimed' }
  /** Después de armar el link se volvió a tocar la carga y quedó sin terminar. */
  | { state: 'paused' }
  | { state: 'gone' }

/**
 * Lo que ve el dueño al abrir el link. NO consume nada: el previsualizador de
 * WhatsApp abre el link antes que el dueño y lo quemaría.
 */
export async function readHandoff(token: string): Promise<HandoffView> {
  const [row] = await getWorkerDb()
    .select({
      consumedAt: tenantHandoffs.consumedAt,
      revokedAt: tenantHandoffs.revokedAt,
      expiresAt: tenantHandoffs.expiresAt,
      ownerEmail: tenantHandoffs.ownerEmail,
      tenantName: tenants.name,
      city: tenants.city,
      status: tenants.status,
      settings: tenants.settings,
    })
    .from(tenantHandoffs)
    .innerJoin(tenants, eq(tenants.id, tenantHandoffs.tenantId))
    .where(eq(tenantHandoffs.tokenHash, hashHandoffToken(token)))
    .limit(1)
  if (!row) return { state: 'gone' }
  if (row.consumedAt) return { state: 'claimed' }
  if (row.revokedAt || row.expiresAt <= new Date() || row.status !== 'draft') {
    return { state: 'gone' }
  }
  if (!isWizardComplete(row.settings as unknown as TenantSettings)) return { state: 'paused' }
  return { state: 'open', tenantName: row.tenantName, city: row.city, ownerEmail: row.ownerEmail }
}

export type ClaimInput = {
  firstName: string
  phone: string
  password: string
}

export type ClaimRejection =
  'gone' | 'paused' | 'claimed' | EmailCollision | 'email_taken' | 'weak_password'

export type ClaimResult =
  | { ok: true; tenantId: string; staffUserId: string; ownerEmail: string }
  | { ok: false; reason: ClaimRejection }

class HandoffLostError extends Error {
  constructor() {
    super('claimHandoff: el link dejó de valer entre la lectura y el reclamo')
  }
}

/**
 * El dueño reclama el complejo. Misma saga que `createAssistedTenant`:
 * 1. Todo lo que puede rechazar se chequea antes de crear nada.
 * 2. La cuenta de Auth va primero: es el único efecto externo y `deleteUser` lo deshace.
 * 3. Una transacción en el rol worker consume el link (un solo UPDATE: dos envíos
 *    simultáneos no ganan los dos), crea el staff, pasa el borrador a `trialing` y
 *    arranca la prueba con `insertTrialScaffolding`.
 * 4. Si la transacción falla, se borra la cuenta de Auth, salvo que el link haya
 *    quedado consumido: entonces el commit salió y solo se perdió la respuesta.
 *
 * El mail queda SIN verificar (`email_verified_at` NULL): hasta que el dueño lo
 * confirme, `requireVerifiedOwnerEmail` no lo deja pagar ni invitar gente. Si alguien
 * intercepta el link, no puede hacer ninguna de las dos cosas sin la casilla.
 */
export async function claimHandoff(token: string, input: ClaimInput): Promise<ClaimResult> {
  const tokenHash = hashHandoffToken(token)
  const workerDb = getWorkerDb()

  const [handoff] = await workerDb
    .select({
      tenantId: tenantHandoffs.tenantId,
      ownerEmail: tenantHandoffs.ownerEmail,
      consumedAt: tenantHandoffs.consumedAt,
      revokedAt: tenantHandoffs.revokedAt,
      expiresAt: tenantHandoffs.expiresAt,
      tenantName: tenants.name,
      status: tenants.status,
      settings: tenants.settings,
    })
    .from(tenantHandoffs)
    .innerJoin(tenants, eq(tenants.id, tenantHandoffs.tenantId))
    .where(eq(tenantHandoffs.tokenHash, tokenHash))
    .limit(1)
  if (!handoff) return { ok: false, reason: 'gone' }
  if (handoff.consumedAt) return { ok: false, reason: 'claimed' }
  if (handoff.revokedAt || handoff.expiresAt <= new Date() || handoff.status !== 'draft') {
    return { ok: false, reason: 'gone' }
  }
  if (!isWizardComplete(handoff.settings as unknown as TenantSettings)) {
    return { ok: false, reason: 'paused' }
  }

  const { tenantId, ownerEmail, tenantName } = handoff
  const collision = await emailCollision(ownerEmail)
  if (collision) return { ok: false, reason: collision }

  // El slug real sale del nombre definitivo. Se calcula antes: lee con el rol web.
  const [slug, planId] = await Promise.all([
    generateUniqueSlug(tenantName),
    resolveActivePlanId(workerDb),
  ])
  const staffUserId = randomUUID()
  const adminClient = createAdminClient()

  // Los claims del complejo nacen acá: el login posterior los encuentra puestos.
  const { data, error } = await adminClient.auth.admin.createUser({
    email: ownerEmail,
    password: input.password,
    email_confirm: true,
    user_metadata: { first_name: input.firstName, phone: input.phone },
    app_metadata: { staff_user_id: staffUserId, tenant_id: tenantId, role: 'admin' },
  })
  if (error?.code === 'email_exists' || error?.code === 'user_already_exists') {
    // Un doble envío: el otro ya creó la cuenta y se quedó con el complejo.
    if ((await readHandoff(token)).state === 'claimed') return { ok: false, reason: 'claimed' }
    // Cuenta de Auth sin fila de staff ni de jugador (un /register sin confirmar,
    // un super admin): no se le pisa.
    return { ok: false, reason: 'email_taken' }
  }
  if (error?.code === 'weak_password') return { ok: false, reason: 'weak_password' }
  if (error || !data.user) {
    // Solo el código: el mensaje de GoTrue no tiene por qué ver la contraseña.
    throw new Error(`claimHandoff: createUser falló (${error?.code ?? 'sin usuario'})`)
  }
  const authUserId = data.user.id

  try {
    await workerDb.transaction(async (tx) => {
      // El complejo primero y después el link: mismo orden de bloqueo que emitir,
      // cancelar y descartar (si no, dos de esos a la vez se trababan entre sí).
      const [draft] = await tx
        .select({ settings: tenants.settings })
        .from(tenants)
        .where(and(eq(tenants.id, tenantId), eq(tenants.status, 'draft')))
        .for('update')
      // Si después de armar el link se volvió a tocar la carga (canchas u horario),
      // el link queda en pausa hasta que se termine: no se entrega un complejo a medias.
      if (!draft || !isWizardComplete(draft.settings as unknown as TenantSettings)) {
        throw new HandoffLostError()
      }

      const consumed = await tx
        .update(tenantHandoffs)
        .set({ consumedAt: new Date() })
        .where(
          and(
            eq(tenantHandoffs.tokenHash, tokenHash),
            isNull(tenantHandoffs.consumedAt),
            isNull(tenantHandoffs.revokedAt),
            gt(tenantHandoffs.expiresAt, new Date()),
          ),
        )
        .returning({ id: tenantHandoffs.id })
      if (consumed.length === 0) throw new HandoffLostError()

      const now = new Date()
      await tx.insert(staffUsers).values({
        id: staffUserId,
        email: ownerEmail,
        firstName: input.firstName,
        // NOT NULL y el reclamo no lo pide, igual que el alta por toques.
        lastName: '',
        phone: input.phone,
        emailVerifiedAt: null,
        termsAcceptedAt: now,
        termsVersion: CURRENT_TERMS_VERSION,
      })

      const trialEndsAt = new Date(now.getTime() + TRIAL_DAYS * DAY_MS)
      const settings = {
        ...(draft.settings as unknown as TenantSettings),
        onboarding_completed: true,
        onboarding_completed_at: now.toISOString(),
      }
      await tx
        .update(tenants)
        .set({
          status: 'trialing',
          trialEndsAt,
          slug,
          email: ownerEmail,
          phone: input.phone,
          settings: settings as unknown as Record<string, unknown>,
          updatedAt: now,
        })
        .where(and(eq(tenants.id, tenantId), eq(tenants.status, 'draft')))

      // Si lo armó un vendedor, queda registrado que se entregó (la atribución ya
      // existe desde el alta del borrador y no cambia).
      await tx
        .update(tenantSellers)
        .set({ handedOffAt: now })
        .where(eq(tenantSellers.tenantId, tenantId))

      const [online] = await tx
        .select({ n: count() })
        .from(courts)
        .where(and(eq(courts.tenantId, tenantId), eq(courts.status, 'online')))

      await insertTrialScaffolding(tx, {
        tenantId,
        tenantName,
        staffUserId,
        planId,
        trialEndsAt,
        // Factura por las canchas que ya cargó (el piso es 1).
        billedCourts: Math.max(1, online?.n ?? 0),
        audit: { actorId: staffUserId, actorType: 'staff', action: 'sales.handoff.claimed' },
      })
    })
  } catch (err) {
    await undoClaimAccount(tokenHash, authUserId, staffUserId)
    if (err instanceof HandoffLostError) {
      const after = await readHandoff(token)
      const reason = after.state === 'claimed' || after.state === 'paused' ? after.state : 'gone'
      return { ok: false, reason }
    }
    throw err
  }

  return { ok: true, tenantId, staffUserId, ownerEmail }
}

/**
 * Compensación best-effort del reclamo. Si el link quedó consumido por ESTE staff,
 * la transacción commiteó y solo se perdió la respuesta: no se toca nada.
 */
async function undoClaimAccount(
  tokenHash: string,
  authUserId: string,
  staffUserId: string,
): Promise<void> {
  const context = { tags: { flow: 'handoff_claim_undo' }, extra: { authUserId, staffUserId } }
  try {
    const [mine] = await getWorkerDb()
      .select({ id: staffUsers.id })
      .from(staffUsers)
      .where(eq(staffUsers.id, staffUserId))
      .limit(1)
    if (mine) {
      captureException(new Error('claimHandoff: el reclamo commiteó y se perdió la respuesta'), {
        ...context,
        extra: { ...context.extra, tokenHash },
      })
      return
    }
  } catch (err) {
    // Sin saber si commiteó, borrarle el acceso al dueño sería peor que el error.
    captureException(err, context)
    return
  }
  try {
    const { error } = await createAdminClient().auth.admin.deleteUser(authUserId)
    if (error) throw new Error(`claimHandoff: deleteUser falló (${error.code ?? '?'})`)
  } catch (err) {
    captureException(err, context)
  }
}
