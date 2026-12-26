import { sql } from 'drizzle-orm'
import type { DbTx } from '@/shared/db/client'
import { isFeatureEnabled, resolveFeatureFlag } from '@/shared/feature-flags'

/**
 * "Se busca" desde el panel. Lee SOLO la fila global (migr. 150, nace prendida): es el interruptor
 * para apagarlo en todos los complejos sin volver a publicar. No depende del flag `rival`.
 */
export function isMatchCallsEnabled(): Promise<boolean> {
  return isFeatureEnabled('match_calls')
}

/**
 * Lo mismo con la conexión que ya está abierta (y la misma memoria de 60 s): la Grilla y Hoy lo
 * preguntan adentro de su transacción. Es además lo que las sostiene si el código sale antes que la
 * migración 150: sin la fila del flag no se tocan las tablas nuevas.
 */
export function isMatchCallsEnabledIn(tx: DbTx): Promise<boolean> {
  return resolveFeatureFlag('match_calls', null, async (flag) => {
    const rows = (await tx.execute(sql`
      SELECT value FROM feature_flags WHERE key = ${flag} AND tenant_id IS NULL LIMIT 1
    `)) as unknown as Array<{ value: boolean }>
    return rows[0]?.value ?? null
  })
}
