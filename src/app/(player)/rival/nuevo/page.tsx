import { notFound, permanentRedirect } from 'next/navigation'
import { isRivalEnabled } from '@/modules/rival/rival.flags'

/**
 * `/rival/nuevo` (v1) se retiró en Fase 1 (IA-RIVAL.md §1.3): redirige al creador único
 * `/rival/armar` conservando `?reserva=`. Con el flag global apagado, 404 sin mirar sesión.
 */
export default async function NuevoPartidoPage(props: {
  searchParams: Promise<{ reserva?: string; desde?: string; necesito?: string }>
}) {
  if (!(await isRivalEnabled())) notFound()
  const { reserva } = await props.searchParams
  permanentRedirect(
    reserva ? `/rival/armar?reserva=${encodeURIComponent(reserva)}` : '/rival/armar',
  )
}
