// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { SuccessTicket } from '@/app/reserva/[bookingId]/exito/SuccessTicket'

afterEach(cleanup)

describe('SuccessTicket', () => {
  it('dibuja insignia, título y ticket con el turno, sin acciones ni coreografía', () => {
    const { container } = render(
      <SuccessTicket
        summary={{
          tenantName: 'Complejo Demo',
          city: 'Rosario',
          courtName: 'Cancha 2',
          courtFormat: 5,
          date: '2026-10-17',
          timeStart: '20:00',
          timeEnd: '21:00',
          price: 1_000_000,
          depositAmount: 0,
          payNote: 'Pagás en el complejo',
        }}
      />,
    )
    expect(screen.getByRole('heading', { level: 1, name: '¡Reserva confirmada!' })).toBeVisible()
    const ticket = screen.getByRole('region', { name: 'Tu turno' })
    expect(ticket).toHaveTextContent('Complejo Demo')
    expect(ticket).toHaveTextContent('17 de octubre')
    expect(container.querySelector('.rv-badge')).not.toBeNull()
    expect(screen.queryByRole('link')).toBeNull()
    expect(container.querySelector('.rv-celebrate')).toBeNull()
  })
})
