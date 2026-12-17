import Image from 'next/image'
import type { CSSProperties } from 'react'
import type { CityCount } from '@/modules/tenants/search.service'
import { HomeEntry } from './HomeEntry'
import { HomeSearch } from './HomeSearch'

export function Hero({ cities }: { cities: CityCount[] }) {
  return (
    <div className="home-stage">
      <HomeEntry />
      <section className="home-hero" aria-labelledby="hero-title">
        <Image
          src="/home-pitch.webp"
          alt=""
          fill
          priority
          sizes="(min-width: 1440px) 1268px, 94vw"
        />
        <h1 id="hero-title" className="home-title">
          <span className="home-title__line" style={{ '--l': 0 } as CSSProperties}>
            <span>¿Dónde</span>
          </span>{' '}
          <span className="home-title__line" style={{ '--l': 1 } as CSSProperties}>
            <em>jugamos?</em>
          </span>
        </h1>
        <p className="home-lead home-rise" style={{ '--i': 1 } as CSSProperties}>
          Mirá los horarios libres y reservá sin comisión.
        </p>
      </section>
      <HomeSearch cities={cities} />
    </div>
  )
}
