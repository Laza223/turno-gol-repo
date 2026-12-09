// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { ADMIN_HEADER_SLOT_ID } from '@/components/layout/admin-header-slot'
import { VenderContext } from '@/components/layout/vender-context'
import { HoyHeaderSlot } from '@/app/(admin)/dashboard/HoyHeaderSlot'

beforeEach(() => {
  const host = document.createElement('div')
  host.id = ADMIN_HEADER_SLOT_ID
  document.body.appendChild(host)
})

afterEach(() => {
  cleanup()
  document.getElementById(ADMIN_HEADER_SLOT_ID)?.remove()
})

// Rediseño de botones (2026-12-02): "Vender" salió de la cabecera de Hoy. En el teléfono es el
// botón del medio de la barra de abajo y desde `lg` está en el riel, en todas las vistas.
describe('HoyHeaderSlot — sin botón Vender', () => {
  it('con proveedor de Vender: la cabecera solo muestra el día', () => {
    render(
      <VenderContext value={{ open: false, setOpen: vi.fn(), prefetch: vi.fn() }}>
        <HoyHeaderSlot dateLabel="jueves 24 de septiembre" shortDateLabel="jue 24 sep" />
      </VenderContext>,
    )
    expect(screen.getByText('jueves 24 de septiembre')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /vender/i })).toBeNull()
  })

  it('sin proveedor (canteen_enabled=false): ni botón ni error', () => {
    render(<HoyHeaderSlot dateLabel="jueves 24 de septiembre" shortDateLabel="jue 24 sep" />)
    expect(screen.queryByRole('button', { name: /vender/i })).toBeNull()
  })
})
