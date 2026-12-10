/**
 * "Cómo llegar": abre el recorrido en Google Maps (link común, sin API ni clave).
 *
 * Destino: el punto que marcó el dueño (GPS o mapa). Si el punto es solo el centro de la
 * localidad (`locationIsApproximate`, dirección escrita a mano que ningún buscador encontró),
 * va la dirección escrita: Google la entiende mejor que la plaza del pueblo. Lo que el dueño
 * escribió es lo que ve el jugador. `null` sin punto ni dirección: un link vacío no lleva a
 * ningún lado.
 */
export function buildDirectionsHref(place: {
  address: string
  city: string
  province?: string
  latitude: number | null
  longitude: number | null
  locationIsApproximate?: boolean
}): string | null {
  const hasPoint = place.latitude != null && place.longitude != null
  const hasAddress = place.address.trim() !== ''
  const usePoint = hasPoint && !(place.locationIsApproximate && hasAddress)
  if (!usePoint && !hasAddress) return null
  const destination = usePoint
    ? `${place.latitude},${place.longitude}`
    : encodeURIComponent(
        [place.address, place.city, place.province, 'Argentina']
          .map((part) => part?.trim())
          .filter(Boolean)
          .join(', '),
      )
  return `https://www.google.com/maps/dir/?api=1&destination=${destination}`
}
