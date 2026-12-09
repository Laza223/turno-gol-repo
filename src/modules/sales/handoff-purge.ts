import { and, isNull, lt, or } from 'drizzle-orm'
import { getWorkerDb } from '@/shared/db/client'
import { tenantHandoffs } from '@/shared/db/schema'

/**
 * La purga de links de entrega, aparte de `handoff.service.ts` a propósito: la importa
 * el worker de retención, y el servicio arrastra Auth, Sentry, el alta del complejo y
 * billing. Con todo eso el worker tardaba casi un minuto en cargar en los tests.
 */

/** Un link vencido o cancelado guarda un mail que nunca aceptó nada: se borra a la semana. */
const HANDOFF_RETENTION_DAYS = 7
const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Borra los links vencidos o cancelados hace más de `HANDOFF_RETENTION_DAYS`: guardan
 * el mail de alguien que nunca aceptó nada. Los consumidos quedan (son el rastro de
 * la entrega y el dueño ya aceptó los términos).
 */
export async function purgeStaleHandoffs(now: Date = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - HANDOFF_RETENTION_DAYS * DAY_MS)
  const deleted = await getWorkerDb()
    .delete(tenantHandoffs)
    .where(
      and(
        isNull(tenantHandoffs.consumedAt),
        or(lt(tenantHandoffs.expiresAt, cutoff), lt(tenantHandoffs.revokedAt, cutoff)),
      ),
    )
    .returning({ id: tenantHandoffs.id })
  return deleted.length
}
