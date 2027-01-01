import { notFound, permanentRedirect } from 'next/navigation'
import { isRivalEnabled } from '@/modules/rival/rival.flags'

/**
 * `/rival/mis-partidos` (v1) se retiró en Fase 1 (IA-RIVAL.md §1.3): redirige a `/hoy`. Con el flag
 * global apagado, 404 sin mirar sesión.
 */
export default async function MisPartidosPage() {
  if (!(await isRivalEnabled())) notFound()
  permanentRedirect('/hoy')
}
