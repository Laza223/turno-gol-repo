// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { SuccessTicket, type SuccessPassData } from '@/app/reserva/[bookingId]/exito/SuccessTicket'

afterEach(cleanup)

const pass = (over: Partial<SuccessPassData> = {}): SuccessPassData => ({
  tenantName: 'Complejo Demo',
  courtName: 'Cancha 2',
  courtFormat: 5,
  where: 'Calle 1, Rosario',
  directionsHref: null,
  date: '2026-10-17',
  timeStart: '20:00',
  timeEnd: '21:00',
  price: 1_000_000,
  depositPaid: 0,
  hidePrices: false,
  ...over,
})

describe('SuccessTicket', () => {
  it('dibuja la gota, el título y el turno, sin acciones ni coreografía', () => {
    const { container } = render(<SuccessTicket pass={pass()} />)
    expect(screen.getByRole('heading', { level: 1, name: '¡Reserva confirmada!' })).toBeVisible()
    const turn = screen.getByRole('region', { name: 'Tu turno' })
    // El día y la hora, grandes y sin la coma de `formatDateLong`.
    expect(turn).toHaveTextContent('Sábado 17 de octubre')
    expect(turn).toHaveTextContent('20:00 a 21:00')
    expect(turn).toHaveTextContent('Complejo Demo')
    expect(turn).toHaveTextContent('Cancha 2 · Fútbol 5')
    expect(turn).toHaveTextContent('Calle 1, Rosario')
    expect(container.querySelector('.rv-drop')).not.toBeNull()
    expect(screen.queryByRole('link')).toBeNull()
    expect(container.querySelector('.rv-celebrate')).toBeNull()
  })

  it('sin seña: "Turno a tu nombre" y el total se paga en el complejo', () => {
    render(<SuccessTicket pass={pass()} />)
    const turn = screen.getByRole('region', { name: 'Tu turno' })
    expect(turn).toHaveTextContent('Turno a tu nombre')
    expect(turn).toHaveTextContent(/Pagás en el complejo\s*\$\s10\.000/)
    expect(turn).not.toHaveTextContent('Seña pagada')
  })

  it('con seña: la seña pagada y el resto en el complejo, sin el precio total', () => {
    render(<SuccessTicket pass={pass({ depositPaid: 300_000 })} />)
    const turn = screen.getByRole('region', { name: 'Tu turno' })
    expect(turn).toHaveTextContent(/Seña pagada\s*\$\s3\.000/)
    expect(turn).toHaveTextContent(/Pagás en el complejo\s*\$\s7\.000/)
    expect(turn).not.toHaveTextContent('10.000')
    expect(turn).not.toHaveTextContent('Turno a tu nombre')
  })

  it('con una seña del total no dice que queda algo por pagar', () => {
    render(<SuccessTicket pass={pass({ depositPaid: 1_000_000 })} />)
    expect(screen.getByRole('region', { name: 'Tu turno' })).not.toHaveTextContent(
      'Pagás en el complejo',
    )
  })

  it.each([
    ['sin seña', 0, 'Pagás en el complejo'],
    ['con seña', 300_000, 'Seña pagada. El resto lo abonás en el complejo.'],
  ])('precios ocultos %s: ningún monto, y dice cómo se paga', (_name, depositPaid, how) => {
    const { container } = render(<SuccessTicket pass={pass({ hidePrices: true, depositPaid })} />)
    expect(container.innerHTML).not.toMatch(/\$|10\.000|3\.000|7\.000/)
    expect(screen.getByText(how)).toBeInTheDocument()
  })

  it('"Cómo llegar" es el renglón de la dirección, y abre afuera', () => {
    render(
      <SuccessTicket
        pass={pass({ directionsHref: 'https://www.google.com/maps/dir/?api=1&destination=1,2' })}
      />,
    )
    const link = screen.getByRole('link', { name: 'Calle 1, Rosario Cómo llegar' })
    expect(link).toHaveAttribute('href', 'https://www.google.com/maps/dir/?api=1&destination=1,2')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveTextContent('Calle 1, Rosario')
  })

  it('sin dirección y sin a dónde mandarlo no hay renglón de dirección (ni el pin solo)', () => {
    const { container } = render(<SuccessTicket pass={pass({ where: '' })} />)
    expect(container.querySelector('.rv-pass__addr')).toBeNull()
    expect(screen.queryByRole('link', { name: /Cómo llegar/ })).toBeNull()
  })

  it('sin coordenadas pero con dirección, la dirección queda escrita sin link', () => {
    const { container } = render(<SuccessTicket pass={pass()} />)
    expect(container.querySelector('.rv-pass__addr')).toHaveTextContent('Calle 1, Rosario')
    expect(screen.queryByRole('link', { name: /Cómo llegar/ })).toBeNull()
  })
})
