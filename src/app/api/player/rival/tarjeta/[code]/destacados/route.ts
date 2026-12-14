import type { NextRequest } from 'next/server'
import { isMatchdayCode } from '@/modules/rival/matchday.schema'
import { handleResultCard } from '../../card-handler'

// Node y no edge: lee las fuentes con `fs` y la base con el driver de Postgres.
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Tarjeta 9:16 "Con destacados": apodos de goleadores y Figura (un invitado sin cuenta sale como
 * "Invitado"; nunca quién hizo un gol en contra). Con sesión (ver `card-handler.ts`).
 */
export async function GET(_req: NextRequest, props: { params: Promise<{ code: string }> }) {
  const { code } = await props.params
  return handleResultCard(isMatchdayCode(code) ? code : null, 'destacados')
}
