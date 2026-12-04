// @vitest-environment happy-dom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SlideToConfirm } from '@/components/actions/slide-to-confirm'

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))

/** `matchMedia('(pointer: fine)')`: con mouse el deslizable es un botón de un clic. */
function stubPointer(fine: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: fine && query === '(pointer: fine)',
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
})

function setup(onConfirm: () => unknown = vi.fn()) {
  render(<SlideToConfirm label="Cobrar $ 12.500" onConfirm={onConfirm as () => Promise<void>} />)
  return screen.getByRole('button', { name: 'Cobrar $ 12.500' })
}

describe('SlideToConfirm', () => {
  it('un toque con el dedo no confirma: muestra "Arrastrá hasta el final"', () => {
    stubPointer(false)
    const onConfirm = vi.fn()
    const btn = setup(onConfirm)
    // Un toque de verdad: `pointerdown` y después el click con `detail: 1` (con teclado es 0).
    fireEvent.pointerDown(btn, { pointerType: 'touch' })
    fireEvent.click(btn, { detail: 1 })
    expect(onConfirm).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Arrastrá hasta el final' })).toBeTruthy()
  })

  it('después de un arrastre que no terminó en click, el primer toque muestra la ayuda', () => {
    vi.useFakeTimers()
    try {
      stubPointer(false)
      const onConfirm = vi.fn()
      const btn = setup(onConfirm)
      const knob = btn.querySelector<HTMLElement>('.size-14')!
      knob.setPointerCapture ??= () => {}
      // Arrastre con el dedo que el navegador cierra sin disparar click (pasa con la captura).
      fireEvent.pointerDown(knob, { pointerType: 'touch', pointerId: 1, clientX: 0 })
      fireEvent.pointerMove(knob, { pointerType: 'touch', pointerId: 1, clientX: 40 })
      fireEvent.pointerUp(knob, { pointerType: 'touch', pointerId: 1, clientX: 40 })
      act(() => {
        vi.advanceTimersByTime(3000)
      })
      expect(screen.queryByRole('button', { name: 'Arrastrá hasta el final' })).toBeNull()

      fireEvent.pointerDown(btn, { pointerType: 'touch' })
      fireEvent.click(btn, { detail: 1 })
      expect(onConfirm).not.toHaveBeenCalled()
      expect(screen.getByRole('button', { name: 'Arrastrá hasta el final' })).toBeTruthy()
    } finally {
      vi.useRealTimers()
    }
  })

  it('un lector de pantalla (click sin pointerdown, doble toque de VoiceOver) confirma', async () => {
    stubPointer(false)
    const onConfirm = vi.fn().mockResolvedValue(undefined)
    const btn = setup(onConfirm)
    await act(async () => {
      fireEvent.click(btn, { detail: 1 })
    })
    expect(onConfirm).toHaveBeenCalledTimes(1)
  })

  it('con mouse, confirmar no corre el círculo (el texto sigue a la vista)', async () => {
    stubPointer(true)
    const btn = setup(vi.fn(() => new Promise<void>(() => {})))
    await act(async () => {
      fireEvent.click(btn, { detail: 1 })
    })
    const knob = btn.querySelector<HTMLElement>('.size-14')!
    expect(knob.style.translate).toBe('0px 0')
  })

  it('con el teclado (Enter / Espacio → click sin puntero) confirma', async () => {
    stubPointer(false)
    const onConfirm = vi.fn().mockResolvedValue({ success: true })
    const btn = setup(onConfirm)
    await act(async () => {
      fireEvent.click(btn, { detail: 0 })
    })
    expect(onConfirm).toHaveBeenCalledTimes(1)
  })

  it('con mouse es un clic: confirma sin arrastrar', async () => {
    stubPointer(true)
    const onConfirm = vi.fn().mockResolvedValue(undefined)
    const btn = setup(onConfirm)
    await act(async () => {
      fireEvent.click(btn, { detail: 1 })
    })
    expect(onConfirm).toHaveBeenCalledTimes(1)
  })

  it('si la acción falla, muestra el error y se puede volver a intentar', async () => {
    stubPointer(true)
    const onConfirm = vi
      .fn()
      .mockResolvedValueOnce({ success: false, error: 'No hay conexión' })
      .mockResolvedValueOnce({ success: true })
    const btn = setup(onConfirm)
    await act(async () => {
      fireEvent.click(btn, { detail: 1 })
    })
    expect(screen.getByRole('alert').textContent).toBe('No hay conexión')
    // Volvió al principio: no quedó trabado en "Procesando…" y acepta otro intento.
    expect(btn.getAttribute('aria-busy')).toBeNull()
    expect(btn.getAttribute('aria-disabled')).toBeNull()
    await act(async () => {
      fireEvent.click(btn, { detail: 1 })
    })
    expect(onConfirm).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('si la acción lanza, no manda a reintentar a ciegas', async () => {
    stubPointer(true)
    const btn = setup(vi.fn().mockRejectedValue(new Error('network')))
    await act(async () => {
      fireEvent.click(btn, { detail: 1 })
    })
    expect(screen.getByRole('alert').textContent).toMatch(/Revisá antes de volver a intentar/)
  })

  it('con la acción corriendo afuera dice "Procesando…" y no el tilde, solo el que se usó', async () => {
    stubPointer(true)
    const { rerender } = render(
      <>
        <SlideToConfirm label="Cobrar Equipo 1" onConfirm={() => undefined} />
        <SlideToConfirm label="Cobrar Equipo 2" onConfirm={() => undefined} />
      </>,
    )
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Cobrar Equipo 1' }), { detail: 1 })
    })
    rerender(
      <>
        <SlideToConfirm label="Cobrar Equipo 1" pending onConfirm={() => undefined} />
        <SlideToConfirm label="Cobrar Equipo 2" pending onConfirm={() => undefined} />
      </>,
    )
    const busy = screen.getByRole('button', { name: 'Procesando…' })
    expect(busy.getAttribute('aria-busy')).toBe('true')
    // El otro no se tocó: sigue diciendo lo suyo.
    expect(
      screen.getByRole('button', { name: 'Cobrar Equipo 2' }).getAttribute('aria-busy'),
    ).toBeNull()
  })

  it('deshabilitado no confirma', async () => {
    stubPointer(true)
    const onConfirm = vi.fn()
    render(<SlideToConfirm label="Cobrar" disabled onConfirm={onConfirm} />)
    const btn = screen.getByRole('button', { name: 'Cobrar' })
    await act(async () => {
      fireEvent.click(btn, { detail: 0 })
    })
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('mide 48 px o más en el teléfono y 40 px con mouse', () => {
    stubPointer(false)
    const btn = setup()
    expect(btn.className).toMatch(/\bh-16\b/)
    expect(btn.className).toMatch(/\bpointer-fine:h-10\b/)
  })
})
