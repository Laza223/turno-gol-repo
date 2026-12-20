'use client'

import 'maplibre-gl/dist/maplibre-gl.css'
import { useEffect, useState } from 'react'
import { TileLayer, useMap } from 'react-leaflet'
import { maplibreGL } from '@maplibre/maplibre-gl-leaflet'
import { setWorkerUrl } from 'maplibre-gl'

// MapLibre busca su worker al lado de su propio módulo, y Turbopack no publica ese archivo: sin
// esto el mapa no arranca ("Worker failed to load") y cae siempre al respaldo. Con
// `new URL(…, import.meta.url)` el empaquetador lo emite y la URL queda en nuestro dominio, así
// que el CSP no necesita `blob:` en `worker-src`.
setWorkerUrl(new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).toString())

// El fondo de los dos mapas (resultados y "marcá tu complejo"). Leaflet sigue manejando pines,
// popups y gestos; esto solo pinta el mapa de abajo.
//
// OpenFreeMap: mapa de OpenStreetMap gratis, con uso comercial permitido, sin clave y sin límite,
// pero sin garantía de servicio. Si no carga (caído, o un equipo sin WebGL2, que MapLibre 6
// exige), quedan los tiles de la OSMF: su política deja usarlos con moderación y puede cortarlos
// sin aviso, por eso son el respaldo y no el principal (docs/tecnico/integraciones.md).
export const BASE_MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty'
const FALLBACK_TILES_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const FALLBACK_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'

function supportsWebGL2(): boolean {
  try {
    return document.createElement('canvas').getContext('webgl2') !== null
  } catch {
    return false
  }
}

export default function BaseMapLayer() {
  const map = useMap()
  // Solo corre en el cliente: los dos mapas se cargan con `next/dynamic` y `ssr: false`.
  const [fallback, setFallback] = useState(() => !supportsWebGL2())

  useEffect(() => {
    if (fallback) return
    // Los créditos ("© OpenMapTiles © OpenStreetMap") los toma el conector del estilo.
    const layer = maplibreGL({ style: BASE_MAP_STYLE_URL }).addTo(map)
    const glMap = layer.getMaplibreMap()
    let loaded = false
    // Un error antes de cargar = no llegó el estilo: respaldo. Después de cargar, un tile que
    // falla no tumba el mapa entero.
    const onLoad = () => {
      loaded = true
    }
    const onError = () => {
      if (!loaded) setFallback(true)
    }
    glMap.once('load', onLoad)
    glMap.on('error', onError)
    return () => {
      glMap.off('error', onError)
      glMap.off('load', onLoad)
      layer.remove()
    }
  }, [map, fallback])

  return fallback ? <TileLayer url={FALLBACK_TILES_URL} attribution={FALLBACK_ATTRIBUTION} /> : null
}
