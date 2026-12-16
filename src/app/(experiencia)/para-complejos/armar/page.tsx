import { buildMetadata } from '@/lib/seo/metadata'
import { courtCountListPricesCents } from '@/modules/billing/pricing'
import { Experience } from './Experience'

export const metadata = buildMetadata({
  title: 'Armá tu complejo y mirá cómo sería esta noche',
  description:
    'Contanos cuántas canchas tenés y a qué hora abrís, y mirá cómo sería una noche de tu complejo con TurnoGol. Probalo 30 días gratis, sin tarjeta.',
  path: '/para-complejos/armar',
  // Destino de anuncios y de los botones del sitio: en Google compite la página de lectura.
  noIndex: true,
})

export default function ArmarPage() {
  return <Experience prices={courtCountListPricesCents()} />
}
