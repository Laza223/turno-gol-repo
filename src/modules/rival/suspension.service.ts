import { sql } from 'drizzle-orm'
import { captureException } from '@/lib/sentry'
import { withPlayerContext } from '@/shared/db/client'
import { suspensionTitle } from './suspension-copy'
import { SUSPENSION_REASONS, type Suspension, type SuspensionReason } from './suspension.types'

/**
 * La suspensión vigente del jugador de la sesión, o `null` (migr. 146). Si no se puede leer se
 * avisa a Sentry y se sigue: es moderación, no la barrera de los datos (esa la pone la base), y si
 * la base no anda tampoco anda lo que la persona iba a hacer.
 */
export async function getMySuspension(playerId: string): Promise<Suspension | null> {
  try {
    const rows = (await withPlayerContext(playerId, (tx) =>
      tx.execute(sql`SELECT reason, ends_at FROM rival_suspension_me()`),
    )) as unknown as Array<{ reason: string; ends_at: unknown }>
    const r = rows[0]
    if (!r) return null
    const reason = SUSPENSION_REASONS.find((x) => x === r.reason) as SuspensionReason
    return { reason, endsAt: r.ends_at == null ? null : new Date(String(r.ends_at)) }
  } catch (err) {
    captureException(err, { tags: { module: 'rival-suspension' } })
    return null
  }
}

/** Lo que responde una acción a quien está suspendido, o `null` si puede seguir. */
export async function suspensionStop(playerId: string): Promise<string | null> {
  const s = await getMySuspension(playerId)
  return s ? `${suspensionTitle(s)} Tus reservas no cambian.` : null
}
