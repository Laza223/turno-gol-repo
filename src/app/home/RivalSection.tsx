import type { CSSProperties } from 'react'
import Link from 'next/link'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { Foto } from './Escena'

// El partido del dibujo es un EJEMPLO, y lo dice la etiqueta: es el mismo de toda la home (hoy a
// las 21 en el Complejo del Parque), nunca un partido publicado de verdad (decisión del dueño,
// 2026-11-14).
const FALTAN = 1
const SON = 10

/**
 * Rival en la home (`home.html`, `#rival`). Solo con el flag `rival` prendido: lo decide la página.
 * La escena es la cancha del ejemplo con nueve jugando y el lugar que falta marcado; el lector de
 * pantalla oye la descripción del dibujo. Va en la paleta de Rival (Marino eléctrico) en claro y
 * en oscuro: es la puerta a Rival, y adentro todo es así.
 */
export function RivalSection() {
  return (
    <section className="home-rival" id="rival" aria-labelledby="rival-title">
      <div className="home-rival__in">
        <div className="home-rival__txt home-reveal">
          {/* SVG estático de public/, como en `RivalLogo`: next/image no optimiza SVG. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand-assets/rival/rival-logo.svg"
            alt="Rival"
            width={190}
            height={38}
            className="home-rival__logo"
          />
          <h2 id="rival-title" className="home-h2">
            Rival, los partidos abiertos de tu zona
          </h2>
          <p className="home-lead2">
            Si te faltan jugadores, publicás cuántos. Si tenés equipo, buscás rival. Los que juegan
            cerca piden sumarse y, cuando los aceptás, arreglan por WhatsApp.
          </p>
        </div>

        <div
          className="home-escena home-escena--rival"
          role="img"
          aria-label={`Dibujo de un partido de ejemplo con ${SON - FALTAN} jugadores en la cancha y un lugar libre marcado`}
        >
          <Foto base="rival" width={624} height={760} />
          <span className="home-escena__velo" aria-hidden />
          <span className="home-hueco" aria-hidden>
            <b>Falta {FALTAN}</b>
          </span>
        </div>

        <div className="home-rival__pie home-reveal">
          <p className="home-diez" aria-hidden>
            {Array.from({ length: SON }, (_, i) => (
              <i
                key={i}
                style={{ '--i': i } as CSSProperties}
                data-libre={i >= SON - FALTAN ? '' : undefined}
              />
            ))}
          </p>
          <div className="home-rival__dato">
            <p aria-hidden>
              Fútbol 5 · hoy 21:00
              <span>
                Complejo del Parque · ya son {SON - FALTAN} de {SON}
              </span>
            </p>
            <span className="home-tag home-tag--neutral" aria-hidden>
              Ejemplo
            </span>
          </div>
          <Link
            href="/rival"
            className={cn(buttonVariants({ variant: 'pill', size: 'pill' }), 'home-rival__cta')}
          >
            Ver partidos abiertos
          </Link>
        </div>
      </div>
    </section>
  )
}
