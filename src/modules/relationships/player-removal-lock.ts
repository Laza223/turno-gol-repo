import { sql } from 'drizzle-orm'
import type { DbTx } from '@/shared/db/client'

/**
 * Candado de transacción entre la baja de cuenta de un jugador y las cargas que le
 * enganchan un turno fijo. La baja lo toma exclusivo; cada carga, compartido y
 * ANTES de chequear que la persona sea cliente. Sin esto las dos terminaban bien y
 * quedaba un fijo, con nombre y teléfono, apuntando a la cuenta eliminada.
 *
 * Se toma antes que cualquier fila de `abonados` o `players`: así no hay cruce de
 * locks con la baja.
 */
export async function lockPlayerRemoval(
  playerId: string,
  mode: 'removal' | 'attach',
  tx: Pick<DbTx, 'execute'>,
): Promise<void> {
  const key = `player-removal:${playerId}`
  await tx.execute(
    mode === 'removal'
      ? sql`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`
      : sql`SELECT pg_advisory_xact_lock_shared(hashtextextended(${key}, 0))`,
  )
}
