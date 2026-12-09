import {
  BeerBottleIcon,
  CarIcon,
  DoorOpenIcon,
  FireIcon,
  LightbulbIcon,
  ShowerIcon,
  UmbrellaIcon,
  WifiHighIcon,
} from '@phosphor-icons/react/ssr'
import type { Icon } from '@phosphor-icons/react'

/**
 * Config compartida de amenities/servicios del complejo.
 * `tenants.amenities` es un JSONB `Record<string, boolean>` con estas claves.
 * Fuente única de label + ícono para tarjetas, perfil y filtros.
 */
export type AmenityKey =
  | 'duchas'
  | 'estacionamiento'
  | 'bar'
  | 'parrilla'
  | 'vestuario'
  | 'wifi'
  | 'techado'
  | 'iluminacion'

export const AMENITIES: Record<AmenityKey, { label: string; Icon: Icon }> = {
  techado: { label: 'Techado', Icon: UmbrellaIcon },
  iluminacion: { label: 'Iluminación', Icon: LightbulbIcon },
  estacionamiento: { label: 'Estacionamiento', Icon: CarIcon },
  duchas: { label: 'Duchas', Icon: ShowerIcon },
  vestuario: { label: 'Vestuario', Icon: DoorOpenIcon },
  parrilla: { label: 'Parrilla', Icon: FireIcon },
  bar: { label: 'Bar', Icon: BeerBottleIcon },
  wifi: { label: 'WiFi', Icon: WifiHighIcon },
}

/** Orden de presentación (los más relevantes para elegir cancha primero). */
const AMENITY_ORDER: AmenityKey[] = [
  'techado',
  'iluminacion',
  'estacionamiento',
  'duchas',
  'vestuario',
  'parrilla',
  'bar',
  'wifi',
]

/** Devuelve las claves de amenities activas (=== true) en orden de presentación. */
export function activeAmenities(
  amenities: Record<string, boolean> | null | undefined,
): AmenityKey[] {
  if (!amenities) return []
  return AMENITY_ORDER.filter((k) => amenities[k] === true)
}
