// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

vi.mock('@/hooks/use-art-now', () => ({
  computeArtNow: () => ({ date: '2026-12-01' }),
}))

// El diálogo real trae su propio render de la placa: acá solo importa que se abra.
vi.mock('next/dynamic', () => ({
  default: () => (props: { onClose: () => void }) => (
    <div role="dialog" aria-label="Placa">
      <button onClick={props.onClose}>cerrar placa</button>
    </div>
  ),
}))

import { FreeTurnsShareCard } from '@/app/(admin)/dashboard/_components/FreeTurnsShareCard'

const PNG = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: 'image/png' })

type Slot = { time: string; status: 'free' | 'occupied' | 'past' }

/** Disponibilidad pública: una lista de slots por cancha. */
function availabilityResponse(courts: Slot[][]) {
  return new Response(
    JSON.stringify({
      date: '2026-12-01',
      courts: courts.map((slots, i) => ({
        id: `c${i + 1}`,
        slots: slots.map((slot) => ({ ...slot, duration: 60, price: 100 })),
      })),
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  )
}

const free = (...times: string[]): Slot[] => times.map((time) => ({ time, status: 'free' }))

const availabilityMock = vi.fn()
const storyMock = vi.fn()
const trackAction = vi.fn()

function renderCard(refreshKey = 1) {
  return render(
    <FreeTurnsShareCard
      slug="m10"
      bookingAdvanceDays={6}
      trackAction={trackAction}
      refreshKey={refreshKey}
    />,
  )
}

// Bajo `singleThread` (vitest.config.ts) todos los archivos comparten worker: lo
// que este test pisa sin devolver le llega al archivo que corra después.
const originalMatchMedia = window.matchMedia
const originalCreateObjectURL = URL.createObjectURL
const originalRevokeObjectURL = URL.revokeObjectURL
const navigatorBackup = new Map<string, PropertyDescriptor | undefined>()

function setNavigator(props: Record<string, unknown>) {
  for (const [name, value] of Object.entries(props)) {
    if (!navigatorBackup.has(name)) {
      navigatorBackup.set(name, Object.getOwnPropertyDescriptor(navigator, name))
    }
    Object.defineProperty(navigator, name, { value, configurable: true })
  }
}

function setCoarsePointer(coarse: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: coarse && query === '(pointer: coarse)',
    media: query,
  })) as unknown as typeof window.matchMedia
}

beforeEach(() => {
  vi.clearAllMocks()
  availabilityMock.mockImplementation(async () =>
    availabilityResponse([free('20:00', '21:00'), free('21:00')]),
  )
  storyMock.mockImplementation(async () => new Response(PNG, { status: 200 }))
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) =>
    url.startsWith('/api/public/availability') ? availabilityMock(url, init) : storyMock(url, init),
  )
  URL.createObjectURL = vi.fn(() => 'blob:placa')
  URL.revokeObjectURL = vi.fn()
  trackAction.mockResolvedValue({ success: true })
  setCoarsePointer(false)
  setNavigator({ share: undefined, canShare: undefined })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  window.matchMedia = originalMatchMedia
  URL.createObjectURL = originalCreateObjectURL
  URL.revokeObjectURL = originalRevokeObjectURL
  for (const [name, descriptor] of navigatorBackup) {
    if (descriptor) Object.defineProperty(navigator, name, descriptor)
    else Reflect.deleteProperty(navigator, name)
  }
  navigatorBackup.clear()
})

describe('FreeTurnsShareCard', () => {
  it('cuenta los turnos libres de hoy y los lista por hora', async () => {
    renderCard()
    expect(
      await screen.findByRole('heading', { name: 'Quedan 3 turnos libres hoy' }),
    ).toBeInTheDocument()
    const hours = screen.getAllByRole('listitem').map((li) => li.textContent)
    expect(hours).toEqual(['20:00', '21:00'])
    expect(availabilityMock.mock.calls[0][0]).toBe(
      '/api/public/availability?slug=m10&date=2026-12-01',
    )
  })

  it('con un solo turno libre lo dice en singular', async () => {
    availabilityMock.mockImplementation(async () => availabilityResponse([free('23:00')]))
    renderCard()
    expect(
      await screen.findByRole('heading', { name: 'Queda 1 turno libre hoy' }),
    ).toBeInTheDocument()
  })

  it('más horas de las que entran en la imagen se resumen', async () => {
    availabilityMock.mockImplementation(async () =>
      availabilityResponse([free('18:00', '19:00', '20:00', '21:00', '22:00', '23:00')]),
    )
    renderCard()
    expect(await screen.findByText('y 2 más')).toBeInTheDocument()
    expect(screen.getAllByRole('listitem')).toHaveLength(5)
  })

  it('sin turnos libres no se dibuja y no pide la imagen', async () => {
    availabilityMock.mockImplementation(async () =>
      availabilityResponse([
        [
          { time: '18:00', status: 'past' },
          { time: '19:00', status: 'occupied' },
        ],
      ]),
    )
    const { container } = renderCard()
    await waitFor(() => expect(availabilityMock).toHaveBeenCalled())
    await waitFor(() => expect(container).toBeEmptyDOMElement())
    expect(storyMock).not.toHaveBeenCalled()
  })

  it('en la computadora descarga la imagen ya armada y lo mide', async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    renderCard()
    fireEvent.click(await screen.findByRole('button', { name: 'Descargar imagen' }))
    expect(click).toHaveBeenCalledTimes(1)
    expect(storyMock.mock.calls[0][0]).toBe('/api/public/story?slug=m10&date=2026-12-01')
    expect(trackAction).toHaveBeenCalledWith({ method: 'download', daysAhead: 0 })
  })

  it('en el teléfono comparte el archivo de un toque', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    setCoarsePointer(true)
    setNavigator({ share, canShare: () => true })
    renderCard()
    fireEvent.click(await screen.findByRole('button', { name: 'Compartir imagen' }))
    await waitFor(() => expect(trackAction).toHaveBeenCalledWith({ method: 'share', daysAhead: 0 }))
    const [{ files }] = share.mock.calls[0] as [{ files: File[] }]
    expect(files[0].name).toBe('turnos-m10-2026-12-01.png')
  })

  it('cerrar el menú de compartir sin elegir no muestra error ni mide', async () => {
    const share = vi.fn().mockRejectedValue(new DOMException('cancelado', 'AbortError'))
    setCoarsePointer(true)
    setNavigator({ share, canShare: () => true })
    renderCard()
    fireEvent.click(await screen.findByRole('button', { name: 'Compartir imagen' }))
    await waitFor(() => expect(share).toHaveBeenCalled())
    expect(screen.queryByRole('alert')).toBeNull()
    expect(trackAction).not.toHaveBeenCalled()
  })

  it('si el menú de compartir falla dice cómo seguir', async () => {
    const share = vi.fn().mockRejectedValue(new Error('roto'))
    setCoarsePointer(true)
    setNavigator({ share, canShare: () => true })
    renderCard()
    fireEvent.click(await screen.findByRole('button', { name: 'Compartir imagen' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/descargá la imagen/i)
  })

  it('el botón de diseño y la miniatura abren el diálogo', async () => {
    renderCard()
    fireEvent.click(await screen.findByRole('button', { name: 'Elegir diseño y horarios' }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'cerrar placa' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Ver la imagen y elegir diseño' }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('al cerrar el diálogo el foco vuelve al botón que lo abrió', async () => {
    renderCard()
    const opener = await screen.findByRole('button', { name: 'Elegir diseño y horarios' })
    fireEvent.click(opener)
    fireEvent.click(screen.getByRole('button', { name: 'cerrar placa' }))
    await waitFor(() => expect(opener).toHaveFocus())
  })

  it('si la imagen no sale queda la cuenta y un botón para armarla', async () => {
    storyMock.mockImplementation(async () => new Response('{}', { status: 500 }))
    renderCard()
    fireEvent.click(await screen.findByRole('button', { name: 'Armar imagen' }))
    expect(screen.getByRole('heading', { name: 'Quedan 3 turnos libres hoy' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ver la imagen y elegir diseño' })).toBeNull()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('si no se puede contar los libres ofrece armar la imagen igual', async () => {
    availabilityMock.mockImplementation(async () => new Response('{}', { status: 500 }))
    renderCard()
    expect(
      await screen.findByRole('heading', { name: 'Turnos libres para tu historia' }),
    ).toBeInTheDocument()
    expect(storyMock).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Armar imagen' }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('vuelve a contar con cada refresco de Hoy y solo repide la imagen si cambió', async () => {
    const { rerender } = renderCard(1)
    await screen.findByRole('button', { name: 'Descargar imagen' })
    expect(storyMock).toHaveBeenCalledTimes(1)

    const again = (key: number) =>
      rerender(
        <FreeTurnsShareCard
          slug="m10"
          bookingAdvanceDays={6}
          trackAction={trackAction}
          refreshKey={key}
        />,
      )

    again(2)
    await waitFor(() => expect(availabilityMock).toHaveBeenCalledTimes(2))
    expect(storyMock).toHaveBeenCalledTimes(1)

    // Se ocupó el de las 20:00: cambia la cuenta y la imagen se pide de nuevo.
    availabilityMock.mockImplementation(async () => availabilityResponse([free('21:00')]))
    again(3)
    expect(
      await screen.findByRole('heading', { name: 'Queda 1 turno libre hoy' }),
    ).toBeInTheDocument()
    await waitFor(() => expect(storyMock).toHaveBeenCalledTimes(2))
  })

  it('un refresco que falla no borra lo que ya mostraba', async () => {
    const { rerender } = renderCard(1)
    await screen.findByRole('heading', { name: 'Quedan 3 turnos libres hoy' })
    availabilityMock.mockImplementation(async () => new Response('{}', { status: 500 }))
    rerender(
      <FreeTurnsShareCard
        slug="m10"
        bookingAdvanceDays={6}
        trackAction={trackAction}
        refreshKey={2}
      />,
    )
    await waitFor(() => expect(availabilityMock).toHaveBeenCalledTimes(2))
    expect(screen.getByRole('heading', { name: 'Quedan 3 turnos libres hoy' })).toBeInTheDocument()
  })
})
