// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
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
 * viajando, una venta sin confirmar), el gesto no lo saltea.
 */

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

function Sheet({ onOpenChange }: { onOpenChange: (open: boolean) => void }) {
  // Controlado y siempre abierto: si el gesto cerrara por su cuenta, el padre no se enteraría.
  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader start={<button type="button">Menú</button>}>
          <DialogTitle>Cobrar</DialogTitle>
        </DialogHeader>
        <DialogBody>Contenido</DialogBody>
      </DialogContent>
    </Dialog>
  )
}

function drag(from: Element, dy: number) {
  fireEvent.pointerDown(from, { pointerId: 1, button: 0, clientY: 100 })
  fireEvent.pointerMove(from, { pointerId: 1, clientY: 100 + dy })
  fireEvent.pointerUp(from, { pointerId: 1, clientY: 100 + dy })
}

beforeEach(() => {
  // happy-dom no implementa la captura del puntero.
  HTMLElement.prototype.setPointerCapture = vi.fn()
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('hoja del molde: deslizar para cerrar', () => {
  it('en el teléfono, deslizar la cabecera pide cerrar por onOpenChange, como la X', () => {
    mockPhone(true)
    const onOpenChange = vi.fn()
    render(<Sheet onOpenChange={onOpenChange} />)

    drag(screen.getByRole('heading', { name: 'Cobrar' }), 400)

    expect(onOpenChange).toHaveBeenCalledTimes(1)
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('si el modal no se deja cerrar, sigue abierto', () => {
    mockPhone(true)
    // El guard de un cobro viajando: ignora el pedido de cerrar.
    const onOpenChange = vi.fn()
    render(<Sheet onOpenChange={onOpenChange} />)

    drag(screen.getByRole('heading', { name: 'Cobrar' }), 400)

    expect(screen.getByRole('dialog', { name: 'Cobrar' })).toBeInTheDocument()
  })

  it('arrancar sobre un botón de la cabecera no arrastra', () => {
    mockPhone(true)
    const onOpenChange = vi.fn()
    render(<Sheet onOpenChange={onOpenChange} />)

    drag(screen.getByRole('button', { name: 'Menú' }), 400)

    expect(onOpenChange).not.toHaveBeenCalled()
  })

  it('arrancar en el cuerpo no arrastra (ahí se scrollea)', () => {
    mockPhone(true)
    const onOpenChange = vi.fn()
    render(<Sheet onOpenChange={onOpenChange} />)

    drag(screen.getByText('Contenido'), 400)

    expect(onOpenChange).not.toHaveBeenCalled()
  })

  it('en la compu no hay gesto', () => {
    mockPhone(false)
    const onOpenChange = vi.fn()
    render(<Sheet onOpenChange={onOpenChange} />)

    drag(screen.getByRole('heading', { name: 'Cobrar' }), 400)

    expect(onOpenChange).not.toHaveBeenCalled()
  })
})
