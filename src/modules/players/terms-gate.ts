import { cache } from 'react'
import { redirect } from 'next/navigation'
import { eq } from 'drizzle-orm'
import { withPlayerContext } from '@/shared/db/client'
import { players } from '@/shared/db/schema'

/**
 * Guard de consentimiento (+18 y términos, ADR-012). Una cuenta con sesión pero sin
 * `agreed_to_terms_at` (Google desde /ingresar que abandonó la pantalla) no puede usar lo que
 * escribe datos: se la manda a `/aceptar-terminos` y de ahí vuelve a donde estaba.
 *
 * Toda pantalla o Server Action nueva del jugador tiene que pasar por acá. `player-terms-gate.test.ts`
 * solo avisa si un `page`/`actions` nuevo de `(player)` ni lo importa: una action agregada a un
 * archivo que ya lo usa, o fuera de ese grupo, hay que cuidarla a mano. Los Route Handlers quedan
 * cubiertos por `withPlayer`. AFUERA a propósito: cerrar sesión, eliminar la cuenta, exportar datos
 * y ver o cancelar reservas (decisión del dueño 2026-12-13).
 */
export const needsTermsAcceptance = cache(async (playerId: string): Promise<boolean> => {
  const rows = await withPlayerContext(playerId, (tx) =>
    tx
      .select({ agreedToTermsAt: players.agreedToTermsAt })
      .from(players)
      .where(eq(players.id, playerId))
      .limit(1),
  )
  // Sin fila no hay a quién pedirle nada: que responda el manejo de cada pantalla (mandar a
  // aceptar haría un bucle, porque no hay qué actualizar).
  return rows[0] !== undefined && rows[0].agreedToTermsAt === null
})

export function termsGateHref(next: string): string {
  return `/aceptar-terminos?next=${encodeURIComponent(next)}`
}

/** `path` más los query params que la pantalla recibió, para volver a donde estaba. */
export function pathWithQuery(path: string, searchParams: object): string {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(searchParams)) {
    if (typeof value === 'string') query.set(key, value)
  }
  const qs = query.toString()
  return qs ? `${path}?${qs}` : path
}

export async function requireAcceptedTerms(playerId: string, next: string): Promise<void> {
  if (await needsTermsAcceptance(playerId)) redirect(termsGateHref(next))
}
