import { Barlow_Condensed } from 'next/font/google'

/**
 * Tipografía de títulos de Dark Stadium (RIVAL Fase 1). Se carga SOLO en las pantallas completas
 * de RIVAL (La cancha y Armar): la clase `variable` define `--font-barlow-condensed` en el
 * contenedor `.rival-stadium`, y `stadium.css` la usa en `--rs-display`. Inter ya es global.
 * Se importa desde las páginas del servidor, nunca desde un componente: Storybook no la necesita
 * (cae al respaldo del token).
 */
export const stadiumDisplayFont = Barlow_Condensed({
  weight: ['600', '700', '800'],
  subsets: ['latin'],
  variable: '--font-barlow-condensed',
  display: 'swap',
})
