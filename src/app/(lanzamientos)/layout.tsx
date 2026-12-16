import type { ReactNode } from 'react'
import type { Viewport } from 'next'
import { Archivo } from 'next/font/google'
import './lanzamientos.css'

/** Archivo 900 itálica, la letra del logo. La usan las tres palabras de `/replay`. */
const brandFont = Archivo({
  weight: '900',
  style: 'italic',
  subsets: ['latin'],
  variable: '--font-archivo-brand',
  display: 'swap',
})

export const viewport: Viewport = { themeColor: '#03090a' }

/**
 * Páginas de lo que todavía no salió ("Próximamente"): TurnoGol Cam, TurnoGol Replay y
 * organizadores de torneos. Siempre oscuras y con cabecera y pie propios ("Noche de cancha",
 * DESIGN.md). Sin sesión, sin base y sin formularios: el único contacto es WhatsApp.
 */
export default function LanzamientosLayout({ children }: { children: ReactNode }) {
  return <div className={`lz ${brandFont.variable}`}>{children}</div>
}
