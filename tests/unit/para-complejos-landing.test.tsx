// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'

vi.mock('@vercel/analytics', () => ({
  track: vi.fn(),
}))

import { courtCountListPricesCents } from '@/modules/billing/pricing'
import { LeadModalProvider } from '@/app/(business)/_components/LeadModalProvider'
import { InteractiveDemo } from '@/app/(business)/para-complejos/InteractiveDemo'
import { StartTrialCtas } from '@/app/(business)/para-complejos/StartTrialCtas'

const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }))

beforeEach(() => {
  localStorage.clear()
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockClear()
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function renderLandingFlow() {
  return render(
    <LeadModalProvider prices={courtCountListPricesCents()}>
      <StartTrialCtas source="hero" />
      <InteractiveDemo />
    </LeadModalProvider>,
  )
}

describe('/para-complejos: demo interactiva y modal de pre-alta a WhatsApp', () => {
  it('permite probar la reserva en tres toques y bloquea el horario fijo', () => {
    renderLandingFlow()

    fireEvent.click(screen.getByRole('button', { name: /21:00\s*fijo/i }))
    expect(screen.getByRole('status')).toHaveTextContent(/turno fijo/i)

    fireEvent.click(screen.getByRole('button', { name: /20:00\s*libre/i }))
    fireEvent.click(screen.getByRole('button', { name: /^reservar$/i }))
    expect(screen.getByText(/¡reserva confirmada!/i)).toBeInTheDocument()
    expect(screen.getByText(/y vos no tocaste nada\./i)).toBeInTheDocument()
  })

  it('permite pasar a la vista del complejo y cobrar el turno en rojo', () => {
    renderLandingFlow()

    fireEvent.click(screen.getByRole('tab', { name: /cómo lo ves vos/i }))
    fireEvent.click(screen.getByRole('button', { name: /el taller\s*no cobrado/i }))
    fireEvent.click(screen.getByRole('button', { name: /cobrar en efectivo/i }))
    expect(screen.getByText(/cobro registrado \(efectivo\)/i)).toBeInTheDocument()
  })

  it('abre el modal, muestra el precio real, arma el WhatsApp nutrido y persiste en /api/public/leads', () => {
    renderLandingFlow()

    fireEvent.click(screen.getByRole('button', { name: /probar 30 días gratis/i }))

    const dialog = screen.getByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: /^3$/ }))
    expect(dialog).toHaveTextContent(/80\.000 por mes/)

    fireEvent.click(within(dialog).getByRole('button', { name: /cuaderno \/ papel/i }))
    fireEvent.change(within(dialog).getByLabelText(/nombre del complejo/i), {
      target: { value: 'La Esquina, Pilar' },
    })
    fireEvent.blur(within(dialog).getByLabelText(/nombre del complejo/i))

    const waLink = within(dialog).getByRole('link', { name: /seguir por whatsapp/i })
    const decoded = decodeURIComponent(waLink.getAttribute('href') ?? '')
    expect(decoded).toContain('La Esquina, Pilar')
    expect(decoded).toContain('Son 3 canchas y hoy llevo los turnos en cuaderno / papel.')
    expect(decoded).toContain('$80.000 por mes')
    expect(decoded).toContain('¿Qué datos les paso para que me lo armen?')

    fireEvent.click(waLink)
    expect(fetchMock).toHaveBeenCalled()
    const lastCall = fetchMock.mock.calls.at(-1) as unknown as [string, RequestInit]
    expect(lastCall[0]).toBe('/api/public/leads')
    expect(JSON.parse(String(lastCall[1].body))).toMatchObject({
      courts: '3',
      currentSystem: 'cuaderno',
      complexName: 'La Esquina, Pilar',
      whatsappClicked: true,
    })
  })
})
