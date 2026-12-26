'use client'

import Link from 'next/link'
import { useState } from 'react'
import { groupByDay, matchesFilter, type SearchFilter } from '@/modules/rival/search-display'
import type { SearchListItem } from '@/modules/rival/search.types'
import { SearchRows } from '../search/SearchRows'
import { BackLink } from '../stadium/BackLink'
import { RivalLogo } from '../stadium/RivalLogo'

const FILTERS: { value: SearchFilter; label: string }[] = [
  { value: 'all', label: 'Todos' },
  { value: 'player', label: 'Jugador' },
  { value: 'goalkeeper', label: 'Arquero' },
  { value: 'rival', label: 'Rival' },
]

/** Todos los avisos (maqueta 4E): los nuevos junto con los partidos abiertos de siempre. */
export function SearchList({
  items,
  now,
  applied = [],
}: {
  items: SearchListItem[]
  now: Date
  /** Los `href` de los avisos a los que ya me postulé. */
  applied?: string[]
}) {
  const [filter, setFilter] = useState<SearchFilter>('all')
  // Un filtro sin nada no se ofrece.
  const filters = FILTERS.filter((f) => items.some((i) => matchesFilter(i, f.value)))
  const groups = groupByDay(
    items.filter((i) => matchesFilter(i, filter)),
    now,
  )

  return (
    <main className="rs-screen">
      <header className="rs-top">
        <div className="flex items-center gap-2">
          <BackLink />
          <RivalLogo />
        </div>
      </header>
      <h1 className="rs-h1">Se busca</h1>

      {items.length === 0 ? (
        <div className="rs-empty">
          <p>No hay avisos por ahora. Si te falta gente, armá el partido y publicalo.</p>
          <div className="grid gap-2">
            <Link href="/rival/armar" className="rs-cta">
              Armar partido
            </Link>
          </div>
        </div>
      ) : (
        <>
          {filters.length > 2 ? (
            <div className="rs-chips" role="group" aria-label="Qué buscan">
              {filters.map((f) => (
                <button
                  key={f.value}
                  type="button"
                  className="rs-pill"
                  aria-pressed={filter === f.value}
                  onClick={() => setFilter(f.value)}
                >
                  {f.label}
                </button>
              ))}
            </div>
          ) : null}
          {groups.map((g) => (
            <section key={g.label} aria-label={g.label}>
              <h2 className="rs-section">{g.label}</h2>
              <SearchRows items={g.items} now={now} applied={applied} />
            </section>
          ))}
        </>
      )}
      <p className="mt-6 text-center">
        <Link href="/rival#avisame" className="rs-link">
          Avisame por mail cuando haya
        </Link>
      </p>
    </main>
  )
}
