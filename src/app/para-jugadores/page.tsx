import { buildMetadata } from '@/lib/seo/metadata'
import { isRivalEnabled } from '@/modules/rival/rival.flags'
import { submitVenueRequestAction } from './actions'
import { ParaJugadoresHub } from './ParaJugadoresHub'
import './para-jugadores.css'

export const metadata = buildMetadata({
  title: 'TurnoGol para jugadores | Reservá cancha y armá el partido',
  titleAbsolute: true,
  description:
    'Creá tu cuenta gratis en TurnoGol, reservá cancha online en tu zona y organizá los partidos con tus amigos.',
  path: '/para-jugadores',
  // Destino de Instagram y redes: en Google compite la home (`/`).
  noIndex: true,
})

async function loadRivalEnabled(): Promise<boolean> {
  try {
    return await isRivalEnabled()
  } catch {
    return false
  }
}

export default async function ParaJugadoresPage() {
  const rivalEnabled = await loadRivalEnabled()
  return (
    <ParaJugadoresHub rivalEnabled={rivalEnabled} submitVenueRequest={submitVenueRequestAction} />
  )
}
