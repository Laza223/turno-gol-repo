import Link from 'next/link'
import { ArrowLeftIcon } from '@phosphor-icons/react/ssr'
import { CONTACT_EMAIL, contactMailtoUrl } from '@/lib/contact'
import { buildMetadata } from '@/lib/seo/metadata'
import { DailyPlayerGame } from './DailyPlayerGame'
import './jugador-del-dia.css'

// Sin indexar ni en el sitemap: el inicio ya lo muestra, pero que aparezca en Google no está decidido.
export const metadata = buildMetadata({
  title: 'Adiviná el jugador del día',
  description: 'Un futbolista por día, el mismo para todos. Tenés 6 intentos para sacarlo.',
  path: '/jugador-del-dia',
  noIndex: true,
})

/**
 * El juego diario de TurnoGol (`docs/producto/jugador-del-dia.md`). Cuelga de la raíz y no de
 * `(public)`: va a pantalla completa, sin la cabecera ni la barra de abajo, para que la grilla y el
 * teclado entren juntos en un celular chico. La página es estática y el jugador lo pide el cliente.
 */
export default function DailyPlayerPage() {
  return (
    <div data-portal-glass className="jd portal-ambient text-portal-ink">
      <main id="main-content" tabIndex={-1}>
        <header className="jd-head">
          <Link href="/" aria-label="Volver al inicio">
            <ArrowLeftIcon aria-hidden />
          </Link>
          <h1>Adiviná el jugador del día</h1>
        </header>
        <DailyPlayerGame />
        <p className="jd-note">
          Usamos solo nombres y datos públicos de los Mundiales. Ningún futbolista auspicia este
          juego ni tiene relación con TurnoGol. Si sos uno de ellos y preferís no estar,{' '}
          <a href={contactMailtoUrl('Adiviná el jugador del día')} title={CONTACT_EMAIL}>
            escribinos
          </a>{' '}
          y te sacamos.
        </p>
      </main>
    </div>
  )
}
