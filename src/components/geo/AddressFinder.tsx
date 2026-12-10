'use client'

import dynamic from 'next/dynamic'
import { useRef, useState, type KeyboardEvent } from 'react'
import {
  ArrowSquareOutIcon,
  CheckCircleIcon,
  CrosshairIcon,
  MagnifyingGlassIcon,
  MapPinIcon,
} from '@phosphor-icons/react/ssr'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { buildDirectionsHref } from '@/lib/booking/directions'
import { cn } from '@/lib/utils'
import type {
  GeoAddress,
  GeoAddressesResponse,
  GeoLocality,
  GeoReverse,
  PickedAddress,
} from '@/modules/geo/geo.types'
import { resolveMapCenter } from '@/shared/geo/argentina'
import LocalityPicker from './LocalityPicker'
import {
  CURRENT_PLACE_MESSAGES,
  useCurrentPlace,
  type CurrentPlaceState,
} from './use-current-place'

// Leaflet toca window: solo en cliente.
const LocationPicker = dynamic(() => import('@/components/maps/LocationPicker'), {
  ssr: false,
  loading: () => (
    <div
      role="status"
      className="h-64 w-full animate-pulse rounded-xl border border-border bg-muted"
      aria-busy="true"
      aria-label="Cargando mapa"
    />
  ),
})

type FieldNames = {
  address: string
  city: string
  province: string
  latitude: string
  longitude: string
  locationIsApproximate: string
}

const DEFAULT_NAMES: FieldNames = {
  address: 'address',
  city: 'city',
  province: 'province',
  latitude: 'latitude',
  longitude: 'longitude',
  locationIsApproximate: 'locationIsApproximate',
}

// Con más error que esto, el GPS no marca la entrada: se pide tocar el mapa.
const GPS_GOOD_ENOUGH_METERS = 100
const MIN_ADDRESS_LENGTH = 3

type SearchState = 'idle' | 'loading' | 'done' | 'degraded' | 'error'
/**
 * Punto marcado (GPS, mapa, una dirección encontrada o el guardado). Sin esto, el centro de la
 * localidad. `exact: false` = GPS impreciso: se guarda, pero como aproximado hasta que el dueño lo
 * toque, así "Cómo llegar" usa la dirección escrita en vez de un punto a cientos de metros.
 */
type Point = {
  lat: number
  lng: number
  source: 'gps' | 'map' | 'search' | 'saved'
  exact: boolean
}
type FlyTarget = { lat: number; lng: number; zoom: number }

type Props = {
  idPrefix: string
  /** Valor inicial (revisita): si está completo, arranca en la tarjeta resumen. */
  value?: PickedAddress | null
  /** `null` mientras falte la localidad o la dirección. */
  onChange?: (value: PickedAddress | null) => void
  /** Para usarlo dentro de un `<form>`: `true` = nombres por defecto, o los nombres a usar. */
  names?: boolean | FieldNames
  /** Muestra el mapa para marcar la entrada (alta y Configuración). */
  showMap?: boolean
  inputClassName?: string
  className?: string
}

function isComplete(v: PickedAddress | null | undefined): v is PickedAddress {
  return Boolean(v?.address.trim() && v.city.trim() && v.province.trim())
}

function isAddressesResponse(body: unknown): body is GeoAddressesResponse {
  return (
    typeof body === 'object' &&
    body !== null &&
    'results' in body &&
    Array.isArray((body as { results: unknown }).results)
  )
}

function toLocality(place: GeoReverse): GeoLocality {
  return {
    city: place.city,
    province: place.province,
    department: place.department,
    lat: place.lat,
    lng: place.lng,
    source: 'dataset',
  }
}

/** El punto guardado es exacto si hay coordenadas y no son el centro de la localidad. */
function initialPoint(v: PickedAddress | null): Point | null {
  if (!v || v.latitude === null || v.longitude === null || v.locationIsApproximate) return null
  return { lat: v.latitude, lng: v.longitude, source: 'saved', exact: true }
}

type Draft = { locality: GeoLocality | null; street: string; point: Point | null }

/** Lo que se guarda con lo que hay en pantalla. `null` mientras falte la localidad o la dirección. */
function toPicked({ locality, street, point }: Draft): PickedAddress | null {
  const text = street.trim()
  if (!locality || text.length < MIN_ADDRESS_LENGTH) return null
  const center =
    locality.lat != null && locality.lng != null ? { lat: locality.lat, lng: locality.lng } : null
  const where = point ?? center
  return {
    address: text,
    city: locality.city,
    province: locality.province,
    latitude: where?.lat ?? null,
    longitude: where?.lng ?? null,
    locationIsApproximate: where !== null && !(point?.exact ?? false),
  }
}

/** Buscador opcional de calle y altura (Georef + OpenStreetMap). */
function useAddressSearch() {
  const [state, setState] = useState<SearchState>('idle')
  const [candidates, setCandidates] = useState<GeoAddress[]>([])
  const controller = useRef<AbortController | null>(null)

  function reset() {
    controller.current?.abort()
    setState('idle')
    setCandidates([])
  }

  async function search(locality: GeoLocality | null, street: string) {
    const text = street.trim()
    if (text.length < MIN_ADDRESS_LENGTH || !locality) return
    controller.current?.abort()
    const mine = new AbortController()
    controller.current = mine
    setCandidates([])
    setState('loading')
    const params = new URLSearchParams({
      street: text,
      city: locality.city,
      province: locality.province,
    })
    if (locality.department) params.set('department', locality.department)
    try {
      const res = await fetch(`/api/public/geo/direcciones?${params.toString()}`, {
        signal: mine.signal,
      })
      if (!res.ok) return setState('error')
      const body: unknown = await res.json()
      if (!isAddressesResponse(body)) return setState('error')
      setCandidates(body.results)
      setState(body.degraded ? 'degraded' : 'done')
    } catch {
      if (!mine.signal.aborted) setState('error')
    }
  }

  return { state, candidates, search, reset }
}

function HiddenFields({ names, picked }: { names: FieldNames; picked: PickedAddress | null }) {
  return (
    <>
      <input type="hidden" name={names.address} value={picked?.address ?? ''} />
      <input type="hidden" name={names.city} value={picked?.city ?? ''} />
      <input type="hidden" name={names.province} value={picked?.province ?? ''} />
      <input type="hidden" name={names.latitude} value={picked?.latitude ?? ''} />
      <input type="hidden" name={names.longitude} value={picked?.longitude ?? ''} />
      <input
        type="hidden"
        name={names.locationIsApproximate}
        value={picked?.locationIsApproximate ? '1' : '0'}
      />
    </>
  )
}

/** "Probá cómo llega un jugador": la misma URL que va a abrir el jugador. */
function TestDirectionsLink({ picked }: { picked: PickedAddress | null }) {
  const href = picked ? buildDirectionsHref(picked) : null
  if (!href) return null
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-foreground underline underline-offset-4"
    >
      <ArrowSquareOutIcon className="h-4 w-4" aria-hidden />
      Probá cómo llega un jugador
    </a>
  )
}

function AddressSummary({ picked, onEdit }: { picked: PickedAddress; onEdit: () => void }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-border p-4">
      <MapPinIcon className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-base font-semibold text-foreground">{picked.address}</p>
        <p className="text-sm text-muted-foreground">
          {picked.city}, {picked.province}
        </p>
        {picked.latitude === null || picked.locationIsApproximate ? (
          <p className="mt-1 text-sm text-muted-foreground">Sin punto marcado en el mapa.</p>
        ) : null}
      </div>
      <Button type="button" variant="ghost" className="min-h-11 shrink-0" onClick={onEdit}>
        Cambiar
      </Button>
    </div>
  )
}

function SearchResults({
  state,
  candidates,
  onChoose,
}: {
  state: SearchState
  candidates: GeoAddress[]
  onChoose: (c: GeoAddress) => void
}) {
  return (
    <>
      <div aria-live="polite" className="text-sm text-muted-foreground">
        {state === 'done' && candidates.length === 0 && (
          <p>No la encontramos, pero igual sirve. Marcá la entrada en el mapa.</p>
        )}
        {(state === 'degraded' || state === 'error') && (
          <p>No pudimos buscar ahora. Igual sirve como la escribiste.</p>
        )}
      </div>
      {candidates.length > 0 && (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
          {candidates.map((c) => (
            <li key={c.label}>
              <button
                type="button"
                onClick={() => onChoose(c)}
                className="flex min-h-12 w-full items-center gap-3 px-4 py-2.5 text-left text-base text-foreground hover:bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring md:text-sm"
              >
                <MapPinIcon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                {c.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

function mapHint(point: Point | null): string {
  if (point === null) {
    return 'Tocá el mapa justo en la entrada. Si no lo marcás, "Cómo llegar" busca la dirección que escribiste.'
  }
  return point.exact
    ? 'Si no está justo en la entrada, arrastralo.'
    : 'El GPS marcó con poca precisión: tocá el mapa o arrastrá el punto hasta la entrada.'
}

function EntranceMap({
  id,
  locality,
  point,
  flyTo,
  onPick,
}: {
  id: string
  locality: GeoLocality | null
  point: Point | null
  flyTo: FlyTarget | null
  onPick: (lat: number, lng: number) => void
}) {
  const view =
    point !== null
      ? { center: [point.lat, point.lng] as [number, number], zoom: 17 }
      : locality?.lat != null && locality.lng != null
        ? { center: [locality.lat, locality.lng] as [number, number], zoom: 14 }
        : resolveMapCenter(locality?.province ?? '', null, null)
  return (
    <div className="space-y-2" id={id}>
      <p className="text-sm font-medium text-foreground">Entrada del complejo</p>
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {mapHint(point)}
      </p>
      <LocationPicker
        latitude={point?.lat ?? null}
        longitude={point?.lng ?? null}
        fallbackCenter={view.center}
        fallbackZoom={view.zoom}
        flyTo={flyTo}
        onPick={onPick}
      />
      {point?.exact && (
        <p className="flex items-center gap-2 text-sm text-foreground">
          <CheckCircleIcon className="h-4 w-4 text-emerald-600" aria-hidden />
          Punto marcado
        </p>
      )}
    </div>
  )
}

/** En la revisita, un punto aproximado ES el centro de la localidad: se conserva como tal. */
function initialLocality(value: PickedAddress | null): GeoLocality | null {
  if (!value?.city || !value.province) return null
  return {
    city: value.city,
    province: value.province,
    lat: value.locationIsApproximate ? value.latitude : null,
    lng: value.locationIsApproximate ? value.longitude : null,
    source: 'manual',
  }
}

function resolveFieldNames(names: Props['names']): FieldNames | null {
  if (!names) return null
  return names === true ? DEFAULT_NAMES : names
}

function sameLocality(a: GeoLocality | null, b: GeoLocality | null): boolean {
  return a !== null && b !== null && a.city === b.city && a.province === b.province
}

/** El punto del GPS: exacto solo si el error es chico; si no, aproximado hasta que lo ajusten. */
function gpsPoint(found: GeoReverse, accuracyMeters: number): Point {
  return {
    lat: found.lat,
    lng: found.lng,
    source: 'gps',
    exact: accuracyMeters <= GPS_GOOD_ENOUGH_METERS,
  }
}

/** Lo que ya escribió el dueño manda sobre la calle que adivina el servicio. */
function streetAfterGps(typed: string, found: GeoReverse): string {
  return typed.trim() ? typed : (found.address?.trim() ?? '')
}

/**
 * El punto de una dirección encontrada es de ESA dirección: corregir la calle lo invalida. El del
 * GPS, el mapa o el guardado es la entrada y se queda.
 */
function pointAfterStreetEdit(point: Point | null): Point | null {
  return point?.source === 'search' ? null : point
}

function locateFailure(status: CurrentPlaceState['status']): string | null {
  return status === 'idle' || status === 'locating' || status === 'found'
    ? null
    : CURRENT_PLACE_MESSAGES[status]
}

function GpsButton({
  status,
  onClick,
}: {
  status: CurrentPlaceState['status']
  onClick: () => void
}) {
  const failure = locateFailure(status)
  return (
    <div className="space-y-2">
      <Button
        type="button"
        variant="outline"
        className="h-12 w-full text-base"
        onClick={onClick}
        isLoading={status === 'locating'}
      >
        <CrosshairIcon className="mr-2 h-5 w-5" aria-hidden />
        Estoy en el complejo: usar mi ubicación
      </Button>
      <div aria-live="polite" className="text-sm text-muted-foreground">
        {failure && <p>{failure}</p>}
      </div>
    </div>
  )
}

function StreetField({
  id,
  value,
  inputClassName,
  canSearch,
  searching,
  onChange,
  onSearch,
}: {
  id: string
  value: string
  inputClassName?: string
  canSearch: boolean
  searching: boolean
  onChange: (next: string) => void
  onSearch: () => void
}) {
  return (
    <>
      <label htmlFor={id} className="block text-sm font-medium text-foreground">
        Dirección
      </label>
      <p className="text-sm text-muted-foreground">
        Escribila como la conocen tus jugadores. Si no aparece en la búsqueda, igual sirve.
      </p>
      <div className="flex gap-2">
        <Input
          id={id}
          value={value}
          autoComplete="off"
          enterKeyHint="search"
          placeholder="Ej.: Av. Corrientes 1234"
          maxLength={200}
          className={cn('h-11 flex-1 text-base md:text-sm', inputClassName)}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
            // Dentro de un <form>, Enter busca; no envía.
            if (e.key !== 'Enter') return
            e.preventDefault()
            onSearch()
          }}
        />
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          onClick={onSearch}
          isLoading={searching}
          disabled={!canSearch}
        >
          <MagnifyingGlassIcon className="mr-2 h-4 w-4" aria-hidden />
          Buscar
        </Button>
      </div>
    </>
  )
}

/**
 * Dirección del complejo. Tres caminos y ninguno bloquea:
 * 1. "Estoy en el complejo": el GPS del celular marca el punto (y completa la dirección si la
 *    encuentra).
 * 2. Tocar el mapa en la entrada.
 * 3. Escribir la dirección a mano, como la conocen los jugadores. Sin punto marcado se guarda el
 *    centro de la localidad como aproximado y "Cómo llegar" busca la dirección escrita.
 * "Probá cómo llega un jugador" abre lo mismo que va a ver el jugador.
 */
export default function AddressFinder({
  idPrefix,
  value = null,
  onChange,
  names,
  showMap = false,
  inputClassName,
  className,
}: Props) {
  const startValue = isComplete(value) ? value : null
  const [editing, setEditing] = useState(startValue === null)
  const [picked, setPicked] = useState<PickedAddress | null>(startValue)
  // Un punto exacto no se siembra en la localidad (va en `point`): cambiarla no hereda el pin viejo.
  const [locality, setLocality] = useState<GeoLocality | null>(() => initialLocality(value))
  const [street, setStreetState] = useState(value?.address ?? '')
  // Lo último escrito, para el GPS: su respuesta tarda y el dueño puede seguir tipeando mientras.
  const latestStreet = useRef(street)
  const [point, setPoint] = useState<Point | null>(() => initialPoint(startValue))
  const [flyTo, setFlyTo] = useState<FlyTarget | null>(null)
  const search = useAddressSearch()
  const place = useCurrentPlace('address')
  const fieldNames = resolveFieldNames(names)

  function setStreet(next: string) {
    latestStreet.current = next
    setStreetState(next)
  }

  function emit(draft: Draft) {
    const next = toPicked(draft)
    setPicked(next)
    onChange?.(next)
  }

  function flyToPoint(p: Point) {
    setPoint(p)
    setFlyTo({ lat: p.lat, lng: p.lng, zoom: 17 })
  }

  function useMyLocation() {
    place.locate((found, fix) => {
      search.reset()
      const nextLocality = toLocality(found)
      const p = gpsPoint(found, fix.accuracyMeters)
      const nextStreet = streetAfterGps(latestStreet.current, found)
      setLocality(nextLocality)
      setStreet(nextStreet)
      flyToPoint(p)
      emit({ locality: nextLocality, street: nextStreet, point: p })
    })
  }

  function chooseCandidate(c: GeoAddress) {
    search.reset()
    const p: Point = { lat: c.lat, lng: c.lng, source: 'search', exact: true }
    setStreet(c.address)
    flyToPoint(p)
    emit({ locality, street: c.address, point: p })
  }

  function changeLocality(l: GeoLocality | null) {
    // Otra localidad: el punto marcado era de la anterior. La misma (re-elegida): se queda.
    const keep = sameLocality(l, locality) ? point : null
    setLocality(l)
    search.reset()
    setPoint(keep)
    emit({ locality: l, street, point: keep })
  }

  function changeStreet(next: string) {
    const keep = pointAfterStreetEdit(point)
    setStreet(next)
    search.reset()
    setPoint(keep)
    emit({ locality, street: next, point: keep })
  }

  function markOnMap(lat: number, lng: number) {
    const p: Point = { lat, lng, source: 'map', exact: true }
    setPoint(p)
    emit({ locality, street, point: p })
  }

  const hidden = fieldNames && <HiddenFields names={fieldNames} picked={picked} />

  if (!editing && picked) {
    return (
      <div className={cn('space-y-2', className)}>
        {hidden}
        <AddressSummary picked={picked} onEdit={() => setEditing(true)} />
        <TestDirectionsLink picked={picked} />
      </div>
    )
  }

  return (
    <div className={cn('space-y-5', className)}>
      {hidden}
      <GpsButton status={place.state.status} onClick={useMyLocation} />
      <LocalityPicker
        id={`${idPrefix}-locality`}
        label="Localidad"
        value={locality}
        locate={false}
        inputClassName={inputClassName}
        onChange={changeLocality}
      />
      <div className="space-y-2">
        <StreetField
          id={`${idPrefix}-street`}
          value={street}
          inputClassName={inputClassName}
          canSearch={locality !== null && street.trim().length >= MIN_ADDRESS_LENGTH}
          searching={search.state === 'loading'}
          onChange={changeStreet}
          onSearch={() => void search.search(locality, street)}
        />
        {!locality && <p className="text-sm text-muted-foreground">Primero elegí la localidad.</p>}
        <SearchResults
          state={search.state}
          candidates={search.candidates}
          onChoose={chooseCandidate}
        />
      </div>
      {showMap && (locality || point) && (
        <EntranceMap
          id={`${idPrefix}-map`}
          locality={locality}
          point={point}
          flyTo={flyTo}
          onPick={markOnMap}
        />
      )}
      <TestDirectionsLink picked={picked} />
    </div>
  )
}
