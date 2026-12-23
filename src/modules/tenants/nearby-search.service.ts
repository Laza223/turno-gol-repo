import { searchLocalities } from '@/modules/geo/localities.service'
import { searchPublicTenants, type CityCount, type SearchResult } from './search.service'

/** ¿La localidad pedida tiene complejos publicados? Sin localidad no hay nada que desmentir. */
export function isKnownCity(
  cities: CityCount[],
  city: string | undefined,
  province: string | undefined,
): boolean {
  return !city || cities.some((c) => c.city === city && (!province || c.province === province))
}

/**
 * Una localidad sin complejos no es un callejón: se muestran los más cercanos. El origen sale de
 * `lat`/`lng`; un link viejo no los trae y se resuelven acá con el dataset de localidades.
 * La usan `/explorar` y la búsqueda de la app: quien llama decide CUÁNDO corresponde.
 */
export async function findNearbyTenants(args: {
  city: string
  province: string | undefined
  lat: number | undefined
  lng: number | undefined
  formats: number[]
  limit: number
}): Promise<SearchResult | null> {
  let { lat, lng } = args
  if (lat === undefined || lng === undefined) {
    const origin = searchLocalities(`${args.city} ${args.province ?? ''}`, { limit: 5 }).find(
      (l) => l.lat !== null && l.lng !== null,
    )
    lat = origin?.lat ?? undefined
    lng = origin?.lng ?? undefined
  }
  if (lat === undefined || lng === undefined) return null
  const near = await searchPublicTenants({
    formats: args.formats,
    lat,
    lng,
    sort: 'distance',
    limit: args.limit,
    offset: 0,
  })
  return near.results.length > 0 ? near : null
}
