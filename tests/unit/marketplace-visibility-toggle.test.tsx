// @vitest-environment happy-dom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MarketplaceVisibilityToggle } from '@/app/(super-admin)/super-admin/tenants/[id]/_components/marketplace-visibility-toggle'

const refreshMock = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    refresh: refreshMock,
  }),
}))

beforeEach(() => {
  vi.clearAllMocks()
})

describe('MarketplaceVisibilityToggle', () => {
  it('visible: ofrece ocultarlo', () => {
    const action = vi.fn().mockResolvedValue({ success: true })
    render(
      <MarketplaceVisibilityToggle tenantId="tenant-1" initialVisible={true} action={action} />,
    )

    expect(screen.getByRole('button', { name: 'Ocultar del buscador' })).toBeInTheDocument()
    expect(screen.getByText('Visible')).toBeInTheDocument()
  })

  it('oculto: lo dice y ofrece volver a mostrarlo', () => {
    const action = vi.fn().mockResolvedValue({ success: true })
    render(
      <MarketplaceVisibilityToggle tenantId="tenant-1" initialVisible={false} action={action} />,
    )

    expect(screen.getByRole('button', { name: 'Volver a mostrar' })).toBeInTheDocument()
    expect(screen.getByText('Oculto: solo se abre con el link')).toBeInTheDocument()
  })

  it('al ocultar llama a la action con false y queda oculto', async () => {
    const action = vi.fn().mockResolvedValue({ success: true, message: 'Actualizado' })
    render(
      <MarketplaceVisibilityToggle tenantId="tenant-1" initialVisible={true} action={action} />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Ocultar del buscador' }))

    expect(action).toHaveBeenCalledWith('tenant-1', false)
    await waitFor(() => {
      expect(refreshMock).toHaveBeenCalled()
      expect(screen.getByRole('button', { name: 'Volver a mostrar' })).toBeEnabled()
    })
  })

  it('al volver a mostrar llama a la action con true', async () => {
    const action = vi.fn().mockResolvedValue({ success: true })
    render(
      <MarketplaceVisibilityToggle tenantId="tenant-1" initialVisible={false} action={action} />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Volver a mostrar' }))

    expect(action).toHaveBeenCalledWith('tenant-1', true)
    await waitFor(() => expect(screen.getByText('Visible')).toBeInTheDocument())
  })

  it('en caso de error en la action, revierte el estado y muestra mensaje de error', async () => {
    const action = vi.fn().mockResolvedValue({ success: false, error: 'Permiso denegado.' })
    render(
      <MarketplaceVisibilityToggle tenantId="tenant-1" initialVisible={true} action={action} />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Ocultar del buscador' }))

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Permiso denegado.')
      expect(screen.getByText('Visible')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Ocultar del buscador' })).toBeEnabled()
    })
  })
})
