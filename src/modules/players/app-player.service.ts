import { eq } from 'drizzle-orm'
import { withPlayerContext } from '@/shared/db/client'
import { players } from '@/shared/db/schema'
import type { AppPlayer } from '@/shared/mobile-api/session'

/** El jugador tal como lo recibe la app (`/api/mobile/v1`). */
export async function getAppPlayer(playerId: string): Promise<AppPlayer | null> {
  const rows = await withPlayerContext(playerId, (tx) =>
    tx
      .select({
        id: players.id,
        email: players.email,
        firstName: players.firstName,
        lastName: players.lastName,
        phone: players.phone,
        agreedToTermsAt: players.agreedToTermsAt,
      })
      .from(players)
      .where(eq(players.id, playerId))
      .limit(1),
  )
  const row = rows[0]
  if (!row) return null
  const { agreedToTermsAt, ...player } = row
  return { ...player, termsAccepted: agreedToTermsAt !== null }
}
