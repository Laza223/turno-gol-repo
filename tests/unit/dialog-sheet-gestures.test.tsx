// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

/**
 * Deslizar la hoja hacia abajo cierra por el mismo camino que la X (molde de modales,
 * `docs/decisions/2026-12-04-molde-modales.md`): si el modal no se deja cerrar (un cobro
 * viajando, una venta sin confirmar), el gesto no lo saltea y la hoja vuelve a su lugar.
 */

const SHEET_HEIGHT = 600

function mockPhone(isPhone: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: isPhone && query.includes('max-width'),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  )
}

/** Como un modal de cobro: con `locked`, ignora el pedido de cerrar (el guard de un cobro viajando). */
function Sheet({ locked = false, onOpenChange }: { locked?: boolean; onOpenChange?: () => void }) {
  const [open, setOpen] = useState(true)
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange?.()
        if (!next && locked) return
        setOpen(next)
      }}
    >
      <DialogContent>
        <DialogHeader start={<button type="button">Menú</button>}>
          <DialogTitle>Cobrar</DialogTitle>
        </DialogHeader>
        <DialogBody>Contenido</DialogBody>
      </DialogContent>
    </Dialog>
  )
}

/** Arrastra `dy` px hacia abajo en `ms` milisegundos. */
function drag(from: Element, dy: number, ms = 1) {
  const now = vi.spyOn(performance, 'now')
  now.mockReturnValue(0)
  fireEvent.pointerDown(from, { pointerId: 1, button: 0, clientY: 100 })
  fireEvent.pointerMove(from, { pointerId: 1, clientY: 100 + dy })
  now.mockReturnValue(ms)
  fireEvent.pointerUp(from, { pointerId: 1, clientY: 100 + dy })
  now.mockRestore()
}

const title = () => screen.getByRole('heading', { name: 'Cobrar' })
const sheet = () => screen.getByRole('dialog', { name: 'Cobrar' })

beforeEach(() => {
  // happy-dom no implementa la captura del puntero ni mide alturas.
  HTMLElement.prototype.setPointerCapture = vi.fn()
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(SHEET_HEIGHT)
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('hoja del molde: deslizar para cerrar', () => {
  it('en el teléfono, deslizar la cabecera más de un tercio la cierra', async () => {
    mockPhone(true)
    render(<Sheet />)

    drag(title(), SHEET_HEIGHT / 3 + 50, 1000)

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('si el modal no se deja cerrar, sigue abierto y la hoja vuelve a su lugar', async () => {
    mockPhone(true)
    const onOpenChange = vi.fn()
    render(<Sheet locked onOpenChange={onOpenChange} />)

    drag(title(), SHEET_HEIGHT / 3 + 50, 1000)

    // Pidió cerrar por el camino de la X y el guard dijo que no.
    expect(onOpenChange).toHaveBeenCalledTimes(1)
    expect(sheet()).toHaveStyle({ transform: `translateY(${SHEET_HEIGHT / 3 + 50}px)` })
    await waitFor(() => expect(sheet().style.transform).toBe(''))
    expect(sheet()).toBeInTheDocument()
  })

  it('un arrastre corto y lento vuelve a su lugar sin pedir cerrar', async () => {
    mockPhone(true)
    const onOpenChange = vi.fn()
    render(<Sheet onOpenChange={onOpenChange} />)

    // 100 px en un segundo: ni un tercio del alto ni un tirón.
    drag(title(), 100, 1000)

    expect(onOpenChange).not.toHaveBeenCalled()
    expect(sheet().style.transform).toBe('')
  })

  it('un tirón rápido cierra aunque sea corto', async () => {
    mockPhone(true)
    render(<Sheet />)

    drag(title(), 80, 50)

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('arrancar sobre un botón de la cabecera no arrastra', () => {
    mockPhone(true)
    const onOpenChange = vi.fn()
    render(<Sheet onOpenChange={onOpenChange} />)

    drag(screen.getByRole('button', { name: 'Menú' }), 400, 50)

    expect(onOpenChange).not.toHaveBeenCalled()
  })

  it('arrancar en el cuerpo no arrastra (ahí se scrollea)', () => {
    mockPhone(true)
    const onOpenChange = vi.fn()
    render(<Sheet onOpenChange={onOpenChange} />)

    drag(screen.getByText('Contenido'), 400, 50)

    expect(onOpenChange).not.toHaveBeenCalled()
  })

  it('en la compu no hay gesto', () => {
    mockPhone(false)
    const onOpenChange = vi.fn()
    render(<Sheet onOpenChange={onOpenChange} />)

    drag(title(), 400, 50)

    expect(onOpenChange).not.toHaveBeenCalled()
  })
})

describe('hoja del molde: el teclado', () => {
  function mockViewport({ height, scale }: { height: number; scale: number }) {
    vi.stubGlobal('visualViewport', {
      height,
      scale,
      offsetTop: 0,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })
  }

  it('sube la hoja lo que tapa el teclado', () => {
    mockPhone(true)
    mockViewport({ height: window.innerHeight - 300, scale: 1 })
    render(<Sheet />)

    expect(sheet().style.getPropertyValue('--dialog-kb')).toBe('300px')
  })

  it('con la pantalla ampliada con dos dedos no lo toma como teclado', () => {
    mockPhone(true)
    mockViewport({ height: window.innerHeight / 2, scale: 2 })
    render(<Sheet />)

    expect(sheet().style.getPropertyValue('--dialog-kb')).toBe('0px')
    expect(sheet().style.getPropertyValue('--dialog-vh')).toBe(`${window.innerHeight}px`)
  })
})
