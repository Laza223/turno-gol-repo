import Link from 'next/link'
import { artTimeOf } from '@/modules/rival/rival-display'
import { searchDayLabel, searchTitle } from '@/modules/rival/search-display'
import type { SearchListItem } from '@/modules/rival/search.types'

/** Una lista de avisos. `withDay` = el día va en la fila (en Hoy no hay encabezado por día). */
export function SearchRows({
  items,
  now,
  withDay = false,
  applied = [],
}: {
  items: SearchListItem[]
  now: Date
  withDay?: boolean
  /** Los `href` de los avisos a los que ya me postulé. */
  applied?: readonly string[]
}) {
  return (
    <ul>
      {items.map((item) => (
        <li key={item.href}>
          <Link href={item.href} className="rs-fijo-card">
            <span>
              <b>{searchTitle(item, item.clubName)}</b>
              <small>
                {[
                  item.tenantName,
                  withDay
                    ? `${searchDayLabel(item.startsAt, now)} ${artTimeOf(item.startsAt)}`
                    : artTimeOf(item.startsAt),
                  `Fútbol ${item.format}`,
                ].join(' · ')}
              </small>
              {applied.includes(item.href) ? <em>Te postulaste</em> : null}
            </span>
            <i aria-hidden="true">›</i>
          </Link>
        </li>
      ))}
    </ul>
  )
}
