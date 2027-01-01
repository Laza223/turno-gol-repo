// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import PlanSelector from '@/app/(business)/precios/PlanSelector'
import CalculadoraClavo from '@/app/(business)/precios/CalculadoraClavo'
import { catalogPricing, COURT_COUNT_PRICE_SLUG } from '@/modules/billing/pricing'
import { PreciosView } from '@/app/(business)/precios/PreciosView'
import { metadata } from '@/app/(business)/precios/page'

describe('/precios: precio exacto por cancha', () => {
  it('abre en mensual con tres canchas a $90.000', () => {
    render(<PlanSelector />)
    expect(screen.getByRole('radio', { name: 'Mensual', checked: true })).toBeInTheDocument()
    expect(screen.getByText(/\$\s90\.000$/)).toBeInTheDocument()
    // La prueba de 30 días arranca desde Completo (decisión 2026-11-27).
    const ctas = screen.getAllByRole('link', { name: /probar 30 días gratis/i })
    expect(ctas).toHaveLength(1)
    for (const cta of ctas) expect(cta).toHaveAttribute('href', '/para-complejos?empezar=1')
  })

  it.each([
    {
      courts: 1,
      monthly: /\$\s30\.000$/,
      annual: /\$\s27\.000$/,
      total: /\$\s324\.000$/,
      saving: /ahorrás \$\s36\.000 al año/i,
    },
    {
      courts: 3,
      monthly: /\$\s90\.000$/,
      annual: /\$\s81\.000$/,
      total: /\$\s972\.000$/,
      saving: /ahorrás \$\s108\.000 al año/i,
    },
    {
      courts: 8,
      monthly: /\$\s240\.000$/,
      annual: /\$\s216\.000$/,
      total: /\$\s2\.592\.000$/,
      saving: /ahorrás \$\s288\.000 al año/i,
    },
    {
      courts: 12,
      monthly: /\$\s360\.000$/,
      annual: /\$\s324\.000$/,
      total: /\$\s3\.888\.000$/,
      saving: /ahorrás \$\s432\.000 al año/i,
    },
  ])(
    '$courts canchas: mensual exacto y anual con 10% de descuento',
    ({ courts, monthly, annual, total, saving }) => {
      render(<PlanSelector />)
      if (courts <= 8) {
        fireEvent.click(screen.getByRole('radio', { name: String(courts) }))
      } else {
        const input = screen.getByRole('spinbutton', { name: /cantidad exacta de canchas/i })
        fireEvent.change(input, { target: { value: '' } })
        expect(input).toHaveValue(null)
        fireEvent.change(input, { target: { value: String(courts) } })
      }
      expect(screen.getByText(monthly)).toBeInTheDocument()
      fireEvent.click(screen.getByRole('radio', { name: /anual/i }))
      expect(screen.getByText(annual)).toBeInTheDocument()
      expect(screen.getByText(total)).toBeInTheDocument()
      expect(screen.getByText(saving)).toBeInTheDocument()
      expect(screen.getByRole('radio', { name: /anual/i })).toHaveTextContent('−10%')
      fireEvent.click(screen.getByRole('radio', { name: 'Mensual' }))
      expect(screen.getByText(monthly)).toBeInTheDocument()
      expect(screen.queryByText(saving)).not.toBeInTheDocument()
    },
  )

  it('calcula cuatro semanas sin comparar contra la tarifa histórica', () => {
    render(<CalculadoraClavo />)
    const output = screen.getByRole('status')
    expect(output).toHaveTextContent(/240\.000 en 4 semanas/)
    const price = screen.getByLabelText(/precio del turno/i)
    fireEvent.change(price, { target: { value: '' } })
    expect(output).toHaveTextContent(/completá los dos campos/i)
    fireEvent.change(price, { target: { value: '25.000' } })
    expect(output).toHaveTextContent(/200\.000 en 4 semanas/)
    fireEvent.change(screen.getByLabelText(/turnos perdidos por semana/i), {
      target: { value: '0' },
    })
    expect(output).toHaveTextContent(/\$\s0 en 4 semanas/)
    expect(metadata.description).toMatch(/según la cantidad de canchas/i)
  })
})

it('muestra la tabla publicada, el anual prepago y la cotización sin importe para 8+', () => {
  const pricing = catalogPricing({
    slug: COURT_COUNT_PRICE_SLUG,
    priceFirstCourtCents: null,
    priceExtraCourtCents: null,
    annualDiscountBps: null,
  })!
  render(<PlanSelector pricing={pricing} />)
  const result = screen.getByText(/45\.000/).closest('[aria-live]')!
  expect(result).toHaveTextContent(/45\.000 ARS por mes/)
  expect(result).toHaveTextContent('Precio final.')
  expect(screen.getByRole('link', { name: /probar 30 días gratis/i })).toHaveAttribute(
    'href',
    '/para-complejos?empezar=1&canchas=1',
  )
  fireEvent.click(screen.getByRole('button', { name: /^5$/ }))
  expect(result).toHaveTextContent(/110\.000 ARS por mes/)
  fireEvent.click(screen.getByRole('radio', { name: /anual/i }))
  expect(result).toHaveTextContent(/1\.056\.000 ARS por año/)
  expect(result).toHaveTextContent(/88\.000 por mes/)
  expect(result).toHaveTextContent(/264\.000 al año/)
  expect(
    decodeURIComponent(
      screen.getByRole('link', { name: /consultar por whatsapp/i }).getAttribute('href')!,
    ),
  ).toMatch(/5 canchas.*1\.056\.000 por año/)
  fireEvent.click(screen.getByRole('button', { name: '8+' }))
  expect(screen.getByRole('link', { name: 'Pedir cotización' })).toHaveAttribute(
    'href',
    expect.stringContaining('8%20canchas'),
  )
  expect(result).not.toHaveTextContent(/1\.056\.000/)
  // La cotización a medida no promete un precio final.
  expect(result).not.toHaveTextContent(/precio final/i)
  expect(screen.queryByRole('radio')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: '2' }))
  expect(result).toHaveTextContent(/624\.000 ARS por año/)
})

it.each([
  null,
  {
    priceFirstCourtCents: 18000000,
    priceExtraCourtCents: 0,
    annualDiscountBps: 2000,
    byCourtCount: true as const,
    quotedCourtCount: 9,
  },
])('ofrece contacto y prueba sin inventar un precio si falta el catálogo público', (pricing) => {
  render(<PreciosView pricing={pricing} />)
  expect(screen.getByRole('link', { name: /consultar por whatsapp/i })).toHaveAttribute(
    'href',
    expect.stringContaining('wa.me/'),
  )
  for (const cta of screen.getAllByRole('link', { name: /probar 30 días gratis/i })) {
    expect(cta).toHaveAttribute('href', '/para-complejos?empezar=1')
  }
  expect(screen.queryByText(/ARS por/)).not.toBeInTheDocument()
})
