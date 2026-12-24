import type { PgBoss } from 'pg-boss'
import { eq } from 'drizzle-orm'
import { tenants } from '@/shared/db/schema'
import { getWorkerSql, getWorkerDb } from '@/shared/db/client'
import {
  persistRefreshedTokens,
  refreshMpAccessToken,
  type MpRefreshedTokens,
} from '@/modules/payments/mp-oauth'
import { MpGrantRevokedError, TenantMpNotConnectedError } from '@/modules/payments/payment.errors'
import { markMpDisconnected } from '@/modules/payments/mp-connection.service'
import { CRON_WORK_OPTIONS, QUEUE_REFRESH_MP_TOKENS } from '../definitions'
import { logger } from '@/shared/lib/logger'
import { captureMessage } from '@/lib/sentry'

/**
 * `revoked`: MP dijo que el permiso ya no existe. Se DEVUELVE en vez de tirar
 * para que la marca salga al final, con el token que se usó; tirar la contaría
 * como un fallo más del barrido. `superseded`: la credencial cambió mientras se
 * renovaba (reconexión, desconexión u otro refresco) y no se pisó.
 */
type RefreshOutcome =
  | { kind: 'refreshed' }
  | { kind: 'skipped' }
  | { kind: 'superseded' }
  | { kind: 'revoked'; usedRefreshToken: string; mpError: MpGrantRevokedError['mpError'] }

/**
 * Freno ante un `invalid_grant` masivo. Un refresh token está atado al par
 * (aplicación, vendedor): si cambian las credenciales de la aplicación
 * (`MP_CLIENT_ID` repuntado, Vercel y Railway desalineados), TODOS los refresh
 * fallan con el mismo código sin que ningún dueño haya revocado nada, y los
 * access tokens siguen cobrando. Marcar ahí les cortaría la seña a todos los
 * complejos con un push falso. Desde 3 revocados y más de la mitad del barrido
 * se trata como un problema de configuración: no se marca y se avisa a Sentry.
 */
const MASS_REVOKE_MIN = 3

/**
 * Un refresh por complejo a la vez. El turno es una fila de `ops_alerts` (pool
 * worker) y no un candado de base: la llamada a MercadoPago va sin transacción
 * ni candado abiertos. Si dos procesos (o una corrida manual encima de la
 * programada) llegan al mismo complejo, uno solo toma el turno y los demás
 * siguen de largo. Si el proceso muere con el turno tomado, vence a los 5
 * minutos (la llamada a MP corta a los 8 segundos).
 */
async function refreshOne(tenantId: string): Promise<RefreshOutcome> {
  const sql = getWorkerSql()
  const turno = `mp-refresh:${tenantId}`
  const tomado = await sql`
    INSERT INTO ops_alerts (key) VALUES (${turno})
    ON CONFLICT (key) DO UPDATE SET created_at = now()
    WHERE ops_alerts.created_at < now() - interval '5 minutes'
    RETURNING key
  `
  if (tomado.length === 0) return { kind: 'skipped' }

  try {
    const db = getWorkerDb()
    const tenantRows = await db
      .select({ mpRefreshToken: tenants.mpRefreshToken })
      .from(tenants)
      .where(eq(tenants.id, tenantId))
      .limit(1)
    const encryptedRefresh = tenantRows[0]?.mpRefreshToken
    if (!encryptedRefresh) throw new TenantMpNotConnectedError(tenantId)

    let fresh: MpRefreshedTokens
    try {
      fresh = await refreshMpAccessToken(encryptedRefresh)
    } catch (err) {
      if (err instanceof MpGrantRevokedError) {
        return { kind: 'revoked', usedRefreshToken: encryptedRefresh, mpError: err.mpError }
      }
      throw err
    }
    const persisted = await persistRefreshedTokens(db, tenantId, encryptedRefresh, fresh)
    return { kind: persisted ? 'refreshed' : 'superseded' }
  } finally {
    // Si el borrado falla no se pierde el resultado: el turno vence solo.
    await sql`DELETE FROM ops_alerts WHERE key = ${turno}`.catch((err: unknown) => {
      logger.warn('refresh-mp-tokens: no se pudo liberar el turno', {
        module: 'refresh-mp-tokens',
        tenantId,
        error: err instanceof Error ? err.message : String(err),
      })
    })
  }
}

/**
 * Proactively refresh every connected tenant's MP access token (Hallazgo 4).
 *
 * Vigencia real del access token: **180 días**, no ~6 h como decía este
 * comentario. MEDIDO contra producción el 2026-08-22 — el log
 * `mp oauth: token emitido` (`api/mp/callback/route.ts`) trae
 * `expiresInDays: 180`, y coincide con lo que documenta MercadoPago. El cron
 * cada 4 h se deja igual: es barato, mantiene el `refresh_token` circulando
 * (MercadoPago lo rota y es de un solo uso) y sirve de sonda temprana —
 * si las credenciales de la aplicación dejan de servir, se entera en horas y
 * no en meses. Lo que cambia es la expectativa: un token que no se refresca
 * NO se cae al rato, aguanta medio año. Per-tenant failures are logged and
 * skipped so one bad tenant doesn't block the rest.
 *
 * OJO con el filtro de `status` de abajo: un complejo en `canceled` queda
 * fuera del barrido y su token no se renueva nunca más. Con 180 días de
 * vigencia no es urgente, pero es real (`complejo titi` está así hoy).
 *
 * Sonda de desconexión (migr. 100): si MP contesta `invalid_grant` o
 * `unauthorized_client`, el complejo revocó el permiso y se marca
 * `mp_disconnected_at` (aviso en Hoy + un push). Un refresh exitoso la limpia.
 * Spec: `docs/superpowers/specs/2026-10-22-aviso-mp-desconectado-design.md`.
 *
 * Concurrency safety (B11/T2): ver `refreshOne`.
 */
export async function runRefreshMpTokens(): Promise<void> {
  // Pool worker (BYPASSRLS): el barrido es cross-tenant. Hoy `tenants` no tiene
  // RLS, así que el pool de la app también leería — pero el día que la tenga,
  // este SELECT devolvería cero filas en silencio y ningún token se refrescaría.
  const sql = getWorkerSql()
  const rows = await sql<{ id: string; alreadyMarked: boolean }[]>`
    SELECT id, mp_disconnected_at IS NOT NULL AS "alreadyMarked"
    FROM tenants
    WHERE mp_refresh_token IS NOT NULL
      AND status IN ('active', 'trialing', 'past_due', 'suspended', 'trial_expired', 'free')
  `

  let refreshed = 0
  let skippedLocked = 0
  // Un complejo ya marcado sigue en el barrido (un refresh OK es lo que cura la
  // marca), pero su invalid_grant de cada tick no es noticia: no cuenta para el
  // freno ni se vuelve a marcar. Si contara, tres marcados sin reconectar
  // dispararían el freno en cada tick y ningún complejo nuevo se marcaría más.
  let stillRevoked = 0
  const pending = rows.filter((r) => !r.alreadyMarked).length
  const revoked: Array<{ tenantId: string } & Extract<RefreshOutcome, { kind: 'revoked' }>> = []
  for (const row of rows) {
    try {
      const outcome = await refreshOne(row.id)
      if (outcome.kind === 'refreshed') refreshed += 1
      else if (outcome.kind === 'skipped') skippedLocked += 1
      else if (outcome.kind === 'superseded') {
        logger.warn('refresh-mp-tokens: la credencial cambió mientras se renovaba, no se pisa', {
          module: 'refresh-mp-tokens',
          tenantId: row.id,
        })
        // Puede ser una reconexión normal, o que se perdió el par recién emitido.
        captureMessage('refresh-mp-tokens: la credencial cambió mientras se renovaba', {
          level: 'warning',
          extra: { tenantId: row.id },
        })
      } else if (row.alreadyMarked) stillRevoked += 1
      else revoked.push({ tenantId: row.id, ...outcome })
    } catch (err) {
      logger.error('tenant token refresh failed', {
        module: 'refresh-mp-tokens',
        tenantId: row.id,
        error: err instanceof Error ? err.message : String(err),
      })
    }
  }

  const massRevoke = revoked.length >= MASS_REVOKE_MIN && revoked.length * 2 > pending
  if (massRevoke) {
    logger.error('refresh-mp-tokens: invalid_grant masivo, no se marca ningún complejo', {
      module: 'refresh-mp-tokens',
      revoked: revoked.length,
      total: pending,
    })
    captureMessage(
      'refresh-mp-tokens: invalid_grant masivo (¿credenciales de la app de MP?)',
      'error',
    )
  } else {
    for (const r of revoked) {
      // Un complejo ya marcado no vuelve a avisar (compare-and-set en
      // markMpDisconnected).
      await markMpDisconnected({
        tenantId: r.tenantId,
        usedRefreshToken: r.usedRefreshToken,
        detectedBy: 'cron',
        mpError: r.mpError,
      })
    }
  }

  if (rows.length > 0) {
    logger.info('refreshed mp tokens', {
      module: 'refresh-mp-tokens',
      refreshed,
      skipped_locked: skippedLocked,
      revoked: revoked.length,
      still_revoked: stillRevoked,
      total: rows.length,
    })
  }
}

export async function registerRefreshMpTokensWorker(boss: PgBoss): Promise<void> {
  // Every 4 hours.
  await boss.schedule(QUEUE_REFRESH_MP_TOKENS, '0 */4 * * *', {})
  await boss.work(QUEUE_REFRESH_MP_TOKENS, CRON_WORK_OPTIONS, async () => {
    await runRefreshMpTokens()
  })
  logger.info('registered queue', { module: 'workers', queue: QUEUE_REFRESH_MP_TOKENS })
}
