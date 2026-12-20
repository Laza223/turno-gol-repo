import type { Decorator } from '@storybook/nextjs-vite'
import { useEffect, useState } from 'react'
import L from 'leaflet'

/**
 * Las stories que montan un mapa (`ExplorarMap` y lo que lo envuelve,
 * `ExplorarSplitView`) no pueden salir a internet: tráfico de verdad desde el
 * runner de CI, sujeto al rate limiter de un tercero, vuelve la suite
 * no-determinística por construcción. Dos frenos:
 *
 * 1. `BaseMapLayer` pinta el fondo con MapLibre (OpenFreeMap) solo si hay
 *    WebGL2. Acá `getContext('webgl2')` devuelve `null` y el mapa cae al
 *    respaldo de tiles de Leaflet. Se pisa DURANTE el render del decorador,
 *    antes de que monten los hijos: un efecto llegaría tarde, porque los
 *    efectos de los hijos corren primero. Nada más del repo usa WebGL2.
 * 2. Leaflet arma la URL de cada tile en `TileLayer.getTileUrl()`: pisarlo
 *    evita el request (pide con `<img src>`, así que el mock de `withFetch`,
 *    que intercepta `window.fetch`, no lo ve).
 *
 * Ninguno de los dos toca el código de producción.
 */
const BLANK_TILE = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBTAA7'

type GetContext = HTMLCanvasElement['getContext']

// Una sola vez por módulo: StrictMode llama dos veces al inicializador de `useState` y un
// `original` capturado adentro podría ser el ya pisado.
const ORIGINAL_GET_CONTEXT: GetContext = HTMLCanvasElement.prototype.getContext

function blockWebGL2(): () => void {
  HTMLCanvasElement.prototype.getContext = function (
    this: HTMLCanvasElement,
    ...args: Parameters<GetContext>
  ) {
    if (args[0] === 'webgl2') return null
    return ORIGINAL_GET_CONTEXT.apply(this, args)
  } as GetContext
  return () => {
    HTMLCanvasElement.prototype.getContext = ORIGINAL_GET_CONTEXT
  }
}

export const withOfflineTiles: Decorator = (Story) => {
  const [restoreWebGL2] = useState(blockWebGL2)

  useEffect(() => {
    const original = L.TileLayer.prototype.getTileUrl
    L.TileLayer.prototype.getTileUrl = () => BLANK_TILE
    return () => {
      L.TileLayer.prototype.getTileUrl = original
      restoreWebGL2()
    }
  }, [restoreWebGL2])

  return <Story />
}
