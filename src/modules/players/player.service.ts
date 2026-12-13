import { and, eq, isNull } from 'drizzle-orm'
import { insertAuditLog } from '@/shared/db/audit'
import { getWorkerDb, getWorkerSql } from '@/shared/db/client'
import { logger } from '@/shared/lib/logger'
import { players } from '@/shared/db/schema'
import { CURRENT_TERMS_VERSION } from '@/shared/terms'

export type GetOrCreatePlayerOpts = {
  agreedToTerms?: boolean
  termsVersion?: string
  phone?: string | null
  /** De dónde nace la cuenta (`players.signup_source`). Solo se escribe en el alta: nunca pisa uno ya escrito. */
  signupSource?: string
}

/**
 * ¿Hay un jugador con ese mail? El alta de dueños lo usa para no mezclar roles: una
 * cuenta de complejo no puede ser también jugador con el mismo mail.
 */
export async function playerExistsByEmail(email: string): Promise<boolean> {
  const rows = await getWorkerSql()`
    SELECT 1 FROM players WHERE email = ${email.toLowerCase()} LIMIT 1
  `
  return rows.length > 0
}

/**
 * Idempotent provisioning by email (global `players` table). Runs before any
 * `player_id` is known (that's what it's resolving), so there is no
 * `app.current_player_id` to set — same shape as `getOrCreateStaffUser` in
 * auth.service.ts. `players` (006_rls_policies.sql) has NO INSERT policy at
 * all ("INSERT no tiene policy: solo service role") and its only UPDATE
 * policy is player-self-scoped; `036_force_rls_remaining_tables.sql` added
 * FORCE ROW LEVEL SECURITY on top. Under the restricted app pool (`turnogol_app`,
 * PR #30) this INSERT/UPDATE would violate RLS — needs the bypass-capable
 * worker pool, same as background jobs (CLAUDE.md: "Workers usan rol de
 * servicio separado").
 * On an existing player, backfills `agreed_to_terms_at`/`terms_version` if the
 * caller signals fresh consent and the row had none. Names are only used on insert.
 */
export async function getOrCreatePlayer(
  email: string,
  firstName: string,
  lastName: string,
  opts: GetOrCreatePlayerOpts = {},
): Promise<{ id: string; wasCreated: boolean; hasAgreedTerms: boolean }> {
  const sql = getWorkerSql()
  const lower = email.toLowerCase()
  const agreed = opts.agreedToTerms === true
  const termsVersion = opts.termsVersion ?? CURRENT_TERMS_VERSION

  const existing = await sql<{ id: string; agreed_to_terms_at: string | null }[]>`
    SELECT id, agreed_to_terms_at FROM players WHERE email = ${lower} LIMIT 1
  `
  let row = existing[0]
  const wasCreated = row === undefined
  if (row) {
    await sql`UPDATE players SET last_login_at = NOW() WHERE id = ${row.id}`
  } else {
    const created = await sql<{ id: string; agreed_to_terms_at: string | null }[]>`
      INSERT INTO players (email, first_name, last_name, phone, last_login_at, signup_source)
      VALUES (
        ${lower}, ${firstName}, ${lastName}, ${opts.phone ?? null}, NOW(), ${opts.signupSource ?? null}
      )
      ON CONFLICT (email) DO UPDATE SET last_login_at = NOW()
      RETURNING id, agreed_to_terms_at
    `
    row = created[0]!
  }

  // El consentimiento se escribe en UN solo lugar, con su rastro en audit_logs. Si eso falla no se
  // corta el ingreso (el link del mail ya está gastado): queda sin aceptar y se le pide en pantalla.
  let hasAgreedTerms = row.agreed_to_terms_at !== null
  if (agreed && !hasAgreedTerms) {
    try {
      hasAgreedTerms = await acceptPlayerTerms(row.id, termsVersion)
    } catch (err) {
      logger.error('No se pudo grabar el consentimiento en el ingreso', {
        module: 'players',
        playerId: row.id,
        error: err instanceof Error ? err.message : String(err),
      })
    }
  }

  // `wasCreated: true` es best-effort: el SELECT previo no vio la fila, pero
  // el ON CONFLICT DO UPDATE puede haber ganado la carrera contra un insert
  // concurrente idéntico. Solo alimenta el copy de "¡Cuenta confirmada!" vs
  // "¡Listo!" en /verify — un falso positivo ahí no tiene consecuencia de
  // negocio, no vale otra query para desambiguar la carrera rara.
  return { id: row.id, wasCreated, hasAgreedTerms }
}

/**
 * Graba el consentimiento (+18 y términos) y su rastro en `audit_logs`, las dos cosas o ninguna.
 * Nunca pisa uno ya dado: la fecha y la versión que valen son las primeras. Devuelve si el jugador
 * quedó aceptado.
 *
 * Pool worker a propósito: la fila de auditoría no es de ningún complejo (`tenant_id` NULL) y bajo
 * RLS no se puede insertar. El `WHERE` por id es la única barrera: el id tiene que venir de la
 * sesión o del alta, nunca del cliente.
 */
export async function acceptPlayerTerms(playerId: string, termsVersion: string): Promise<boolean> {
  return getWorkerDb().transaction(async (tx) => {
    const updated = await tx
      .update(players)
      .set({ agreedToTermsAt: new Date(), termsVersion })
      .where(and(eq(players.id, playerId), isNull(players.agreedToTermsAt)))
      .returning({ id: players.id })

    if (updated.length === 0) {
      const rows = await tx
        .select({ agreedToTermsAt: players.agreedToTermsAt })
        .from(players)
        .where(eq(players.id, playerId))
        .limit(1)
      return rows[0] !== undefined && rows[0].agreedToTermsAt !== null
    }

    await insertAuditLog(tx, {
      tenantId: null,
      actorId: playerId,
      actorType: 'player',
      action: 'player.terms_accepted',
      resourceType: 'player',
      resourceId: playerId,
      metadata: { terms_version: termsVersion },
    })
    return true
  })
}
