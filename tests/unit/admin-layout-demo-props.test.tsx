// @vitest-environment happy-dom
//
// Props de la demo en memoria en el header y la barra inferior del panel: sin
// ellas, links reales; con ellas, nada navega por el router.
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { AdminHeader } from '@/components/layout/admin-header'
import { AdminBottomNav } from '@/components/layout/admin-bottom-nav'

vi.mock('next/navigation', () => ({ usePathname: vi.fn(() => '/grilla') }))

afterEach(cleanup)

describe('AdminHeader — homeHref', () => {
  it('por defecto el logo lleva a /dashboard', () => {
    render(<AdminHeader tenantName="Complejo" />)
    expect(screen.getByRole('link', { name: 'TurnoGol, ir a Hoy' })).toHaveAttribute(
      'href',
      '/dashboard',
    )
  })

  it('con homeHref=null el logo no es un link', () => {
    render(<AdminHeader tenantName="Complejo" homeHref={null} />)
    expect(screen.queryByRole('link')).toBeNull()
  })
})

describe('AdminBottomNav — nav', () => {
  it('por defecto son links y la ruta activa sale del router', () => {
    render(<AdminBottomNav onOpenMore={() => {}} moreOpen={false} staffRole="admin" />)
    const grilla = screen.getByRole('link', { name: 'Grilla' })
    expect(grilla).toHaveAttribute('href', '/grilla')
    expect(grilla).toHaveAttribute('aria-current', 'page')
  })

  it('con nav son botones: la ruta activa y el destino los maneja quien llama', () => {
    const onNavigate = vi.fn()
    render(
      <AdminBottomNav
        onOpenMore={() => {}}
        moreOpen={false}
        staffRole="admin"
        nav={{ pathname: '/dashboard', onNavigate }}
      />,
    )
    expect(screen.queryByRole('link')).toBeNull()
    expect(screen.getByRole('button', { name: 'Hoy' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('button', { name: 'Grilla' })).not.toHaveAttribute('aria-current')
    fireEvent.click(screen.getByRole('button', { name: 'Grilla' }))
    expect(onNavigate).toHaveBeenCalledWith('/grilla')
  })
})
