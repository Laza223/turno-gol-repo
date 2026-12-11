import type { ReactNode } from 'react'
import { Bricolage_Grotesque, Caveat } from 'next/font/google'

const display = Bricolage_Grotesque({
  subsets: ['latin'],
  variable: '--font-xp-display',
  display: 'swap',
})
const hand = Caveat({ subsets: ['latin'], variable: '--font-xp-hand', display: 'swap' })

/** La experiencia de venta va a pantalla completa: sin menú ni pie, y con su propia tipografía. */
export default function ExperienciaLayout({ children }: { children: ReactNode }) {
  return (
    <main id="main-content" className={`${display.variable} ${hand.variable}`}>
      {children}
    </main>
  )
}
