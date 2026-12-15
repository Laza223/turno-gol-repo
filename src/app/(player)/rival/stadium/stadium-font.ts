import { Archivo } from 'next/font/google'

/**
 * Tipografía de títulos y números de "Marino eléctrico" (RIVAL Fase 1): Archivo 900 itálica, la
 * letra del logo. Se carga SOLO en las pantallas completas de RIVAL (La cancha y Armar): la clase
 * `variable` define `--font-archivo-rival` en el contenedor `.rival-stadium`, y `stadium.css` la
 * usa en `--rs-display`. Inter ya es global. Se importa desde las páginas del servidor, nunca
 * desde un componente: Storybook no la necesita (cae al respaldo del token).
 */
export const stadiumDisplayFont = Archivo({
  weight: '900',
  style: 'italic',
  subsets: ['latin'],
  variable: '--font-archivo-rival',
  display: 'swap',
})
