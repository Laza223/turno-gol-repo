'use client'

import Image from 'next/image'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import FavoriteButton from '@/components/public/FavoriteButton'
import { buildFichaHref } from '@/lib/booking/reserve-url'
import { formatArs, formatDayHeader } from '@/lib/format'
import { ArrowRightIcon, MapPinIcon } from '@phosphor-icons/react/ssr'
import type { SearchZona } from '@/components/site/HeroSearch'
import type { AvailabilityResponse } from '@/modules/tenants/public.service'
import type { PublicTenantCard } from '@/modules/tenants/search.service'
import { todayART } from '@/shared/time/art-date'
import { formatsLabel } from '@/lib/formats-label'
import { freeTimes, pickWindowComplexes } from './nearby'

/** Alcanza para juntar 3 con reserva online aunque algunos de la localidad no la tengan. */
const SEARCH_LIMIT = 8
const SLOTS_PER_CARD = 4
const ALL_FORMATS: number[] = []

type Card = PublicTenantCard & {
  /** `undefined` mientras carga; `null` si no cargó (no es lo mismo que "no hay"). */
  times?: string[] | null
}

type WindowState = { key: string; cards: Card[] } | null

async function loadTimes(slug: string, date: string, formats: number[]): Promise<string[] | null> {
  try {
    const res = await fetch(`/api/public/availability?${new URLSearchParams({ slug, date })}`)
    if (!res.ok) return null
    const data = (await res.json()) as AvailabilityResponse
    const courts = data.courts.filter((c) => !formats.length || formats.includes(c.format))
    return freeTimes({ ...data, courts }, SLOTS_PER_CARD)
  } catch {
    return null
  }
}

/** Solo complejos reales con reserva online. Hasta tres consultas de disponibilidad por búsqueda. */
export function ComplexWindow({
  zona,
  day = '',
  formats = ALL_FORMATS,
}: {
  zona: SearchZona | null
  day?: string
  formats?: number[]
}) {
  const key = JSON.stringify([zona, day, formats])
  const [state, setState] = useState<WindowState>(null)

  useEffect(() => {
    if (!zona) return
    let cancelled = false
    const controller = new AbortController()
    const load = async () => {
      try {
        const params = new URLSearchParams({ city: zona.city, limit: String(SEARCH_LIMIT) })
        if (zona.province) params.set('province', zona.province)
        if (formats.length) params.set('formats', formats.join(','))
        const res = await fetch(`/api/public/search?${params}`, { signal: controller.signal })
        if (!res.ok) throw new Error(String(res.status))
        const { results = [] } = (await res.json()) as { results?: PublicTenantCard[] }
        const picked = pickWindowComplexes(results).slice(
          0,
          window.matchMedia('(width < 40rem)').matches ? 2 : 3,
        )
        if (cancelled) return
        setState({ key, cards: picked })
        const date = day || todayART()
        const times = await Promise.all(picked.map((t) => loadTimes(t.slug, date, formats)))
        if (!cancelled) setState({ key, cards: picked.map((t, i) => ({ ...t, times: times[i] })) })
      } catch {
        if (!cancelled) setState({ key, cards: [] })
      }
    }
    const timer = setTimeout(() => void load(), 180)
    return () => {
      cancelled = true
      clearTimeout(timer)
      controller.abort()
    }
  }, [zona, day, formats, key])

  // Lo de otra localidad no se muestra mientras llega lo nuevo.
  if (!zona || !state || state.key !== key || state.cards.length === 0) return null

  const params = new URLSearchParams({ city: zona.city })
  if (zona.province) params.set('province', zona.province)
  if (day) params.set('day', day)
  if (formats.length) params.set('formats', formats.join(','))
  const label = day ? formatDayHeader(day) : 'hoy'
  return (
    <section
      aria-label={`Complejos de ${zona.city} con sus horarios libres de ${label}`}
      className="home-win home-rise"
    >
      <div className="home-win__bar">
        <h2>Canchas {day ? `para el ${label}` : 'de hoy'}</h2>
        <Link href={`/explorar?${params}`}>
          Ver todas <ArrowRightIcon aria-hidden />
        </Link>
      </div>
      <ul className="home-cards">
        {state.cards.map((t) => {
          const selection = {
            date: day || undefined,
            formato: formats.length === 1 ? formats[0] : null,
          }
          return (
            <li key={t.id} className="home-card">
              <div className="home-card__ph">
                {t.coverUrl ? (
                  <Image
                    src={t.coverUrl}
                    alt=""
                    fill
                    sizes="(width >= 1024px) 400px, (width >= 640px) 46vw, 92vw"
                  />
                ) : (
                  <span>{t.name.slice(0, 2).toUpperCase()}</span>
                )}
                {t.courtFormats.length > 0 && <small>{formatsLabel(t.courtFormats)}</small>}
                <FavoriteButton tenantId={t.id} className="absolute right-3 top-3 z-20" />
              </div>
              <div className="home-card__line">
                <h3>
                  <Link href={buildFichaHref(t.slug, selection)}>{t.name}</Link>
                </h3>
                {t.fromPriceCents != null && (
                  <span>
                    Desde <b>{formatArs(t.fromPriceCents)}</b>
                  </span>
                )}
              </div>
              <p>
                <MapPinIcon aria-hidden />
                {t.city}
              </p>
              <div className="home-slots">
                {t.times?.map((time) => (
                  <Link
                    key={time}
                    aria-label={`${t.name} a las ${time}`}
                    href={buildFichaHref(t.slug, { ...selection, hora: time })}
                  >
                    {time}
                  </Link>
                ))}
                {t.times?.length === 0 && (
                  <span>Sin horarios libres {day ? 'ese día' : 'hoy'}.</span>
                )}
                {t.times === null && <span>Ver horarios en la ficha</span>}
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
