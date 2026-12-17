import edge from './cal/ruido-borde.webp'
import grain from './cal/ruido-granito.webp'

const TILE = { x: 0, y: 0, width: 256, height: 256 }

/**
 * El filtro que hace ver los títulos como pintados con cal: mueve apenas los bordes (`edge`) y les
 * saca granitos (`grain`). Va una sola vez por página y lo usa `.pc-chalk`.
 *
 * Los dos ruidos son imágenes ya dibujadas y no `feTurbulence`: generarlos en el momento le pedía
 * casi 3 segundos de placa de video a la primera visita. Si todavía no cargaron, el título se ve
 * igual, liso. Las líneas de la cancha no pasan por acá: son imágenes (`cal/`).
 */
export function ChalkFilter() {
  return (
    <svg width="0" height="0" className="absolute" aria-hidden focusable="false">
      <filter id="pc-chalk" x="-5%" y="-10%" width="110%" height="120%">
        <feImage href={edge.src} {...TILE} preserveAspectRatio="none" result="edge" />
        <feTile in="edge" result="edges" />
        <feDisplacementMap in="SourceGraphic" in2="edges" scale="4.5" result="paint" />
        <feImage href={grain.src} {...TILE} preserveAspectRatio="none" result="grain" />
        <feTile in="grain" result="grains" />
        <feComposite in="paint" in2="grains" operator="out" />
      </filter>
    </svg>
  )
}
