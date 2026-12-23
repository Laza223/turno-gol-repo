import { handlePlayerCard } from '../player-card-handler'

// Node y no edge: lee las fuentes con `fs` y la base con el driver de Postgres.
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Imagen 9:16 de Tu Carta, con la foto propia (si no se puede cargar, con la inicial). */
export function GET() {
  return handlePlayerCard('foto')
}
