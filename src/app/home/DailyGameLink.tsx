import type { CSSProperties } from 'react'
import Link from 'next/link'
import { ArrowRightIcon } from '@phosphor-icons/react/ssr'

/**
 * La puerta al juego diario, pegada al buscador (decisión del dueño, 2026-12-23). Es una fila de
 * vidrio sin verde ni los colores del juego: la acción de la pantalla sigue siendo buscar canchas.
 * Las casillas sin letra dicen "es para adivinar" sin explicarlo.
 */
export function DailyGameLink() {
  return (
    <Link
      href="/jugador-del-dia"
      className="home-game glass-painted home-rise"
      style={{ '--i': 3 } as CSSProperties}
    >
      <span className="home-game__tiles" aria-hidden="true">
        <span>?</span>
        <span>?</span>
        <span>?</span>
      </span>
      <span className="home-game__text">
        <span className="home-game__title">Adiviná el jugador del día</span>
        <span className="home-game__lead">¿Lo sacás en 6 intentos?</span>
      </span>
      <ArrowRightIcon aria-hidden className="home-game__go" />
    </Link>
  )
}
