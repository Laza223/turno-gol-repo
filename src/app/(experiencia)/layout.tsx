import type { ReactNode } from 'react'
import { Caveat } from 'next/font/google'

// La letra de mano es solo para el cuaderno del dueño; el resto usa las fuentes del sitio.
const hand = Caveat({ subsets: ['latin'], variable: '--font-xp-hand', display: 'swap' })

/** La experiencia de venta va a pantalla completa: sin menú ni pie. */
export default function ExperienciaLayout({ children }: { children: ReactNode }) {
  return (
    <main id="main-content" className={hand.variable}>
      {children}
    </main>
  )
}
