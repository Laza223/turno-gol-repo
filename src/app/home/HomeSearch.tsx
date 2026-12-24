'use client'

import { useState, type CSSProperties } from 'react'
import HeroSearch, { type SearchZona } from '@/components/site/HeroSearch'
import type { CityCount } from '@/modules/tenants/search.service'
import { ComplexWindow } from './ComplexWindow'
import { DailyGameLink } from './DailyGameLink'

/**
 * El buscador del hero, la puerta al juego del día pegada debajo y la ventana con los complejos de la
 * localidad que muestra el buscador. Buscador y ventana leen la misma localidad: la ventana cambia
 * cuando el jugador elige otra.
 */
export function HomeSearch({ cities }: { cities: CityCount[] }) {
  const [formats, setFormats] = useState<number[]>([])
  const [zona, setZona] = useState<SearchZona | null>(null)
  return (
    <>
      <div className="home-search home-rise" style={{ '--i': 2 } as CSSProperties}>
        <HeroSearch cities={cities} onZonaChange={setZona} onFormatsChange={setFormats} reflejo />
      </div>
      <DailyGameLink />
      <ComplexWindow zona={zona} formats={formats} />
    </>
  )
}
