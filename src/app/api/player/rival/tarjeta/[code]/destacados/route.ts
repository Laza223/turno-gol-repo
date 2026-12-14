import type { NextRequest } from 'next/server'
import { handleResultCard } from '../../card-handler'

// Node y no edge: lee las fuentes con `fs` y la base con el driver de Postgres.
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Tarjeta 9:16 "Con destacados": apodos de goleadores y Figura (un invitado sin cuenta sale como
 * "Invitado"; nunca quién hizo un gol en contra). Con sesión (ver `card-handler.ts`).
 */
export async function GET(req: NextRequest, props: { params: Promise<{ code: string }> }) {
  return handleResultCard(req, props.params, 'destacados')
}
