import Link from 'next/link'
import type { CSSProperties } from 'react'
import type { CityCount } from '@/modules/tenants/search.service'
import { HomeEntry } from './HomeEntry'
import { HomeSearch } from './HomeSearch'
import { HeroBackdrop } from '@/components/world/HeroBackdrop'
import { LucesNavidad } from '@/components/season/LucesNavidad'

/**
 * Hero de la home (portal de vidrio, F2; `home.html`). Un solo árbol para todos los anchos y un
 * solo `<h1>`. La foto apila cuatro capas (dirección §3.4): la foto, un desenfoque que se apaga
 * hacia abajo, el velo del color del tema y los resplandores (`HeroBackdrop`, compartida con la
 * pantalla de ingresar). Acá va con `priority`: la foto es el LCP de la home.
 *
 * El movimiento está en `home.css`.
 */
export function Hero({ cities }: { cities: CityCount[] }) {
  return (
    <div className="home-stage">
      <HomeEntry />
      <HeroBackdrop priority />
      {/* Navidad 2026: la guirnalda, debajo de la cabecera (oculta fuera de fecha). */}
      <LucesNavidad className="top-[calc(66px+env(safe-area-inset-top))] md:top-[74px]" />

      <section className="home-hero" aria-labelledby="hero-title">
        <h1 id="hero-title" className="home-title">
          <span className="home-title__line" style={{ '--l': 0 } as CSSProperties}>
            <span>Encontrá cancha</span>
          </span>{' '}
          <span className="home-title__line" style={{ '--l': 1 } as CSSProperties}>
            <em>libre hoy</em>
          </span>
        </h1>
        <p className="home-lead home-rise" style={{ '--i': 1 } as CSSProperties}>
          Elegí zona y formato de cancha. Mirás qué horarios están libres y reservás desde el
          celular, sin mandar un solo WhatsApp.
        </p>

        <HomeSearch cities={cities} />

        {/* La entrada del complejo en el celu (#520): hasta `md` la cabecera es solo el logo. */}
        <p className="home-owner home-rise md:hidden" style={{ '--i': 4 } as CSSProperties}>
          ¿Tenés un complejo? <Link href="/para-complejos">Sumalo a TurnoGol</Link>
        </p>
      </section>
    </div>
  )
}
