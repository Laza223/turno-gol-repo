import { notFound, permanentRedirect } from 'next/navigation'
import { isRivalEnabled } from '@/modules/rival/rival.flags'

/**
 * Ruta legacy de partidos v1 (`/rival/partido/[id]`) retirada en Fase 6 (`IA-RIVAL.md`).
 * Redirige `308` al tablón único `/rival` para no dejar links viejos en 404.
 */
export default async function LegacyRivalPartidoRedirect() {
  if (!(await isRivalEnabled())) notFound()
  permanentRedirect('/rival')
}
