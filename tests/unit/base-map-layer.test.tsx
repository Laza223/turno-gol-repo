// @vitest-environment happy-dom
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * El fondo del mapa: OpenFreeMap con MapLibre y, si no carga, los tiles de OSM. Se mockean
 * Leaflet y MapLibre (no hay WebGL ni red acá) y se mira qué decide el componente.
 */

type Handler = () => void
const glMap = {
  handlers: new Map<string, Handler>(),
  once(event: string, fn: Handler) {
    this.handlers.set(event, fn)
  },
  on(event: string, fn: Handler) {
    this.handlers.set(event, fn)
  },
  off: vi.fn(),
  emit(event: string) {
    this.handlers.get(event)?.()
  },
}
const layer = { addTo: vi.fn(), getMaplibreMap: () => glMap, remove: vi.fn() }
layer.addTo.mockReturnValue(layer)
const maplibreGL = vi.fn((_options: { style: string }) => layer)

vi.mock('maplibre-gl/dist/maplibre-gl.css', () => ({}))
vi.mock('maplibre-gl', () => ({ setWorkerUrl: vi.fn() }))
vi.mock('@maplibre/maplibre-gl-leaflet', () => ({
  maplibreGL: (options: { style: string }) => maplibreGL(options),
}))
vi.mock('react-leaflet', () => ({
  useMap: () => ({}),
  TileLayer: ({ url }: { url: string }) => <div data-testid="fallback" data-url={url} />,
}))

import BaseMapLayer, { BASE_MAP_STYLE_URL } from '@/components/maps/BaseMapLayer'

function withWebGL2(available: boolean) {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(((kind: string) =>
    kind === 'webgl2' && available ? {} : null) as HTMLCanvasElement['getContext'])
}

beforeEach(() => {
  glMap.handlers.clear()
  maplibreGL.mockClear()
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('BaseMapLayer', () => {
  it('con WebGL2 pinta OpenFreeMap y no pide los tiles de OSM', () => {
    withWebGL2(true)
    const { queryByTestId } = render(<BaseMapLayer />)
    expect(maplibreGL).toHaveBeenCalledWith({ style: BASE_MAP_STYLE_URL })
    expect(queryByTestId('fallback')).toBeNull()
  })

  it('sin WebGL2 va directo a los tiles de OSM, sin subdominios', () => {
    withWebGL2(false)
    const { getByTestId } = render(<BaseMapLayer />)
    expect(maplibreGL).not.toHaveBeenCalled()
    expect(getByTestId('fallback').dataset.url).toBe(
      'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    )
  })

  it('si el estilo no llega (error antes de cargar), cae al respaldo y suelta MapLibre', () => {
    withWebGL2(true)
    const { getByTestId } = render(<BaseMapLayer />)
    act(() => glMap.emit('error'))
    expect(getByTestId('fallback')).toBeTruthy()
    expect(layer.remove).toHaveBeenCalled()
  })

  it('un tile que falla después de cargar no tumba el mapa', () => {
    withWebGL2(true)
    const { queryByTestId } = render(<BaseMapLayer />)
    act(() => {
      glMap.emit('load')
      glMap.emit('error')
    })
    expect(queryByTestId('fallback')).toBeNull()
  })
})
